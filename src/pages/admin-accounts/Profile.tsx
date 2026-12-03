import { useState } from "react";
import { useLogout } from "@refinedev/core";
import { Alert, App, Button, Descriptions, Form, Input, Skeleton, Tabs } from "antd";
import { gameRequest, GameRequestError } from "../../game/api";
import { ErrorNotice, useAdminData } from "../../game/shared";
import { Field, PageCard } from "../../game/ui";
import { pb } from "../../pocketbase";
import { storeAdminIdentity } from "../../providers/admin-auth";
import { adminRoleNames, type AdminAccount } from "../../providers/admin-roles";
import { PasswordFields } from "./PasswordFields";

type Profile = Omit<AdminAccount, "role"> & { role?: AdminAccount["role"] };

function NameForm({ profile, onSaved }: { profile: Profile; onSaved: (value: AdminAccount) => void }) {
  const { message } = App.useApp();
  const [form] = Form.useForm<{ displayName: string }>();
  const [baseline, setBaseline] = useState(profile.displayName);
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  async function save({ displayName }: { displayName: string }) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const token = pb.authStore.token;
    try {
      const latest = await gameRequest<AdminAccount>("/admin/me/profile", { displayName, expectedDisplayName: baseline }, "PATCH");
      storeAdminIdentity(pb, token, latest);
      setBaseline(latest.displayName);
      form.setFieldValue("displayName", latest.displayName);
      onSaved(latest);
      message.success("显示名称已保存");
    } catch (e) { setError(e as Error); }
    finally { setBusy(false); }
  }
  async function reload() {
    if (busy) return;
    setBusy(true);
    try {
      const latest = await gameRequest<AdminAccount>("/admin/me");
      onSaved(latest);
      setBaseline(latest.displayName);
      form.setFieldValue("displayName", latest.displayName);
      setError(null);
    } catch (e) { setError(e as Error); }
    finally { setBusy(false); }
  }
  return <Form form={form} layout="vertical" disabled={busy} onFinish={save}
    initialValues={{ displayName: profile.displayName }} className="admin-account-form">
    {error && <Alert type="error" showIcon message={error.message} action={
      error instanceof GameRequestError && error.status === 409 ?
        <Button onClick={() => void reload()}>载入最新资料</Button> : undefined
    } />}
    <Field name="displayName" label="显示名称" rules={[{ required: true, whitespace: true, max: 40, message: "请输入 1～40 位显示名称" }]}>
      <Input maxLength={40} autoComplete="nickname" />
    </Field>
    <Button type="primary" htmlType="submit" loading={busy}>保存资料</Button>
  </Form>;
}

function PasswordForm() {
  const { message } = App.useApp();
  const { mutate: logout } = useLogout();
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(values: { oldPassword: string; password: string; passwordConfirm: string }) {
    if (busy) return;
    if (values.oldPassword === values.password) {
      form.setFields([{ name: "password", errors: ["新密码不能与当前密码相同"] }]);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await gameRequest("/admin/me/change-password", values);
      form.resetFields();
      message.success("密码已修改，请用新密码登录");
      logout();
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return <Form form={form} layout="vertical" disabled={busy} onFinish={save} className="admin-account-form">
    {error && <Alert type="error" showIcon message={error} />}
    <Field name="oldPassword" label="当前密码" rules={[{ required: true, message: "请输入当前密码" }]}>
      <Input.Password autoComplete="current-password" />
    </Field>
    <PasswordFields label="新密码" />
    <p>保存后，所有设备都需要使用新密码重新登录。</p>
    <Button type="primary" htmlType="submit" loading={busy}>保存新密码</Button>
  </Form>;
}

export function AdminProfilePage() {
  const query = useAdminData<Profile>("/admin/me");
  const me = query.data;
  return <PageCard title="我的账号">
    <ErrorNotice error={query.error} retry={() => void query.refresh()} />
    {!me && query.loading && <Skeleton active title={{ width: 140 }} />}
    {me && <>
      <Descriptions size="small" column={{ xs: 1, sm: 2 }} items={[
        { key: "account", label: "登录账号", children: me.account },
        { key: "role", label: "后台角色", children: me.role ? adminRoleNames[me.role] : "运营管理员" },
      ]}/>
      {me.role ? <Tabs items={[
        { key: "name", label: "基本资料", children: <NameForm profile={me} onSaved={query.setData} /> },
        { key: "password", label: "修改密码", children: <PasswordForm /> },
      ]}/> : <Alert type="info" showIcon message="当前后端版本只支持查看账号。升级后可修改资料和密码。" />}
    </>}
  </PageCard>;
}
