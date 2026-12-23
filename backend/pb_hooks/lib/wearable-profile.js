const db = require("./db.js");
const r = require("./rules.js");
const { only } = require("./extra-validation.js");
const { annualTarget } = require("./recurrence.js");
const milestones = require("./milestones.js");
const table = "game_wearable_profiles";
const defaults = { autoSeconds: 8, pulseMs: 1800, pulse: true, finale: true, vibration: true };
const fields = ["status", "captionMode", "radarLabel", "radarTone"];
const tones = ["idle", "aurora", "amethyst", "gold"];
const iconNames = ["orbit", "heart", "moon", "rings", "compass", "comet", "planet", "letter", "gem", "bloom"];
const iconScenes = ["home", "radar", "waiting", "ready", "pending", "pulse"];

function invalid(message) { r.fail("INVALID_INPUT", message); }

function optionalIcon(value) {
  if (value == null || value === "") return "";
  if (!iconNames.includes(value)) invalid("请选择支持的腕上图标");
  return value;
}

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
  only(input, [...Object.keys(defaults), "icons"], "反馈设置");
  const value = { ...defaults, ...input };
  delete value.icons;
  if (input.icons != null) {
    only(input.icons, iconScenes, "场景图标");
    const icons = {};
    for (const scene of iconScenes) {
      const icon = optionalIcon(input.icons[scene]);
      if (icon) icons[scene] = icon;
    }
    if (Object.keys(icons).length) value.icons = icons;
  }
  if (value.autoSeconds !== 0) r.integer(value.autoSeconds, "自动同步秒数", 3, 30);
  r.integer(value.pulseMs, "脉冲时长", 800, 4000);
  for (const key of ["vibration", "pulse", "finale"])
    if (typeof value[key] !== "boolean") invalid("反馈开关格式错误");
  return value;
}

function validate(app, player, input, current) {
  only(input, [...fields, "milestoneDate", "milestoneLabel", "milestoneType", "milestoneRepeat", "radarOverrides", "effects"], "腕上档案");
  const status = input.status ?? "active", captionMode = input.captionMode ?? "rank";
  if (!["active", "disabled"].includes(status) || !["rank", "label", "hidden"].includes(captionMode))
    invalid("档案状态或纪念页副标题无效");
  // Old forms post their entire snapshot. Accept an echo, never a stale overwrite.
  if ((input.milestoneRepeat !== undefined && input.milestoneRepeat !== current.milestoneRepeat) ||
      (input.milestoneType !== undefined && input.milestoneType !== current.milestoneType) ||
      (input.milestoneDate !== undefined && milestones.validateDate(input.milestoneDate) !== current.milestoneDate) ||
      (input.milestoneLabel !== undefined && input.milestoneLabel !== current.milestoneLabel))
    r.fail("EDIT_CONFLICT", "纪念日已独立管理，请刷新后到纪念日页面修改", 409);
  if (captionMode === "label" && !current.milestoneLabel) invalid("请先在纪念日页面填写名称");
  const radarLabel = singleLine(input.radarLabel, "雷达短语", 8);
  const radarTone = input.radarTone ?? "idle";
  if (!tones.includes(radarTone)) invalid("雷达颜色无效");
  const seen = new Set();
  const radarOverrides = r.list(input.radarOverrides ?? [], "任务雷达", 32).map((item) => {
    only(item, ["assignment", "tone", "label", "icon"], "任务雷达");
    const assignment = r.text(item.assignment, "任务", 100);
    if (seen.has(assignment) || !tones.includes(item.tone)) invalid("请检查任务重复及雷达颜色");
    if (!task(app, player, assignment, Date.now())) invalid("请选择此玩家的有效任务");
    seen.add(assignment);
    const icon = optionalIcon(item.icon);
    return { assignment, tone: item.tone, label: singleLine(item.label, "任务短语", 8), ...(icon ? { icon } : {}) };
  });
  return { status, captionMode, radarLabel, radarTone, radarOverrides,
    effects: effects(input.effects ?? {}) };
}

function read(app, player) {
  const row = db.maybe(app, table, "player={:player}", { player });
  const { date, label, type, repeat } = milestones.primary(app, player);
  const projected = { milestoneDate: date, milestoneLabel: label, milestoneType: type, ...(repeat ? { milestoneRepeat: repeat } : {}) };
  if (!row) return { ...validate(app, player, {}, projected), ...projected, revision: 0 };
  const value = db.pick(row, fields, ["effects", "radarOverrides"]);
  if (!label && value.captionMode === "label") value.captionMode = "rank";
  return { ...value, ...projected, effects: { ...defaults, ...value.effects }, radarOverrides: value.radarOverrides || [],
    revision: row.getInt("revision") };
}

function save(app, actor, player, body) {
  only(body, ["requestId", "expectedRevision", "profile"], "保存档案");
  const current = read(app, player);
  if (r.integer(body.expectedRevision, "档案版本") !== current.revision)
    r.fail("EDIT_CONFLICT", "档案已更新，请刷新后重试", 409);
  const next = validate(app, player, body.profile, current);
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

function resolve(app, player, profile, assignment, now, typedDates, recurrence) {
  const dto = { v: 1, player, enabled: profile.status === "active" };
  if (!dto.enabled) return dto;
  dto.captionMode = profile.captionMode;
  dto.effects = profile.effects;
  const countdown = profile.milestoneType === "countdown";
  dto.milestone = { date: countdown && !typedDates ? "" : profile.milestoneDate, label: profile.milestoneLabel };
  if (typedDates) dto.milestone.type = profile.milestoneType;
  if (typedDates && profile.milestoneRepeat) {
    if (recurrence) dto.milestone.repeat = profile.milestoneRepeat;
    else dto.milestone.date = annualTarget(profile.milestoneDate, profile.milestoneRepeat, now);
  }
  const overrides = profile.radarOverrides;
  const selected = assignment && Array.isArray(overrides) &&
    overrides.find(item => item && item.assignment === assignment);
  const override = selected && task(app, player, assignment, now) ? selected : null;
  dto.radar = override ? { label: override.label, tone: override.tone }
    : { label: profile.radarLabel, tone: profile.radarTone };
  const icon = override?.icon || profile.effects.icons?.radar;
  if (icon) dto.radar.icon = icon;
  return dto;
}

module.exports = { table, read, save, resolve, task, singleLine, optionalIcon };
