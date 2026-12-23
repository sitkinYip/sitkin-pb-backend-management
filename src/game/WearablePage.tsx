import { useWarnAboutChange } from "@refinedev/core";
import { Alert, App, Button, Col, DatePicker, Form, Popconfirm, Row, Select, Space, Tabs, Tag, Typography } from "antd";
import type { Dayjs } from "dayjs";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { AdminWearable, WearableActivity, WearablePlayers } from "../../backend/contracts/wearable";
import { ErrorNotice, useAdminData } from "./shared";
import { AdminTable, displayTime, Field, PageCard } from "./ui";
import { useConfigRequest } from "./useConfigRequest";
import { WearableProfileEditor, type TaskOption } from "./WearableProfileEditor";

type Schedule = { homeLetter: string; assignment?: string; startsAt?: Dayjs; endsAt?: Dayjs };
const status = { pending: "待触发", triggered: "已触发", presented: "已展示", revoked: "已撤销" };

function Activities({ data, busy, tasks, onWrite, onChange }: {
  data: AdminWearable; busy: boolean; tasks: TaskOption[];
  onWrite: (action: string, values: Record<string, unknown>) => Promise<boolean>;
  onChange: (dirty: boolean) => void;
}) {
  const [form] = Form.useForm<Schedule>();
  const selected = Form.useWatch("homeLetter", form);
  const letter = data.letters.find(row => row.id === selected);
  const submit = async (value: Schedule) => {
    if (await onWrite("schedule", { ...value, startsAt: value.startsAt?.toISOString(), endsAt: value.endsAt?.toISOString() })) {
      form.resetFields();
      onChange(false);
    }
  };
  return <>
    <Typography.Paragraph type="secondary">
      仅可选择当前玩家在受众内的已发布定向沉浸信。每次觉醒独立记录，沿用信件频次。
      <Link to="/home-letters">管理首页信</Link>
    </Typography.Paragraph>
    {data.profile.status === "disabled" && <Alert type="warning" showIcon message="档案已停用，启用后才能触发活动。" />}
    <Form form={form} layout="vertical" disabled={busy}
      onKeyDown={event => { if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault(); }} onValuesChange={() => onChange(true)} onFinish={submit}>
      <Row gutter={16}>
        <Col xs={24} md={12}>
          <Field name="homeLetter" label="定向沉浸信" rules={[{ required: true }]}
            extra={letter ? "信件开放时间  " + (letter.startsAt ? displayTime(letter.startsAt) : "不限") +
              " 至 " + (letter.endsAt ? displayTime(letter.endsAt) : "不限") : undefined}>
            <Select aria-label="定向沉浸信" showSearch optionFilterProp="label" placeholder="选择信件"
              options={data.letters.map(item => ({ value: item.id, label: item.title + " · " + item.id }))} />
          </Field>
        </Col>
        <Col xs={24} md={12}><Field name="assignment" label="读信后进入任务">
          <Select showSearch optionFilterProp="label" allowClear placeholder="留空回到原页面" options={tasks} />
        </Field></Col>
        <Col xs={24} md={12}><Field name="startsAt" label="活动开始时间" extra="留空即生效。信件自身的开放时间仍然有效。">
          <DatePicker showTime placeholder="立即生效" style={{ width: "100%" }} />
        </Field></Col>
        <Col xs={24} md={12}><Field name="endsAt" label="活动结束时间" extra="同一玩家的活动时间不能重叠。">
          <DatePicker showTime placeholder="持续有效，直至展示或撤销" style={{ width: "100%" }} />
        </Field></Col>
      </Row>
      <Button htmlType="submit" type="primary" disabled={busy || !data.letters.length}>创建觉醒活动</Button>
    </Form>
    <Typography.Title level={5} style={{ marginTop: 24 }}>觉醒记录</Typography.Title>
    <AdminTable<WearableActivity> rowKey="id" dataSource={data.history} columns={[
      { title: "沉浸信", render: (_, row) => data.letters.find(item => item.id === row.homeLetter)?.title ?? row.homeLetter },
      { title: "状态", width: 106, render: (_, row) => <Tag color={row.status === "presented" ? "green" : "default"}>
        {["pending", "triggered"].includes(row.status) && Date.parse(row.endsAt) <= Date.now() ? "已过期" : status[row.status]}
      </Tag> },
      { title: "关联任务", render: (_, row) => tasks.find(task => task.value === row.assignment)?.label || row.assignment || "—" },
      { title: "起止时间", render: (_, row) => <>{row.startsAt ? displayTime(row.startsAt) : "立即"}<br />
        {row.endsAt ? displayTime(row.endsAt) : "长期有效"}</> },
      { title: "触发时间", dataIndex: "triggeredAt", render: displayTime },
      { title: "展示时间", dataIndex: "presentedAt", render: displayTime },
      { title: "操作", width: 90, fixed: "right", render: (_, row) => ["pending", "triggered"].includes(row.status) &&
        <Popconfirm title="撤销这次觉醒活动？" description="已发送到手机的信件可能已打开。" okText="撤销活动"
          cancelText="取消" onConfirm={() => onWrite("revoke", { id: row.id, expectedRevision: row.revision })}>
          <Button disabled={busy} type="link" danger>撤销</Button>
        </Popconfirm> },
    ]} />
  </>;
}

