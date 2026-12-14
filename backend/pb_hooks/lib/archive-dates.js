const db = require(`${__hooks}/lib/db.js`);
const r = require(`${__hooks}/lib/rules.js`);
const { onlyFields } = require(`${__hooks}/lib/clues.js`);
const table = "game_archive_dates";
const actual = { mode: "actual" };

function available(app) {
  try {
    app.findCollectionByNameOrId(table);
    return true;
  } catch (_) {
    // Old databases are also served during the upgrade rehearsal.
    return false;
  }
}

function validate(value) {
  r.object(value, "日期展示");
  if (value.mode === "custom") {
    onlyFields(value, ["mode", "date"], "纪念日期");
    const date = value.date;
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith("0000") ||
        !Number.isFinite(Date.parse(date + "T00:00:00Z")) ||
        new Date(date + "T00:00:00Z").toISOString().slice(0, 10) !== date)
      r.fail("INVALID_INPUT", "请指定有效的纪念日期（YYYY-MM-DD）");
  } else {
    onlyFields(value, ["mode"], "日期展示");
    if (value.mode !== "actual" && value.mode !== "hidden")
      r.fail("INVALID_INPUT", "未知的日期展示方式");
  }
  return value;
}

function policy(mode, day) {
  if (!mode || mode === "inherit") return null;
  return mode === "custom" ? { mode, date: day } : { mode };
}
function read(row) {
  return row ? policy(row.getString("mode"), row.getString("day")) : null;
}
function sessionDefaults(app) {
  const values = new Map();
  if (available(app)) {
    for (const row of db.all(app, table, "session!=''", {}, "id"))
      values.set(row.getString("session"), read(row));
  }
  return values;
}
function sessionDefault(app, id) {
  return available(app) ? read(db.maybe(app, table, "session={:id}", { id })) : null;
}

// Read only authorized result IDs, after selection and pagination. No per-item detail requests.
function decorate(app, items, scope, admin = false) {
  if (!items.length || !available(app)) return items;
  const reward = scope === "playerReward";
  const key = (item) => scope === "archive" ? item.assignmentId : item.id;
  const result = arrayOf(new DynamicModel({
    id: "", sessionMode: "", sessionDay: "", taskMode: "", taskDay: "",
    rewardMode: "", rewardDay: "", revision: 0,
  }));
  const query = `SELECT ${reward ? "g" : "a"}.id AS id,
    COALESCE(s.mode,'') AS sessionMode, COALESCE(s.day,'') AS sessionDay,
    COALESCE(t.mode,'') AS taskMode, COALESCE(t.day,'') AS taskDay,
    ${reward ? "COALESCE(p.mode,'') AS rewardMode, COALESCE(p.day,'') AS rewardDay," : ""}
    COALESCE(${reward ? "p" : "t"}.revision,0) AS revision
    FROM ${reward ? `game_player_rewards g
      LEFT JOIN game_assignments a ON a.id=g.assignment AND a.player=g.player
      LEFT JOIN game_archive_dates p ON p.playerReward=g.id AND p.playerReward!=''` : "game_assignments a"}
    LEFT JOIN game_archive_dates t ON t.assignment=a.id AND t.assignment!=''
    LEFT JOIN game_archive_dates s ON s.session=a.session AND s.session!=''
    WHERE ${reward ? "g" : "a"}.id IN (SELECT value FROM json_each({:ids}))`;
  app.db().newQuery(query).bind({ ids: JSON.stringify([...new Set(items.map(key))]) }).all(result);
  const byId = new Map(Array.from(result, (row) => [row.id, row]));
  for (const item of items) {
    const row = byId.get(key(item));
    if (!row) continue;
    const session = policy(row.sessionMode, row.sessionDay) || actual;
    const task = policy(row.taskMode, row.taskDay);
    const inherited = reward ? task || session : session;
    const override = reward ? policy(row.rewardMode, row.rewardDay) : task;
    const effective = override || inherited;
    if (admin) item.dateSettings = { override, inherited, revision: row.revision };
    else if (effective.mode !== "actual") item.dateDisplay = effective;
  }
  return items;
}

function save(app, target, id, value, expectedRevision) {
  if (!available(app)) r.fail("BACKEND_NOT_READY", "日期展示配置尚未迁移", 409);
  const next = value === null && target !== "session" ? null : validate(value);
  const row = db.maybe(app, table, `${target}={:id}`, { id });
  const revision = row ? row.getInt("revision") : 0;
  if (expectedRevision !== undefined && revision !== expectedRevision)
    r.fail("EDIT_CONFLICT", "日期展示已被修改，请刷新后重试", 409);
  const before = read(row);
  const fields = { mode: next ? next.mode : "inherit", day: (next && next.date) || "", revision: revision + 1 };
  if (!row) {
    if (next && (next.mode !== "actual" || target !== "session"))
      db.create(app, table, { [target]: id, ...fields });
  } else {
    for (const name of Object.keys(fields)) row.set(name, fields[name]);
    app.save(row);
  }
  return { before, after: next };
}

function change(app, actor, target, record, body, reason) {
  onlyFields(body, ["action", "reason", "requestId", "dateDisplay", "expectedRevision"], "日期展示");
  const revision = r.integer(body.expectedRevision, "日期展示版本");
  const diff = save(app, target, record.id, body.dateDisplay, revision);
  db.audit(app, actor, "date_display", record, reason, body.requestId, diff);
  return { id: record.id };
}

module.exports = { sessionDefault, sessionDefaults, decorate, save, change };
