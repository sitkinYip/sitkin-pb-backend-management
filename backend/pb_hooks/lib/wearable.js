const db = require("./db.js");
const r = require("./rules.js");
const { only } = require("./extra-validation.js");
const milestones = require("./milestones.js");
const profiles = require("./wearable-profile.js");
const letters = require("./home-letters.js");
const table = "game_wearable_activations";
const open = "(status='pending' || status='triggered')";
const historyFields = ["homeLetter", "assignment", "status", "startsAt", "endsAt", "triggeredAt", "presentedAt", "revision"];
const leaseMs = 120000;

function ready(app) {
  try {
    app.findCollectionByNameOrId(table);
    app.findCollectionByNameOrId(profiles.table);
  } catch {
    r.fail("BACKEND_NOT_READY", "腕上星环尚未完成迁移", 409);
  }
}

function inAudience(letter, player) {
  return letter && letter.getString("status") === "published" && letter.getString("template") === "immersive" &&
    letter.getString("triggerMode") === "direct" && (letter.getString("audienceType") === "all" ||
      (letter.getString("audienceType") === "selected" && db.json(letter, "recipientIds", []).includes(player)));
}

function target(app, row) {
  return db.maybe(app, "game_home_letters", "id={:id}", { id: row.getString("homeLetter") });
}

function live(app, row, player, now, letter) {
  const assignment = row.getString("assignment");
  return (!row.getString("startsAt") || Date.parse(row.getString("startsAt")) <= now) &&
    (!row.getString("endsAt") || Date.parse(row.getString("endsAt")) > now) &&
    inAudience(letter, player) && (!assignment || (!letter.getString("actionUrl") && profiles.task(app, player, assignment, now))) &&
    letters.eligible(app, letter, player, now);
}

// Non-overlapping half-open windows. Only the earliest row ending after the
// requested instant can be the active event or the first scheduling conflict.
function nextEvent(app, player, instant) {
  return app.findRecordsByFilter(table, "player={:player} && " + open + " && (endsAt='' || endsAt>{:now})",
    "startsAt,id", 1, 0, { player, now: new Date(instant).toISOString().replace("T", " ") })[0];
}

function config(e) {
  const app = e.app, player = db.actor(app, e).id, now = Date.now();
  ready(app);
  const dto = profiles.resolve(app, player, profiles.read(app, player), e.requestInfo().query.assignmentId, now,
    e.requestInfo().query.milestoneTypes === "1", e.requestInfo().query.recurrence === "1");
  if (!dto.enabled) return dto;
  const row = nextEvent(app, player, now);
  if (row) {
    const letter = target(app, row);
    const times = [row.getString("startsAt"), row.getString("endsAt")].map(t => Date.parse(t)).filter(t => t > now);
    if (letter) for (const name of ["startsAt", "endsAt"]) {
      const time = Date.parse(letter.getString(name));
      if (time > now) times.push(time);
    }
    dto.refreshSeconds = Math.max(5, Math.ceil((Math.min(now + 300000, ...times) - now) / 1000));
    if (live(app, row, player, now, letter))
      dto.awakening = { key: row.id, letterId: row.getString("homeLetter"), assignmentId: row.getString("assignment") };
  }
  return dto;
}

function unavailable() { r.fail("WEARABLE_CLOSED", "觉醒活动不可用", 404); }

// One owner for a short time. A crashed client can recover, but another phone cannot
// simultaneously open the same letter. Never cache the letter in a command receipt.
function deliver(e, id, action, body) {
  only(body, ["claimId"], "觉醒确认");
  const claim = r.text(body.claimId, "本次展示标识", 64);
  if (!/^[a-zA-Z0-9_-]{16,64}$/.test(claim)) r.fail("INVALID_INPUT", "本次展示标识无效");
  const hash = $security.sha256(id + "/" + claim);
  let result;
  e.app.runInTransaction(app => {
    const player = db.actor(app, e).id, now = Date.now();
    ready(app);
    const row = db.maybe(app, table, "id={:id} && player={:player}", { id, player });
    if (!row || row.getString("status") === "revoked") unavailable();
    const status = row.getString("status"), owner = row.getString("claimHash") === hash;
    if (action === "presented") {
      // Only the holder can confirm what was already shown, including a delayed retry.
      if (!owner || !["triggered", "presented"].includes(status)) unavailable();
      result = { id, status: "presented" };
      if (status === "presented") return;
      row.set("status", "presented");
      row.set("presentedAt", db.now());
      row.set("leaseUntil", "");
    } else {
      if (!["pending", "triggered"].includes(status) || profiles.read(app, player).status !== "active" ||
          !live(app, row, player, now, target(app, row))) unavailable();
      if (status === "triggered" && !owner && Date.parse(row.getString("leaseUntil")) > now)
        r.fail("WEARABLE_BUSY", "此活动正在另一端打开", 409);
      result = letters.readOne(app, player, row.getString("homeLetter"), "immersive");
      if (status === "pending") row.set("triggeredAt", db.now());
      row.set("status", "triggered");
      row.set("claimHash", hash);
      row.set("leaseUntil", new Date(now + leaseMs).toISOString());
    }
    if (status !== "triggered" || !owner || action === "presented")
      row.set("revision", row.getInt("revision") + 1);
    app.save(row);
  });
  return result;
}

