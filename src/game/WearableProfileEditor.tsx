import { useState } from "react";
import { Button, Col, Divider, Form, Input, InputNumber, Row, Segmented, Select, Space, Switch, Typography } from "antd";
import type { FormInstance } from "antd";
import { Link } from "react-router";
import { annualLabel, annualTarget } from "../../shared/recurrence";
import { milestoneDays } from "./preview/milestone";
import { WearFace, type FeedbackScene } from "./preview/WearFace";
import { WearIconSelect } from "./components/WearIconSelect";
import type { WearableProfile } from "../../backend/contracts/wearable";
import { Field } from "./ui";

export type ProfileDraft = Omit<WearableProfile, "revision" | "milestoneDate" | "milestoneLabel" | "milestoneType" | "milestoneRepeat">;
export type TaskOption = { label: string; value: string };
const tones = [
  { value: "idle", label: "冰蓝" }, { value: "aurora", label: "极光绿" },
  { value: "amethyst", label: "紫晶" }, { value: "gold", label: "鎏金" },
];

const feedback = [
  { value: "waiting", label: "待佩戴", fallback: "默认星环" },
  { value: "ready", label: "同步", fallback: "跟随待佩戴" },
  { value: "pending", label: "回到手机", fallback: "跟随同步" },
  { value: "pulse", label: "经验", fallback: "无图标" },
] satisfies { value: FeedbackScene; label: string; fallback: string }[];

function Preview({ form, profile, rank, tasks, stage, setStage }: {
  form: FormInstance<ProfileDraft>; profile: WearableProfile; rank: string; tasks: TaskOption[];
  stage: FeedbackScene; setStage: (stage: FeedbackScene) => void;
}) {
  const draft = Form.useWatch([], form) as ProfileDraft | undefined;
  const now = Date.now();
  const days = milestoneDays(annualTarget(profile.milestoneDate, profile.milestoneRepeat, now), profile.milestoneType, now);
  const caption = draft?.captionMode === "hidden" ? "" : draft?.captionMode === "label" ? profile.milestoneLabel : rank;
  const paused = draft?.status === "disabled";
  const icons = draft?.effects?.icons;
  const ready = icons?.ready || icons?.waiting;
  const active = stage === "pending" ? icons?.pending || ready : stage === "ready" ? ready : icons?.[stage];
  return <aside className="admin-watch-previews">
    <Typography.Text strong>{paused ? "档案已停用" : "圆表内容预览"}</Typography.Text>
    <figure>
      <WearFace scene="home" days={paused ? 0 : days ?? 0} countdown={!paused && days !== null && profile.milestoneType === "countdown"} caption={paused ? "" : caption?.trim() || ""}
        icon={paused ? undefined : icons?.home} />
      <figcaption>纪念页</figcaption>
    </figure>
    {!paused && draft?.radarLabel?.trim() && <figure>
      <WearFace scene="radar" label={draft.radarLabel.trim()} tone={draft.radarTone} icon={icons?.radar} />
      <figcaption>默认雷达</figcaption>
    </figure>}
    {!paused && draft?.radarOverrides?.map((item, i) => item?.label?.trim() && <figure key={i}>
      <WearFace scene="radar" label={item.label.trim()} tone={item.tone} icon={item.icon || icons?.radar} />
      <figcaption>{tasks.find(t => t.value === item.assignment)?.label ?? "任务雷达"}</figcaption>
    </figure>)}
    {!paused && <figure>
      <Segmented<FeedbackScene> options={feedback} size="small" value={stage} onChange={setStage} />
      <WearFace key={stage + (active || "")} scene={stage} icon={active} />
      <figcaption>{stage === "pulse" ? draft?.effects?.pulse === false ? "经验脉冲已关闭，仅预览" : "经验值示例"
        : "佩戴觉醒预览"}</figcaption>
    </figure>}
  </aside>;
}

