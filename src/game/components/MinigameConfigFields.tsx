import { useEffect, useRef, useState } from "react";
import { Alert, Button, Form, Input, InputNumber, Select, Switch, Typography, type FormInstance } from "antd";
import { minigameJudgeLabels } from "../display-labels";
import {
  cleanAcceptedAnswers,
  fetchMinigameManifest,
  minigameEntryError,
  parseGameConfigText,
  parseMinigameEntryUrl,
  type MinigameFormFields,
  type MinigameManifest,
} from "../minigame-form";
import { fieldRule } from "../shared";
import { displayTime, Field } from "../ui";
import type { SandboxConfig } from "./MinigameSandboxModal";

const entryField = ["minigame", "entryUrl"];
const scoreField = ["minigame", "minScore"];
const durationField = ["minigame", "minDurationSec"];
const configField = ["minigame", "gameConfigText"];
const judgeOptions = Object.entries(minigameJudgeLabels).map(([value, label]) => ({ value, label }));
type OpenSandbox = (config: SandboxConfig, trigger: HTMLElement) => void;

function MinigameEntryTools({ entryUrl, form, onOpenSandbox }: {
  entryUrl: string;
  form: FormInstance;
  onOpenSandbox: OpenSandbox;
}) {
  const request = useRef<AbortController | null>(null);
  const [checking, setChecking] = useState(false);
  const [manifest, setManifest] = useState<MinigameManifest | null>(null);
  const [error, setError] = useState("");
  useEffect(() => () => request.current?.abort(), []);

  async function checkManifest() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setChecking(true);
    setManifest(null);
    setError("");
    try {
      const next = await fetchMinigameManifest(entryUrl, controller.signal);
      if (!controller.signal.aborted) setManifest(next);
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "读取发布清单失败，请重试。");
    } finally {
      if (!controller.signal.aborted) setChecking(false);
    }
  }

  async function openSandbox(trigger: HTMLElement) {
    const fields = [entryField, configField, durationField];
    if (form.getFieldValue(["minigame", "judgeMode"]) === "score") fields.push(scoreField);
    try {
      await form.validateFields(fields);
    } catch {
      return;
    }
    if (!trigger.isConnected || form.getFieldValue(entryField) !== entryUrl) return;
    const draft: MinigameFormFields = form.getFieldValue("minigame");
    const config = parseGameConfigText(draft.gameConfigText);
    if (!config.ok) return;
    onOpenSandbox({
      entryUrl,
      judgeMode: draft.judgeMode,
      minScore: draft.judgeMode === "score" ? draft.minScore : null,
      gameConfig: config.value,
      minDurationMs: Math.round(draft.minDurationSec * 1000),
      acceptedAnswers: cleanAcceptedAnswers(form.getFieldValue("acceptedAnswers")),
      fuzzyMatch: form.getFieldValue("fuzzyMatch") === true,
    }, trigger);
  }

  const validEntry = parseMinigameEntryUrl(entryUrl) !== null;
  return (
    <div className="admin-minigame-entry-tools">
      <div className="admin-minigame-toolbar">
        <Button disabled={!validEntry} loading={checking} onClick={() => void checkManifest()}>
          校验发布清单
        </Button>
        <Button disabled={!validEntry} aria-haspopup="dialog" onClick={(event) => void openSandbox(event.currentTarget)}>
          沙箱试玩验收
        </Button>
      </div>
      {manifest && (
        <Alert
          type="success"
          showIcon
          message="发布清单校验通过"
          description={(
            <dl className="admin-minigame-manifest">
              <div><dt>版本哈希</dt><dd><code>{manifest.versionHash}</code></dd></div>
              <div><dt>文件数</dt><dd>{manifest.fileCount.toLocaleString("zh-CN")}</dd></div>
              <div><dt>体积</dt><dd>{manifest.totalBytes.toLocaleString("zh-CN")} 字节</dd></div>
              <div><dt>发布时间</dt><dd>{displayTime(manifest.createdAt)}</dd></div>
            </dl>
          )}
        />
      )}
      {error && <Alert type="error" showIcon message={error} />}
    </div>
  );
}

export function MinigameConfigFields({ form, readOnly, backendSupported, onOpenSandbox }: {
  form: FormInstance;
  readOnly: boolean;
  backendSupported: boolean;
  onOpenSandbox: OpenSandbox;
}) {
  const entryUrl: string = Form.useWatch(entryField, form) ?? "";
  const judgeMode = Form.useWatch(["minigame", "judgeMode"], form);
  const [formatError, setFormatError] = useState("");

  async function formatJson() {
    try {
      await form.validateFields([configField]);
    } catch {
      return;
    }
    const result = parseGameConfigText(form.getFieldValue(configField));
    if (!result.ok) return;
    const formatted = JSON.stringify(result.value, null, 2);
    const checked = parseGameConfigText(formatted);
    if (!checked.ok) {
      setFormatError("格式化后的游戏参数超过 32768 字节，请精简内容后再试。");
      return;
    }
    setFormatError("");
    form.setFieldValue(configField, formatted);
  }

  return (
    <section className="admin-minigame-config" aria-label="H5 小游戏配置">
      {!backendSupported && (
        <Alert type="warning" showIcon message="当前后端尚未迁移小游戏集合，暂不可保存小游戏题型。" />
      )}
      <Field
        name={entryField}
        label="小游戏入口 URL"
        className="admin-minigame-entry-field"
        rules={[{
          required: true,
          validator: (_, value) => parseMinigameEntryUrl(value ?? "")
            ? Promise.resolve() : Promise.reject(new Error(minigameEntryError)),
        }]}
      >
        <Input autoComplete="off" />
      </Field>
      <MinigameEntryTools key={entryUrl} entryUrl={entryUrl} form={form} onOpenSandbox={onOpenSandbox} />
      <Field name={["minigame", "judgeMode"]} label="小游戏判题模式" rules={fieldRule}>
        <Select options={judgeOptions} />
      </Field>
      {judgeMode === "score" && (
        <Field
          name={scoreField}
          label="最低分数"
          rules={[{ required: true, type: "number", min: -1e9, max: 1e9, message: "请输入 -10 亿至 10 亿之间的分数。" }]}
        >
          <InputNumber min={-1e9} max={1e9} />
        </Field>
      )}
      <div className="admin-field-grid admin-minigame-fields">
        <Field
          name={durationField}
          label="最短游玩时长"
          rules={[{ required: true, type: "number", min: 0, max: 3600, message: "请输入 0 至 3600 秒之间的时长。" }]}
        >
          <InputNumber min={0} max={3600} addonAfter="秒" />
        </Field>
        <Field name={["minigame", "actionLabel"]} label="挑战按钮文案">
          <Input maxLength={30} placeholder="留空默认：开始挑战" />
        </Field>
        <Field name={["minigame", "bgmPolicy"]} label="场次背景音乐" rules={fieldRule}>
          <Select options={[
            { value: "pause_host", label: "进游戏暂停场次背景音乐" },
            { value: "keep_host", label: "保持场次背景音乐" },
          ]} />
        </Field>
        <Field name={["minigame", "orientation"]} label="屏幕方向" rules={fieldRule}>
          <Select options={[
            { value: "any", label: "自适应" },
            { value: "portrait", label: "竖屏优先" },
            { value: "landscape", label: "横屏优先" },
          ]} />
        </Field>
      </div>
      <Field name={["minigame", "allowReplay"]} label="通关后允许再次体验（不重复发分）" valuePropName="checked">
        <Switch />
      </Field>
      <Field
        name={configField}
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
    </section>
  );
}
