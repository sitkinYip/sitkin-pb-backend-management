import { useState } from "react";
import { Alert, App, Button, Form, Input, Select, Space, Tag } from "antd";
import { gameRequest, GameRequestError } from "../../game/api";
import { ErrorNotice, useAdminData } from "../../game/shared";
import { AdminTable, EditorDrawer, Field, PageCard } from "../../game/ui";
import { adminRoleNames, type AdminAccount, type AssignableRole } from "../../providers/admin-roles";
import { PasswordFields } from "./PasswordFields";

type Editor = { kind: "new" } | { kind: "role"; target: AdminAccount };
type AccountInput = { account: string; displayName: string; password: string; passwordConfirm: string; role: AssignableRole; reason: string };
type AccountList = { items: AdminAccount[]; totalItems: number; page: number; perPage: number };
const options = [
  { value: "auditor", label: "审计员 · 仅查看操作记录" },
  { value: "operator", label: "运营管理员 · 可操作游戏业务" },
];

export function AdminAccountsPage() {
  const { modal, message } = App.useApp();
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);
  const query = useAdminData<AccountList>(`/admin/accounts?page=${page}&perPage=${perPage}`);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [form] = Form.useForm<AccountInput>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [dirty, setDirty] = useState(false);
  const ready = !query.loading && !query.error && !!query.data;

  function open(next: Editor) {
    form.resetFields();
    form.setFieldsValue({ role: next.kind === "new" ? "auditor" : next.target.role as AssignableRole });
    setError(null);
    setDirty(false);
    setEditor(next);
  }
  function finish() {
    form.resetFields();
    setEditor(null);
    setDirty(false);
    setError(null);
  }
  function close() {
    if (busy) return;
    if (!dirty) return finish();
    modal.confirm({ title: "放弃本次修改？", okText: "放弃修改", cancelText: "继续编辑", onOk: finish });
  }
  async function submit(values: AccountInput) {
    if (!editor || !ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (editor.kind === "new") {
        await gameRequest("/admin/accounts", {
          account: values.account, displayName: values.displayName, password: values.password,
          passwordConfirm: values.passwordConfirm, role: values.role,
        });
      } else {
        await gameRequest(`/admin/accounts/${editor.target.id}/role`, {
          role: values.role, reason: values.reason, expectedRevision: editor.target.revision,
        }, "PATCH");
      }
      finish();
      message.success(editor.kind === "new" ? "后台账号已创建" : "后台权限已保存");
      if (editor.kind === "new" && page !== 1) setPage(1);
      else await query.refresh();
    } catch (e) { setError(e as Error); }
    finally { setBusy(false); }
  }
  const conflict = editor?.kind === "role" && error instanceof GameRequestError && error.status === 409;
  function reloadRole() {
    if (editor?.kind !== "role") return;
    void query.refresh((data) => {
      const current = data.items.find((item) => item.id === editor.target.id);
      if (current && current.role !== "superadmin") {
        setEditor({ kind: "role", target: current });
        setError(null);
      } else setError(new Error("此账号已移出本页，请关闭并刷新列表。"));
    });
  }
  return <PageCard title="后台账号" extra={<Button type="primary" disabled={!ready} onClick={() => open({ kind: "new" })}>新增管理员</Button>}>
    <ErrorNotice error={query.error} retry={() => void query.refresh()} />
    <AdminTable<AdminAccount> rowKey="id" loading={query.loading} dataSource={query.error ? [] : query.data?.items}
      pagination={{ current: page, pageSize: perPage, total: query.data?.totalItems || 0,
        onChange: (next, size) => { setPage(size !== perPage ? 1 : next); setPerPage(size); } }}
      columns={[
        { title: "登录账号", dataIndex: "account" }, { title: "显示名称", dataIndex: "displayName" },
        { title: "后台角色", dataIndex: "role", render: (role: AdminAccount["role"]) => <Tag>{adminRoleNames[role]}</Tag> },
        { title: "状态", dataIndex: "status", width: 96, render: (status) => status === "active" ? "已启用" : "已停用" },
        { title: "操作", width: 136, render: (_, target) => target.role === "superadmin" ? "维护授权" :
          <Button type="link" disabled={!ready} onClick={() => open({ kind: "role", target })}>调整权限</Button> },
      ]}/>
    <EditorDrawer open={!!editor} forceRender title={editor?.kind === "role" ? "调整后台权限" : "新增管理员"}
      onClose={close} maskClosable={!busy} keyboard={!busy} closable={!busy} width={460}
      extra={<Space><Button disabled={busy} onClick={close}>取消</Button>
        <Button type="primary" loading={busy} disabled={!ready || conflict} onClick={() => form.submit()}>
          {editor?.kind === "role" ? "保存权限" : "创建账号"}
        </Button></Space>}>
      {error && <Alert type="error" showIcon message={error.message} action={conflict ?
        <Button loading={query.loading} onClick={reloadRole}>载入最新权限</Button> : undefined} />}
      {query.error && <ErrorNotice error={query.error} retry={() => void query.refresh()} />}
      <Form form={form} layout="vertical" disabled={busy} preserve={false} onFinish={submit} onValuesChange={() => setDirty(true)}>
        {editor?.kind === "new" && <>
          <Field name="account" label="登录账号" extra="3～32 位，可使用英文字母、数字、点、下划线和短横线。"
            rules={[{ required: true, pattern: /^[a-z0-9][a-z0-9._-]{2,31}$/i, message: "请填写有效的登录账号" }]}>
            <Input maxLength={32} autoComplete="off" />
          </Field>
          <Field name="displayName" label="显示名称" rules={[{ required: true, whitespace: true, max: 40, message: "请输入 1～40 位显示名称" }]}>
            <Input maxLength={40} />
          </Field>
          <PasswordFields label="初始密码" />
        </>}
        {editor?.kind === "role" && <p>{editor.target.displayName}（{editor.target.account}）当前为{adminRoleNames[editor.target.role]}。</p>}
        <Field name="role" label="分配角色" rules={[{ required: true, message: "请选择角色" }]}>
          <Select options={options} />
        </Field>
        {editor?.kind === "role" && <Field name="reason" label="修改原因" extra="角色变更后，该账号需要重新登录。"
          rules={[{ required: true, whitespace: true, max: 200, message: "请填写 1～200 位修改原因" }]}>
          <Input.TextArea maxLength={200} rows={2} />
        </Field>}
      </Form>
    </EditorDrawer>
  </PageCard>;
}
