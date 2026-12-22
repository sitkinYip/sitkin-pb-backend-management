import { Button, Col, DatePicker, Divider, Form, Input, InputNumber, Row, Select, Space, Switch, Typography } from "antd";
import type { FormInstance } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import type { WearableProfile, WearableTone } from "../../backend/contracts/wearable";
import { Field } from "./ui";

export type ProfileDraft = Omit<WearableProfile, "revision" | "milestoneDate"> & { milestoneDate?: Dayjs };
export type TaskOption = { label: string; value: string };
const colors: Record<WearableTone, string> = {
  idle: "#adc6ee", aurora: "#49e9c0", amethyst: "#b490ff", gold: "#f7d080",
};
const tones = [
  { value: "idle", label: "冰蓝" }, { value: "aurora", label: "极光绿" },
  { value: "amethyst", label: "紫晶" }, { value: "gold", label: "鎏金" },
];

function WatchFace({ text, caption, tone = "idle", name }: {
  text: string; caption?: string; tone?: WearableTone; name: string;
}) {
  return <div style={{ textAlign: "center" }}>
    <div style={{ width: 166, height: 166, marginBottom: 10, padding: 18, borderRadius: "50%",
      display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center",
      background: "#030814", color: "white", boxShadow: "inset 0 0 0 4px #263244, inset 0 0 32px " + colors[tone] + "48" }}>
      <div style={{ color: colors[tone], fontSize: 16, marginBottom: 4 }}>✦</div>
      <div style={{ fontSize: name === "纪念页" ? 30 : 15, fontVariantNumeric: "tabular-nums", lineHeight: 1.25 }}>
        {text}
      </div>
      <div style={{ maxWidth: "100%", color: colors[tone], fontSize: 13, marginTop: 6,
        whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{caption}</div>
    </div>
    <Typography.Text type="secondary">{name}</Typography.Text>
  </div>;
}

function Preview({ form, rank, tasks }: { form: FormInstance<ProfileDraft>; rank: string; tasks: TaskOption[] }) {
  const draft = Form.useWatch([], form) as ProfileDraft | undefined;
  const day = draft?.milestoneDate?.format("YYYY-MM-DD");
  const days = day ? Math.floor((Date.now() + 28800000) / 86400000) - Date.parse(day + "T00:00:00Z") / 86400000 + 1 : 0;
  const caption = draft?.captionMode === "hidden" ? "" : draft?.captionMode === "label" ? draft.milestoneLabel : rank;
  const paused = draft?.status === "disabled";
  return <Space direction="vertical" size="large" style={{ width: "100%", alignItems: "center" }}>
    <Typography.Text strong>{paused ? "档案已停用" : "圆表内容预览"}</Typography.Text>
    <WatchFace name="纪念页" text={!paused && days > 0 ? days + " 天" : ""} caption={paused ? "" : caption} />
    {!paused && draft?.radarLabel && <WatchFace name="默认雷达" text={draft.radarLabel} tone={draft.radarTone} />}
    {!paused && draft?.radarOverrides?.map((item, i) => item?.label && <WatchFace key={i}
      name={tasks.find(t => t.value === item.assignment)?.label ?? "任务雷达"} text={item.label} tone={item.tone} />)}
  </Space>;
}

export function WearableProfileEditor({ profile, rank, tasks, busy, onChange, onSave }: {
  profile: WearableProfile; rank: string; tasks: TaskOption[]; busy: boolean; onChange: (dirty: boolean) => void;
  onSave: (value: ProfileDraft) => void;
}) {
  const [form] = Form.useForm<ProfileDraft>();
  const caption = Form.useWatch("captionMode", form);
  return <Form<ProfileDraft> layout="vertical" form={form} disabled={busy} onValuesChange={() => onChange(true)}
    onKeyDown={event => { if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault(); }}
    initialValues={{ ...profile, milestoneDate: profile.milestoneDate ? dayjs(profile.milestoneDate) : undefined }}
    onFinish={onSave}>
    <Row gutter={[32, 20]}>
      <Col xs={24} lg={16}>
        <Row gutter={16}>
          <Col xs={24} sm={12}>
            <Field name="status" label="档案状态" extra="停用后下次同步清空表端内容，不更改用户的蓝牙授权。">
              <Select options={[{ value: "active", label: "启用" }, { value: "disabled", label: "停用" }]} />
            </Field>
          </Col>
          <Col xs={24} sm={12}>
            <Field name="milestoneDate" label="纪念日起始日" extra="按北京时间计数，起始日为第 1 天。">
              <DatePicker style={{ width: "100%" }} placeholder="留空显示静态星环" />
            </Field>
          </Col>
          <Col xs={24} sm={12}>
            <Field name="captionMode" label="纪念页副标题">
              <Select options={[{ value: "rank", label: "玩家头衔" }, { value: "label", label: "纪念日名称" },
                { value: "hidden", label: "隐藏" }]} />
            </Field>
          </Col>
          <Col xs={24} sm={12}>
            <Field name="milestoneLabel" label="纪念日名称" rules={[{ required: caption === "label", whitespace: true }]}>
              <Input maxLength={8} showCount allowClear />
            </Field>
          </Col>
        </Row>
        <Divider orientation="left">旅程雷达</Divider>
        <Row gutter={16}>
          <Col span={14}><Field name="radarLabel" label="默认短语"><Input maxLength={8} showCount allowClear placeholder="留空隐藏雷达" /></Field></Col>
          <Col span={10}><Field name="radarTone" label="星环颜色"><Select options={tones} /></Field></Col>
        </Row>
        <Form.List name="radarOverrides">
          {(fields, { add, remove }) => <>
            {fields.map(({ key, name }) => <Row key={key} gutter={10} align="middle">
              <Col xs={24} sm={9}><Field name={[name, "assignment"]} label="指定任务" rules={[{ required: true }]}>
                <Select showSearch optionFilterProp="label" options={tasks} />
              </Field></Col>
              <Col xs={11} sm={7}><Field name={[name, "label"]} label="任务短语">
                <Input placeholder="留空隐藏" maxLength={8} />
              </Field></Col>
              <Col xs={9} sm={5}><Field name={[name, "tone"]} label="颜色"><Select options={tones} /></Field></Col>
              <Col xs={4} sm={3}><Button type="link" danger onClick={() => remove(name)}>移除</Button></Col>
            </Row>)}
            <Button type="dashed" disabled={busy || fields.length >= Math.min(32, tasks.length)}
              onClick={() => add({ tone: "idle", label: "" })}>添加任务雷达</Button>
          </>}
        </Form.List>
        <Divider orientation="left">联动反馈</Divider>
        <Row gutter={16}>
          <Col span={12}><Field name={["effects", "autoSeconds"]} label="佩戴后自动同步（秒）"
            extra="默认 8 秒。可设为 3 至 30 秒，填 0 仅手动同步。" rules={[
              { required: true },
              { validator: (_, value) => value == null || value === 0 || (Number.isInteger(value) && value >= 3 && value <= 30)
                ? Promise.resolve() : Promise.reject(new Error("请填 0 或 3 至 30 的整数")) },
            ]}>
            <InputNumber min={0} max={30} precision={0} />
          </Field></Col>
          <Col span={12}><Field name={["effects", "pulseMs"]} label="经验显示时长（毫秒）"
            extra="默认 1800，可设为 800 至 4000。" rules={[{ required: true }]}>
            <InputNumber min={800} max={4000} precision={0} step={100} />
          </Field></Col>
        </Row>
        <Space size="large" wrap>
          {([["pulse", "经验脉冲"], ["finale", "剧情共振"], ["vibration", "允许触感"]] as const).map(([key, label]) =>
            <Field key={key} name={["effects", key]} label={label} valuePropName="checked"><Switch /></Field>)}
        </Space>
        <Typography.Paragraph type="secondary">
          共振短句在「剧情内容」中逐篇配置。触感仍遵循手表的系统设置。
        </Typography.Paragraph>
        <Space wrap>
          <Button type="primary" htmlType="submit" loading={busy}>保存档案</Button>
          <Button onClick={() => { form.resetFields(); onChange(false); }}>还原已保存内容</Button>
        </Space>
      </Col>
      <Col xs={24} lg={8}><Preview form={form} rank={rank} tasks={tasks} /></Col>
    </Row>
  </Form>;
}
