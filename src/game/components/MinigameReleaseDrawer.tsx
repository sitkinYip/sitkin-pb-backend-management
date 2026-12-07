import { useEffect, useRef, useState, type ReactNode } from "react";
import { Alert, App, Button, Form, Input, Space, Switch } from "antd";
import type { AdminMinigameEntry, AdminMinigameReleaseRegisterInput } from "../contracts";
import { fetchMinigameManifest, minigameEntryError, parseMinigameEntryUrl, type MinigameManifest } from "../minigame-form";
import { EditorDrawer, Field } from "../ui";
import { MinigameManifestSummary } from "./MinigameManifestSummary";

export type MinigameRegistration = Omit<AdminMinigameReleaseRegisterInput, "requestId">;
type RegisterForm = Pick<MinigameRegistration, "entryUrl" | "name" | "description" | "releaseNotes" | "setAsLatest">;

export function MinigameReleaseDrawer({ open, context, games, busy, canWrite, notice, onClose, afterClose, onRegister }: {
  open: boolean;
  context?: AdminMinigameEntry;
  games: AdminMinigameEntry[];
  busy: boolean;
  canWrite: boolean;
  notice: ReactNode;
  onClose: () => void;
  afterClose: () => void;
  onRegister: (values: MinigameRegistration) => Promise<boolean>;
}) {
  const { modal } = App.useApp();
  const [form] = Form.useForm<RegisterForm>();
  const entryUrl = Form.useWatch("entryUrl", form) ?? "";
  const entry = parseMinigameEntryUrl(entryUrl);
  const existingGame = games.find(({ slug }) => slug === entry?.slug);
  const [dirty, setDirty] = useState(false);
  const [reading, setReading] = useState(false);
  const [checked, setChecked] = useState<{ entryUrl: string; manifest: MinigameManifest }>();
  const [readError, setReadError] = useState("");
  const request = useRef<AbortController | null>(null);
  const draftSlug = useRef(context?.slug);
  const manifest = checked?.entryUrl === entryUrl ? checked.manifest : undefined;

  useEffect(() => () => request.current?.abort(), []);

  function discard() {
    request.current?.abort();
    onClose();
  }

  function close() {
    if (busy) return;
    if (!dirty) {
      discard();
      return;
    }
    modal.confirm({
      title: "放弃未保存的版本登记？",
      content: "已填写的入口与版本说明将丢失。",
      okText: "放弃修改",
      cancelText: "继续编辑",
      okButtonProps: { danger: true },
      onOk: discard,
    });
  }

  async function readManifest() {
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    setReading(true);
    setChecked(undefined);
    setReadError("");
    try {
      const next = await fetchMinigameManifest(entryUrl, controller.signal);
      if (!controller.signal.aborted) setChecked({ entryUrl, manifest: next });
    } catch (error) {
      if (!controller.signal.aborted) setReadError(error instanceof Error ? error.message : "读取发布清单失败，请重试。");
    } finally {
      if (!controller.signal.aborted) setReading(false);
    }
  }

  return (
    <EditorDrawer
      className="admin-minigame-library-drawer"
      title="登记新版本"
      open={open}
      width={680}
      keyboard={!busy}
      maskClosable={!busy}
      onClose={close}
      afterOpenChange={(shown) => shown ? form.scrollToField("entryUrl", { focus: true }) : afterClose()}
      extra={(
        <Space wrap>
          <Button disabled={busy} onClick={close}>取消</Button>
          <Button type="primary" loading={busy} disabled={!canWrite || reading} onClick={() => form.submit()}>
            登记版本
          </Button>
        </Space>
      )}
    >
      {notice}
      {context && !entry && (
        <Alert type="info" showIcon message={<>登记到「{context.name}」 <code>{context.slug}</code></>} />
      )}
      <Form<RegisterForm>
        name="minigame-register"
        form={form}
        layout="vertical"
        disabled={busy}
        initialValues={{
          entryUrl: context ? `https://games.sitkin.top/minigames/${context.slug}/` : "",
          setAsLatest: true,
        }}
        scrollToFirstError={{ focus: true }}
        onValuesChange={(changed) => {
          setDirty(true);
          if ("entryUrl" in changed) {
            const slug = parseMinigameEntryUrl(changed.entryUrl ?? "")?.slug;
            if (slug && slug !== draftSlug.current) {
              form.resetFields(["name", "description"]);
              draftSlug.current = slug;
            }
            request.current?.abort();
            setReading(false);
            setChecked(undefined);
            setReadError("");
          }
        }}
        onFinish={async (values) => {
          if (!canWrite || busy || reading || !entry) return;
          const name = values.name?.trim();
          const releaseNotes = values.releaseNotes?.trim();
          const saved = await onRegister({
            entryUrl: values.entryUrl,
            ...(existingGame ? {} : { ...(name ? { name } : {}), description: values.description?.trim() ?? "" }),
            ...(releaseNotes ? { releaseNotes } : {}),
            ...(manifest ? { fileCount: manifest.fileCount, totalBytes: manifest.totalBytes, publishedAt: manifest.createdAt } : {}),
            setAsLatest: values.setAsLatest,
          });
          if (saved) onClose();
        }}
      >
        <Field
          name="entryUrl"
          label="小游戏入口 URL"
          extra="读取发布清单可带入文件数、体积和发布时间。"
          className="admin-minigame-library-entry-field"
          rules={[{
            required: true,
            validator: (_, value) => parseMinigameEntryUrl(value ?? "")
              ? Promise.resolve() : Promise.reject(new Error(minigameEntryError)),
          }]}
        >
          <Input autoComplete="off" />
        </Field>
        <div className="admin-minigame-entry-tools">
          <div className="admin-minigame-toolbar">
            <Button loading={reading} disabled={!entry || busy} onClick={() => void readManifest()}>
              读取发布清单
            </Button>
          </div>
          {manifest && (
            <Alert type="success" showIcon message="已读取发布清单" description={<MinigameManifestSummary manifest={manifest} />} />
          )}
          {readError && <Alert type="error" showIcon message={readError} />}
        </div>
        {existingGame ? (
          <Alert type="info" showIcon message={`将归入已有小游戏：《${existingGame.name}》，不会覆盖现有档案与默认配置。`} />
        ) : entry && (
          <>
            <Field name="name" label="小游戏显示名称" extra={<>留空使用 <code>{entry.slug}</code>。</>}>
              <Input maxLength={60} />
            </Field>
            <Field name="description" label="游戏简介">
              <Input.TextArea rows={2} maxLength={500} showCount />
            </Field>
          </>
        )}
        <Field name="releaseNotes" label="版本说明" extra="重新登记已有版本时，留空保留原来的版本说明。">
          <Input.TextArea rows={3} maxLength={500} showCount />
        </Field>
        <Field
          name="setAsLatest"
          label="设为该游戏当前推荐版本"
          valuePropName="checked"
          extra={existingGame?.latestVersionHash ? undefined : "档案没有推荐版本时，本次登记的启用版本会成为初始推荐版本。"}
        >
          <Switch />
        </Field>
      </Form>
    </EditorDrawer>
  );
}
