import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Button,
  Empty,
  Input,
  List,
  Modal,
  Space,
  Spin,
  Typography,
} from "antd";
import {
  AudioOutlined,
  FileImageOutlined,
  PlayCircleOutlined,
  ReloadOutlined,
  SearchOutlined,
  VideoCameraOutlined,
} from "@ant-design/icons";
import {
  alistService,
  mediaTypes,
  type AlistDirectory,
  type AlistFileItem,
  type MediaType,
} from "../../services/alist";
import { AlistError, alistSession } from "../../services/alist-session";
import { useAlistSession } from "./useAlistSession";
import { AlistUpload } from "./AlistUpload";
import { LoginModal } from "./LoginModal";
import { CopyResourceLink } from "./CopyResourceLink";
import { LottiePreview } from "./LottiePreview";

function size(bytes: number) {
  if (!Number.isFinite(bytes) || bytes < 0) return "大小未知";
  const unit = Math.min(
    3,
    Math.floor(Math.log(Math.max(1, bytes)) / Math.log(1024)),
  );
  return (
    Number((bytes / 1024 ** unit).toFixed(1)) +
    " " +
    ["B", "KB", "MB", "GB"][unit]
  );
}

function FilePreview({
  type,
  file,
  close,
}: {
  type: MediaType;
  file: AlistFileItem;
  close: () => void;
}) {
  const [error, setError] = useState(false);
  const url = alistService.getPublicUrl(file.name, type);
  const attrs = {
    src: url,
    onError: () => setError(true),
    "aria-label": file.name,
  };
  return (
    <Modal
      open
      title={file.name}
      onCancel={close}
      footer={<CopyResourceLink url={url} />}
      width={720}
    >
      {error ? (
        <Alert
          type="warning"
          showIcon
          message="预览加载失败，请检查文件格式或复制链接核对访问权限"
        />
      ) : (
        <div className="admin-media-preview">
          {type === "img" ? (
            <img {...attrs} alt={file.name} />
          ) : type === "video" ? (
            <video {...attrs} controls preload="metadata" />
          ) : type === "lottie" ? (
            <LottiePreview url={url} />
          ) : (
            <audio {...attrs} controls preload="metadata" />
          )}
        </div>
      )}
    </Modal>
  );
}

function Thumbnail({ type, file }: { type: MediaType; file: AlistFileItem }) {
  const [failed, setFailed] = useState(false);
  if (type === "img" && !failed)
    return (
      <img
        loading="lazy"
        alt=""
        src={alistService.getPublicUrl(file.name, type)}
        onError={() => setFailed(true)}
      />
    );
  return type === "video" ? (
    <VideoCameraOutlined />
  ) : type === "audio" ? (
    <AudioOutlined />
  ) : type === "lottie" ? (
    <PlayCircleOutlined />
  ) : (
    <FileImageOutlined />
  );
}

function Files({
  type,
  files,
  onSelect,
}: {
  type: MediaType;
  files: AlistFileItem[];
  onSelect?: (url: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(onSelect ? 10 : 30);
  const [preview, setPreview] = useState<AlistFileItem>();
  const previewTrigger = useRef<HTMLElement | null>(null);
  const found = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return q
      ? files.filter((file) => file.name.toLocaleLowerCase().includes(q))
      : files;
  }, [files, query]);
  return (
    <>
      <Input
        className="admin-resource-search"
        prefix={<SearchOutlined />}
        aria-label="搜索文件名"
        placeholder="搜索文件名"
        allowClear
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setPage(1);
        }}
      />
      <List
        dataSource={found}
        rowKey="name"
        pagination={
          found.length > 0 && {
            current: Math.min(page, Math.ceil(found.length / pageSize)),
            pageSize,
            size: "small",
            showSizeChanger: true,
            pageSizeOptions: [10, 30, 50],
            showTotal: (total) => "共 " + total + " 个文件",
            onChange: (p, n) => {
              setPage(n === pageSize ? p : 1);
              setPageSize(n);
            },
          }
        }
        locale={{
          emptyText: (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={
                query.trim()
                  ? "没有匹配的文件"
                  : "当前目录暂无" + mediaTypes[type].label
              }
            >
              {query.trim() && (
                <Button
                  onClick={() => {
                    setQuery("");
                    setPage(1);
                  }}
                >
                  清除搜索
                </Button>
              )}
            </Empty>
          ),
        }}
        renderItem={(file) => {
          const url = alistService.getPublicUrl(file.name, type);
          const time = Date.parse(file.modified);
          return (
            <List.Item className="admin-resource-file">
              <Button
                className="admin-resource-thumb"
                aria-label={"预览 " + file.name}
                onClick={(e) => {
                  previewTrigger.current = e.currentTarget;
                  setPreview(file);
                }}
              >
                <Thumbnail type={type} file={file} />
              </Button>
              <div className="admin-resource-detail">
                <Typography.Text strong>{file.name}</Typography.Text>
                <Typography.Text type="secondary">
                  {size(file.size)}
                  {Number.isFinite(time) &&
                    " · " +
                      new Date(time).toLocaleString("zh-CN", { hour12: false })}
                </Typography.Text>
              </div>
              <Space wrap className="admin-resource-actions">
                {onSelect ? (
                  <Button size="small" onClick={() => onSelect(url)}>
                    选用
                  </Button>
                ) : (
                  <CopyResourceLink url={url} />
                )}
              </Space>
            </List.Item>
          );
        }}
      />
      {preview && (
        <FilePreview
          type={type}
          file={preview}
          close={() => {
            setPreview(undefined);
            requestAnimationFrame(() =>
              previewTrigger.current?.focus({ preventScroll: true }),
            );
          }}
        />
      )}
    </>
  );
}

