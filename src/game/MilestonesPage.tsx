import { useWarnAboutChange } from "@refinedev/core";
import { Alert, App, Button, DatePicker, Divider, Form, Input, Select, Space, Switch, Tag, Typography } from "antd";
import { ArrowDownOutlined, ArrowUpOutlined, PlusOutlined } from "@ant-design/icons";
import dayjs, { type Dayjs } from "dayjs";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import type { AdminMilestones, MilestonePlayers, MilestoneType, SaveMilestones } from "../../backend/contracts/milestones";
import { annualLabel, annualTarget, validRepeat, type AnnualRepeat } from "../../shared/recurrence";
import { ErrorNotice, useAdminData } from "./shared";
import { Field, PageCard } from "./ui";
import { useConfigRequest } from "./useConfigRequest";
import { milestoneDays, milestonePrefix } from "./preview/milestone";

type Draft = { id?: string; type: MilestoneType | AnnualRepeat; label: string; date?: Dayjs; enabled: boolean };
type List = { items: Draft[] };
const types = [
  { value: "anniversary", label: "纪念日" }, { value: "countdown", label: "倒数日" },
  { value: "solar", label: "每年公历" }, { value: "lunar", label: "每年农历" },
];

function repeatFor(type?: Draft["type"]) {
  return type === "solar" || type === "lunar" ? type : undefined;
}

function kindFor(type: Draft["type"]): MilestoneType {
  return type === "anniversary" ? "anniversary" : "countdown";
}

function Counter({ item }: { item?: Draft }) {
  const day = item?.date?.format("YYYY-MM-DD") ?? "";
  const repeat = repeatFor(item?.type);
  const now = Date.now();
  const target = annualTarget(day, repeat, now);
  const days = item && milestoneDays(target, kindFor(item.type), now);
  if (!item || days == null) return <Typography.Text type="secondary">{item ? "请选择日期" : "暂无启用日期"}</Typography.Text>;
  return <span className="admin-date-count">
    {repeat && <Typography.Text type="secondary">{annualLabel(day, repeat)} · 下次 {target} · </Typography.Text>}
    {days === 0 ? "就是今天" : <>{milestonePrefix(days, kindFor(item.type))} <strong>{Math.abs(days)}</strong> 天</>}
  </span>;
}

function Editor({ data, busy, dirty, change, save }: {
  data: AdminMilestones; busy: boolean; dirty: boolean; change: (dirty: boolean) => void;
  save: (value: Omit<SaveMilestones, "requestId">) => void;
}) {
  const { modal } = App.useApp();
  const [form] = Form.useForm<List>();
  const rows: Draft[] = Form.useWatch("items", form) ?? [];
  const active = rows.findIndex(item => item?.enabled);
  const submit = ({ items }: List) => {
    const removedIds = data.items.filter(old => !items.some(item => item.id === old.id)).map(old => old.id);
    const apply = () => save({ expectedRevision: data.revision, removedIds, items: items.map(item => ({
      id: item.id, type: kindFor(item.type), repeat: repeatFor(item.type) ?? "", label: item.label?.trim() ?? "", date: item.date!.format("YYYY-MM-DD"),
      enabled: item.enabled,
    })) });
    if (removedIds.length || data.legacyCaption) modal.confirm({
      title: removedIds.length ? "保存并移除 " + removedIds.length + " 条日期？" : "替换旧版腕上副标题？",
      content: "手机和手表将在下次同步时更新。已移除的日期无法恢复。", okText: "确认保存", cancelText: "继续编辑",
      onOk: apply,
    });
    else apply();
  };
  return <Form<List> layout="vertical" form={form} disabled={busy} className="admin-dates"
    onKeyDown={event => { if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault(); }}
    initialValues={{ items: data.items.map(item => ({ ...item, type: item.repeat ?? item.type, date: dayjs(item.date) })) }}
    onValuesChange={() => change(true)} onFinish={submit} scrollToFirstError>
    <Divider />
    {data.legacyCaption && <Alert type="info" message={"旧版手表只配置了副标题「" + data.legacyCaption +
      "」。保存日期后将改用默认项的名称。"} />}
    <div className="admin-dates-default" role="status">
      <Typography.Text strong>手机和手表的默认日期</Typography.Text>
      {active >= 0 && <span>{rows[active].label || (kindFor(rows[active].type) === "countdown" ? "倒数日" : "纪念日")}</span>}
      <Counter item={rows[active]} />
    </div>
    <Typography.Paragraph type="secondary">
      第一条已启用的日期为默认项。按北京时间计日，每年循环在目标日次日自动倒数到下一年。
    </Typography.Paragraph>
    <Form.List name="items">
      {(fields, { add, remove, move }) => <>
        {fields.map(({ key, name: i }) => <section key={key} className="admin-date-entry" aria-label={"日期 " + (i + 1)}>
          <Field hidden name={[i, "id"]}><Input /></Field>
          <div className="admin-date-fields">
            <Field name={[i, "type"]} label="日期类型"><Select options={types} /></Field>
            <Field name={[i, "label"]} label="日期名称"><Input allowClear maxLength={8} showCount placeholder="例如 初次相遇" /></Field>
            <Field name={[i, "date"]} label={repeatFor(rows[i]?.type) ? "参照日期（公历）" : "日期"}
              rules={[{ required: true, message: "请选择日期" }, {
                validator: async (_, value?: Dayjs) => {
                  if (value && !validRepeat(value.format("YYYY-MM-DD"), "countdown", repeatFor(form.getFieldValue(["items", i, "type"]))))
                    throw new Error("循环日期请选择 1900 至 2100 年");
                },
              }]}>
              <DatePicker allowClear style={{ width: "100%" }} format="YYYY-MM-DD" />
            </Field>
            <Field name={[i, "enabled"]} label="启用日期" valuePropName="checked"><Switch /></Field>
          </div>
          <div className="admin-date-tools">
            <Space wrap>
              {active === i && <Tag color="blue">默认</Tag>}
              <Counter item={rows[i]} />
              {repeatFor(rows[i]?.type) && <Button type="link" onClick={() => {
                const repeat = repeatFor(rows[i].type);
                const date = annualTarget(repeat === "lunar" ? "2024-02-10" : "2024-01-01", repeat, Date.now());
                form.setFieldValue(["items", i, "date"], dayjs(date));
                change(true);
              }}>{rows[i].type === "lunar" ? "设为春节" : "设为元旦"}</Button>}
            </Space>
            <Space size="small" wrap>
              {rows[i]?.enabled && active !== i && <Button type="link" onClick={() => move(i, 0)}>设为默认</Button>}
              <Button aria-label="上移" disabled={busy || i === 0} icon={<ArrowUpOutlined />} onClick={() => move(i, i - 1)} />
              <Button aria-label="下移" disabled={busy || i === fields.length - 1} icon={<ArrowDownOutlined />} onClick={() => move(i, i + 1)} />
              <Button type="text" danger onClick={() => remove(i)}>移除</Button>
            </Space>
          </div>
        </section>)}
        <Button type="dashed" disabled={busy || fields.length >= 32} icon={<PlusOutlined />}
          onClick={() => add({ type: "anniversary", enabled: true, label: "" })}>添加日期</Button>
      </>}
    </Form.List>
    <Divider />
    <Space wrap>
      <Button type="primary" htmlType="submit" disabled={busy || !dirty}>保存纪念日</Button>
      <Button disabled={busy || !dirty} onClick={() => { form.resetFields(); change(false); }}>还原已保存内容</Button>
      <Typography.Text type="secondary">移除和调整顺序会在保存后生效</Typography.Text>
    </Space>
  </Form>;
}

