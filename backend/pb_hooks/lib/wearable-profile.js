const db = require("./db.js");
const r = require("./rules.js");
const { only } = require("./extra-validation.js");
const table = "game_wearable_profiles";
const defaults = { autoSeconds: 8, pulseMs: 1800, pulse: true, finale: true, vibration: true };
const fields = ["status", "captionMode", "milestoneDate", "milestoneLabel", "radarLabel", "radarTone"];
const tones = ["idle", "aurora", "amethyst", "gold"];

function invalid(message) { r.fail("INVALID_INPUT", message); }

function singleLine(value, name, max) {
  const text = r.text(value ?? "", name, max, false);
  if (/[\x00-\x1f\x7f\u2028\u2029\u202a-\u202e\u2066-\u2069]/.test(text))
    invalid(name + "只支持单行文本");
  return text;
}

function task(app, player, id, now) {
  const row = db.maybe(app, "game_assignments",
    "id={:id} && player={:player} && status!='cancelled' && session.status='published'", { id, player });
  return row && (row.getString("status") === "completed" || !row.getString("endsAt") ||
    Date.parse(row.getString("endsAt")) > now) ? row : null;
}

function effects(input) {
  only(input, Object.keys(defaults), "反馈设置");
  const value = { ...defaults, ...input };
  if (value.autoSeconds !== 0) r.integer(value.autoSeconds, "自动同步秒数", 3, 30);
  r.integer(value.pulseMs, "脉冲时长", 800, 4000);
  for (const key of ["vibration", "pulse", "finale"])
    if (typeof value[key] !== "boolean") invalid("反馈开关格式错误");
  return value;
}

function validate(app, player, input) {
  only(input, [...fields, "radarOverrides", "effects"], "腕上档案");
  const status = input.status ?? "active", captionMode = input.captionMode ?? "rank";
  if (!["active", "disabled"].includes(status) || !["rank", "label", "hidden"].includes(captionMode))
    invalid("档案状态或纪念页副标题无效");
  const milestoneDate = singleLine(input.milestoneDate, "纪念日", 10);
  if (milestoneDate && (!/^\d{4}-\d{2}-\d{2}$/.test(milestoneDate) || milestoneDate.startsWith("0000") ||
      !Number.isFinite(Date.parse(milestoneDate + "T00:00:00Z")) ||
      new Date(milestoneDate + "T00:00:00Z").toISOString().slice(0, 10) !== milestoneDate))
    invalid("请填写真实的日历日期");
  const milestoneLabel = singleLine(input.milestoneLabel, "纪念日名称", 8);
  if (captionMode === "label" && !milestoneLabel) invalid("请填写纪念日名称");
  const radarLabel = singleLine(input.radarLabel, "雷达短语", 8);
  const radarTone = input.radarTone ?? "idle";
  if (!tones.includes(radarTone)) invalid("雷达颜色无效");
  const seen = new Set();
  const radarOverrides = r.list(input.radarOverrides ?? [], "任务雷达", 32).map((item) => {
    only(item, ["assignment", "tone", "label"], "任务雷达");
    const assignment = r.text(item.assignment, "任务", 100);
    if (seen.has(assignment) || !tones.includes(item.tone)) invalid("请检查任务重复及雷达颜色");
    if (!task(app, player, assignment, Date.now())) invalid("请选择此玩家的有效任务");
    seen.add(assignment);
    return { assignment, tone: item.tone, label: singleLine(item.label, "任务短语", 8) };
  });
  return { status, captionMode, milestoneDate, milestoneLabel, radarLabel, radarTone, radarOverrides,
    effects: effects(input.effects ?? {}) };
}

function read(app, player) {
  const row = db.maybe(app, table, "player={:player}", { player });
  if (!row) return { ...validate(app, player, {}), revision: 0 };
  const value = db.pick(row, fields, ["effects", "radarOverrides"]);
  return { ...value, effects: { ...defaults, ...value.effects }, radarOverrides: value.radarOverrides || [],
    revision: row.getInt("revision") };
}

function save(app, actor, player, body) {
  only(body, ["requestId", "expectedRevision", "profile"], "保存档案");
  const current = read(app, player);
  if (r.integer(body.expectedRevision, "档案版本") !== current.revision)
    r.fail("EDIT_CONFLICT", "档案已更新，请刷新后重试", 409);
  const next = validate(app, player, body.profile);
  const values = { ...next, revision: current.revision + 1 };
  let row;
  if (!current.id) row = db.create(app, table, { player, ...values });
  else {
    row = db.get(app, table, current.id);
    for (const name of Object.keys(values)) row.set(name, values[name]);
    app.save(row);
  }
  db.audit(app, actor, "wearable_profile", row, "", body.requestId, {
    revision: values.revision, changed: Object.keys(next).filter(k => r.canonical(current[k]) !== r.canonical(next[k])),
  });
  return { id: row.id, revision: values.revision };
}

function resolve(app, player, profile, assignment, now) {
  const dto = { v: 1, player, enabled: profile.status === "active" };
  if (!dto.enabled) return dto;
  dto.captionMode = profile.captionMode;
  dto.effects = profile.effects;
  dto.milestone = { date: profile.milestoneDate, label: profile.milestoneLabel };
  const overrides = profile.radarOverrides;
  const selected = assignment && Array.isArray(overrides) &&
    overrides.find(item => item && item.assignment === assignment);
  dto.radar = selected && task(app, player, assignment, now)
    ? { label: selected.label, tone: selected.tone }
    : { label: profile.radarLabel, tone: profile.radarTone };
  return dto;
}

module.exports = { table, read, save, resolve, task, singleLine };
