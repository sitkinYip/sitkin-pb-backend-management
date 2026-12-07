import { useEffect, useRef, useState } from "react";
import { Alert, Button, Form, Input, type FormInstance } from "antd";
import type { AdminMinigameEntry } from "../contracts";
import {
  cleanAcceptedAnswers,
  fetchMinigameManifest,
  minigameEntryError,
  parseGameConfigText,
  parseMinigameEntryUrl,
  type MinigameFormFields,
  type MinigameManifest,
} from "../minigame-form";
import { Field } from "../ui";
import { MinigameLibrarySelector } from "./MinigameLibrarySelector";
import { MinigameManifestSummary } from "./MinigameManifestSummary";
import { MinigameSettingsFields, type MinigameSettingsNames } from "./MinigameSettingsFields";
import type { SandboxConfig } from "./MinigameSandboxModal";

const entryField = ["minigame", "entryUrl"];
const scoreField = ["minigame", "minScore"];
const durationField = ["minigame", "minDurationSec"];
const configField = ["minigame", "gameConfigText"];
const settingsNames: MinigameSettingsNames = {
  judgeMode: ["minigame", "judgeMode"],
  minScore: scoreField,
  minDurationSec: durationField,
  actionLabel: ["minigame", "actionLabel"],
  bgmPolicy: ["minigame", "bgmPolicy"],
  orientation: ["minigame", "orientation"],
  allowReplay: ["minigame", "allowReplay"],
  gameConfigText: configField,
};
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
          description={<MinigameManifestSummary manifest={manifest} />}
        />
      )}
      {error && <Alert type="error" showIcon message={error} />}
    </div>
  );
}

export function MinigameConfigFields({ form, readOnly, backendSupported, library, takeAutomaticDefaults, onOpenSandbox }: {
  form: FormInstance;
  readOnly: boolean;
  backendSupported: boolean;
  library?: AdminMinigameEntry[];
  takeAutomaticDefaults: () => boolean;
  onOpenSandbox: OpenSandbox;
}) {
  const entryUrl: string = Form.useWatch(entryField, form) ?? "";

  return (
    <section className="admin-minigame-config" aria-label="H5 小游戏配置">
      {!backendSupported && (
        <Alert type="warning" showIcon message="当前后端尚未迁移小游戏集合，暂不可保存小游戏题型。" />
      )}
      {backendSupported && library?.some((game) => game.releases.length > 0) && (
        <MinigameLibrarySelector
          games={library} entryUrl={entryUrl} form={form} readOnly={readOnly}
          takeAutomaticDefaults={takeAutomaticDefaults}
        />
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
      <MinigameSettingsFields form={form} names={settingsNames} readOnly={readOnly} />
    </section>
  );
}
