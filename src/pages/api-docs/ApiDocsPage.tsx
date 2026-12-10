import { useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Button,
  Collapse,
  Empty,
  Input,
  Select,
  Space,
  Tag,
  Typography,
} from "antd";
import {
  CheckOutlined,
  CopyOutlined,
  FileMarkdownOutlined,
  LinkOutlined,
  SearchOutlined,
  UnorderedListOutlined,
} from "@ant-design/icons";
import { useLocation, useNavigate } from "react-router";
import { ColorModeContext } from "../../contexts/color-mode";
import { PageCard } from "../../game/ui";
import { apiDocCategories, totalApiEndpointCount } from "./catalog";
import {
  apiAudienceLabels,
  apiMethodOrder,
  filterApiDocs,
  type ApiDocAudience,
  type ApiEndpointEntry,
  type ApiHttpMethod,
  type ParsedApiDoc,
} from "./parser";
import {
  MarkdownArticle,
  MethodBadge,
  copyPlainText,
} from "./MarkdownArticle";
import "./api-docs.css";

const audienceGroups: ApiDocAudience[] = ["common", "player", "admin"];

const methodOptions: Array<{ value: ApiHttpMethod | "ALL"; label: string }> = [
  { value: "ALL", label: "全部方法" },
  ...apiMethodOrder.map((method) => ({ value: method, label: method })),
];

const audienceOptions: Array<{ value: ApiDocAudience | "all"; label: string }> =
  [
    { value: "all", label: "全部适用端" },
    ...audienceGroups.map((audience) => ({
      value: audience,
      label: apiAudienceLabels[audience],
    })),
  ];

function scrollToAnchor(anchorId: string) {
  const target = document.getElementById(anchorId);
  if (!target) return;
  const reduced =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({
    behavior: reduced ? "auto" : "smooth",
    block: "start",
  });
}

