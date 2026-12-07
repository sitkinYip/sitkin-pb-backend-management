import type { AdminMinigameConfig, AdminQuestion, GameMinigameConfig } from "./contracts";

const entryPattern = /^https:\/\/games\.sitkin\.top\/minigames\/([a-z0-9][a-z0-9-]{1,47})\/([a-f0-9]{10})\/index\.html$/;
export const minigameEntryError = "请输入 games.sitkin.top 上带版本哈希的 index.html 发布地址。";

export function parseMinigameEntryUrl(raw: string) {
  const match = entryPattern.exec(raw);
  if (!match || match[0] !== raw) return null;
  const [, slug, versionHash] = match;
  return {
    entryUrl: raw,
    slug,
    versionHash,
    manifestUrl: raw.replace(/index\.html$/, "starward-game.json"),
  };
}

const isText = (value: unknown): value is string => typeof value === "string";
const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const isCount = (value: unknown): value is number =>
  isNumber(value) && Number.isInteger(value) && value >= 0;

function isRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export interface MinigameManifest {
  schemaVersion: 1;
  slug: string;
  versionHash: string;
  fileCount: number;
  totalBytes: number;
  createdAt: string;
}

export async function fetchMinigameManifest(entryUrl: string, signal?: AbortSignal): Promise<MinigameManifest> {
  const entry = parseMinigameEntryUrl(entryUrl);
  if (!entry) throw new Error(minigameEntryError);

  let response: Response;
  try {
    response = await fetch(entry.manifestUrl, {
      method: "GET", cache: "no-store", credentials: "omit", redirect: "error", signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error("无法读取发布清单，请检查网络和资源站的跨域访问设置。");
  }
  if (response.status === 403) throw new Error("发布清单访问被拒绝（403），请检查资源站的访问权限和防盗链设置。");
  if (response.status === 404) throw new Error("找不到发布清单（404），请确认该版本已发布并上传 starward-game.json。");
  if (!response.ok) throw new Error(`发布清单读取失败（HTTP ${response.status}）。`);

  let manifest: unknown;
  try {
    manifest = await response.json();
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error("发布清单不是有效的 JSON 文件。");
  }
  if (!isRecord(manifest)) throw new Error("发布清单须为 JSON 对象。");
  const { schemaVersion, slug, versionHash, fileCount, totalBytes, createdAt } = manifest;
  if (schemaVersion !== 1) throw new Error("发布清单的 schemaVersion 须为 1。");
  if (slug !== entry.slug) throw new Error("发布清单的游戏标识（slug）与入口地址不一致。");
  if (versionHash !== entry.versionHash) throw new Error("发布清单的版本哈希（versionHash）与入口地址不一致。");
  if (!isCount(fileCount) || !isCount(totalBytes)) throw new Error("发布清单的文件数和体积须为非负整数。");
  if (!isText(createdAt)) throw new Error("发布清单的发布时间（createdAt）须为字符串。");
  return { schemaVersion, slug, versionHash, fileCount, totalBytes, createdAt };
}

export type MinigameSettingsForm = Pick<AdminMinigameConfig,
  "judgeMode" | "minScore" | "bgmPolicy" | "orientation" | "allowReplay" | "actionLabel"> & {
  minDurationSec: number;
  gameConfigText: string;
};
export type MinigameFormFields = MinigameSettingsForm & { entryUrl?: string };

export function minigameFormDefaults(): MinigameFormFields {
  return {
    judgeMode: "result",
    minScore: 300,
    minDurationSec: 0,
    bgmPolicy: "pause_host",
    orientation: "any",
    allowReplay: true,
    actionLabel: "",
    gameConfigText: "{}",
  };
}

export function minigameToFormFields(config?: AdminMinigameConfig | null): MinigameFormFields {
  if (!config) return minigameFormDefaults();
  return {
    entryUrl: config.entryUrl,
    judgeMode: config.judgeMode,
    minScore: config.minScore,
    minDurationSec: config.minDurationMs / 1000,
    bgmPolicy: config.bgmPolicy,
    orientation: config.orientation,
    allowReplay: config.allowReplay,
    actionLabel: config.actionLabel,
    gameConfigText: gameConfigToFormText(config.gameConfig ?? {}),
  };
}

export function gameConfigToFormText(config: Record<string, unknown>): string {
  const formatted = JSON.stringify(config, null, 2);
  return new TextEncoder().encode(formatted).length <= 32768 ? formatted : JSON.stringify(config);
}

export function parseGameConfigText(text: string):
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; message: string } {
  const encoder = new TextEncoder();
  const sizeError = { ok: false, message: "游戏参数不能超过 32768 字节（UTF-8）。" } as const;
  if (encoder.encode(text).length > 32768) return sizeError;
  let value: unknown;
  try {
    value = JSON.parse(text, (_, item: unknown) => {
      if (typeof item === "number" && !isNumber(item)) throw new Error();
      return item;
    });
    if (!isRecord(value)) return { ok: false, message: "游戏参数须为 JSON 对象，例如 {}。" };
    if (encoder.encode(JSON.stringify(value)).length > 32768) return sizeError;
  } catch {
    return { ok: false, message: "请输入有效的 JSON，数值须为有限数字。" };
  }
  return { ok: true, value };
}

export function cleanAcceptedAnswers(value: unknown): string[] {
  return Array.isArray(value) ? value.filter(isText).map((item) => item.trim()).filter(Boolean) : [];
}

type QuestionFormValues = Partial<Pick<AdminQuestion,
  "kind" | "title" | "placeholder" | "content" | "options" | "groupName" | "acceptedAnswers" | "fuzzyMatch">> & {
  reason?: string;
  minigame?: Partial<MinigameFormFields>;
};

export function buildQuestionSavePayload(values: QuestionFormValues) {
  const { kind, title, groupName, reason } = values;
  const payload = {
    kind, title, groupName, reason,
    content: values.content ?? [],
    placeholder: kind === "minigame" ? "" : values.placeholder ?? "",
    options: kind === "choice" ? values.options ?? [] : [],
    acceptedAnswers: cleanAcceptedAnswers(values.acceptedAnswers),
    fuzzyMatch: kind === "text" && values.fuzzyMatch === true,
  };
  if (kind !== "minigame") return payload;

  const fields = { ...minigameFormDefaults(), ...values.minigame };
  const entry = parseMinigameEntryUrl(fields.entryUrl ?? "");
  if (!entry) throw new Error(minigameEntryError);
  const gameConfig = parseGameConfigText(fields.gameConfigText);
  if (!gameConfig.ok) throw new Error(gameConfig.message);
  const minigame: AdminMinigameConfig = {
    entryUrl: entry.entryUrl,
    slug: entry.slug,
    versionHash: entry.versionHash,
    judgeMode: fields.judgeMode,
    minScore: fields.judgeMode === "score" ? fields.minScore : null,
    minDurationMs: Math.round(fields.minDurationSec * 1000),
    bgmPolicy: fields.bgmPolicy,
    orientation: fields.orientation,
    allowReplay: fields.allowReplay,
    actionLabel: fields.actionLabel.trim(),
    gameConfig: gameConfig.value,
  };
  const usesAnswer = fields.judgeMode === "answer";
  return {
    ...payload,
    minigame,
    acceptedAnswers: usesAnswer ? payload.acceptedAnswers : [],
    fuzzyMatch: usesAnswer && values.fuzzyMatch === true,
  };
}

export function minigamePreviewConfig(value: unknown): GameMinigameConfig {
  const fields = isRecord(value) ? value : {};
  const entry = parseMinigameEntryUrl(isText(fields.entryUrl) ? fields.entryUrl : "");
  const judgeMode = fields.judgeMode === "score" || fields.judgeMode === "answer" ? fields.judgeMode : "result";
  const parsed = Object.hasOwn(fields, "gameConfigText")
    ? parseGameConfigText(isText(fields.gameConfigText) ? fields.gameConfigText : "")
    : null;
  const gameConfig = parsed ? (parsed.ok ? parsed.value : {}) : isRecord(fields.gameConfig) ? fields.gameConfig : {};
  return {
    entryUrl: entry?.entryUrl ?? "",
    slug: entry?.slug ?? "",
    versionHash: entry?.versionHash ?? "",
    judgeMode,
    minScore: judgeMode === "score" && isNumber(fields.minScore) ? fields.minScore : null,
    bgmPolicy: fields.bgmPolicy === "keep_host" ? "keep_host" : "pause_host",
    orientation: fields.orientation === "portrait" || fields.orientation === "landscape" ? fields.orientation : "any",
    allowReplay: fields.allowReplay !== false,
    actionLabel: isText(fields.actionLabel) ? fields.actionLabel.trim() : "",
    // 预览也会过滤误填进公开参数的保留字段。
    gameConfig: JSON.parse(JSON.stringify(gameConfig, (key, item) =>
      key === "minDurationMs" || key === "acceptedAnswers" ? undefined : item,
    )),
  };
}

export const MINIGAME_PROTOCOL_VERSION = 1;
export const MINIGAME_BOOT_TYPE = "starward:boot";
export const MINIGAME_CONNECT_TYPE = "starward:connect";
export const JSAPI_VERSION = 1;
export const JSAPI_UI_REQUEST_EXIT = "ui.requestExit";

export type PreviewCapabilities = { inGameCooldown: boolean; inGameRetry: boolean; customExit: boolean };
export type PreviewSubmitPayload = {
  outcome: "passed" | "failed";
  score?: number;
  answer?: string;
  summary?: string;
  durationMs?: number;
  stats?: Record<string, string | number>;
};
type ExitPayload = { reason?: "user_cancel" | "completed" | "error"; message?: string };
export type GameMessage =
  | { type: "game:ready"; payload: { capabilities: PreviewCapabilities } }
  | { type: "game:submit"; requestId: string; payload: PreviewSubmitPayload }
  | { type: "game:jsapi"; requestId: string; payload: { method: string; params?: Record<string, unknown> } }
  | { type: "game:exit"; payload: ExitPayload }
  | { type: "game:event"; payload: { name: string; payload?: Record<string, unknown> } };

const jsapiMethodName = /^[a-z][a-z0-9]*(?:\.[a-z][a-zA-Z0-9]*)+$/;
const isIdentifier = (value: unknown): value is string => isText(value) && value.trim().length > 0;
const optional = (value: unknown, check: (value: unknown) => boolean) => value === undefined || check(value);

export function parseMinigameBootMessage(raw: unknown) {
  return isRecord(raw) && raw.type === MINIGAME_BOOT_TYPE && raw.protocolVersion === MINIGAME_PROTOCOL_VERSION
    ? { type: MINIGAME_BOOT_TYPE, protocolVersion: MINIGAME_PROTOCOL_VERSION }
    : null;
}

export function parseMinigameGameMessage(raw: unknown): GameMessage | null {
  if (!isRecord(raw) || !isRecord(raw.payload)) return null;
  const { payload, requestId, type } = raw;
  switch (type) {
    case "game:ready": {
      const { capabilities } = payload;
      if (!isRecord(capabilities)) return null;
      const { inGameCooldown, inGameRetry, customExit = false } = capabilities;
      return typeof inGameCooldown === "boolean" && typeof inGameRetry === "boolean" && typeof customExit === "boolean"
        ? { type, payload: { capabilities: { inGameCooldown, inGameRetry, customExit } } }
        : null;
    }
    case "game:submit":
      return isIdentifier(requestId) && (payload.outcome === "passed" || payload.outcome === "failed") &&
        optional(payload.score, isNumber) && optional(payload.answer, isText) && optional(payload.summary, isText) &&
        optional(payload.durationMs, (value) => isNumber(value) && value >= 0) &&
        optional(payload.stats, (value) => isRecord(value) && Object.values(value).every((item) => isNumber(item) || isText(item)))
        ? { type, requestId, payload: payload as PreviewSubmitPayload }
        : null;
    case "game:jsapi": {
      const { method, params } = payload;
      if (!isIdentifier(requestId) || requestId.length > 100 ||
        !isText(method) || method.length > 80 || jsapiMethodName.exec(method)?.[0] !== method ||
        (params !== undefined && !isRecord(params))) return null;
      return { type, requestId, payload: params === undefined ? { method } : { method, params } };
    }
    case "game:exit":
      return optional(payload.reason, (value) => value === "user_cancel" || value === "completed" || value === "error") && optional(payload.message, isText)
        ? { type, payload: payload as ExitPayload }
        : null;
    case "game:event":
      return isIdentifier(payload.name) && (payload.payload === undefined || isRecord(payload.payload))
        ? { type, payload: { name: payload.name, payload: payload.payload } }
        : null;
    default:
      return null;
  }
}

export type PreviewPenalty = "none" | "cooldown" | "lock";
export type PreviewHostState = { wrongCount: number; cooldownUntil: string | null; locked: boolean; serverTime: string };
export type PreviewSubmitAck = PreviewHostState & {
  result: "correct" | "incorrect" | "already_completed" | "rejected";
  reason?: "LOCKED" | "COOLING_DOWN" | "MIN_DURATION_NOT_MET" | "INVALID_INPUT";
  hostWillClose: boolean;
};

type PreviewJudgeOptions = Pick<MinigameFormFields, "judgeMode" | "minScore"> & {
  nowMs: number;
  state?: Pick<PreviewHostState, "wrongCount" | "cooldownUntil" | "locked">;
  completed?: boolean;
  acceptedAnswers?: string[];
  fuzzyMatch?: boolean;
  penalty?: PreviewPenalty;
  capabilities?: Partial<PreviewCapabilities>;
  minDurationMs?: number;
  startedAtMs?: number;
};

function normalizeAnswer(value: string) {
  // 与服务端一致，先统一兼容字符，再移除空白和标点。
  return value.normalize("NFKC").replace(/[\p{White_Space}\p{Punctuation}]/gu, "").toLowerCase();
}

export function evaluatePreviewSubmit(payload: PreviewSubmitPayload, options: PreviewJudgeOptions): PreviewSubmitAck {
  const { nowMs, state, completed, judgeMode, minScore, minDurationMs = 0, startedAtMs = nowMs } = options;
  const cooldownUntil = state?.cooldownUntil && Date.parse(state.cooldownUntil) > nowMs ? state.cooldownUntil : null;
  const current = { wrongCount: state?.wrongCount ?? 0, locked: state?.locked ?? false, cooldownUntil, serverTime: new Date(nowMs).toISOString() };
  if (completed) return { ...current, result: "already_completed", hostWillClose: true };
  if (current.locked) return { ...current, result: "rejected", reason: "LOCKED", hostWillClose: false };
  if (cooldownUntil) return { ...current, result: "rejected", reason: "COOLING_DOWN", hostWillClose: false };

  let correct = false;
  const tooSoon = payload.outcome === "passed" && nowMs - startedAtMs < minDurationMs;
  if (payload.outcome === "passed" && !tooSoon) {
    if (judgeMode === "result") correct = true;
    if (judgeMode === "score") correct = isNumber(payload.score) && isNumber(minScore) && payload.score >= minScore;
    if (judgeMode === "answer") {
      if (!payload.answer?.trim()) return { ...current, result: "rejected", reason: "INVALID_INPUT", hostWillClose: false };
      const answer = normalizeAnswer(payload.answer);
      const expected = cleanAcceptedAnswers(options.acceptedAnswers).map(normalizeAnswer);
      correct = options.fuzzyMatch
        ? expected.length > 0 && expected.every((keyword) => keyword !== "" && answer.includes(keyword))
        : expected.includes(answer);
    }
  }
  if (correct) return { ...current, result: "correct", hostWillClose: true };

  const wrongCount = current.wrongCount + 1;
  const nextCooldown = options.penalty === "cooldown" ? new Date(nowMs + 10_000).toISOString() : null;
  return {
    ...current,
    wrongCount,
    cooldownUntil: nextCooldown,
    locked: options.penalty === "lock" && wrongCount >= 2,
    result: "incorrect",
    ...(tooSoon ? { reason: "MIN_DURATION_NOT_MET" as const } : {}),
    hostWillClose: nextCooldown !== null && options.capabilities?.inGameCooldown !== true,
  };
}
