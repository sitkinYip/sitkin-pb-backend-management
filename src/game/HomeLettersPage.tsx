import { useRef, useState } from "react";
import { Alert, App, Button, Empty, Form, Input, Modal, Space, Spin, Tag, Typography } from "antd";
import { PlusOutlined, ReloadOutlined } from "@ant-design/icons";
import { GameRequestError } from "./api";
import { HomeLetterFields } from "./components/HomeLetterFields";
import { LivePreview } from "./preview/LivePreview";
import type { AdminHomeLetter, AdminHomeLetterPushResult } from "./contracts";
import {
  homeLetterAudienceLabels, homeLetterFrequencyLabels, homeLetterStatusLabels, homeLetterTemplateLabels,
} from "./display-labels";
import { homeLetterDefaults, toHomeLetterInput, type HomeLetterFormValues, type HomeLetterList } from "./home-letter-form";
import { useAdminCommand, useAdminData } from "./shared";
import { AdminTable, EditorDrawer, Field, PageCard, displayTime } from "./ui";

const path = "/admin/home-letters";
const letterPath = (id: string) => path + "/" + encodeURIComponent(id);

function pushDisabled(entry: AdminHomeLetter) {
  if (entry.status !== "published") return "请先发布首页信";
  if (entry.audienceType !== "selected") return "仅可推送给指定玩家";
  if (Date.parse(entry.startsAt) > Date.now()) return "尚未到开始时间";
  if (Date.parse(entry.endsAt) <= Date.now()) return "展示已结束";
  return "";
}