interface Result {
  key: string;
  data?: AlistDirectory;
  error?: string;
  loading: boolean;
}
export function AlistLibrary({
  type,
  onSelect,
}: {
  type: MediaType;
  onSelect?: (url: string) => void;
}) {
  const session = useAlistSession();
  const key = session.version + "/" + type;
  const connected = session.status === "connected";
  const [loginOpen, setLoginOpen] = useState(false);
  const [result, setResult] = useState<Result>();
  const [refresh, setRefresh] = useState({ key: "", force: false, count: 0 });
  const current = result?.key === key ? result : undefined;
  const reload = (force: boolean) =>
    setRefresh((last) => ({ key, force, count: last.count + 1 }));

  useEffect(() => {
    if (!connected) {
      setResult(undefined);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    setResult((old) => ({
      key,
      data: old?.key === key ? old.data : undefined,
      loading: true,
    }));
    alistService
      .listDirectory(type, refresh.key === key && refresh.force, signal)
      .then((data) => {
        if (!signal.aborted) setResult({ key, data, loading: false });
      })
      .catch((error: Error) => {
        if (!signal.aborted)
          setResult((old) => ({
            key,
            loading: false,
            error: error.message,
            data:
              old?.key === key &&
              !(error instanceof AlistError && error.code === 403)
                ? old.data
                : undefined,
          }));
      });
    return () => controller.abort();
  }, [type, key, connected, refresh]);

  return (
    <div className="admin-resource-library">
      {!onSelect && (
        <AlistUpload
          type={type}
          drop
          disabled={current?.data?.writable === false}
          onUploaded={(_, uploadedType) => {
            if (uploadedType === type) reload(true);
          }}
        />
      )}
      {!connected ? (
        <Alert
          showIcon
          type={
            session.status === "unavailable" || session.status === "expired"
              ? "warning"
              : "info"
          }
          message={
            {
              disconnected: "连接资源库后可浏览文件",
              expired: "资源库登录已过期",
              checking: "正在检查资源库连接",
              unavailable: "暂时无法确认资源库连接",
              connected: "",
            }[session.status]
          }
          action={
            session.status === "checking" ? (
              <Spin size="small" />
            ) : session.status === "unavailable" ? (
              <Button size="small" onClick={() => void alistSession.verify()}>
                重试连接
              </Button>
            ) : (
              <Button size="small" onClick={() => setLoginOpen(true)}>
                {session.status === "expired" ? "重新连接" : "连接资源库"}
              </Button>
            )
          }
        />
      ) : (
        <>
          <div className="admin-resource-toolbar">
            <Typography.Text type="secondary">
              {current?.data?.writable === false
                ? "只读目录"
                : mediaTypes[type].label + "目录"}
            </Typography.Text>
            <Button
              icon={<ReloadOutlined />}
              size="small"
              loading={current?.loading}
              onClick={() => reload(current?.data?.writable === true)}
            >
              刷新目录
            </Button>
          </div>
          {current?.error && (
            <Alert
              type="error"
              showIcon
              message={current.error}
              action={
                <Button size="small" onClick={() => reload(false)}>
                  重试
                </Button>
              }
            />
          )}
          {current?.data ? (
            <Files
              key={key}
              type={type}
              files={current.data.files}
              onSelect={onSelect}
            />
          ) : (
            !current?.error && (
              <div role="status" className="admin-resource-loading">
                <Spin size="small" /> 正在读取目录
              </div>
            )
          )}
        </>
      )}
      {loginOpen && (
        <LoginModal
          onCancel={() => setLoginOpen(false)}
          onSuccess={() => setLoginOpen(false)}
        />
      )}
    </div>
  );
}
