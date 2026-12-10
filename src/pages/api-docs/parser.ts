export type ApiHttpMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
export type ApiDocAudience = "common" | "player" | "admin";

export interface ApiDocMeta {
  id: string;
  title: string;
  shortTitle: string;
  summary: string;
  audience: ApiDocAudience;
  sourcePath: string;
}

export interface ApiDocHeading {
  id: string;
  level: 2 | 3;
  text: string;
  endpoint?: ParsedEndpointHeading;
}

export interface ParsedEndpointHeading {
  method: ApiHttpMethod;
  path: string;
  title: string;
}

export interface ApiEndpointEntry extends ParsedEndpointHeading {
  id: string;
  docId: string;
  docTitle: string;
  audience: ApiDocAudience;
  headingId: string;
  searchText: string;
}

export interface ParsedApiDoc extends ApiDocMeta {
  markdown: string;
  bodyMarkdown: string;
  headings: ApiDocHeading[];
  endpoints: ApiEndpointEntry[];
  searchText: string;
}

export interface ApiDocSearchResult {
  endpoints: ApiEndpointEntry[];
  matchedDocs: ParsedApiDoc[];
}

export const apiAudienceLabels: Record<ApiDocAudience, string> = {
  common: "基础与公共",
  player: "玩家端",
  admin: "管理端",
};

export const apiMethodOrder: ApiHttpMethod[] = [
  "GET",
  "POST",
  "PATCH",
  "PUT",
  "DELETE",
];

const endpointHeadingPattern =
  /^(GET|POST|PATCH|PUT|DELETE)\s+`?([^`\s]+)`?(?:\s*[—–-]\s*(.+))?$/;

/** 清洗标题里的常见行内 Markdown 语法，供纯文本解析与锚点生成共用。 */
export function stripInlineMarkdown(raw: string): string {
  return raw
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** 识别标准接口三级标题，格式：`METHOD /path — 简短说明`。 */
export function parseEndpointHeading(
  rawText: string,
): ParsedEndpointHeading | null {
  const clean = stripInlineMarkdown(rawText);
  const match = endpointHeadingPattern.exec(clean);
  if (!match) return null;
  const method = match[1] as ApiHttpMethod;
  const path = match[2];
  if (!path.startsWith("/")) return null;
  return {
    method,
    path,
    title: (match[3] || "").trim(),
  };
}

/** 为单篇文档的标题生成稳定且唯一的锚点 ID，确保目录与正文渲染一一对应。 */
export function createHeadingSlugger() {
  const counts = new Map<string, number>();
  return (rawText: string) => {
    const base = stripInlineMarkdown(rawText)
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fff]+/g, "-")
      .replace(/^-+|-+$/g, "") || "section";
    const count = counts.get(base) ?? 0;
    counts.set(base, count + 1);
    return count === 0 ? `doc-${base}` : `doc-${base}-${count + 1}`;
  };
}

/** 移除文档首行重复的 H1 标题，避免页面内出现多个 H1。 */
export function stripLeadingTitle(markdown: string): string {
  const normalized = markdown.replace(/\r\n/g, "\n");
  return normalized.replace(/^\s*#\s+[^\n]+\n+/, "");
}

/** 从分类 Markdown 提取目录标题、接口条目与检索索引。 */
export function parseApiDoc(meta: ApiDocMeta, markdown: string): ParsedApiDoc {
  const bodyMarkdown = stripLeadingTitle(markdown);
  const lines = bodyMarkdown.split("\n");
  const nextSlug = createHeadingSlugger();
  const headings: ApiDocHeading[] = [];
  const rawEndpoints: Array<{
    parsed: ParsedEndpointHeading;
    headingId: string;
    startLine: number;
  }> = [];

  let inFence = false;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const match = /^(#{2,3})\s+(.+?)\s*#*\s*$/.exec(line);
    if (!match) continue;
    const level = match[1].length as 2 | 3;
    const text = stripInlineMarkdown(match[2]);
    const id = nextSlug(text);
    const endpoint = level === 3 ? parseEndpointHeading(match[2]) : null;
    headings.push({ id, level, text, ...(endpoint ? { endpoint } : {}) });
    if (endpoint) {
      rawEndpoints.push({ parsed: endpoint, headingId: id, startLine: index });
    }
  }

  const endpoints: ApiEndpointEntry[] = rawEndpoints.map((entry, idx) => {
    let endLine = lines.length;
    const nextEndpointLine = rawEndpoints[idx + 1]?.startLine ?? lines.length;
    for (let cursor = entry.startLine + 1; cursor < nextEndpointLine; cursor++) {
      if (/^##\s+/.test(lines[cursor])) {
        endLine = cursor;
        break;
      }
    }
    const sectionSlice = lines
      .slice(entry.startLine, Math.min(endLine, nextEndpointLine))
      .join("\n")
      .toLowerCase();
    return {
      id: `${meta.id}:${entry.headingId}`,
      docId: meta.id,
      docTitle: meta.shortTitle,
      audience: meta.audience,
      headingId: entry.headingId,
      method: entry.parsed.method,
      path: entry.parsed.path,
      title: entry.parsed.title,
      searchText: `${entry.parsed.method} ${entry.parsed.path} ${entry.parsed.title} ${sectionSlice}`.toLowerCase(),
    };
  });

  return {
    ...meta,
    markdown,
    bodyMarkdown,
    headings,
    endpoints,
    searchText: `${meta.title} ${meta.shortTitle} ${meta.summary} ${bodyMarkdown}`.toLowerCase(),
  };
}

/** 按关键词、HTTP 方法和受众筛选跨分类接口与文档。 */
export function filterApiDocs(
  docs: ParsedApiDoc[],
  query: string,
  method: ApiHttpMethod | "ALL",
  audience: ApiDocAudience | "all",
): ApiDocSearchResult {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  const scopedDocs =
    audience === "all" ? docs : docs.filter((doc) => doc.audience === audience);

  const endpoints = scopedDocs.flatMap((doc) =>
    doc.endpoints.filter((endpoint) => {
      if (method !== "ALL" && endpoint.method !== method) return false;
      return tokens.every((token) => endpoint.searchText.includes(token));
    }),
  );

  const matchedDocs = scopedDocs.filter((doc) => {
    if (method !== "ALL") {
      return endpoints.some((endpoint) => endpoint.docId === doc.id);
    }
    if (!tokens.length) return true;
    return tokens.every((token) => doc.searchText.includes(token));
  });

  return { endpoints, matchedDocs };
}
