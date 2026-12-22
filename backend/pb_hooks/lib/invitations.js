const db = require(`${__hooks}/lib/db.js`);
const r = require(`${__hooks}/lib/rules.js`);

const table = "game_invitations";
const codeAlphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";
const themes = ["aurora", "letter", "frost"];
const statuses = ["active", "disabled"];
const textFields = [
  ["recipient", "受邀人称呼", 32],
  ["title", "主标题", 40],
  ["note", "专属寄语", 160],
  ["meta", "时间 / 地点 / 落款", 48],
  ["cta", "按钮文案", 18],
];
const mutableFields = [
  "theme", "status", "to", "player", "assignment", "homeLetter",
  ...textFields.map(([key]) => key),
];

function notFound() {
  r.fail("INVITATION_NOT_FOUND", "邀请函不存在", 404);
}

function collection(app) {
  try {
    return app.findCollectionByNameOrId(table);
  } catch {
    notFound();
  }
}

function find(app, id) {
  const row = db.maybe(app, table, "id={:id}", { id });
  if (!row) notFound();
  return row;
}

function publicView(e, code) {
  e.response.header().set("Cache-Control", "no-store");
  if (code.length < 6 || code.length > 32 || /[^A-Za-z0-9_-]/.test(code))
    notFound();
  const app = e.app;
  const linked = collection(app).fields.getByName("homeLetter");
  const rows = arrayOf(new DynamicModel({
    code: "", theme: "", to: "", title: "", note: "", meta: "", cta: "",
    account: "", assignmentId: "", letterId: "",
  }));
  // Resolve the invitation and related statuses in the same read snapshot.
  app.db().newQuery(`
    SELECT i.code, i.theme, i.recipient AS "to", i.title, i.note, i.meta, i.cta,
      CASE WHEN p.status = 'active' THEN p.account ELSE '' END AS account,
      CASE WHEN a.status <> 'cancelled' AND s.status = 'published'
        AND (i.player = '' OR i.player = a.player)
        THEN a.id ELSE '' END AS assignmentId,
      ${linked ? "CASE WHEN h.status = 'published' THEN h.id ELSE '' END" : "''"} AS letterId
    FROM game_invitations i
    ${linked ? "LEFT JOIN game_home_letters h ON h.id = i.homeLetter" : ""}
    LEFT JOIN game_players p ON p.id = i.player
    LEFT JOIN game_assignments a ON a.id = i.assignment
    LEFT JOIN game_sessions s ON s.id = a.session
    WHERE i.code = {:code} AND i.status = 'active'
  `).bind({ code }).all(rows);
  const row = rows[0];
  if (!row) notFound();
  return {
    code: row.code,
    theme: row.theme,
    to: row.to,
    title: row.title,
    note: row.note,
    meta: row.meta,
    cta: row.cta,
    account: row.account.trim().toLowerCase(),
    assignmentId: row.assignmentId,
    letterId: row.letterId,
  };
}

function adminRows(app, predicate, params) {
  const linked = collection(app).fields.getByName("homeLetter");
  const rows = arrayOf(new DynamicModel({
    id: "", code: "", status: "", theme: "", recipient: "", title: "",
    note: "", meta: "", cta: "", player: "", assignment: "",
    playerAccount: "", playerNickname: "", sessionTitle: "",
    homeLetter: "", homeLetterTitle: "",
    createdBy: "", created: "", updated: "",
  }));
  app.db().newQuery(`
    SELECT i.id, i.code, i.status, i.theme, i.recipient, i.title, i.note, i.meta,
      i.cta, i.player, i.assignment, i.createdBy, i.created, i.updated,
      COALESCE(p.account, '') AS playerAccount,
      COALESCE(p.displayName, '') AS playerNickname,
      COALESCE(s.title, '') AS sessionTitle,
      ${linked ? "i.homeLetter, COALESCE(h.title, '')" : "'' AS homeLetter, ''"} AS homeLetterTitle
    FROM game_invitations i
    ${linked ? "LEFT JOIN game_home_letters h ON h.id = i.homeLetter" : ""}
    LEFT JOIN game_players p ON p.id = i.player
    LEFT JOIN game_assignments a ON a.id = i.assignment
    LEFT JOIN game_sessions s ON s.id = a.session
    ${predicate}
    ORDER BY i.updated DESC, i.id DESC
  `).bind(params).all(rows);
  return rows;
}

function list(e) {
  collection(e.app);
  const player = relationId(e.requestInfo().query.player || "", "玩家");
  return {
    invitations: adminRows(
      e.app,
      player ? "WHERE i.player = {:player}" : "",
      player ? { player } : {},
    ),
  };
}

function invitationText(value, label, max) {
  // The string iterator preserves astral characters as one code point.
  if (
    typeof value !== "string" ||
    /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(value)
  )
    r.fail("INVALID_INPUT", `${label}包含无效文本`);
  for (const character of value) {
    const point = character.codePointAt(0);
    if (point >= 0xd800 && point <= 0xdfff)
      r.fail("INVALID_INPUT", `${label}包含无效文本`);
  }
  const trimmed = value.trim();
  if ([...trimmed].length > max)
    r.fail("INVALID_INPUT", `${label}最多 ${max} 个字符`);
  return trimmed;
}

