import { Button, DatePicker, Form, Input, Modal, Select, Space, Typography } from "antd";
import dayjs from "dayjs";
import { useState } from "react";
import type { AdminDateAction, AdminDateSettings, DateDisplayPolicy } from "../contracts";
import { useAdminCommand } from "../shared";
import { Field } from "../ui";

const usage = "仅影响玩家看到的日期，已有记录下次读取时生效。实际解锁、通关和核销时间保持不变。";

function label(rule: DateDisplayPolicy) {
  return rule.mode === "custom" ? rule.date : rule.mode === "hidden" ? "隐藏日期" : "实际时间";
}

function DateControl({ id, value, onChange, inherited }: {
  id?: string;
  value?: DateDisplayPolicy | null;
  onChange?: (value: DateDisplayPolicy | null) => void;
  inherited?: DateDisplayPolicy;
}) {
  return (
    <Space wrap>
      <Select
        id={id}
        style={{ minWidth: 216 }}
        value={value?.mode ?? (inherited ? "inherit" : "actual")}
        options={[
          ...(inherited ? [{ value: "inherit", label: `跟随上级（${label(inherited)}）` }] : []),
          { value: "actual", label: "使用实际时间" },
          { value: "custom", label: "指定纪念日期" },
          { value: "hidden", label: "隐藏日期" },
        ]}
        onChange={(mode: DateDisplayPolicy["mode"] | "inherit") =>
          onChange?.(mode === "inherit" ? null : mode === "custom" ? { mode, date: "" } : { mode })}
      />
      {value?.mode === "custom" && (
        <DatePicker
          aria-label="纪念日期"
          placeholder="选择纪念日期"
          format="YYYY-MM-DD"
          value={value.date ? dayjs(value.date) : null}
          onChange={(date) => onChange?.({ mode: "custom", date: date?.format("YYYY-MM-DD") ?? "" })}
        />
      )}
    </Space>
  );
}

export function DateDisplayField({ inherited, reward = false }: {
  inherited?: DateDisplayPolicy;
  reward?: boolean;
}) {
  return (
    <Field
      name="dateDisplay"
      label="日期展示"
      extra={reward ? "仅用于这份奖品的已领取详情。" + usage : "适用于星海信笺、场次线索和随场次发放的奖品。" + usage}
      rules={[{
        validator: (_, value?: DateDisplayPolicy | null) =>
          value?.mode === "custom" && (!value.date || dayjs(value.date).format("YYYY-MM-DD") !== value.date)
            ? Promise.reject(new Error("请选择有效的纪念日期")) : Promise.resolve(),
      }]}
    >
      <DateControl inherited={inherited} />
    </Field>
  );
}

export function DateDisplayAction({ settings, path, title, target, refresh }: {
  settings?: AdminDateSettings;
  path: string;
  title: string;
  target: "assignment" | "sessionReward" | "manualReward";
  refresh: () => Promise<void>;
}) {
  // Keep the opening revision while the progress table refreshes in the background.
  const [editing, setEditing] = useState<AdminDateSettings>();
  const { run, busy } = useAdminCommand(refresh);
  const [form] = Form.useForm<{ dateDisplay: DateDisplayPolicy | null; reason: string }>();
  if (!settings) return null;
  return (
    <>
      <Button onClick={() => setEditing(settings)}>日期展示</Button>
      {editing && (
        <Modal title="修改日期展示" open confirmLoading={busy} onOk={() => form.submit()}
          onCancel={() => setEditing(undefined)} okText="保存">
          <Typography.Paragraph>{title}</Typography.Paragraph>
          <Form form={form} layout="vertical" preserve={false} initialValues={{ dateDisplay: editing.override }}
            onFinish={async (values) => {
              const input: Omit<AdminDateAction, "requestId"> = {
                ...values, action: "date_display", expectedRevision: editing.revision,
              };
              if (await run(path, input)) setEditing(undefined);
            }}>
            <DateDisplayField
              inherited={target === "manualReward" ? undefined : editing.inherited}
              reward={target !== "assignment"}
            />
            <Field name="reason" label="修改原因" rules={[{ required: true, whitespace: true }]}>
              <Input.TextArea rows={2} maxLength={1000} />
            </Field>
          </Form>
        </Modal>
      )}
    </>
  );
}