export function WearablePage() {
  const catalog = useAdminData<WearablePlayers>("/admin/wearable");
  const [player, setPlayer] = useState("");
  const path = player ? "/admin/wearable/" + player : "";
  const detail = useAdminData<AdminWearable>(path);
  const { run, busy, error, setError } = useConfigRequest();
  const { message, modal } = App.useApp();
  const [dirty, setDirty] = useState(false);
  const [draft, setDraft] = useState(false);
  const [version, setVersion] = useState(0);
  const { setWarnWhen } = useWarnAboutChange();
  useEffect(() => {
    setWarnWhen(dirty || draft);
    return () => setWarnWhen(false);
  }, [dirty, draft, setWarnWhen]);
  const current = catalog.data?.items.find(item => item.id === player);
  const data = detail.data?.player === player ? detail.data : null;
  const loading = catalog.loading || detail.loading;
  const loadError = catalog.error || detail.error;
  const tasks = (data?.tasks ?? []).map(row => ({ value: row.id, label: row.title + " · " + row.id }));
  function select(next: string) {
    const apply = () => {
      setError(null);
      setDirty(false);
      setDraft(false);
      setVersion(value => value + 1);
      if (next === player) {
        void catalog.refresh();
        void detail.refresh();
      } else setPlayer(next);
    };
    if (dirty || draft) modal.confirm({ title: "放弃未保存的修改？", onOk: apply, okText: "放弃修改", cancelText: "继续编辑" });
    else apply();
  }
  async function write(action: string, values: Record<string, unknown>) {
    if (!data || busy || loading || loadError) return false;
    const result = await run(path + "/" + action, values, true);
    if (!result) return false;
    if (action === "profile") setDirty(false);
    message.success(action === "profile" ? "档案已保存" : action === "schedule" ? "觉醒活动已创建" : "活动已撤销");
    // An activity refresh must not replace an edited profile or advance its expected revision.
    await detail.refresh(latest => {
      if (action !== "profile" && dirty) detail.setData({ ...latest, profile: data.profile });
    });
    return true;
  }
  return <PageCard title="腕上星环" extra={<Button disabled={busy || loading} onClick={() => select(player)}>刷新</Button>}>
    <Space direction="vertical" size="middle" style={{ width: "100%" }}>
      <Select showSearch optionFilterProp="label" style={{ width: "100%", maxWidth: 440 }}
        aria-label="选择玩家" value={player || undefined} placeholder="搜索昵称或账号，选择玩家" disabled={busy || loading}
        options={catalog.data?.items.map(item => ({ value: item.id, label: item.displayName + "（" + item.account + "）" +
          (item.status === "disabled" ? " · 已停用" : "") }))} onChange={select} />
      <ErrorNotice error={loadError} retry={() => select(player)} />
      {error && <Alert type="error" showIcon message={error.message} />}
      {data && !data.sharedMilestone && <Alert showIcon type="warning" message="服务端尚未支持独立纪念日，暂时无法保存腕上档案。" />}
      {data && current && <Tabs key={player + version} items={[
        { key: "profile", label: "腕上档案", children: <WearableProfileEditor
          key={data.profile.revision} player={player} profile={data.profile} rank={data.rank} tasks={tasks}
          busy={busy || loading || !!loadError || !data.sharedMilestone} onChange={setDirty}
          onSave={value => void write("profile", { expectedRevision: data.profile.revision,
            profile: value })} /> },
        { key: "activity", label: "觉醒管理", children: <Activities data={data} tasks={tasks}
          busy={busy || loading || !!loadError} onChange={setDraft} onWrite={write} /> },
      ]} />}
    </Space>
  </PageCard>;
}