function relationId(value, label) {
  if (
    typeof value !== "string" ||
    value.length > 100 ||
    /[^A-Za-z0-9_-]/.test(value)
  )
    r.fail("INVALID_INPUT", `${label}标识无效`);
  return value;
}

function validateRelations(app, player, assignment, homeLetter) {
  if (player && !db.maybe(app, "game_players", "id={:id}", { id: player }))
    r.fail("INVALID_INPUT", "关联玩家不存在");
  if (homeLetter) {
    const letter = db.maybe(app, "game_home_letters", "id={:id} && status!='archived'", { id: homeLetter });
    if (!letter) r.fail("INVALID_INPUT", "关联首页信不存在或已归档");
    if (player && letter.getString("audienceType") === "selected" && !db.json(letter, "recipientIds", []).includes(player))
      r.fail("INVALID_INPUT", "关联玩家不在首页信受众中");
  }
  if (!assignment) return;
  const row = db.maybe(
    app,
    "game_assignments",
    "id={:id} && status!='cancelled' && session.status='published'",
    { id: assignment },
  );
  if (!row) r.fail("INVALID_INPUT", "关联任务不可用");
  if (player && row.getString("player") !== player)
    r.fail("INVALID_INPUT", "关联任务不属于该玩家");
}

function fields(body, row, app) {
  r.object(body, "邀请函");
  if (Object.keys(body).some((key) => !mutableFields.includes(key)))
    r.fail("INVALID_INPUT", "邀请函包含不能修改的字段");
  if (body.recipient !== undefined && body.to !== undefined)
    r.fail("INVALID_INPUT", "受邀人称呼只能提交一次");
  const values = {};
  if (!row || body.theme !== undefined) {
    if (!themes.includes(body.theme))
      r.fail("INVALID_INPUT", "邀请函风格无效");
    values.theme = body.theme;
  }
  if (!row || body.status !== undefined) {
    const status = body.status === undefined ? "active" : body.status;
    if (!statuses.includes(status))
      r.fail("INVALID_INPUT", "邀请函状态无效");
    values.status = status;
  }
  for (const [key, label, max] of textFields) {
    const value = key === "recipient" && body.to !== undefined ? body.to : body[key];
    if (value !== undefined) values[key] = invitationText(value, label, max);
  }
  if (body.player !== undefined) values.player = relationId(body.player, "玩家");
  if (body.assignment !== undefined) values.assignment = relationId(body.assignment, "任务");
  if (body.homeLetter !== undefined) values.homeLetter = relationId(body.homeLetter, "首页信");
  const oldLetter = row ? row.getString("homeLetter") : "";
  const homeLetter = values.homeLetter ?? oldLetter;
  const oldPlayer = row ? row.getString("player") : "";
  const oldAssignment = row ? row.getString("assignment") : "";
  const player = values.player === undefined ? oldPlayer : values.player;
  const assignment = values.assignment === undefined ? oldAssignment : values.assignment;
  // Copy and status edits remain available while a previously bound task is offline.
  if (!row || player !== oldPlayer || assignment !== oldAssignment || homeLetter !== oldLetter)
    validateRelations(app, player, assignment, homeLetter);
  if (!Object.keys(values).length)
    r.fail("INVALID_INPUT", "请选择要修改的邀请函字段");
  return values;
}

function newCode(app) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = $security.randomStringWithAlphabet(10, codeAlphabet);
    if (!db.maybe(app, table, "code={:code}", { code })) return code;
  }
  r.fail("INVITATION_CODE_UNAVAILABLE", "暂时无法生成邀请短码，请重试", 503);
}

function save(e, id, body) {
  let result;
  e.app.runInTransaction((app) => {
    db.requireOperator(app, e);
    const schema = collection(app);
    const existing = id ? find(app, id) : null;
    const values = fields(body, existing, app);
    const row = existing || new Record(schema);
    if (!existing) {
      row.set("code", newCode(app));
      row.set("createdBy", e.auth.id);
    }
    for (const key of Object.keys(values)) row.set(key, values[key]);
    app.save(row);
    db.audit(
      app,
      e.auth,
      existing ? "update_invitation" : "create_invitation",
      row,
      "",
      "",
      { changedFields: Object.keys(values), status: row.getString("status") },
    );
    result = adminRows(app, "WHERE i.id = {:id}", { id: row.id })[0];
  });
  return result;
}

function remove(e, id) {
  e.app.runInTransaction((app) => {
    db.requireOperator(app, e);
    collection(app);
    const row = find(app, id);
    app.delete(row);
    db.audit(app, e.auth, "delete_invitation", row);
  });
  return { id };
}

module.exports = { publicView, list, save, remove };
