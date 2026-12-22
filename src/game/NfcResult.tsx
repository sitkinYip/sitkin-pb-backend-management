import { useEffect, useRef, useState } from "react";
import { Alert, Button, Input, QRCode, Space } from "antd";
import { inviteStyles } from "./NfcInvitationList";
import {
  CUSTOM_INVITE_PATH,
  CUSTOM_INVITE_TEXT_FIELDS,
  CUSTOM_INVITE_THEMES,
  utf8ByteLength,
  type CustomInviteTheme,
} from "./nfc-entry";

export function NfcResult({ link, shortTheme }: { link: string; shortTheme?: CustomInviteTheme }) {
  const [copyStatus, setCopyStatus] = useState("");
  const result = useRef<HTMLElement>(null);
  const { pathname, searchParams: params } = new URL(link);
  const theme = CUSTOM_INVITE_THEMES.find((id) => id === params.get("theme"));
  const isCustom = pathname === CUSTOM_INVITE_PATH;
  const isShort = isCustom && params.has("id");
  const hasPassword = params.has("initialPassword");
  const bytes = utf8ByteLength(link);
  // Above 331 bytes a level-M QR has at least 73 modules. Give dense codes
  // the drawer width and whole-pixel SVG sizing independently of card capacity.
  const denseQr = bytes > 331;
  const longLink = bytes > 480;
  const included = [
    (isShort || params.has("code")) && "邀请短码",
    isCustom && params.has("theme") && "视觉风格",
    ...CUSTOM_INVITE_TEXT_FIELDS.filter(({ name }) => params.has(name)).map(({ label }) => label),
    params.has("account") && "玩家账号",
    hasPassword && "临时密码",
    params.has("assignmentId") && "目标场次",
    params.has("letterId") && "首页信",
  ].filter(Boolean);
  useEffect(() => {
    const svg = result.current?.querySelector<SVGSVGElement>(".ant-qrcode > svg");
    const modules = svg?.viewBox?.baseVal?.width;
    if (svg && modules) {
      // Give each QR module a whole number of device pixels, even in a narrow drawer.
      const step = modules / (window.devicePixelRatio || 1);
      svg.style.width = `max(min(100%, ${step}px), round(down, 100%, ${step}px))`;
    }
    result.current?.focus();
  }, [link]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopyStatus("链接已复制。");
    } catch {
      setCopyStatus("浏览器未允许复制，请选中链接后手动复制。");
    }
  }
  return (
    <section className="admin-nfc-result" aria-label="制卡内容已生成" tabIndex={-1} ref={result}>
      <div>
        链接类型：
        {isShort
          ? `短链邀请函${shortTheme ? ` · ${inviteStyles[shortTheme].label}` : ""}`
          : theme
            ? `定制邀请函 · ${inviteStyles[theme].label}`
            : params.has("code")
              ? "云端短链 · 直达应用"
              : "直达应用"}
      </div>
      <strong>
        包含：{included.length ? included.join("、") : "仅打开应用"}
        {included.length > 0 && !hasPassword && "（不含密码）"}
      </strong>
      <label htmlFor="nfc-entry-link">邀请链接</label>
      <Input.TextArea id="nfc-entry-link" readOnly value={link} rows={3} spellCheck={false} />
      <Space wrap>
        <Button onClick={copy}>复制链接</Button>
        {isCustom && !hasPassword && (
          <Button href={link} target="_blank" rel="noreferrer">
            新标签打开预览
          </Button>
        )}
        <span role="status">{copyStatus}</span>
      </Space>
      <span>链接占 {bytes} 个 UTF-8 字节。实际 NDEF 容量以写卡工具读回结果为准。</span>
      {longLink && (
        <Alert
          type="info"
          showIcon
          message="链接较长，适合用二维码或微信分享。如需写卡，请核对 NTAG216 等大容量卡的可用空间。"
        />
      )}
      <QRCode
        value={link}
        type={denseQr ? "svg" : "canvas"}
        size={denseQr ? 512 : 224}
        style={denseQr ? { width: "100%", height: "auto" } : undefined}
        color="#000000"
        bgColor="#ffffff"
        aria-label="邀请链接二维码"
      />
    </section>
  );
}
