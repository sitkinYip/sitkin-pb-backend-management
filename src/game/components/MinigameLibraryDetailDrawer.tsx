import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Alert, App, Button, Empty, Form, Input, Modal, Select, Space, Tabs, Tag, Typography } from "antd";
import { CopyOutlined } from "@ant-design/icons";
import type { AdminMinigameEntry, AdminMinigameRelease, AdminMinigameReleaseUpdateInput, AdminMinigameUpdateInput } from "../contracts";
import { libraryDefaultSettings, minigameStatusOptions, releasesByPublishTime } from "../minigame-library";
import { parseGameConfigText, parseMinigameEntryUrl } from "../minigame-form";
import { fieldRule, statusLabels } from "../shared";
import { displayTime, EditorDrawer, Field } from "../ui";
import { MinigameSettingsFields, type MinigameSettingsNames } from "./MinigameSettingsFields";

export type MinigameProfilePatch = Omit<AdminMinigameUpdateInput, "requestId">;
export type MinigameReleasePatch = Omit<AdminMinigameReleaseUpdateInput, "requestId">;
type ProfileForm = Pick<AdminMinigameEntry,
  "name" | "description" | "status" | "latestVersionHash" | "defaultJudgeMode" | "defaultMinScore" |
  "defaultBgmPolicy" | "defaultOrientation" | "defaultAllowReplay" | "defaultActionLabel"
> & { defaultMinDurationSec: number; defaultGameConfigText: string };

const settingsNames: MinigameSettingsNames = {
  judgeMode: "defaultJudgeMode",
  minScore: "defaultMinScore",
  minDurationSec: "defaultMinDurationSec",
  bgmPolicy: "defaultBgmPolicy",
  orientation: "defaultOrientation",
  allowReplay: "defaultAllowReplay",
  actionLabel: "defaultActionLabel",
  gameConfigText: "defaultGameConfigText",
};

function profileFields(game: AdminMinigameEntry): ProfileForm {
  const { name, description, status, latestVersionHash } = game;
  const defaults = libraryDefaultSettings(game);
  return {
    name, description, status, latestVersionHash,
    defaultJudgeMode: defaults.judgeMode,
    defaultMinScore: defaults.minScore,
    defaultMinDurationSec: defaults.minDurationSec,
    defaultBgmPolicy: defaults.bgmPolicy,
    defaultOrientation: defaults.orientation,
    defaultAllowReplay: defaults.allowReplay,
    defaultActionLabel: defaults.actionLabel,
    defaultGameConfigText: defaults.gameConfigText,
  };
}

function profilePatch(values: ProfileForm, game: AdminMinigameEntry): MinigameProfilePatch | null {
  const config = parseGameConfigText(values.defaultGameConfigText);
  if (!config.ok) return null;
  const fields = {
    name: values.name.trim(),
    description: values.description.trim(),
    status: values.status,
    latestVersionHash: values.latestVersionHash,
    defaultJudgeMode: values.defaultJudgeMode,
    defaultMinScore: values.defaultJudgeMode === "score" ? values.defaultMinScore : null,
    defaultMinDurationMs: Math.round(values.defaultMinDurationSec * 1000),
    defaultBgmPolicy: values.defaultBgmPolicy,
    defaultOrientation: values.defaultOrientation,
    defaultAllowReplay: values.defaultAllowReplay,
    defaultActionLabel: values.defaultActionLabel.trim(),
    defaultGameConfig: config.value,
  } satisfies MinigameProfilePatch;
  return Object.fromEntries((Object.keys(fields) as (keyof typeof fields)[]).filter((key) =>
    JSON.stringify(fields[key]) !== JSON.stringify(game[key]),
  ).map((key) => [key, fields[key]]));
}

type DetailDrawerProps = {
  game: AdminMinigameEntry;
  open: boolean;
  busy: boolean;
  canWrite: boolean;
  sandboxOpen: boolean;
  notice: ReactNode;
  onClose: () => void;
  afterClose: () => void;
  onEditNotes: () => void;
  onPreview: (release: AdminMinigameRelease, trigger: HTMLElement) => void;
  onSaveProfile: (values: MinigameProfilePatch) => Promise<AdminMinigameEntry | null>;
  onUpdateRelease: (release: AdminMinigameRelease, values: MinigameReleasePatch, success: string) => Promise<boolean>;
  onDeleteRelease: (release: AdminMinigameRelease) => Promise<boolean>;
};

