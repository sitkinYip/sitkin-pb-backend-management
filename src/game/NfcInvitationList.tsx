import { Alert, Button, Space, Spin, Tag, Typography } from "antd";
import type { AdminInvitationItem, InvitationTheme } from "./contracts";

export const inviteStyles = {
  aurora: { label: "星穹极光", description: "星图下的极光玻璃卡面" },
  letter: { label: "星笺信封", description: "带有星印的纸质信笺" },
  frost: { label: "晨雾冰晶", description: "雾面留白与冰晶边框" },
} satisfies Record<InvitationTheme, { label: string; description: string }>;

export function NfcInvitationList({
  items,
  loading,
  unavailable,
  failed,
  busy,
  selection,
  onRefresh,
  onOffline,
  onNew,
  onSelect,
  onEdit,
  onToggle,
}: {
  items: AdminInvitationItem[];
  loading: boolean;
  unavailable: boolean;
  failed: boolean;
  busy: boolean;
  selection?: string;
  onRefresh: () => void;
  onOffline: () => void;
  onNew: () => void;
  onSelect: (item: AdminInvitationItem) => void;
  onEdit: (item: AdminInvitationItem) => void;
  onToggle: (item: AdminInvitationItem) => void;
}) {
  if (unavailable)
    return (
      <Alert
        type="warning"
        showIcon
        message="当前后端尚未支持短链邀请函。"
        description={<Button onClick={onOffline}>切换到纯参数离线链接</Button>}
      />
    );

  return (
    <section className="admin-nfc-invitations" aria-labelledby="nfc-invitations-label">
      <div className="admin-section-heading">
        <strong id="nfc-invitations-label">已创建的短链邀请函</strong>
        <Space wrap>
          <Button disabled={loading || busy} onClick={onRefresh}>
            {failed ? "重试加载邀请函" : "刷新邀请函"}
          </Button>
          {selection && (
            <Button disabled={loading || busy || failed} onClick={onNew}>
              新建邀请函
            </Button>
          )}
        </Space>
      </div>
      {loading && (
        <Space role="status">
          <Spin size="small" />
          正在加载邀请函…
        </Space>
      )}
      {failed && (
        <Alert type="error" showIcon message="邀请函列表加载失败，请重试。" />
      )}
      {!loading && !failed && !items.length && (
        <Typography.Text type="secondary">
          此玩家还没有短链邀请函，可在下方新建。
        </Typography.Text>
      )}
      {!!items.length && (
        <ul className="admin-nfc-invitation-items">
          {items.map((item) => (
            <li key={item.id}>
              <div>
                <Typography.Text code>{item.code}</Typography.Text>{" "}
                <Tag color={item.status === "active" ? "success" : "default"}>
                  {item.status === "active" ? "已启用" : "已停用"}
                </Tag>
                {selection === item.id && <Tag>当前邀请函</Tag>}
              </div>
              <strong>{item.name || item.title || "默认标题"}</strong>
              {item.name && item.title && <span>{item.title}</span>}
              {!!item.issues?.length && <Typography.Text type="warning">{item.issues.join("、")}</Typography.Text>}
              <Typography.Text type="secondary">
                {inviteStyles[item.theme].label}
                {item.sessionTitle && ` · ${item.sessionTitle}`}
                {item.homeLetterTitle && ` · 首页信《${item.homeLetterTitle}》`}
              </Typography.Text>
              <Space wrap>
                <Button
                  disabled={loading || failed || busy || item.status !== "active"}
                  onClick={() => onSelect(item)}
                >
                  选用生成
                </Button>
                <Button
                  disabled={loading || failed || busy}
                  onClick={() => onEdit(item)}
                >
                  编辑
                </Button>
                <Button
                  disabled={loading || failed || busy}
                  onClick={() => onToggle(item)}
                >
                  {item.status === "active" ? "停用" : "启用"}
                </Button>
              </Space>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
