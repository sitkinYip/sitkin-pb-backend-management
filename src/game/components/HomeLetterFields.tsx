import { Alert, Button, DatePicker, Form, Input, InputNumber, Select, Switch, Typography } from "antd";
import type { DatePickerProps } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { useRef } from "react";
import { AlistMediaInput } from "../../components/Alist/AlistMediaInput";
import { TextSyntaxHelp } from "../../components/TextSyntaxHelp";
import type { AdminCatalog, HomeLetterHeroType } from "../contracts";
import {
  homeLetterAudienceLabels, homeLetterFrequencyLabels, homeLetterHeroLabels,
  homeLetterStatusLabels, homeLetterTemplateLabels, homeLetterThemeLabels,
} from "../display-labels";
import {
  homeLetterContentError, homeLetterCooldownError, homeLetterCountError, homeLetterDateError,
  homeLetterHeroMedia, homeLetterLinkError, type HomeLetterFormValues,
} from "../home-letter-form";
import { fieldRule, useAdminData } from "../shared";
import { Field } from "../ui";

const options = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

const templateOptions = options(homeLetterTemplateLabels);
const themeOptions = options(homeLetterThemeLabels);
const statusOptions = options(homeLetterStatusLabels);
const heroOptions = options(homeLetterHeroLabels);
const audienceOptions = options(homeLetterAudienceLabels);
const frequencyOptions = options(homeLetterFrequencyLabels);

const dateField = {
  getValueProps: (value?: string) => ({ value: value ? dayjs(value) : null }),
  normalize: (value?: Dayjs | null) => value?.toISOString() ?? "",
};
const validate = (error?: string) => error ? Promise.reject(new Error(error)) : Promise.resolve();

function Recipients({ load, disabled }: { load: boolean; disabled: boolean }) {
  const form = Form.useFormInstance<HomeLetterFormValues>();
  const selected = Form.useWatch("recipientIds", form) ?? [];
  const catalog = useAdminData<Pick<AdminCatalog, "players">>(load ? "/admin/catalog" : "");
  const choices = (catalog.data?.players ?? []).map((player) => ({
    value: player.id,
    label: player.displayName + "（" + player.account + "）" + (player.status === "disabled" ? " · 已停用" : ""),
  }));
  const knownIds = new Set(choices.map(({ value }) => value));
  for (const id of selected)
    if (!knownIds.has(id)) choices.push({ value: id, label: id });
  return (
    <>
      {load && catalog.error && (
        <Alert
          type="error"
          showIcon
          message={"无法读取玩家列表。" + catalog.error.message}
          action={<Button size="small" onClick={() => void catalog.refresh()}>重试</Button>}
        />
      )}
      <Field
        name="recipientIds"
        label="指定玩家"
        rules={[{ type: "array", required: true, min: 1, message: "请至少选择一位玩家" }]}
      >
        <Select
          mode="multiple"
          showSearch
          options={choices}
          loading={load && catalog.loading}
          disabled={disabled || (load && (catalog.loading || Boolean(catalog.error)))}
          placeholder="按昵称或登录账号搜索"
        />
      </Field>
    </>
  );
}

