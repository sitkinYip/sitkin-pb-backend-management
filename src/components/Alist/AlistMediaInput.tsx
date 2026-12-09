import React, { useContext, useEffect, useId, useState } from "react";
import { Input, Button, ConfigProvider, Modal } from "antd";
import { EyeOutlined, FolderOpenOutlined, UpOutlined } from "@ant-design/icons";
import { mediaTypes, type MediaType } from "../../services/alist";
import { AlistLibrary } from "./AlistLibrary";
import { AlistUpload } from "./AlistUpload";
import { LottiePreview } from "./LottiePreview";
import { EditorVisible } from "../../contexts/editor-visibility";
import { CSSProperties } from "react";

interface AlistMediaInputProps {
  id?: string;
  value?: string;
  onChange?: (value: string) => void;
  type?: MediaType;
  placeholder?: string;
  disabled?: boolean;
  style?: CSSProperties;
  className?: string;
}

export const AlistMediaInput: React.FC<AlistMediaInputProps> = ({
  id,
  value,
  onChange,
  type = "img",
  placeholder,
  disabled,
  style,
  className,
}) => {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const previewId = useId();
  const visible = useContext(EditorVisible);
  useEffect(() => {
    if (!visible) {
      setPickerOpen(false);
      setPreviewOpen(false);
    }
  }, [visible]);
  const { componentDisabled } = ConfigProvider.useConfig();
  const isDisabled = disabled ?? componentDisabled;
  const previewUrl = value?.trim() || "";

  useEffect(() => {
    setPreviewOpen(false);
    setPreviewError(false);
  }, [previewUrl, type]);

  const previewLabel = mediaTypes[type].label;

  const mediaPreview = () => {
    if (type === "lottie") return <LottiePreview key={previewUrl} url={previewUrl} />;
    if (previewError)
      return (
        <div className="admin-media-preview-error" role="alert">
          {previewLabel}加载失败，请确认链接可访问且 CDN 允许当前后台域名引用。
        </div>
      );
    if (type === "video")
      return (
        <video
          key={previewUrl}
          controls
          preload="metadata"
          src={previewUrl}
          onError={() => setPreviewError(true)}
        >
          当前浏览器不支持视频预览。
        </video>
      );
    if (type === "audio")
      return (
        <audio
          key={previewUrl}
          controls
          preload="metadata"
          src={previewUrl}
          onError={() => setPreviewError(true)}
        >
          当前浏览器不支持音频预览。
        </audio>
      );
    return (
      <img
        key={previewUrl}
        src={previewUrl}
        alt="当前媒体配置预览"
        onError={() => setPreviewError(true)}
      />
    );
  };

  return (
    <div style={style} className={`admin-media-input ${className ?? ""}`}>
      <div className="admin-media-input-row">
        <Input
          id={id}
          value={value}
          onChange={(e) => onChange?.(e.target.value)}
          placeholder={placeholder || "输入" + previewLabel + "链接"}
          disabled={isDisabled}
          allowClear
        />
        {previewUrl && (
          <Button
            icon={previewOpen ? <UpOutlined /> : <EyeOutlined />}
            htmlType="button"
            disabled={false}
            aria-expanded={previewOpen}
            aria-controls={previewId}
            onClick={() => {
              setPreviewError(false);
              setPreviewOpen((open) => !open);
            }}
          >
            {previewOpen ? "收起预览" : "展开预览"}
          </Button>
        )}
        <Button
          icon={<FolderOpenOutlined />}
          disabled={isDisabled}
          onClick={() => setPickerOpen(true)}
        >
          从资源库选
        </Button>
        {visible && (
          <AlistUpload
            key={type}
            type={type}
            fieldValue={value ?? ""}
            disabled={isDisabled}
            onUploaded={({ url }) => onChange?.(url)}
          />
        )}
      </div>

      {visible && previewOpen && previewUrl && (
        <div
          id={previewId}
          className={`admin-media-preview admin-media-preview-${type}`}
          aria-label={`${previewLabel}预览`}
        >
          {mediaPreview()}
        </div>
      )}

      {visible && pickerOpen && !isDisabled && (
        <Modal
          open
          title={"选用" + previewLabel}
          width={720}
          footer={null}
          onCancel={() => setPickerOpen(false)}
        >
          <AlistLibrary
            type={type}
            onSelect={(url) => {
              onChange?.(url);
              setPickerOpen(false);
            }}
          />
        </Modal>
      )}
    </div>
  );
};
