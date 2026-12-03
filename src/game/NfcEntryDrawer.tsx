import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Button,
  Checkbox,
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
  const params = new URL(link).searchParams;
  const included = [
    params.has("account") && "玩家账号",
    params.has("initialPassword") && "临时密码",
    params.has("assignmentId") && "目标场次",
  ].filter(Boolean);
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
      <strong>
        包含：{included.length ? included.join("、") : "仅打开应用"}
        {included.length > 0 && !params.has("initialPassword") && "（不含密码）"}
      </strong>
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

type Fields = {
  includeAccount: boolean;
  assignmentId: string;
  initialPassword: string;
};

export function NfcEntryDrawer({
  player,
  onClose,
}: {
  player: GamePlayer;
  onClose: () => void;
}) {
  const [form] = Form.useForm<Fields>();
  const includeAccount = Form.useWatch("includeAccount", form) ?? true;
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const query = useAdminData<{ items: AdminAssignmentSummary[] }>(
    "/admin/assignments",
  );
  const tasks =
    query.loading || query.error
      ? []
      : (query.data?.items ?? []).filter((task) => task.player === player.id);

  function clearResult() {
    setLink("");
    setError("");
  }
  function refresh() {
    clearResult();
    form.resetFields(["assignmentId"]);
    void query.refresh();
  }
  function generate({ includeAccount, assignmentId, initialPassword }: Fields) {
    clearResult();
    if (
      assignmentId &&
      !tasks.some((task) => task.id === assignmentId && !unavailableReason(task))
    ) {
      setError("该任务当前不可用于制卡，请刷新并重新选择。");
      return;
    }
    try {
      const origin = resolveNfcInviteOrigin(
        import.meta.env.VITE_NFC_INVITE_ORIGIN,
      );
      setLink(
        buildNfcEntryUrl(
          {
            account: includeAccount ? player.account : "",
            initialPassword,
            assignmentId,
          },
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
          <Button type="primary" onClick={() => form.submit()}>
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
        onValuesChange={(changed: Partial<Fields>) => {
          clearResult();
          if (changed.includeAccount === false)
            form.resetFields(["initialPassword"]);
        }}
        onFinish={generate}
      >
        <Field name="includeAccount" initialValue={true} valuePropName="checked">
          <Checkbox>写入玩家账号</Checkbox>
        </Field>
        <div className="admin-section-heading">
          <strong id="nfc-target-label">目标派发任务（可选）</strong>
          <Button onClick={refresh} disabled={query.loading}>
            {query.error ? "重试加载任务" : "刷新任务"}
          </Button>
        </div>
        <div role="radiogroup" aria-labelledby="nfc-target-label">
          <Field name="assignmentId" initialValue="">
            <Radio.Group className="admin-nfc-tasks" name="nfc-target">
              <Radio value="">不指定场次（仅打开应用 / 大厅）</Radio>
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
        {query.loading ? (
          <Space role="status">
            <Spin size="small" />
            正在加载派发记录…
          </Space>
        ) : query.error ? (
          <Alert
            type="error"
            showIcon
            message="派发记录加载失败。可继续生成不指定场次的卡片，或重试加载任务。"
          />
        ) : (
          !tasks.length && (
            <Alert
              type="info"
              showIcon
              message="此玩家还没有派发记录。可继续生成不指定场次的卡片。"
            />
          )
        )}
        <Field
          name="initialPassword"
          initialValue=""
          label="临时密码（可选）"
          extra={
            includeAccount
              ? "留空则由玩家自行输入密码；填写则作为预填临时密码写入卡片。请使用已为该玩家设置的密码。"
              : "不写入账号时不能单独携带临时密码。"
          }
          validateTrigger="onBlur"
          rules={[
            {
              validator: async (_, value) => {
                if (value !== "") validateNfcPassword(value);
              },
            },
          ]}
        >
          <Input.Password
            disabled={!includeAccount}
            visibilityToggle={includeAccount}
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
                    errors: ["临时密码不能包含换行符，本次粘贴已清空。"],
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
