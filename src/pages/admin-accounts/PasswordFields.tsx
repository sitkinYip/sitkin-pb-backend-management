import { Input } from "antd";
import { Field } from "../../game/ui";

export function PasswordFields({ label }: { label: string }) {
  return <>
    <Field name="password" label={label} extra="10～71 位，最多 72 个 UTF-8 字节。"
      rules={[{ required: true, message: "请输入密码" }, {
        validator: async (_, value?: string) => {
          if (value && (!value.trim() || value.length < 10 || value.length > 71 || new TextEncoder().encode(value).length > 72))
            throw new Error("密码长度不符合要求");
        },
      }]}>
      <Input.Password autoComplete="new-password" />
    </Field>
    <Field name="passwordConfirm" label="确认密码" dependencies={["password"]}
      rules={[{ required: true, message: "请再次输入密码" }, ({ getFieldValue }) => ({
        validator: async (_, value?: string) => {
          if (value && value !== getFieldValue("password")) throw new Error("两次输入的密码不一致");
        },
      })]}>
      <Input.Password autoComplete="new-password" />
    </Field>
  </>;
}
