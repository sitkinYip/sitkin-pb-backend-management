import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Button,
  Descriptions,
  Form,
  Input,
  QRCode,
  Radio,
  Space,
  Spin,
} from "antd";
import { EyeInvisibleOutlined, EyeOutlined } from "@ant-design/icons";
import type { AdminAssignmentSummary, GamePlayer } from "./contracts";
import {
  buildNfcEntryUrl,
  resolveNfcInviteOrigin,
  utf8ByteLength,
  validateNfcPassword,
} from "./nfc-entry";
import { statusLabels, useAdminData } from "./shared";
import { EditorDrawer, Field } from "./ui";

function unavailableReason(task: AdminAssignmentSummary) {
  if (task.sessionStatus === "archived") return "所属场次已下线";
  if (task.sessionStatus !== "published") return "所属场次未发布";
  if (task.status === "cancelled") return "任务已撤回";
  if (task.status === "completed") return "";
  if (task.status !== "active" && task.status !== "assigned")
    return "任务状态未知";
  if (task.endsAt && Date.parse(task.endsAt) <= Date.now()) return "任务已过期";
  return "";
}

function NfcResult({ link }: { link: string }) {
  const [copyStatus, setCopyStatus] = useState("");
  const result = useRef<HTMLElement>(null);
  useEffect(() => {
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
    <section
      className="admin-nfc-result"
      aria-label="制卡内容已生成"
      tabIndex={-1}
      ref={result}
    >
      <label htmlFor="nfc-entry-link">邀请链接</label>
      <Input.TextArea
        id="nfc-entry-link"
        readOnly
        value={link}
        rows={3}
        spellCheck={false}
      />
      <div>
        <Button onClick={copy}>复制链接</Button>
        <span role="status">{copyStatus}</span>
      </div>
      <span>
        链接占 {utf8ByteLength(link)} 个 UTF-8 字节。实际 NDEF
        容量以写卡工具读回结果为准。
      </span>
      <QRCode
        value={link}
        size={224}
        color="#000000"
        bgColor="#ffffff"
        aria-label="邀请链接二维码"
      />
    </section>
  );
}

type Fields = { assignmentId: string; initialPassword: string };

export function NfcEntryDrawer({
  player,
  onClose,
}: {
  player: GamePlayer;
  onClose: () => void;
}) {
  const [form] = Form.useForm<Fields>();
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const query = useAdminData<{ items: AdminAssignmentSummary[] }>(
    "/admin/assignments",
  );
  const tasks = (query.data?.items ?? []).filter(
    (task) => task.player === player.id,
  );
  const ready =
    !query.loading &&
    !query.error &&
    tasks.some((task) => !unavailableReason(task));

  function clearResult() {
    setLink("");
    setError("");
  }
  function refresh() {
    clearResult();
    form.resetFields(["assignmentId"]);
    void query.refresh();
  }
  function generate({ assignmentId, initialPassword }: Fields) {
    clearResult();
    const task = tasks.find((item) => item.id === assignmentId);
    if (!ready || !task || unavailableReason(task)) {
      setError("该任务当前不可用于制卡，请刷新并重新选择。");
      return;
    }
    try {
      const origin = resolveNfcInviteOrigin(
        import.meta.env.VITE_NFC_INVITE_ORIGIN,
      );
      setLink(
        buildNfcEntryUrl(
          { account: player.account, assignmentId, initialPassword },
          origin,
        ),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "邀请内容生成失败。");
    }
  }

  return (
    <EditorDrawer
      open
      className="admin-nfc-entry"
      title="生成 NFC 内容"
      width="min(560px, 100%)"
      onClose={onClose}
      extra={
        <Space wrap>
          <Button onClick={onClose}>关闭</Button>
          <Button
            type="primary"
            disabled={!ready}
            onClick={() => form.submit()}
          >
            生成链接
          </Button>
        </Space>
      }
    >
      <Descriptions
        column={1}
        size="small"
        items={[
          { key: "account", label: "登录账号", children: player.account },
          { key: "name", label: "昵称", children: player.displayName },
        ]}
      />
      <Form
        className="admin-extra-form"
        name="nfc-entry"
        layout="vertical"
        form={form}
        component="div"
        preserve={false}
        clearOnDestroy
        scrollToFirstError={{ focus: true }}
        onValuesChange={clearResult}
        onFinish={generate}
      >
        <div className="admin-section-heading">
          <strong id="nfc-target-label">目标派发任务</strong>
          <Button onClick={refresh} disabled={query.loading}>
            {query.error ? "重试加载任务" : "刷新任务"}
          </Button>
        </div>
        {query.loading ? (
          <Space role="status">
            <Spin size="small" />
            正在加载派发记录…
          </Space>
        ) : query.error ? (
          <Alert type="error" showIcon message="派发记录加载失败，请重试。" />
        ) : !tasks.length ? (
          <Alert
            type="info"
            showIcon
            message="此玩家还没有派发记录。请在「场次下发」中准备目标后刷新任务。"
          />
        ) : (
          <div role="radiogroup" aria-labelledby="nfc-target-label">
            <Field
              name="assignmentId"
              rules={[{ required: true, message: "请选择一个可用任务。" }]}
            >
              <Radio.Group className="admin-nfc-tasks" name="nfc-target">
                {tasks.map((task) => {
                  const reason = unavailableReason(task);
                  return (
                    <Radio key={task.id} value={task.id} disabled={!!reason}>
                      {task.title} · {statusLabels[task.status] ?? "未知状态"}
                      {reason && `（${reason}，不可制卡）`}
                      <small>任务 ID：{task.id}</small>
                    </Radio>
                  );
                })}
              </Radio.Group>
            </Field>
          </div>
        )}
        <Field
          name="initialPassword"
          label="临时密码"
          extra="请输入已在后台设置成功的临时密码。此工具只生成内容，密码是否正确由玩家登录时确认。"
          validateTrigger="onBlur"
          rules={[
            { validator: async (_, value) => validateNfcPassword(value) },
          ]}
        >
          <Input.Password
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            onPaste={(event) => {
              // Single-line inputs silently strip pasted line breaks before onChange.
              if (/[\r\n]/.test(event.clipboardData.getData("text"))) {
                event.preventDefault();
                clearResult();
                form.setFields([
                  {
                    name: "initialPassword",
                    value: "",
                    errors: ["临时密码不能包含换行符。"],
                  },
                ]);
              }
            }}
            iconRender={(visible) => (
              <Button
                type="text"
                size="small"
                aria-label={visible ? "隐藏临时密码" : "显示临时密码"}
                icon={visible ? <EyeOutlined /> : <EyeInvisibleOutlined />}
              />
            )}
          />
        </Field>
      </Form>
      {error && <Alert type="error" showIcon message={error} />}
      {link && <NfcResult link={link} />}
    </EditorDrawer>
  );
}