function schedule(app, actor, player, body) {
  only(body, ["requestId", "homeLetter", "assignment", "startsAt", "endsAt"], "觉醒活动");
  const now = Date.now();
  const startsAt = r.date(body.startsAt, "开始时间"), endsAt = r.date(body.endsAt, "结束时间");
  const start = Math.max(now, Date.parse(startsAt) || now), end = endsAt ? Date.parse(endsAt) : Infinity;
  if (end <= start) r.fail("INVALID_INPUT", "结束时间需晚于现在及开始时间");
  const homeLetter = r.text(body.homeLetter, "沉浸信", 100);
  const letter = db.maybe(app, "game_home_letters", "id={:id}", { id: homeLetter });
  if (!inAudience(letter, player)) r.fail("INVALID_INPUT", "请选择此玩家可收到的已发布定向沉浸信");
  const first = Math.max(start, Date.parse(letter.getString("startsAt")) || start);
  if (first >= Math.min(end, Date.parse(letter.getString("endsAt")) || Infinity) ||
      !letters.eligible(app, letter, player, first))
    r.fail("INVALID_INPUT", "请检查信件开放时间、受众和展示频次");
  const assignment = r.text(body.assignment ?? "", "关联任务", 100, false);
  if (assignment && !profiles.task(app, player, assignment, first)) r.fail("INVALID_INPUT", "请选择此玩家的有效任务");
  if (assignment && letter.getString("actionUrl")) r.fail("INVALID_INPUT", "信件已有跳转地址，不能同时设置读信后任务");
  const conflict = nextEvent(app, player, start);
  if (conflict && (!conflict.getString("startsAt") || Date.parse(conflict.getString("startsAt")) < end))
    r.fail("WINDOW_CONFLICT", "该玩家已有时间重叠的活动，请调整时间或撤销旧活动", 409);
  const row = db.create(app, table, { player, homeLetter, assignment, startsAt, endsAt, status: "pending", revision: 1 });
  db.audit(app, actor, "wearable_schedule", row, "", body.requestId, { startsAt, endsAt });
  return { id: row.id, revision: 1 };
}

function revoke(app, actor, player, body) {
  only(body, ["requestId", "id", "expectedRevision"], "撤销觉醒");
  const row = db.get(app, table, r.text(body.id, "活动", 100));
  if (row.getString("player") !== player) unavailable();
  const revision = r.integer(body.expectedRevision, "活动版本", 1);
  if (!["pending", "triggered"].includes(row.getString("status")) || row.getInt("revision") !== revision)
    r.fail("EDIT_CONFLICT", "活动状态已变化，请刷新后重试", 409);
  row.set("status", "revoked");
  row.set("claimHash", "");
  row.set("leaseUntil", "");
  row.set("revision", revision + 1);
  app.save(row);
  db.audit(app, actor, "wearable_revoke", row, "", body.requestId, { revision: revision + 1 });
  return { id: row.id, revision: revision + 1 };
}

function players(app) {
  ready(app);
  return milestones.players(app);
}

function detail(app, player) {
  const person = db.get(app, "game_players", player);
  const titleRows = require("./player-titles.js").rows(app, player);
  const rank = require("./gameplay.js").me(app, person, titleRows).level.name;
  const tasks = arrayOf(new DynamicModel({ id: "", title: "" }));
  app.db().newQuery(`SELECT a.id AS id, s.title AS title FROM game_assignments a
    JOIN game_sessions s ON s.id=a.session AND s.status='published'
    WHERE a.player={:player} AND a.status!='cancelled'
    AND (a.status='completed' OR a.endsAt='' OR a.endsAt>{:now}) ORDER BY a.created DESC,a.id DESC`)
    .bind({ player, now: db.now().replace("T", " ") }).all(tasks);
  const options = db.all(app, "game_home_letters", "template='immersive' && triggerMode='direct' && status='published'", {}, "-updated,id")
    .filter(row => inAudience(row, player)).map(row => db.pick(row, ["title", "startsAt", "endsAt", "frequencyType"]));
  const history = db.all(app, table, "player={:player}", { player }, "-created,-id").map(row => db.pick(row, historyFields));
  return { player, rank, sharedMilestone: true, tasks: Array.from(tasks, task => ({ id: task.id, title: task.title })),
    profile: profiles.read(app, player), letters: options, history };
}

function admin(e, player, action, body) {
  ready(e.app);
  if (!action && e.request.method === "GET") return detail(e.app, player);
  const operation = { profile: profiles.save, schedule, revoke };
  if (e.request.method !== "POST" || !Object.prototype.hasOwnProperty.call(operation, action))
    r.fail("NOT_FOUND", "接口不存在", 404);
  return db.command(e, "wearable:" + action + ":" + player, body, true, (app, actor) => {
    const person = db.get(app, "game_players", player);
    if (action !== "revoke" && person.getString("status") !== "active")
      r.fail("INVALID_INPUT", "玩家已停用");
    return operation[action](app, actor, player, body);
  });
}

module.exports = { config, deliver, admin, players };