export function HomeLettersPage({ readOnly }: { readOnly: boolean }) {
  const query = useAdminData<HomeLetterList>(path);
  const supportsDelivery = query.data?.supportsDelivery === true;
  const { run, busy } = useAdminCommand(query.refresh);
  const { modal, message } = App.useApp();
  const [pushing, setPushing] = useState<AdminHomeLetter>();
  const [pushForm] = Form.useForm<{ title: string; body: string }>();
  const [form] = Form.useForm<HomeLetterFormValues>();
  const [removeForm] = Form.useForm<{ reason: string }>();
  const [editor, setEditor] = useState<{ row?: AdminHomeLetter }>();
  const [open, setOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [saveError, setSaveError] = useState<Error>();
  const [removeError, setRemoveError] = useState<Error>();
  const editorTrigger = useRef<HTMLElement>(null);
  const refreshButton = useRef<HTMLButtonElement>(null);

  const row = editor?.row;
  const latest = query.data?.items.find(({ id }) => id === row?.id);
  const stale = Boolean(row && query.data && row.version !== latest?.version);
  const unavailable = query.error instanceof GameRequestError &&
    (query.error.status === 404 || query.error.code === "BACKEND_NOT_READY");
  const canWrite = !readOnly && Boolean(query.data) && !query.loading && !query.error;
  const hasConflict = !readOnly && (stale ||
    (saveError instanceof GameRequestError && saveError.code === "VERSION_CONFLICT"));

  function openEditor(trigger: HTMLElement, row?: AdminHomeLetter) {
    editorTrigger.current = trigger;
    setEditor({ row });
    setDirty(false);
    setSaveError(undefined);
    setOpen(true);
  }

  function closeEditor() {
    if (busy) return;
    if (dirty) {
      modal.confirm({
        title: "放弃尚未保存的修改？",
        okText: "放弃修改",
        cancelText: "继续编辑",
        onOk: () => setOpen(false),
      });
    } else setOpen(false);
  }

  function loadLatest(next: AdminHomeLetter) {
    const apply = () => {
      form.resetFields();
      form.setFieldsValue(toHomeLetterInput(next));
      setEditor({ row: next });
      setDirty(false);
      setSaveError(undefined);
    };
    if (!dirty) apply();
    else modal.confirm({
      title: "用最新版本替换当前草稿？",
      content: "抽屉中尚未保存的修改会被放弃。",
      okText: "载入最新版本",
      cancelText: "保留草稿",
      onOk: apply,
    });
  }

  async function save(values: HomeLetterFormValues) {
    if (!canWrite || busy || hasConflict) return;
    setSaveError(undefined);
    const result = await run<{ id: string; version: string }>(
      row ? letterPath(row.id) : path,
      { ...toHomeLetterInput(values, supportsDelivery), ...(row ? { expectedVersion: row.version } : {}) },
      row ? "PATCH" : "POST",
      (message, error) => setSaveError(error instanceof Error ? error : new Error(message)),
    );
    if (result) {
      setDirty(false);
      setOpen(false);
    }
  }

  async function remove({ reason }: { reason: string }) {
    if (!row || !canWrite || busy) return;
    setRemoveError(undefined);
    const result = await run<{ status: "deleted" | "archived" }>(
      letterPath(row.id), { expectedVersion: row.version, reason: reason.trim() }, "DELETE",
      (message, error) => setRemoveError(error instanceof Error ? error : new Error(message)),
    );
    if (result) {
      setRemoving(false);
      setOpen(false);
    }
  }

  const readNotice = query.error && (
    <Alert
      type={unavailable ? "warning" : "error"}
      showIcon
      message={unavailable ? "后端尚未启用首页信，迁移和接口就绪后可重试。" : query.error.message}
      action={<Button size="small" onClick={() => void query.refresh()}>重试</Button>}
    />
  );

  return (
    <PageCard
      title="首页信"
      className="admin-home-letters"
      extra={!readOnly && (
        <Button
          type="primary"
          icon={<PlusOutlined />}
          aria-haspopup="dialog"
          disabled={!canWrite || busy}
          onClick={(event) => openEditor(event.currentTarget)}
        >
          新建首页信
        </Button>
      )}
    >
      <div className="admin-home-letter-list">
        <div className="admin-list-toolbar">
          <Button
            ref={refreshButton}
            icon={<ReloadOutlined />}
            disabled={busy}
            loading={query.loading}
            onClick={() => void query.refresh()}
          >
            刷新
          </Button>
          {readOnly && <Tag>审计员只读</Tag>}
        </div>
        {readNotice}
        {query.loading && (
          <Typography.Text type="secondary" role="status">
            <Spin size="small" /> {query.data ? "正在刷新首页信…" : "正在读取首页信…"}
          </Typography.Text>
        )}
        {query.data && (
          <AdminTable<AdminHomeLetter>
            rowKey="id"
            dataSource={query.data.items}
            locale={{
              emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={readOnly ? "暂无首页信可供查看" : "暂无首页信，可使用上方按钮新建草稿"} />,
            }}
            columns={[
              { title: "标题", width: 200, render: (_, entry) => (
                <>
                  <Typography.Text className="admin-home-letter-title" title={entry.title} strong>
                    {entry.title}
                  </Typography.Text>
                  <Typography.Text type="secondary">{homeLetterTemplateLabels[entry.template]}</Typography.Text>
                  <Space wrap size={2}>
                    {entry.deliveryScope === "global" && <Tag>全局</Tag>}
                    {entry.triggerMode === "direct" && <Tag>仅定向</Tag>}
                    {entry.bgmUrl && <Tag>含音效</Tag>}
                  </Space>
                </>
              ) },
              { title: "状态", width: 100, render: (_, entry) => (
                <Tag color={entry.status === "published" ? "success" : undefined}>{homeLetterStatusLabels[entry.status]}</Tag>
              ) },
              { title: "投放", width: 150, render: (_, entry) => (
                <>
                  {homeLetterAudienceLabels[entry.audienceType]}
                  {entry.audienceType === "selected" && "（" + entry.recipientIds.length + " 人）"}
                  <br />
                  <Typography.Text type="secondary">
                    {entry.frequencyType === "max_count"
                      ? "最多 " + entry.maxCount + " 次"
                      : homeLetterFrequencyLabels[entry.frequencyType]}
                  </Typography.Text>
                </>
              ) },
              { title: "优先级", width: 90, dataIndex: "priority" },
              { title: "触达人数", width: 100, dataIndex: "reachedPlayers" },
              { title: "总展示次数", width: 115, dataIndex: "totalViews" },
              { title: "更新时间", width: 155, dataIndex: "updated", render: displayTime },
              { title: "操作", width: 180, render: (_, entry) => (
                <>
                <Button
                  type="link"
                  aria-haspopup="dialog"
                  onClick={(event) => openEditor(event.currentTarget, entry)}
                >
                  {readOnly ? "查看" : "编辑"}
                </Button>
                {supportsDelivery && !readOnly && <span title={pushDisabled(entry)}>
                  <Button type="link" disabled={!canWrite || busy || !!pushDisabled(entry)}
                    onClick={() => setPushing(entry)}>推送提醒</Button>
                </span>}
                </>
              ) },
            ]}
          />
        )}
      </div>
      <EditorDrawer
        className="admin-home-letter-editor"
        title={row ? readOnly ? "查看首页信" : "编辑首页信" : "新建首页信"}
        width={1280}
        open={open}
        destroyOnHidden
        closable={!busy}
        keyboard={!busy}
        maskClosable={!busy}
        onClose={closeEditor}
        afterOpenChange={(visible) => {
          if (visible) {
            if (!row && !readOnly) form.scrollToField("title", { focus: true });
            return;
          }
          setEditor(undefined);
          const trigger = editorTrigger.current;
          (trigger?.isConnected ? trigger : refreshButton.current)?.focus({ preventScroll: true });
          editorTrigger.current = null;
        }}
        extra={
          <div className="admin-home-letter-footer">
            {!readOnly && row && (
              <Button danger disabled={!canWrite || busy || stale || dirty} onClick={() => {
                setRemoveError(undefined);
                setRemoving(true);
              }}>移除</Button>
            )}
            <Space wrap>
              <Button disabled={busy} onClick={closeEditor}>关闭</Button>
              {!readOnly && (
                <Button
                  type="primary"
                  loading={busy && !removing}
                  disabled={!canWrite || hasConflict || removing}
                  onClick={() => form.submit()}
                >
                  保存
                </Button>
              )}
            </Space>
          </div>
        }
      >
        {editor && (
          <div className="admin-home-letter-editor-content">
            {readOnly && <Alert type="info" showIcon message="审计员可查看配置和回执统计。" />}
            {row?.status === "archived" && (
              <Alert type="info" showIcon message="归档期间停止投放，重新发布时继续使用既有回执计数。" />
            )}
            {readNotice}
            {hasConflict ? (
              <Alert
                type="error"
                showIcon
                message={latest ? "首页信已有更新" : "首页信已被移除"}
                description="当前草稿仍保留在抽屉中。可刷新列表核对最新版本。"
                action={
                  <Space wrap>
                    <Button size="small" loading={query.loading} onClick={() => void query.refresh()}>
                      刷新最新数据
                    </Button>
                    {stale && latest && (
                      <Button size="small" onClick={() => loadLatest(latest)}>载入最新版本</Button>
                    )}
                  </Space>
                }
              />
            ) : saveError && <Alert type="error" showIcon message={saveError.message} />}
            {busy && <span role="status">正在提交首页信变更…</span>}
            <LivePreview form={form} kind="home_letter" active={open}>
              <Form
                name="home-letter-editor"
                className={readOnly ? "admin-home-letter-audit-form" : undefined}
                form={form}
                layout="vertical"
                disabled={readOnly || busy || !canWrite}
                initialValues={row ? toHomeLetterInput(row) : homeLetterDefaults}
                clearOnDestroy
                scrollToFirstError={{ focus: true }}
                onValuesChange={(changed: Partial<HomeLetterFormValues>) => {
                  if (changed.template && !row && !form.isFieldTouched("heroMuted")) {
                    form.setFields([{ name: "heroMuted", value: changed.template === "immersive", touched: false }]);
                  }
                  if (changed.bgmUrl && !row?.bgmUrl && !form.isFieldTouched("bgmLoop")) {
                    form.setFields([{ name: "bgmLoop", value: true, touched: false }]);
                  }
                  setDirty(true);
                }}
                onFinish={save}
              >
                <HomeLetterFields supportsDelivery={supportsDelivery} open={open} readOnly={readOnly} disabled={!canWrite || busy}
                  wasPublished={row?.status === "published"} />
              </Form>
            </LivePreview>
          </div>
        )}
      </EditorDrawer>
      {supportsDelivery && pushing && (
        <Modal title="确认推送首页信提醒？" open okText="确认推送" cancelText="取消"
          confirmLoading={busy} onOk={() => pushForm.submit()} onCancel={() => { if (!busy) setPushing(undefined); }}
          okButtonProps={{ disabled: !canWrite || !!pushDisabled(pushing) }} maskClosable={false}>
          <Typography.Paragraph>仅投递至已订阅且允许通知的指定玩家。锁屏可见，请勿填写私密内容。</Typography.Paragraph>
          <Form form={pushForm} layout="vertical" clearOnDestroy disabled={busy}
            initialValues={{ title: Array.from(pushing.title).slice(0, 60).join(""),
              body: pushing.subtitle || "收到一封新的星海来信，打开应用查看。" }}
            onFinish={async (values) => {
              if (!canWrite || busy || pushDisabled(pushing)) return;
              const result = await run<AdminHomeLetterPushResult>(letterPath(pushing.id) + "/push", values);
              if (result) {
                message.info("已加入推送队列的设备数为 " + result.enqueued);
                setPushing(undefined);
              }
            }}>
            <Field name="title" label="通知标题" rules={[{ required: true, whitespace: true }]}><Input maxLength={60} /></Field>
            <Field name="body" label="通知副文" rules={[{ required: true, whitespace: true }]}><Input.TextArea maxLength={160} /></Field>
          </Form>
        </Modal>
      )}
      {removing && (
        <Modal
          title="移除首页信"
          open
          okText="确认移除"
          cancelText="取消"
          okButtonProps={{ danger: true, disabled: stale || !canWrite }}
          confirmLoading={busy}
          closable={!busy}
          maskClosable={false}
          keyboard={!busy}
          onCancel={() => { if (!busy) setRemoving(false); }}
          onOk={() => removeForm.submit()}
        >
          <Typography.Paragraph strong>{row?.title}</Typography.Paragraph>
          <Typography.Paragraph>
            有展示记录时归档并保留统计。无展示记录时永久删除。两种操作都会停止投放。
          </Typography.Paragraph>
          {removeError && (
            <Alert type="error" showIcon message={removeError.message}
              action={removeError instanceof GameRequestError && removeError.code === "VERSION_CONFLICT" && (
                <Button size="small" onClick={() => {
                  setSaveError(removeError);
                  setRemoving(false);
                  void query.refresh();
                }}>刷新最新数据</Button>
              )}
            />
          )}
          <Form name="home-letter-remove" form={removeForm} layout="vertical" clearOnDestroy
            disabled={busy} onFinish={remove}>
            <Field name="reason" label="移除原因"
              rules={[{ required: true, whitespace: true, message: "请填写移除原因" }]}>
              <Input.TextArea maxLength={1000} rows={2} />
            </Field>
          </Form>
        </Modal>
      )}
    </PageCard>
  );
}