export function MinigameLibraryDetailDrawer({ game, open, busy, canWrite, sandboxOpen, notice, onClose, afterClose,
  onEditNotes, onPreview, onSaveProfile, onUpdateRelease, onDeleteRelease }: DetailDrawerProps) {
  const { modal } = App.useApp();
  const [tab, setTab] = useState("releases");
  const [dirty, setDirty] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [notesRelease, setNotesRelease] = useState<AdminMinigameRelease>();
  const [notes, setNotes] = useState("");
  const ledger = useRef<HTMLDivElement>(null);
  const [form] = Form.useForm<ProfileForm>();
  const serverFields = useMemo(() => profileFields(game), [game]);
  const baseline = useRef(serverFields);
  const releases = useMemo(() => releasesByPublishTime(game), [game]);
  const activeReleases = releases.filter(({ status }) => status === "active");

  useEffect(() => {
    if (baseline.current === serverFields) return;
    // A refresh or a release command can update the recommendation while a profile draft is open.
    const previous = baseline.current;
    const current = form.getFieldsValue(true);
    const keys = Object.keys(serverFields) as (keyof ProfileForm)[];
    form.setFieldsValue(Object.fromEntries(keys
      .filter((key) => current[key] === previous[key])
      .map((key) => [key, serverFields[key]])));
    baseline.current = serverFields;
  }, [form, serverFields]);

  function close() {
    if (busy || sandboxOpen || notesRelease) return;
    if (!dirty) {
      onClose();
      return;
    }
    modal.confirm({
      title: "放弃未保存的档案与模板修改？",
      content: "关闭抽屉将丢弃当前的档案和默认配置草稿。",
      okText: "放弃修改",
      cancelText: "继续编辑",
      okButtonProps: { danger: true },
      onOk: onClose,
    });
  }

  function remove(release: AdminMinigameRelease) {
    if (!canWrite || busy || release.referenceCount !== 0) return;
    let deleted = false;
    modal.confirm({
      title: "删除版本台账？",
      content: <><code>{release.versionHash}</code> · 仅删除后台台账记录，不会删除 OSS 静态文件。</>,
      okText: "删除台账",
      cancelText: "取消",
      okButtonProps: { danger: true },
      onOk: async () => { deleted = await onDeleteRelease(release); },
      afterClose: () => { if (deleted) ledger.current?.focus({ preventScroll: true }); },
    });
  }

  const blocked = busy || !canWrite;
  return (
    <EditorDrawer
      title={<>版本与配置 · {game.name}</>}
      className="admin-minigame-library-drawer"
      open={open}
      width={900}
      keyboard={!busy && !sandboxOpen && !notesRelease}
      maskClosable={!busy && !sandboxOpen && !notesRelease}
      onClose={close}
      afterOpenChange={(shown) => { if (!shown) afterClose(); }}
      extra={(
        <Space wrap>
          <Button onClick={close} disabled={busy}>关闭</Button>
          {tab === "profile" && (
            <Button type="primary" loading={busy} disabled={!dirty || !canWrite} onClick={() => form.submit()}>
              保存档案与模板
            </Button>
          )}
        </Space>
      )}
    >
      {!notesRelease && notice}
      {game.status === "archived" && <Alert type="info" showIcon message="小游戏已归档，题库选择时会标注归档状态。档案和版本仍可在此维护。" />}
      <Tabs activeKey={tab} onChange={setTab} items={[
        {
          key: "releases",
          label: "版本台账",
          children: (
            <div ref={ledger} tabIndex={-1} aria-label="版本台账">
              {releases.length ? (
                <ol className="admin-minigame-library-releases">
                  {releases.map((release) => (
                    <MinigameReleaseRecord
                      key={release.id}
                      release={release}
                      recommended={release.status === "active" && release.versionHash === game.latestVersionHash}
                      blocked={blocked}
                      onPreview={onPreview}
                      onEditNotes={() => {
                        onEditNotes();
                        setNotesRelease(release);
                        setNotes(release.releaseNotes);
                      }}
                      onUpdate={(values, success) => onUpdateRelease(release, values, success)}
                      onDelete={() => remove(release)}
                    />
                  ))}
                </ol>
              ) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="该小游戏暂无版本，可从列表登记新版本。" />}
            </div>
          ),
        },
        {
          key: "profile",
          label: "档案与默认模板",
          forceRender: true,
          children: (
            <Form<ProfileForm>
              name="minigame-profile"
              form={form}
              layout="vertical"
              disabled={blocked}
              initialValues={serverFields}
              onValuesChange={() => { setDirty(true); setFeedback(""); }}
              onFinishFailed={({ errorFields }) => {
                const first = errorFields[0]?.name;
                setTab("profile");
                if (first) window.requestAnimationFrame(() => form.scrollToField(first, { focus: true }));
              }}
              onFinish={async (values) => {
                if (blocked || !dirty) return;
                const patch = profilePatch(values, game);
                if (!patch) return;
                if (Object.keys(patch).length === 0) {
                  form.setFieldsValue(serverFields);
                  setDirty(false);
                  setFeedback("档案与默认模板没有变更。");
                  return;
                }
                const saved = await onSaveProfile(patch);
                if (saved) {
                  form.setFieldsValue(profileFields(saved));
                  setDirty(false);
                  setFeedback("已保存档案与默认模板。");
                }
              }}
            >
              {feedback && <Alert type="success" showIcon message={<span role="status">{feedback}</span>} />}
              <Typography.Paragraph type="secondary">游戏标识 <code>{game.slug}</code></Typography.Paragraph>
              <Field name="name" label="小游戏显示名称" rules={[{ required: true, whitespace: true, message: "请填写小游戏显示名称。" }]}>
                <Input maxLength={60} />
              </Field>
              <Field name="description" label="游戏简介">
                <Input.TextArea rows={2} maxLength={500} showCount />
              </Field>
              <div className="admin-field-grid admin-minigame-fields">
                <Field name="status" label="档案状态" rules={fieldRule}>
                  <Select options={minigameStatusOptions} />
                </Field>
                <Field
                  name="latestVersionHash"
                  label="当前推荐版本"
                  rules={[{
                    validator: (_, hash) => !hash || activeReleases.some(({ versionHash }) => hash === versionHash)
                      ? Promise.resolve() : Promise.reject(new Error("请选择仍在启用的版本，或设为无推荐版本。")),
                  }]}
                >
                  <Select options={[
                    { value: "", label: "无推荐版本" },
                    ...activeReleases.map(({ versionHash }) => ({ value: versionHash, label: versionHash })),
                  ]} />
                </Field>
              </div>
              <div className="admin-minigame-library-template">
                <Typography.Title level={5}>默认选题模板</Typography.Title>
                <Typography.Paragraph type="secondary">在题库选用该游戏时可带入这些配置。已保存的题目继续使用各自的参数。</Typography.Paragraph>
                <MinigameSettingsFields form={form} names={settingsNames} onFormat={() => { setDirty(true); setFeedback(""); }} />
              </div>
            </Form>
          ),
        },
      ]} />
      <Modal
        title={<>编辑版本说明 <code>{notesRelease?.versionHash}</code></>}
        open={Boolean(notesRelease)}
        rootClassName="admin-minigame-library-notes-modal"
        confirmLoading={busy}
        keyboard={!busy}
        maskClosable={!busy}
        okText="保存说明"
        okButtonProps={{ disabled: !canWrite }}
        cancelButtonProps={{ disabled: busy }}
        onCancel={() => { if (!busy) setNotesRelease(undefined); }}
        onOk={async () => {
          if (notesRelease && !blocked && await onUpdateRelease(notesRelease, { releaseNotes: notes.trim() }, "版本说明已保存"))
            setNotesRelease(undefined);
        }}
      >
        {notice}
        <Form layout="vertical">
          <Field label="版本说明" htmlFor="minigame-release-notes">
            <Input.TextArea id="minigame-release-notes" rows={4} maxLength={500} showCount value={notes}
              disabled={busy} onChange={(event) => setNotes(event.target.value)} />
          </Field>
        </Form>
      </Modal>
    </EditorDrawer>
  );
}