export function WearableProfileEditor({ player, profile, rank, tasks, busy, onChange, onSave }: {
  player: string; profile: WearableProfile; rank: string; tasks: TaskOption[]; busy: boolean; onChange: (dirty: boolean) => void;
  onSave: (value: ProfileDraft) => void;
}) {
  const [form] = Form.useForm<ProfileDraft>();
  const { status, captionMode, radarLabel, radarTone, radarOverrides, effects } = profile;
  const [stage, setStage] = useState<FeedbackScene>("waiting");
  return <Form<ProfileDraft> layout="vertical" form={form} disabled={busy} onValuesChange={change => {
    const selected = feedback.find(({ value }) => change.effects?.icons?.[value] !== undefined);
    if (selected) setStage(selected.value);
    onChange(true);
  }}
    onKeyDown={event => { if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault(); }}
    initialValues={{ status, captionMode, radarLabel, radarTone, radarOverrides, effects }}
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
            <Field name="captionMode" label="纪念页副标题">
              <Select options={[{ value: "rank", label: "玩家头衔" }, { value: "label", label: "纪念日名称",
                disabled: !profile.milestoneLabel }, { value: "hidden", label: "隐藏" }]} />
            </Field>
          </Col>
        </Row>
        <Typography.Paragraph>
          {profile.milestoneDate ? [profile.milestoneLabel || (profile.milestoneType === "countdown" ? "倒数日" : "纪念日"),
            profile.milestoneRepeat ? annualLabel(profile.milestoneDate, profile.milestoneRepeat) + " · 下次 " +
              annualTarget(profile.milestoneDate, profile.milestoneRepeat, Date.now()) : profile.milestoneDate].join(" · ") : "尚未设置日期"}{" "}
          <Link to={"/milestones?player=" + player}>管理纪念日</Link>
        </Typography.Paragraph>
        <Field name={["effects", "icons", "home"]} label="纪念页图标"
          extra="自动时显示天数，无日期时显示星环。选图后，图标会出现在天数上方。">
          <WearIconSelect fallback="自动" />
        </Field>
        <Divider orientation="left">旅程雷达</Divider>
        <Row gutter={16}>
          <Col xs={24} sm={10}><Field name="radarLabel" label="默认短语"><Input maxLength={8} showCount allowClear placeholder="留空隐藏雷达" /></Field></Col>
          <Col xs={12} sm={7}><Field name={["effects", "icons", "radar"]} label="默认雷达图标">
            <WearIconSelect fallback="默认星环" />
          </Field></Col>
          <Col xs={12} sm={7}><Field name="radarTone" label="雷达颜色"><Select options={tones} /></Field></Col>
        </Row>
        <Form.List name="radarOverrides">
          {(fields, { add, remove }) => <>
            {fields.map(({ key, name }) => <Row key={key} gutter={10} align="middle">
              <Col xs={12} xl={6}><Field name={[name, "assignment"]} label="指定任务" rules={[{ required: true }]}>
                <Select showSearch optionFilterProp="label" options={tasks} />
              </Field></Col>
              <Col xs={12} xl={6}><Field name={[name, "label"]} label="任务短语">
                <Input placeholder="留空隐藏" maxLength={8} />
              </Field></Col>
              <Col xs={10} xl={6}><Field name={[name, "icon"]} label="任务图标">
                <WearIconSelect fallback="跟随默认" />
              </Field></Col>
              <Col xs={9} xl={4}><Field name={[name, "tone"]} label="颜色"><Select options={tones} /></Field></Col>
              <Col xs={5} xl={2}><Button type="link" danger style={{ paddingInline: 0 }} onClick={() => remove(name)}>移除</Button></Col>
            </Row>)}
            <Button type="dashed" disabled={busy || fields.length >= Math.min(32, tasks.length)}
              onClick={() => add({ tone: "idle", label: "" })}>添加任务雷达</Button>
          </>}
        </Form.List>
        <Divider orientation="left">联动反馈</Divider>
        <Row gutter={16}>
          {feedback.map(({ value, label, fallback }) => <Col xs={12} xl={6} key={value}>
            <Field name={["effects", "icons", value]} label={label + "图标"}>
              <WearIconSelect fallback={fallback} />
            </Field>
          </Col>)}
        </Row>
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
          在「<Typography.Link href="/narratives" target="_blank" rel="noopener noreferrer">剧情内容</Typography.Link>」里为每篇信件或祝福设置短句、图标和外环颜色。触感遵循手表的系统设置。
        </Typography.Paragraph>
        <Space wrap>
          <Button type="primary" htmlType="submit" loading={busy}>保存档案</Button>
          <Button onClick={() => { form.resetFields(); onChange(false); }}>还原已保存内容</Button>
        </Space>
      </Col>
      <Col xs={24} lg={8}><Preview form={form} profile={profile} rank={rank} tasks={tasks} stage={stage} setStage={setStage} /></Col>
    </Row>
  </Form>;
}