export function MilestonesPage() {
  const [params] = useSearchParams();
  const [player, setPlayer] = useState(params.get("player") ?? "");
  const [dirty, setDirty] = useState(false);
  const [reload, setReload] = useState(0);
  const catalog = useAdminData<MilestonePlayers>("/admin/milestones");
  const selected = catalog.data?.items.find(item => item.id === player);
  const path = selected ? "/admin/milestones/" + selected.id : "";
  const detail = useAdminData<AdminMilestones>(path);
  const { run, busy, error, setError } = useConfigRequest();
  const { modal, message } = App.useApp();
  const { setWarnWhen } = useWarnAboutChange();
  useEffect(() => { setWarnWhen(dirty); return () => setWarnWhen(false); }, [dirty, setWarnWhen]);
  const blocked = busy || catalog.loading || detail.loading;
  const data = detail.data?.player === player ? detail.data : null;
  const issue = catalog.error || detail.error;
  function select(id: string) {
    const apply = () => {
      setError(null);
      if (id !== player) { setDirty(false); setPlayer(id); return; }
      void catalog.refresh();
      void detail.refresh(() => {
        setDirty(false);
        setReload(current => current + 1);
      });
    };
    if (dirty) modal.confirm({ title: "放弃未保存的修改？", onOk: apply, okText: "放弃修改", cancelText: "继续编辑" });
    else apply();
  }
  async function save(input: Omit<SaveMilestones, "requestId">) {
    if (!data || !selected || blocked || issue) return;
    if (!await run(path, input, true)) return;
    setDirty(false);
    message.success("纪念日已保存");
    await detail.refresh();
  }
  return <PageCard title="纪念日" extra={<Button disabled={blocked} onClick={() => select(player)}>刷新</Button>}>
    <Select showSearch optionFilterProp="label" style={{ width: "100%", maxWidth: 440 }}
      aria-label="选择玩家" value={selected?.id} placeholder="搜索昵称或账号，选择玩家" disabled={blocked}
      options={catalog.data?.items.map(item => ({ value: item.id, label: item.displayName + "（" + item.account + "）" +
        (item.status === "disabled" ? " · 已停用" : "") }))} onChange={select} />
    <ErrorNotice error={issue} retry={() => select(player)} />
    {error && <Alert type="error" showIcon message={error.message} />}
    {selected && data && <Editor key={player + "-" + data.revision + "-" + reload} data={data}
      busy={blocked || !!issue || selected.status !== "active"} dirty={dirty} change={setDirty}
      save={input => void save(input)} />}
  </PageCard>;
}
