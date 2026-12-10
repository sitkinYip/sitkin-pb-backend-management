import {
  isValidElement,
  memo,
  useEffect,
  useMemo,
  useState,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react";
import MDEditor from "@uiw/react-md-editor/nohighlight";
import { Button, Tag, Tooltip } from "antd";
import { CheckOutlined, CopyOutlined } from "@ant-design/icons";
import {
  createHeadingSlugger,
  parseEndpointHeading,
  type ApiHttpMethod,
} from "./parser";

const methodTagColors: Record<ApiHttpMethod, string> = {
  GET: "blue",
  POST: "green",
  PATCH: "orange",
  PUT: "gold",
  DELETE: "red",
};

/** 兼容 HTTPS Clipboard API 与本地 HTTP 降级复制。 */
export async function copyPlainText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const previous = document.activeElement;
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.cssText = "position:fixed;opacity:0;pointer-events:none";
    document.body.appendChild(textarea);
    try {
      textarea.select();
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      textarea.remove();
      if (previous instanceof HTMLElement) {
        previous.focus({ preventScroll: true });
      }
    }
  }
}

export function MethodBadge({ method }: { method: ApiHttpMethod }) {
  return (
    <Tag
      color={methodTagColors[method]}
      className={`admin-api-method admin-api-method-${method.toLowerCase()}`}
    >
      {method}
    </Tag>
  );
}

function CopyMiniButton({
  text,
  label,
  compact = false,
}: {
  text: string;
  label: string;
  compact?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  return (
    <Tooltip title={copied ? "已复制" : label}>
      <Button
        type="text"
        size="small"
        className="admin-api-copy-btn"
        aria-label={copied ? "已复制" : label}
        icon={copied ? <CheckOutlined /> : <CopyOutlined />}
        onClick={async () => {
          if (await copyPlainText(text)) setCopied(true);
        }}
      >
        {!compact && (copied ? "已复制" : "复制")}
      </Button>
    </Tooltip>
  );
}

function extractNodeText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractNodeText).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractNodeText(node.props.children);
  }
  return "";
}

function CodeBlock(props: ComponentPropsWithoutRef<"pre">) {
  const codeText = useMemo(
    () => extractNodeText(props.children).replace(/\n$/, ""),
    [props.children],
  );
  return (
    <div className="admin-api-codeblock">
      <div className="admin-api-codeblock-bar">
        <CopyMiniButton text={codeText} label="复制代码片段" />
      </div>
      <pre {...props} />
    </div>
  );
}

function ScrollableTable(props: ComponentPropsWithoutRef<"table">) {
  return (
    <div className="admin-api-table-wrap">
      <table {...props} />
    </div>
  );
}

function SafeLink(props: ComponentPropsWithoutRef<"a">) {
  const external =
    typeof props.href === "string" && /^https?:\/\//i.test(props.href);
  return (
    <a
      {...props}
      target={external ? "_blank" : undefined}
      rel={external ? "noopener noreferrer" : undefined}
    />
  );
}

/** 渲染单篇分类接口 Markdown，并同步生成与侧边目录一致的锚点与接口标题卡片。 */
export const MarkdownArticle = memo(function MarkdownArticle({
  docKey,
  source,
  colorMode,
}: {
  docKey: string;
  source: string;
  colorMode: "light" | "dark";
}) {
  // 通过 key 强制单篇切换时重建组件树，保证标题锚点生成顺序与 parser 严格一致。
  const nextHeadingId = createHeadingSlugger();

  return (
    <div
      className="admin-api-markdown-host"
      data-color-mode={colorMode}
      key={docKey}
    >
      <MDEditor.Markdown
        source={source}
        disableCopy
        className="admin-api-markdown"
        wrapperElement={{ "data-color-mode": colorMode }}
        rehypeRewrite={(node) => {
          if (
            node.type === "element" &&
            /^h[1-6]$/.test(node.tagName) &&
            Array.isArray(node.children)
          ) {
            node.children = node.children.filter(
              (child) =>
                !(
                  child.type === "element" &&
                  child.properties?.ariaHidden === "true"
                ),
            );
          }
        }}
        components={{
          // 保持页面唯一 H1（PageCard），正文中 ## 降级为 h3、### 降级为 h4。
          h2: ({ children }) => {
            const text = extractNodeText(children);
            const id = nextHeadingId(text);
            return (
              <h3 id={id} className="admin-api-section-heading">
                {children}
              </h3>
            );
          },
          h3: ({ children }) => {
            const text = extractNodeText(children);
            const id = nextHeadingId(text);
            const endpoint = parseEndpointHeading(text);
            if (!endpoint) {
              return (
                <h4 id={id} className="admin-api-sub-heading">
                  {children}
                </h4>
              );
            }
            return (
              <h4 id={id} className="admin-api-endpoint-heading">
                <span className="admin-api-endpoint-main">
                  <MethodBadge method={endpoint.method} />
                  <code className="admin-api-endpoint-path">{endpoint.path}</code>
                  <CopyMiniButton
                    text={endpoint.path}
                    label={`复制接口路径 ${endpoint.path}`}
                    compact
                  />
                </span>
                {endpoint.title && (
                  <span className="admin-api-endpoint-title">
                    {endpoint.title}
                  </span>
                )}
              </h4>
            );
          },
          table: ScrollableTable,
          pre: CodeBlock,
          a: SafeLink,
        }}
      />
    </div>
  );
});
