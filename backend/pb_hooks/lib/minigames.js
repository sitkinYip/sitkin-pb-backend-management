const db = require(`${__hooks}/lib/db.js`);
const r = require(`${__hooks}/lib/rules.js`);
const { bytes } = require(`${__hooks}/lib/extra-validation.js`);
const questionSettings = require(`${__hooks}/lib/question-settings.js`);

const configs = "game_question_minigames";
const attempts = "game_minigame_attempts";
const entryPattern = /^https:\/\/games\.sitkin\.top\/minigames\/([a-z0-9][a-z0-9-]{1,47})\/([a-f0-9]{10})\/index\.html$/;

function available(app) {
  try {
    app.findCollectionByNameOrId(configs);
    app.findCollectionByNameOrId(attempts);
    const kind = app.findCollectionByNameOrId("game_questions").fields.getByName("kind");
    return Boolean(kind && Array.from(kind.values).includes("minigame"));
  } catch {
    return false;
  }
}
function requireAvailable(app) {
  if (!available(app))
    r.fail("BACKEND_NOT_READY", "小游戏功能尚未完成迁移", 409);
}
function plainObject(value, name) {
  r.object(value, name);
  if (Object.getPrototypeOf(value) !== Object.prototype)
    r.fail("INVALID_INPUT", `${name}须为普通对象`);
  return value;
}
function score(value, name) {
  if (!Number.isFinite(value) || value < -1e9 || value > 1e9)
    r.fail("INVALID_INPUT", `${name}须为 -1000000000～1000000000 的有限数字`);
  return value;
}
function trimmedText(value, name, max) {
  return r.text(typeof value === "string" ? value.trim() : value, name, max, false);
}
function parseEntryUrl(entryUrl) {
  const match = typeof entryUrl === "string" && entryPattern.exec(entryUrl);
  if (!match || match[0] !== entryUrl)
    r.fail("INVALID_INPUT", "小游戏入口须为 games.sitkin.top 上带版本哈希的 index.html");
  return { entryUrl, slug: match[1], versionHash: match[2] };
}
function normalizeSettings(raw) {
  const {
    judgeMode,
    bgmPolicy = "pause_host",
    orientation = "any",
    allowReplay = true,
    actionLabel = "",
    gameConfig = {},
    minDurationMs = 0,
  } = raw;
  if (!["result", "score", "answer"].includes(judgeMode))
    r.fail("INVALID_INPUT", "小游戏判题模式无效");
  if (!["pause_host", "keep_host"].includes(bgmPolicy))
    r.fail("INVALID_INPUT", "小游戏背景音乐策略无效");
  if (!["any", "portrait", "landscape"].includes(orientation))
    r.fail("INVALID_INPUT", "小游戏屏幕方向无效");
  if (typeof allowReplay !== "boolean")
    r.fail("INVALID_INPUT", "小游戏重玩开关须为布尔值");
  plainObject(gameConfig, "游戏参数");
  if (bytes(gameConfig) > 32768)
    r.fail("INVALID_INPUT", "游戏参数不能超过 32768 字节");
  return {
    judgeMode,
    minScore: judgeMode === "score" ? score(raw.minScore, "最低分数") : null,
    minDurationMs: r.integer(minDurationMs, "最短挑战耗时", 0, 3600000),
    bgmPolicy,
    orientation,
    allowReplay,
    actionLabel: trimmedText(actionLabel, "开局按钮文案", 30),
    gameConfig,
  };
}
function normalizeConfig(raw) {
  plainObject(raw, "小游戏配置");
  return { ...parseEntryUrl(raw.entryUrl), ...normalizeSettings(raw) };
}
function configRecord(app, questionId) {
  return db.maybe(app, configs, "question={:id}", { id: questionId });
}
function adminConfig(app, questionId) {
  requireAvailable(app);
  const row = configRecord(app, questionId);
  if (!row) r.fail("BACKEND_NOT_READY", "小游戏题目尚未配置", 409);
  return {
    entryUrl: row.getString("entryUrl"),
    slug: row.getString("slug"),
    versionHash: row.getString("versionHash"),
    judgeMode: row.getString("judgeMode"),
    minScore: db.json(row, "minScore"),
    minDurationMs: row.getInt("minDurationMs"),
    bgmPolicy: row.getString("bgmPolicy"),
    orientation: row.getString("orientation"),
    allowReplay: row.getBool("allowReplay"),
    actionLabel: row.getString("actionLabel"),
    gameConfig: db.json(row, "gameConfig", {}),
  };
}
function publicConfig(app, questionId) {
  const { minDurationMs, ...config } = adminConfig(app, questionId);
  return config;
}
function saveConfig(app, questionId, config) {
  const row = configRecord(app, questionId);
  if (!config) {
    if (row) app.delete(row);
  } else if (row) {
    for (const name of Object.keys(config)) row.set(name, config[name]);
    app.save(row);
  } else db.create(app, configs, { question: questionId, ...config });
}
function requireStartCapacity(app, { assignmentId, sessionLevelId, playerId }, nowMs) {
  const recent = app.findRecordsByFilter(
    attempts,
    "assignment={:a} && sessionLevel={:l} && player={:p} && startedAt>{:since}",
    "-startedAt",
    20,
    0,
    { a: assignmentId, l: sessionLevelId, p: playerId, since: new Date(nowMs - 60000).toISOString().replace("T", " ") },
  );
  if (recent.length >= 20)
    r.fail("RATE_LIMITED", "开局过于频繁，请稍后再试", 429);
}
function issueAttempt(app, { playerId, assignmentId, sessionLevelId, questionId, effectiveFromIso }) {
  const startedAt = db.now();
  const effectiveFrom = effectiveFromIso && Date.parse(effectiveFromIso) > Date.parse(startedAt)
    ? effectiveFromIso
    : startedAt;
  return db.create(app, attempts, {
    token: $security.randomString(48),
    player: playerId,
    assignment: assignmentId,
    sessionLevel: sessionLevelId,
    question: questionId,
    startedAt,
    effectiveFrom,
    expiresAt: new Date(Date.parse(effectiveFrom) + 2 * 60 * 60 * 1000).toISOString(),
  });
}
function rotateAttempt(app, scope, progress) {
  if (progress.getBool("locked")) return null;
  return issueAttempt(app, {
    ...scope,
    effectiveFromIso: progress.getString("cooldownUntil"),
  }).getString("token");
}
function validateAttempt(app, token, { playerId, assignmentId, sessionLevelId, questionId, nowMs }) {
  const row = db.maybe(app, attempts, "token={:token}", { token });
  if (
    !row ||
    row.getString("player") !== playerId ||
    row.getString("assignment") !== assignmentId ||
    row.getString("sessionLevel") !== sessionLevelId ||
    row.getString("question") !== questionId ||
    row.getString("consumedAt") !== "" ||
    !(Date.parse(row.getString("expiresAt")) > nowMs)
  )
    r.fail("INVALID_ATTEMPT", "挑战票据已失效，请重新开始", 409);
  return row;
}
function normalizeSubmission(raw, judgeMode) {
  plainObject(raw, "小游戏提交");
  const { attemptToken, outcome, summary = "" } = raw;
  r.text(attemptToken, "挑战票据", 128);
  if (!["passed", "failed"].includes(outcome))
    r.fail("INVALID_INPUT", "小游戏结果无效");
  let stats = null;
  if (raw.stats !== undefined) {
    stats = plainObject(raw.stats, "游戏统计");
    const entries = Object.entries(stats);
    if (
      entries.length > 16 ||
      entries.some(([key, value]) =>
        key.length > 40 ||
        !(Number.isFinite(value) || (typeof value === "string" && value.length <= 80)),
      )
    )
      r.fail("INVALID_INPUT", "游戏统计的条数、名称或数值超出限制");
  }
  const answer = raw.answer === undefined
    ? ""
    : r.text(raw.answer, "机关答案", 4000, false);
  return {
    attemptToken,
    outcome,
    answer: judgeMode === "answer" ? answer : "",
    score: raw.score === undefined ? null : score(raw.score, "游戏得分"),
    summary: trimmedText(summary, "结果摘要", 120),
    durationMs: raw.durationMs === undefined
      ? null
      : r.integer(raw.durationMs, "游戏耗时", 0, 86400000),
    stats,
  };
}
function judge(app, config, attempt, sub, fallbackAnswer, nowMs) {
  const serverDurationMs = Math.max(0, nowMs - Date.parse(attempt.getString("effectiveFrom")));
  const passed = sub.outcome === "passed";
  const answer = config.judgeMode === "answer" ? sub.answer || fallbackAnswer : "";
  let isCorrect = false;
  let rejectedReason;
  if (passed && serverDurationMs < config.minDurationMs) {
    rejectedReason = "MIN_DURATION_NOT_MET";
  } else if (passed && config.judgeMode === "answer") {
    r.text(answer, "机关答案", 4000);
    const questionId = attempt.getString("question");
    const key = db.maybe(app, "game_answer_keys", "question={:id}", { id: questionId });
    const settings = questionSettings.read(app, questionId);
    isCorrect = r.correct(
      "text", answer, db.json(key, "acceptedAnswers", []), settings.answerMatchMode,
    );
  } else if (passed) {
    isCorrect = config.judgeMode === "result" ||
      (typeof sub.score === "number" && sub.score >= config.minScore);
  }
  attempt.set("consumedAt", db.now());
  app.save(attempt);
  return {
    isCorrect,
    answer: answer || sub.summary || sub.outcome,
    rulesRevision: "minigame-v1:" + config.judgeMode,
    meta: {
      outcome: sub.outcome,
      score: sub.score,
      summary: sub.summary,
      durationMs: sub.durationMs,
      serverDurationMs,
      stats: sub.stats,
      attemptId: attempt.id,
      ...(rejectedReason ? { rejectedReason } : {}),
    },
  };
}
function publicMeta({ outcome, score, summary, durationMs, stats }) {
  return { outcome, score, summary, durationMs, stats };
}

module.exports = {
  available,
  requireAvailable,
  parseEntryUrl,
  normalizeSettings,
  normalizeConfig,
  adminConfig,
  publicConfig,
  saveConfig,
  requireStartCapacity,
  issueAttempt,
  rotateAttempt,
  validateAttempt,
  normalizeSubmission,
  judge,
  publicMeta,
};