export function HomeLetterFields({
  open, readOnly, disabled, wasPublished, supportsDelivery,
}: {
  supportsDelivery: boolean;
  open: boolean;
  readOnly: boolean;
  disabled: boolean;
  wasPublished: boolean;
}) {
  const form = Form.useFormInstance<HomeLetterFormValues>();
  const heroType = Form.useWatch("heroType", form) ?? "none";
  const immersive = Form.useWatch("template", form) === "immersive";
  const audience = Form.useWatch("audienceType", form);
  const frequency = Form.useWatch("frequencyType", form);
  const status = Form.useWatch("status", form);
  const direct = Form.useWatch("triggerMode", form) === "direct";
  const bgm = Form.useWatch("bgmUrl", form);
  const muted = Form.useWatch("heroMuted", form);
  const { mediaType, hasPlayback } = homeLetterHeroMedia[heroType];
  const dateOpen = useRef(false);
  const picker: DatePickerProps = {
    showTime: true,
    onOpenChange: (open) => { dateOpen.current = open; },
    onKeyDown: (event) => {
      if (dateOpen.current && event.key === "Escape") event.stopPropagation();
    },
  };

  return (
    <>
      <section className="admin-home-letter-section">
        <Typography.Title level={4}>基础与样式</Typography.Title>
        <Field name="title" label="标题" rules={[{ ...fieldRule[0], whitespace: true }]}>
          <Input maxLength={80} />
        </Field>
        <Field name="subtitle" label="副说明"><Input maxLength={160} /></Field>
        <div className="admin-field-grid">
          <Field name="badgeText" label="角标文案"><Input maxLength={32} /></Field>
          <Field name="template" label="卡片模板" rules={fieldRule}><Select options={templateOptions} /></Field>
          {immersive && (
            <Field name="hideTitle" label="隐藏页面标题" valuePropName="checked"
              dependencies={["content", "badgeText", "subtitle", "heroType"]}
              rules={[{ validator: () => validate(homeLetterContentError(form.getFieldsValue(true))) }]}
              extra="标题仍用于后台识别和读屏。">
              <Switch />
            </Field>
          )}
          <Field name="themeMode" label="主题模式" rules={fieldRule}><Select options={themeOptions} /></Field>
          <Field name="status" label="状态" rules={fieldRule}><Select options={statusOptions} /></Field>
          {supportsDelivery && <>
            <Field name="triggerMode" label="触发方式" rules={fieldRule}
              extra={direct ? "不会自动弹出。请绑定邀请函或发送定向提醒。" : undefined}>
              <Select options={[{ value: "auto", label: "自动下发" }, { value: "direct", label: "仅定向唤起" }]} />
            </Field>
            <Field name="deliveryScope" label="自动展示范围" rules={fieldRule}>
              <Select disabled={direct || disabled || readOnly} options={[
                { value: "lobby", label: "仅启程大厅" }, { value: "global", label: "全局安全页面" },
              ]} />
            </Field>
          </>}
          <Field
            name="priority"
            label="优先级"
            extra="数值越大越先展示，默认为 0。"
            rules={[{ validator: (_, value) => validate(value != null && !Number.isSafeInteger(value) ? "请输入整数" : undefined) }]}
          >
            <InputNumber min={Number.MIN_SAFE_INTEGER} max={Number.MAX_SAFE_INTEGER} step={1} />
          </Field>
        </div>
      </section>
      <section className="admin-home-letter-section">
        <Typography.Title level={4}>主视觉媒体</Typography.Title>
        <Field name="heroType" label="媒体类型" rules={fieldRule}>
          <Select<HomeLetterHeroType>
            options={heroOptions}
            onChange={() => form.setFieldValue("heroUrl", "")}
          />
        </Field>
        {mediaType && (
          <Field
            name="heroUrl"
            label="主视觉链接"
            extra={heroType === "lottie" ? "JSON 最大 10 MiB，建议同时设置静帧，供加载中或播放失败时展示。" : undefined}
            required
            rules={[{ validator: (_, value) => validate(homeLetterLinkError(value, { required: true })) }]}
          >
            <AlistMediaInput key={heroType} type={mediaType} />
          </Field>
        )}
        {hasPlayback && (
          <>
            <Field
              name="heroPosterUrl"
              label="封面或静帧链接"
              rules={[{ validator: (_, value) => validate(homeLetterLinkError(value)) }]}
            >
              <AlistMediaInput type="img" />
            </Field>
            <Field name="heroLoop" label="循环播放" valuePropName="checked"><Switch /></Field>
            {supportsDelivery && heroType === "video" && (
              <Field name="heroMuted" label="视频默认静音" valuePropName="checked"
                extra={bgm && !muted ? "有独立音频时会静音视频，避免两条音轨重叠。" : undefined}>
                <Switch />
              </Field>
            )}
          </>
        )}
        {supportsDelivery && <>
          <Field name="bgmUrl" label="背景音乐 / 音效"
            rules={[{ validator: (_, value) => validate(homeLetterLinkError(value)) }]}>
            <AlistMediaInput type="audio" />
          </Field>
          <Field name="bgmLoop" label="音乐循环播放" valuePropName="checked" extra="背景音乐建议循环，开场音效请关闭循环。">
            <Switch />
          </Field>
        </>}
      </section>
      <section className="admin-home-letter-section">
        <Typography.Title level={4}>正文与动作</Typography.Title>
        <Field name="content" label="首页信正文" extra={<TextSyntaxHelp />}>
          <Input.TextArea maxLength={16000} rows={5} />
        </Field>
        <Field name="buttonText" label="主按钮文案"
          extra={immersive ? "允许手动关闭且文案和跳转地址均为空时，隐藏主按钮。" : undefined}>
          <Input maxLength={40} />
        </Field>
        <Field
          name="actionUrl"
          label="点击跳转地址"
          extra="可留空，或填写应用内路径（如 /rewards）或 HTTP(S) 链接。"
          rules={[{ validator: (_, value) => validate(homeLetterLinkError(value, { internal: true })) }]}
        >
          <Input />
        </Field>
        <Field name="dismissible" label="允许手动关闭" valuePropName="checked"><Switch /></Field>
      </section>
      <section className="admin-home-letter-section">
        <Typography.Title level={4}>投放与频次</Typography.Title>
        <div className="admin-field-grid">
          <Field name="audienceType" label="受众" rules={fieldRule}><Select options={audienceOptions} /></Field>
          <Field name="frequencyType" label="频次" rules={fieldRule}>
            <Select options={frequencyOptions} />
          </Field>
        </div>
        {audience === "selected" && <Recipients load={open && !readOnly} disabled={disabled} />}
        {frequency === "daily" && (
          <Typography.Paragraph type="secondary">每日一次按北京时间的自然日计算。</Typography.Paragraph>
        )}
        {frequency === "max_count" && (
          <div className="admin-field-grid">
            <Field
              name="maxCount"
              label="最多展示次数"
              required
              rules={[{ validator: (_, value) => validate(homeLetterCountError(value)) }]}
            >
              <InputNumber step={1} />
            </Field>
            <Field
              name="cooldownHours"
              label="冷却小时数"
              extra="留空或填写 0 表示不设冷却。"
              rules={[{ validator: (_, value) => validate(homeLetterCooldownError(value)) }]}
            >
              <InputNumber step={0.5} />
            </Field>
          </div>
        )}
        <Typography.Paragraph type="secondary">
          有效期按当前设备时区编辑。留空表示该端点不限时。
        </Typography.Paragraph>
        <div className="admin-field-grid">
          <Field name="startsAt" label="有效期开始" {...dateField}>
            <DatePicker {...picker} />
          </Field>
          <Field
            name="endsAt"
            label="有效期结束"
            {...dateField}
            dependencies={["startsAt"]}
            rules={[{ validator: (_, value) => validate(homeLetterDateError(form.getFieldValue("startsAt"), value)) }]}
          >
            <DatePicker {...picker} />
          </Field>
        </div>
        {!readOnly && (wasPublished || status === "published") && (
          <Field
            name="reason"
            label="操作原因"
            extra="保存后写入操作记录。已发布的首页信按当前受众和有效期立即参与投放。"
            rules={[{ required: true, whitespace: true, message: "请填写操作原因" }]}
          >
            <Input.TextArea maxLength={1000} rows={2} />
          </Field>
        )}
      </section>
    </>
  );
}
