const { validRepeat, annualTarget } = require("./recurrence.js");
const db = require("./db.js");
const r = require("./rules.js");
const { only } = require("./extra-validation.js");
const calendars = "game_milestone_calendars";
const dates = "game_milestones";
const limit = 32;

function ready(app) {
  try {
    app.findCollectionByNameOrId(calendars);
    if (!app.findCollectionByNameOrId(dates).fields.getByName("repeat")) throw new Error("missing recurrence field");
  } catch { r.fail("BACKEND_NOT_READY", "纪念日尚未完成迁移", 409); }
}

function read(app, player, activeOnly = false) {
  ready(app);
  const calendar = db.maybe(app, calendars, "player={:player}", { player });
  const records = calendar ? db.all(app, dates, "calendar={:calendar}" + (activeOnly ? " && enabled=true" : ""),
    { calendar: calendar.id }, "position,id") : [];
  const items = records.map(row => ({ id: row.id, date: row.getString("day"), label: row.getString("label"),
    type: row.getString("kind"), ...(row.getString("repeat") ? { repeat: row.getString("repeat") } : {}),
    ...(activeOnly ? {} : { enabled: row.getBool("enabled") }) }));
  return { player, items, defaultId: items.find(item => item.enabled !== false)?.id ?? "",
    revision: calendar?.getInt("revision") ?? 0, legacyCaption: calendar?.getString("legacyCaption") ?? "" };
}

function mine(e) {
  const player = db.actor(e.app, e).id;
  const { items, defaultId } = read(e.app, player, true);
  if (e.requestInfo().query.recurrence !== "1") {
    const now = Date.now();
    for (const item of items) {
      if (!item.repeat) continue;
      item.date = annualTarget(item.date, item.repeat, now);
      delete item.repeat;
    }
  }
  return { v: 1, player, items, defaultId };
}

function primary(app, player) {
  const calendar = read(app, player, true);
  return calendar.items[0] ?? { date: "", label: calendar.legacyCaption, type: "anniversary" };
}

function players(app) {
  return { items: db.all(app, "game_players", "", {}, "account,id")
    .map(row => db.pick(row, ["account", "displayName", "status"])) };
}

function validateDate(value) {
  const day = r.text(value, "纪念日", 10, false);
  if (day && (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day.startsWith("0000") ||
      !Number.isFinite(Date.parse(day + "T00:00:00Z")) ||
      new Date(day + "T00:00:00Z").toISOString().slice(0, 10) !== day))
    r.fail("INVALID_INPUT", "请填写真实的日历日期");
  return day;
}

function validate(item, existing) {
  only(item, ["id", "type", "date", "label", "enabled", "repeat"], "纪念日");
  const id = item.id === undefined ? "" : r.text(item.id, "纪念日标识", 15);
  const date = validateDate(item.date);
  const label = r.text(item.label, "纪念日名称", 8, false);
  if (!date || typeof item.enabled !== "boolean" || !["anniversary", "countdown"].includes(item.type))
    r.fail("INVALID_INPUT", "请检查日期、类型及启用状态");
  if (/[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]/.test(label))
    r.fail("INVALID_INPUT", "纪念日名称只支持单行文本");
  const record = existing.get(id);
  if (id && !record) r.fail("INVALID_INPUT", "纪念日编号重复或无效");
  const previous = record?.getString("repeat") ?? "";
  if (previous && item.repeat === undefined && (date !== record.getString("day") || item.type !== record.getString("kind")))
    r.fail("INVALID_INPUT", "请刷新管理端后再修改循环日期");
  const repeat = item.repeat === undefined ? previous : item.repeat;
  if (repeat !== "" && !validRepeat(date, item.type, repeat))
    r.fail("INVALID_INPUT", "每年循环需使用倒数日，参照日期须在 1900 至 2100 年内");
  if (record) existing.delete(id);
  return { record, day: date, label, kind: item.type, repeat, enabled: item.enabled };
}

function save(app, actor, player, body) {
  ready(app);
  if (db.get(app, "game_players", player).getString("status") !== "active")
    r.fail("INVALID_INPUT", "玩家已停用");
  const calendar = db.maybe(app, calendars, "player={:player}", { player }) ??
    new Record(app.findCollectionByNameOrId(calendars));
  const revision = calendar.getInt("revision");
  if (r.integer(body.expectedRevision, "纪念日版本") !== revision)
    r.fail("EDIT_CONFLICT", "纪念日已更新，请刷新后重试", 409);
  const records = revision ? db.all(app, dates, "calendar={:calendar}", { calendar: calendar.id }, "position,id") : [];
  const existing = new Map(records.map(row => [row.id, row]));
  const items = r.list(body.items, "纪念日", limit).map(item => validate(item, existing));
  // Omitting a row by accident must not delete it. IDs are scoped to this player and revision.
  const removed = r.list(body.removedIds ?? [], "移除的纪念日", limit);
  if (removed.length !== existing.size || new Set(removed).size !== removed.length ||
      removed.some(id => !existing.has(id))) r.fail("INVALID_INPUT", "请核对要移除的纪念日");
  calendar.set("player", player);
  calendar.set("revision", revision + 1);
  calendar.set("legacyCaption", "");
  app.save(calendar);
  for (const id of removed) app.delete(existing.get(id));
  const collection = app.findCollectionByNameOrId(dates);
  items.forEach(({ record, ...values }, position) => {
    const row = record ?? new Record(collection);
    const fields = { ...values, calendar: calendar.id, position };
    if (record && Object.keys(fields).every(key => row.get(key) === fields[key])) return;
    for (const key of Object.keys(fields)) row.set(key, fields[key]);
    app.save(row);
  });
  db.audit(app, actor, "milestone_save", calendar, "", body.requestId, {
    revision: revision + 1, count: items.length, removed: removed.length,
  });
  return { revision: revision + 1 };
}

function admin(e, player, body) {
  if (e.request.method === "GET") {
    ready(e.app);
    if (!player) return players(e.app);
    db.get(e.app, "game_players", player);
    return read(e.app, player);
  }
  if (!player || e.request.method !== "POST") r.fail("NOT_FOUND", "接口不存在", 404);
  only(body, ["requestId", "expectedRevision", "items", "removedIds"], "纪念日");
  return db.command(e, "milestones:" + player, body, true, (app, actor) => save(app, actor, player, body));
}

module.exports = { primary, mine, admin, players, validateDate };