function MinigameReleaseRecord({ release, recommended, blocked, onPreview, onEditNotes, onUpdate, onDelete }: {
  release: AdminMinigameRelease;
  recommended: boolean;
  blocked: boolean;
  onPreview: DetailDrawerProps["onPreview"];
  onEditNotes: () => void;
  onUpdate: (values: MinigameReleasePatch, success: string) => Promise<boolean>;
  onDelete: () => void;
}) {
  const [copyStatus, setCopyStatus] = useState<"success" | "error">();
  const heading = useRef<HTMLHeadingElement>(null);
  const active = release.status === "active";
  const referenceHint = `minigame-delete-hint-${release.id}`;
  async function copyEntry() {
    try {
      await navigator.clipboard.writeText(release.entryUrl);
      setCopyStatus("success");
    } catch {
      setCopyStatus("error");
    }
  }
  async function update(values: MinigameReleasePatch, success: string) {
    await onUpdate(values, success);
    heading.current?.focus({ preventScroll: true });
  }

  return (
    <li className="admin-minigame-library-release">
      <header>
        <div className="admin-minigame-toolbar">
          <h3 ref={heading} tabIndex={-1}><code>{release.versionHash}</code></h3>
          {recommended && <Tag color="blue">推荐</Tag>}
          <Tag color={active ? "green" : "default"}>{active ? "启用" : "已废弃"}</Tag>
        </div>
        <Typography.Text type="secondary">
          发布于 {displayTime(release.publishedAt)} · {release.fileCount.toLocaleString("zh-CN")} 个文件 · {release.totalBytes.toLocaleString("zh-CN")} 字节
        </Typography.Text>
      </header>
      <div className="admin-minigame-library-release-entry">
        <code>{release.entryUrl}</code>
        <div className="admin-minigame-toolbar">
          <Button icon={<CopyOutlined />} onClick={() => void copyEntry()}>复制入口链接</Button>
          {copyStatus === "success" && <Typography.Text type="success" role="status">入口链接已复制</Typography.Text>}
          {copyStatus === "error" && <Typography.Text type="danger" role="status">无法访问剪贴板，请选中上方链接复制。</Typography.Text>}
        </div>
      </div>
      <div>
        <Typography.Text strong>版本说明</Typography.Text>
        <div className="admin-minigame-library-release-notes">{release.releaseNotes || "暂无版本说明"}</div>
      </div>
      <div>
        <Typography.Text strong>引用题目</Typography.Text>
        {release.referenceCount === 0 ? <div>暂未被题目引用</div> : (
          <ul className="admin-minigame-library-references">
            {release.references.map((reference) => (
              <li key={reference.questionId}>
                <span>{reference.title} · 修订 {reference.revision}</span>
                <Tag color={reference.status === "published" ? "orange" : "default"}>{statusLabels[reference.status]}</Tag>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="admin-minigame-toolbar" aria-label="版本操作">
        <Button aria-haspopup="dialog" disabled={!parseMinigameEntryUrl(release.entryUrl)}
          onClick={(event) => onPreview(release, event.currentTarget)}>沙箱试玩</Button>
        <Button disabled={blocked || !active || recommended} onClick={() => void update({ setAsLatest: true }, "已设为推荐版本")}>
          设为推荐
        </Button>
        <Button aria-haspopup="dialog" disabled={blocked} onClick={onEditNotes}>编辑说明</Button>
        {!active && <Button disabled={blocked} onClick={() => void update({ status: "active" }, "版本已恢复启用")}>恢复启用</Button>}
      </div>
      <div className="admin-minigame-library-danger" aria-label="危险操作">
        <div className="admin-minigame-toolbar">
          {active && <Button danger disabled={blocked} onClick={() => void update({ status: "deprecated" }, "版本已废弃")}>废弃</Button>}
          <Button danger aria-haspopup="dialog" aria-describedby={release.referenceCount > 0 ? referenceHint : undefined}
            disabled={blocked || release.referenceCount !== 0} onClick={onDelete}>删除台账</Button>
        </div>
        {release.referenceCount > 0 && (
          <Typography.Text type="secondary" id={referenceHint}>仍有 {release.referenceCount} 道题目引用此版本，无法删除台账。</Typography.Text>
        )}
      </div>
    </li>
  );
}
