import { useState } from "react";
import { Alert, Button, Form, Input, InputNumber, Select, Switch, Typography, type FormInstance } from "antd";
import { minigameJudgeLabels, minigameOrientationLabels } from "../display-labels";
import { parseGameConfigText, type MinigameSettingsForm } from "../minigame-form";
import { fieldRule } from "../shared";
import { Field } from "../ui";

export type MinigameSettingsNames = Record<keyof MinigameSettingsForm, string | string[]>;
const judgeOptions = Object.entries(minigameJudgeLabels).map(([value, label]) => ({ value, label }));
const orientationOptions = Object.entries(minigameOrientationLabels).map(([value, label]) => ({ value, label }));

export function MinigameSettingsFields({ form, names, readOnly, onFormat }: {
  form: FormInstance;
  names: MinigameSettingsNames;
  readOnly?: boolean;
  onFormat?: () => void;
}) {
  const judgeMode = Form.useWatch(names.judgeMode, form);
  const [formatError, setFormatError] = useState("");

  async function formatJson() {
    setFormatError("");
    try {
      await form.validateFields([names.gameConfigText]);
    } catch {
      return;
    }
    const text = form.getFieldValue(names.gameConfigText);
    const result = parseGameConfigText(text);
    if (!result.ok) return;
    const formatted = JSON.stringify(result.value, null, 2);
    if (!parseGameConfigText(formatted).ok) {
      setFormatError("格式化后的游戏参数超过 32768 字节，请精简内容后再试。");
      return;
    }
    if (formatted === text) return;
    form.setFieldValue(names.gameConfigText, formatted);
    onFormat?.();
  }

  return (
    <>
      <div className="admin-field-grid admin-minigame-fields">
        <Field name={names.judgeMode} label="小游戏判题模式" rules={fieldRule}>
          <Select options={judgeOptions} />
        </Field>
        {judgeMode === "score" && (
          <Field
            name={names.minScore}
            label="最低分数"
            rules={[{ required: true, type: "number", min: -1e9, max: 1e9, message: "请输入 -10 亿至 10 亿之间的分数。" }]}
          >
            <InputNumber min={-1e9} max={1e9} />
          </Field>
        )}
        <Field
          name={names.minDurationSec}
          label="最短游玩时长"
          rules={[{ required: true, type: "number", min: 0, max: 3600, message: "请输入 0 至 3600 秒之间的时长。" }]}
        >
          <InputNumber min={0} max={3600} suffix="秒" />
        </Field>
        <Field name={names.actionLabel} label="挑战按钮文案">
          <Input maxLength={30} placeholder="留空默认：开始挑战" />
        </Field>
        <Field name={names.bgmPolicy} label="场次背景音乐" rules={fieldRule}>
          <Select options={[
            { value: "pause_host", label: "进游戏暂停场次背景音乐" },
            { value: "keep_host", label: "保持场次背景音乐" },
          ]} />
        </Field>
        <Field name={names.orientation} label="屏幕方向" rules={fieldRule}>
          <Select options={orientationOptions} />
        </Field>
      </div>
      <Field name={names.allowReplay} label="通关后允许再次体验（不重复发分）" valuePropName="checked">
        <Switch />
      </Field>
      <Field
        name={names.gameConfigText}
        label="游戏参数（JSON）"
        className="admin-minigame-config-field"
        extra={<Typography.Text type="warning" strong>该参数会直接下发给玩家客户端，严禁填写标准答案或私密信息。</Typography.Text>}
        rules={[{
          validator: (_, value) => {
            const result = parseGameConfigText(value ?? "");
            return result.ok ? Promise.resolve() : Promise.reject(new Error(result.message));
          },
        }]}
      >
        <Input.TextArea rows={4} spellCheck={false} onChange={() => setFormatError("")} />
      </Field>
      {!readOnly && <Button onClick={() => void formatJson()}>格式化 JSON</Button>}
      {formatError && <Alert type="error" showIcon message={formatError} />}
    </>
  );
}