function safeDecodeHash(hash: string): string | null {
  if (!hash || hash === "#") return null;
  const raw = hash.slice(1);
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function resolveDocId(search: string): string {
  const docParam = new URLSearchParams(search).get("doc");
  if (docParam && apiDocCategories.some((doc) => doc.id === docParam)) {
    return docParam;
  }
  return apiDocCategories[0].id;
}

export function ApiDocsPage() {
  const { mode } = useContext(ColorModeContext);
  const colorMode = mode === "dark" ? "dark" : "light";
  const location = useLocation();
  const navigate = useNavigate();

  const [activeDocId, setActiveDocId] = useState<string>(() =>
    resolveDocId(location.search),
  );
  const [query, setQuery] = useState("");
  const [methodFilter, setMethodFilter] = useState<ApiHttpMethod | "ALL">("ALL");
  const [audienceFilter, setAudienceFilter] = useState<ApiDocAudience | "all">(
    "all",
  );
  const [pendingAnchor, setPendingAnchor] = useState<{
    id: string;
    seq: number;
  } | null>(() => {
    const initial = safeDecodeHash(location.hash);
    return initial ? { id: initial, seq: 0 } : null;
  });
  const anchorSeq = useRef(0);
  const [copiedDoc, setCopiedDoc] = useState(false);
  const [copiedEndpointId, setCopiedEndpointId] = useState<string | null>(null);
  const [statusAnnouncement, setStatusAnnouncement] = useState("");
  const articleTopRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const nextId = resolveDocId(location.search);
    setActiveDocId((prev) => (prev === nextId ? prev : nextId));
    const decoded = safeDecodeHash(location.hash);
    if (decoded) {
      setPendingAnchor({ id: decoded, seq: ++anchorSeq.current });
    }
  }, [location.search, location.hash]);

  useEffect(() => {
    if (!copiedDoc) return;
    const timer = window.setTimeout(() => setCopiedDoc(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copiedDoc]);

  useEffect(() => {
    if (!copiedEndpointId) return;
    const timer = window.setTimeout(() => setCopiedEndpointId(null), 1800);
    return () => window.clearTimeout(timer);
  }, [copiedEndpointId]);

  const activeDoc: ParsedApiDoc =
    apiDocCategories.find((doc) => doc.id === activeDocId) ??
    apiDocCategories[0];

  const isFiltering =
    query.trim().length > 0 ||
    methodFilter !== "ALL" ||
    audienceFilter !== "all";

  const searchResult = useMemo(
    () => filterApiDocs(apiDocCategories, query, methodFilter, audienceFilter),
    [query, methodFilter, audienceFilter],
  );

  const groupedCategories = useMemo(
    () =>
      audienceGroups.map((audience) => ({
        audience,
        label: apiAudienceLabels[audience],
        docs: apiDocCategories.filter((doc) => doc.audience === audience),
      })),
    [],
  );

  useEffect(() => {
    if (!pendingAnchor) return;
    const anchor = pendingAnchor.id;
    const frame = window.requestAnimationFrame(() => {
      scrollToAnchor(anchor);
      setPendingAnchor(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeDoc.id, pendingAnchor]);

  function openDocument(docId: string, anchorId?: string) {
    const nextSearch = `?doc=${encodeURIComponent(docId)}`;
    const nextHash = anchorId ? `#${encodeURIComponent(anchorId)}` : "";
    setActiveDocId(docId);
    navigate({ pathname: location.pathname, search: nextSearch, hash: nextHash }, { replace: true });
    if (anchorId) {
      setPendingAnchor({ id: anchorId, seq: ++anchorSeq.current });
    } else {
      articleTopRef.current?.scrollIntoView({ behavior: "auto", block: "start" });
    }
  }

  function resetFilters() {
    setQuery("");
    setMethodFilter("ALL");
    setAudienceFilter("all");
  }

  async function handleCopyMarkdown() {
    if (await copyPlainText(activeDoc.markdown)) {
      setCopiedDoc(true);
      setStatusAnnouncement(`已复制 ${activeDoc.title} Markdown 原文`);
    }
  }

  async function handleCopyEndpointPath(endpoint: ApiEndpointEntry) {
    if (await copyPlainText(endpoint.path)) {
      setCopiedEndpointId(endpoint.id);
      setStatusAnnouncement(`已复制路径 ${endpoint.path}`);
    }
  }

  const tocItems = (
    <ul className="admin-api-toc-list">
      {activeDoc.headings.map((heading) => (
        <li
          key={heading.id}
          className={
            heading.level === 2
              ? "admin-api-toc-group"
              : "admin-api-toc-item"
          }
        >
          <a
            href={`?doc=${encodeURIComponent(activeDoc.id)}#${encodeURIComponent(heading.id)}`}
            onClick={(event) => {
              event.preventDefault();
              openDocument(activeDoc.id, heading.id);
            }}
          >
            {heading.endpoint ? (
              <span className="admin-api-toc-endpoint">
                <span
                  className={`admin-api-toc-method admin-api-toc-method-${heading.endpoint.method.toLowerCase()}`}
                >
                  {heading.endpoint.method}
                </span>
                <span className="admin-api-toc-label">
                  {heading.endpoint.title || heading.endpoint.path}
                </span>
              </span>
            ) : (
              heading.text
            )}
          </a>
        </li>
      ))}
    </ul>
  );

  return (
    <PageCard
      title="接口文档"
      className="admin-api-docs-page"
      extra={
        <Space wrap>
          <span className="admin-api-stats-pill">
            {apiDocCategories.length} 个分类 · {totalApiEndpointCount} 个接口
          </span>
          <Button
            icon={copiedDoc ? <CheckOutlined /> : <CopyOutlined />}
            onClick={() => void handleCopyMarkdown()}
          >
            {copiedDoc ? "已复制 Markdown" : "复制本篇 Markdown"}
          </Button>
        </Space>
      }
    >
      <span className="admin-sr-only" role="status" aria-live="polite">
        {statusAnnouncement}
      </span>

      <div className="admin-list-toolbar admin-api-docs-toolbar">
        <Input
          className="admin-api-docs-search"
          aria-label="搜索接口路径、名称、错误码或字段"
          placeholder="搜索路径、中文说明、错误码或字段（如 /home-letters、409）"
          prefix={<SearchOutlined />}
          allowClear
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <Select<ApiHttpMethod | "ALL">
          className="admin-api-docs-select"
          aria-label="按 HTTP 方法筛选"
          value={methodFilter}
          options={methodOptions}
          onChange={setMethodFilter}
        />
        <Select<ApiDocAudience | "all">
          className="admin-api-docs-select"
          aria-label="按适用端筛选"
          value={audienceFilter}
          options={audienceOptions}
          onChange={setAudienceFilter}
        />
        {isFiltering && <Button onClick={resetFilters}>重置筛选</Button>}
      </div>

      {isFiltering && (
        <section
          className="admin-api-search-panel"
          aria-label="接口检索结果"
        >
          <div className="admin-api-search-header">
            <Typography.Text strong>
              匹配到 {searchResult.endpoints.length} 条接口（涉及{" "}
              {searchResult.matchedDocs.length} 篇分类文档）
            </Typography.Text>
            <Typography.Text type="secondary">
              点击条目直接跳转到正文对应位置
            </Typography.Text>
          </div>
          {searchResult.endpoints.length > 0 ? (
            <ul className="admin-api-search-list">
              {searchResult.endpoints.map((endpoint) => (
                <li key={endpoint.id} className="admin-api-search-item">
                  <button
                    type="button"
                    className="admin-api-search-link"
                    onClick={() =>
                      openDocument(endpoint.docId, endpoint.headingId)
                    }
                  >
                    <span className="admin-api-search-primary">
                      <MethodBadge method={endpoint.method} />
                      <code className="admin-api-search-path">
                        {endpoint.path}
                      </code>
                    </span>
                    <span className="admin-api-search-meta">
                      <span className="admin-api-search-title">
                        {endpoint.title}
                      </span>
                      <Tag>{endpoint.docTitle}</Tag>
                    </span>
                  </button>
                  <Button
                    size="small"
                    type="text"
                    icon={
                      copiedEndpointId === endpoint.id ? (
                        <CheckOutlined />
                      ) : (
                        <CopyOutlined />
                      )
                    }
                    aria-label={`复制路径 ${endpoint.path}`}
                    onClick={() => void handleCopyEndpointPath(endpoint)}
                  >
                    {copiedEndpointId === endpoint.id ? "已复制" : "复制"}
                  </Button>
                </li>
              ))}
            </ul>
          ) : searchResult.matchedDocs.length > 0 ? (
            <Alert
              type="info"
              showIcon
              message="未命中具体接口标题，但以下分类正文包含该关键词"
              description={
                <Space wrap>
                  {searchResult.matchedDocs.map((doc) => (
                    <Button
                      key={doc.id}
                      size="small"
                      onClick={() => openDocument(doc.id)}
                    >
                      打开「{doc.shortTitle}」
                    </Button>
                  ))}
                </Space>
              }
            />
          ) : (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="没有符合当前条件的接口或文档段落。"
            >
              <Button onClick={resetFilters}>清除筛选条件</Button>
            </Empty>
          )}
        </section>
      )}

      <div className="admin-api-mobile-picker">
        <label htmlFor="admin-api-doc-picker" className="admin-api-picker-label">
          选择文档分类
        </label>
        <Select<string>
          id="admin-api-doc-picker"
          value={activeDoc.id}
          onChange={(id) => openDocument(id)}
          options={groupedCategories.map((group) => ({
            label: group.label,
            options: group.docs.map((doc) => ({
              value: doc.id,
              label: `${doc.shortTitle}（${doc.endpoints.length}）`,
            })),
          }))}
        />
      </div>

      <div className="admin-api-layout" ref={articleTopRef}>
        <nav className="admin-api-sidebar" aria-label="接口文档分类">
          {groupedCategories.map((group) => (
            <div key={group.audience} className="admin-api-nav-group">
              <div className="admin-api-nav-group-title">{group.label}</div>
              <ul className="admin-api-nav-list">
                {group.docs.map((doc) => {
                  const selected = doc.id === activeDoc.id;
                  return (
                    <li key={doc.id}>
                      <button
                        type="button"
                        className={`admin-api-nav-item ${selected ? "is-active" : ""}`}
                        aria-current={selected ? "page" : undefined}
                        onClick={() => openDocument(doc.id)}
                      >
                        <span className="admin-api-nav-item-title">
                          {doc.shortTitle}
                        </span>
                        <span className="admin-api-nav-item-count">
                          {doc.endpoints.length}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <article className="admin-api-article" aria-label={activeDoc.title}>
          <header className="admin-api-article-header">
            <div className="admin-api-article-meta">
              <span className="admin-api-audience-pill">
                {apiAudienceLabels[activeDoc.audience]}
              </span>
              <Tag>{activeDoc.endpoints.length} 个接口</Tag>
              <Typography.Text type="secondary" className="admin-api-source-path">
                <FileMarkdownOutlined /> <code>{activeDoc.sourcePath}</code>
              </Typography.Text>
            </div>
            <Typography.Title level={2} className="admin-api-article-title">
              {activeDoc.title}
            </Typography.Title>
            <Typography.Paragraph
              type="secondary"
              className="admin-api-article-summary"
            >
              {activeDoc.summary}
            </Typography.Paragraph>
          </header>

          <Collapse
            className="admin-api-inline-toc"
            ghost
            items={[
              {
                key: "toc",
                label: (
                  <span>
                    <UnorderedListOutlined /> 本篇接口目录（
                    {activeDoc.endpoints.length} 个接口）
                  </span>
                ),
                children: tocItems,
              },
            ]}
          />

          <MarkdownArticle
            docKey={activeDoc.id}
            source={activeDoc.bodyMarkdown}
            colorMode={colorMode}
          />
        </article>

        <aside className="admin-api-toc" aria-label="本篇目录">
          <div className="admin-api-toc-title">
            <LinkOutlined /> 本篇目录
          </div>
          {tocItems}
        </aside>
      </div>
    </PageCard>
  );
}

export default ApiDocsPage;
