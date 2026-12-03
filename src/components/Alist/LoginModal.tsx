import { useRef, useState } from "react";
import { Alert, Form, Input, Modal, Typography } from "antd";
import { AlistError, alistSession } from "../../services/alist-session";

interface Props {
  onSuccess: () => void;
  onCancel: () => void;
}
export function LoginModal({ onSuccess, onCancel }: Props) {
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState("");
  const [needsOtp, setNeedsOtp] = useState(false);
  async function submit(values: {
    username: string;
    password: string;
    otp?: string;
  }) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      await alistSession.login(values.username, values.password, values.otp);
      onSuccess();
    } catch (e) {
      if (e instanceof AlistError && e.code === 402) {
        setNeedsOtp(true);
        setError("请输入认证器当前显示的六位动态验证码");
      } else if (
        e instanceof AlistError &&
        (e.code === 400 || e.code === 401)
      ) {
        setError("资源库未接受登录，请检查 AList 用户名和密码");
      } else setError(e instanceof Error ? e.message : "资源库登录失败");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      title="连接资源库（AList）"
      okText="连接"
      cancelText="取消"
      onOk={() => form.submit()}
      onCancel={onCancel}
      confirmLoading={busy}
      closable={!busy}
      maskClosable={!busy}
      keyboard={!busy}
      cancelButtonProps={{ disabled: busy }}
    >
      <Typography.Paragraph type="secondary">
        使用 AList 账号登录。已填写的媒体链接可以继续使用。
      </Typography.Paragraph>
      <Form
        form={form}
        layout="vertical"
        onFinish={submit}
        clearOnDestroy
        initialValues={{ username: alistSession.snapshot().username }}
      >
        <Form.Item
          name="username"
          label="用户名"
          rules={[
            {
              required: true,
              whitespace: true,
              message: "请输入 AList 用户名",
            },
          ]}
        >
          <Input autoComplete="username" autoFocus />
        </Form.Item>
        <Form.Item
          name="password"
          label="密码"
          rules={[{ required: true, message: "请输入密码" }]}
        >
          <Input.Password
            autoComplete="current-password"
            onPressEnter={() => form.submit()}
          />
        </Form.Item>
        {needsOtp && (
          <Form.Item
            name="otp"
            label="动态验证码"
            rules={[
              {
                pattern: /^\d{6}$/,
                required: true,
                message: "请输入六位验证码",
              },
            ]}
          >
            <Input
              autoComplete="one-time-code"
              inputMode="numeric"
              maxLength={6}
              onPressEnter={() => form.submit()}
            />
          </Form.Item>
        )}
        {error && <Alert type="error" message={error} showIcon />}
      </Form>
    </Modal>
  );
}
