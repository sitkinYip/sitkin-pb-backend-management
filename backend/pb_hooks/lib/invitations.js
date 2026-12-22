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
  "name",
  "fieldSources",
  "theme",
  "status",
  "to",
  "player",
  "assignment",
  "homeLetter",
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

const columns = {
  account: "player",
  assignmentId: "assignment",
  letterId: "homeLetter",
  theme: "theme",
  to: "recipient",
  title: "title",
  note: "note",
  meta: "meta",
  cta: "cta",
};
const sourceKeys = Object.keys(columns);
const joins = `FROM game_invitations i
  LEFT JOIN game_home_letters h ON h.id=i.homeLetter
  LEFT JOIN game_players p ON p.id=i.player
  LEFT JOIN game_assignments a ON a.id=i.assignment
  LEFT JOIN game_sessions s ON s.id=a.session`;

function validSources(input, complete) {
  r.object(input, "字段来源");
  if (
    (complete && Object.keys(input).length !== sourceKeys.length) ||
    Object.keys(input).some(
      (key) => !sourceKeys.includes(key) || !["cloud", "link", "off"].includes(input[key]),
    )
  )
    r.fail("INVALID_INPUT", "字段来源无效");
  return input;
}

// One snapshot for status, bindings and audience. Never serialize the joined row publicly.
function read(app, predicate, params, paging = "") {
  const rows = arrayOf(
    new DynamicModel({
      id: "",
      code: "",
      status: "",
      theme: "",
      recipient: "",
      title: "",
      name: "",
      note: "",
      meta: "",
      cta: "",
      player: "",
      assignment: "",
      fixedAccount: "",
      playerAccount: "",
      playerNickname: "",
      sessionTitle: "",
      playerStatus: "",
      homeLetter: "",
      homeLetterTitle: "",
      letterStatus: "",
      audienceOk: 0,
      sessionStatus: "",
      assignmentStatus: "",
      owner: "",
      endsAt: "",
      sources: "",
      revision: 0,
      loginRevision: 0,
      createdBy: "",
      created: "",
      updated: "",
    }),
  );
  app
    .db()
    .newQuery(
      `SELECT i.id,i.code,i.status,i.name,i.theme,i.recipient,i.title,i.note,i.meta,
      i.cta,i.player,i.assignment,i.createdBy,i.created,i.updated,i.fixedAccount,i.revision,i.loginRevision,
      CAST(i.fieldSources AS TEXT) AS sources, i.homeLetter,
      COALESCE(p.account,'') AS playerAccount, COALESCE(p.displayName,'') AS playerNickname,
      COALESCE(p.status,'') AS playerStatus, COALESCE(s.title,'') AS sessionTitle,
      COALESCE(a.player,'') AS owner, COALESCE(a.status,'') AS assignmentStatus,
      COALESCE(s.status,'') AS sessionStatus, COALESCE(a.endsAt,'') AS endsAt,
      COALESCE(h.title,'') AS homeLetterTitle, COALESCE(h.status,'') AS letterStatus,
      CASE WHEN i.player<>'' AND h.audienceType='selected'
        AND NOT EXISTS (SELECT 1 FROM json_each(h.recipientIds) WHERE value=i.player)
        THEN 0 ELSE 1 END AS audienceOk
    ${joins} ${predicate} ORDER BY i.updated DESC,i.id DESC ${paging}`,
    )
    .bind(params)
    .all(rows);
  return rows;
}

function effective(row) {
  const fieldSources = validSources(JSON.parse(row.sources), true);
  const account = row.playerAccount.trim().toLowerCase();
  const accountOk =
    row.playerStatus === "active" && (fieldSources.account !== "link" || row.fixedAccount === account);
  const taskOk =
    row.assignmentStatus &&
    row.assignmentStatus !== "cancelled" &&
    row.sessionStatus === "published" &&
    (!row.player || row.player === row.owner) &&
    (row.assignmentStatus === "completed" || !row.endsAt || Date.parse(row.endsAt) > Date.now());
  const letterOk = row.letterStatus === "published" && row.audienceOk;
  const values = {
    code: row.code,
    revision: row.revision,
    loginRevision: row.loginRevision,
    fieldSources,
    account: accountOk ? account : "",
    assignmentId: taskOk ? row.assignment : "",
    letterId: letterOk ? row.homeLetter : "",
    theme: row.theme,
    to: row.recipient,
    title: row.title,
    note: row.note,
    meta: row.meta,
    cta: row.cta,
  };
  for (const key of sourceKeys)
    if (fieldSources[key] === "off") values[key] = key === "theme" ? "aurora" : "";
  return values;
}

function publicView(e, code) {
  e.response.header().set("Cache-Control", "no-store");
  if (!/^[A-Za-z0-9_-]{6,32}$/.test(code)) notFound();
  const row = read(e.app, "WHERE i.code={:code} AND i.status='active'", { code })[0];
  if (!row) notFound();
  return effective(row);
}

function adminItem(row) {
  const values = effective(row);
  const issues = [];
  if (values.fieldSources.account !== "off" && !values.account)
    issues.push(row.playerStatus !== "active" ? "账号不可用" : "固定账号已变更");
  if (row.assignment && !values.assignmentId) issues.push("任务不可用或归属已变更");
  if (row.homeLetter && !values.letterId)
    issues.push(
      !row.audienceOk ? "玩家不在信件受众中" : row.letterStatus === "draft" ? "信件待发布" : "信件已失效",
    );
  const item = { fieldSources: values.fieldSources, issues };
  for (const key of [
    "id",
    "code",
    "status",
    "name",
    "theme",
    "recipient",
    "title",
    "note",
    "meta",
    "cta",
    "player",
    "assignment",
    "fixedAccount",
    "playerAccount",
    "playerNickname",
    "sessionTitle",
    "homeLetter",
    "homeLetterTitle",
    "revision",
    "loginRevision",
    "createdBy",
    "created",
    "updated",
  ])
    item[key] = row[key];
  return item;
}

function detail(app, id) {
  const row = read(app, "WHERE i.id={:id}", { id: relationId(id, "邀请链接") })[0];
  if (!row) notFound();
  return adminItem(row);
}

function list(e) {
  collection(e.app);
  const query = e.requestInfo().query;
  const player = relationId(query.player || "", "玩家");
  const page = Number(query.page || 1),
    perPage = Number(query.perPage || 30);
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 1000000 ||
    !Number.isInteger(perPage) ||
    perPage < 1 ||
    perPage > 100 ||
    (query.status && !statuses.includes(query.status)) ||
    (query.code && !/^[A-Za-z0-9_-]{6,32}$/.test(query.code))
  )
    r.fail("INVALID_INPUT", "筛选条件无效");
  const filters = [],
    params = {};
  for (const [key, value] of [
    ["player", player],
    ["code", query.code],
    ["status", query.status],
  ]) {
    if (!value) continue;
    filters.push(`i.${key}={:${key}}`);
    params[key] = value;
  }
  if (query.q) {
    params.q = invitationText(query.q, "搜索", 64).toLowerCase();
    filters.push(
      "(i.code={:exact} OR instr(lower(i.name),{:q}) OR instr(lower(p.account),{:q}) OR instr(lower(p.displayName),{:q}))",
    );
    params.exact = query.q.trim();
  }
  const where = filters.length ? "WHERE " + filters.join(" AND ") : "";
  const count = new DynamicModel({ total: 0 });
  e.app.db().newQuery(`SELECT count(*) AS total ${joins} ${where}`).bind(params).one(count);
  const rows = read(e.app, where, params, `LIMIT ${perPage} OFFSET ${(page - 1) * perPage}`);
  return { page, perPage, total: count.total, invitations: rows.map(adminItem) };
}

function invitationText(value, label, max, multiline = false) {
  // The string iterator preserves astral characters as one code point.
  if (
    typeof value !== "string" ||
    /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(
      multiline ? value.replace(/\n/g, "") : value,
    )
  )
    r.fail("INVALID_INPUT", `${label}包含无效文本`);
  for (const character of value) {
    const point = character.codePointAt(0);
    if (point >= 0xd800 && point <= 0xdfff) r.fail("INVALID_INPUT", `${label}包含无效文本`);
  }
  const trimmed = value.trim();
  if ([...trimmed].length > max) r.fail("INVALID_INPUT", `${label}最多 ${max} 个字符`);
  return trimmed;
}

function relationId(value, label) {
  if (typeof value !== "string" || value.length > 100 || /[^A-Za-z0-9_-]/.test(value))
    r.fail("INVALID_INPUT", `${label}标识无效`);
  return value;
}

function fields(body, row, app) {
  const old = (key) => (row ? row.getString(key) : "");
  const prior = row ? validSources(db.json(row, "fieldSources"), true) : {};
  const sources = body.fieldSources === undefined ? {} : validSources(body.fieldSources, false);
  const values = { fieldSources: {} };
  if (body.recipient !== undefined && body.to !== undefined)
    r.fail("INVALID_INPUT", "受邀人称呼只能提交一次");
  if (!row || body.theme !== undefined) {
    if (!themes.includes(body.theme)) r.fail("INVALID_INPUT", "邀请函风格无效");
    values.theme = body.theme;
  }
  if (body.status !== undefined) {
    if (!statuses.includes(body.status)) r.fail("INVALID_INPUT", "邀请函状态无效");
    values.status = body.status;
  } else if (!row) values.status = "active";
  for (const [key, label, max] of [...textFields, ["name", "管理名称", 64]]) {
    let value = key === "recipient" && body.to !== undefined ? body.to : body[key];
    if (key === "note" && typeof value === "string") value = value.replace(/\r\n?/g, "\n");
    if (value !== undefined) values[key] = invitationText(value, label, max, key === "note");
  }
  for (const [key, label] of [
    ["player", "玩家"],
    ["assignment", "任务"],
    ["homeLetter", "首页信"],
  ])
    if (body[key] !== undefined) values[key] = relationId(body[key], label);

  const current = (key) => (values[key] === undefined ? old(key) : values[key]);
  for (const key of sourceKeys) {
    const column = columns[key];
    let source = sources[key] || prior[key] || "cloud";
    if (
      !sources[key] &&
      values[column] !== undefined &&
      key !== "account" &&
      source === "off" &&
      values[column]
    )
      source = "cloud";
    if (key === "account" && !current("player") && !sources[key]) source = "off";
    if (source === "off" && key !== "account") values[column] = key === "theme" ? "aurora" : "";
    if (source === "link" && !current(column)) r.fail("INVALID_INPUT", "写入链接的字段不能为空");
    values.fieldSources[key] = source;
  }
  const player = current("player"),
    assignment = current("assignment"),
    homeLetter = current("homeLetter");
  const policy = values.fieldSources;
  const rebound = player !== old("player");
  const loginChanged = rebound || prior.account !== policy.account;
  if (loginChanged || body.revokeLogin) {
    const person = player && db.maybe(app, "game_players", "id={:id}", { id: player });
    if (player && !person) r.fail("INVALID_INPUT", "关联玩家不存在");
    if (policy.account !== "off" && (!person || person.getString("status") !== "active"))
      r.fail("INVALID_INPUT", "账号预填需要有效玩家");
    values.fixedAccount =
      policy.account === "link" ? person.getString("account").trim().toLowerCase() : "";
  }
  if (homeLetter && (rebound || homeLetter !== old("homeLetter") || policy.letterId !== prior.letterId)) {
    const letter = db.maybe(app, "game_home_letters", "id={:id} && status!='archived'", {
      id: homeLetter,
    });
    if (!letter) r.fail("INVALID_INPUT", "关联首页信不存在或已归档");
    if (policy.letterId === "link" && letter.getString("status") !== "published")
      r.fail("INVALID_INPUT", "仅已发布首页信可写入链接");
    if (
      player &&
      letter.getString("audienceType") === "selected" &&
      !db.json(letter, "recipientIds", []).includes(player)
    )
      r.fail("INVALID_INPUT", "关联玩家不在首页信受众中");
  }
  if (
    assignment &&
    (rebound || assignment !== old("assignment") || policy.assignmentId !== prior.assignmentId)
  ) {
    const task = db.maybe(
      app,
      "game_assignments",
      "id={:id} && status!='cancelled' && session.status='published'",
      { id: assignment },
    );
    if (
      !task ||
      (task.getString("status") !== "completed" &&
        task.getString("endsAt") &&
        !(Date.parse(task.getString("endsAt")) > Date.now()))
    )
      r.fail("INVALID_INPUT", "关联任务不可用");
    if (player && task.getString("player") !== player) r.fail("INVALID_INPUT", "关联任务不属于该玩家");
  }
  values.revision = row ? row.getInt("revision") + 1 : 1;
  values.loginRevision = row
    ? row.getInt("loginRevision") + (loginChanged || body.revokeLogin ? 1 : 0)
    : 1;
  return values;
}

function newCode(app) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = $security.randomStringWithAlphabet(10, codeAlphabet);
    const used = new DynamicModel({ count: 0 });
    app
      .db()
      .newQuery("SELECT count(*) AS count FROM game_retired_invitation_codes WHERE id={:code}")
      .bind({ code })
      .one(used);
    if (!used.count && !db.maybe(app, table, "code={:code}", { code })) return code;
  }
  r.fail("INVITATION_CODE_UNAVAILABLE", "暂时无法生成邀请短码，请重试", 503);
}

function save(e, id, body) {
  r.object(body, "邀请函");
  const keys = Object.keys(body);
  const controls = id ? ["requestId", "expectedVersion", "revokeLogin"] : ["requestId"];
  if (
    keys.some((key) => !mutableFields.includes(key) && !controls.includes(key)) ||
    (body.revokeLogin !== undefined && typeof body.revokeLogin !== "boolean") ||
    (id &&
      (!Number.isSafeInteger(body.expectedVersion) ||
        body.expectedVersion < 1 ||
        (!body.revokeLogin && !keys.some((key) => mutableFields.includes(key)))))
  )
    r.fail("INVALID_INPUT", "邀请链接字段或版本无效");
  const refs = db.command(
    e,
    id ? "update-invitation" : "create-invitation",
    { ...body, id: id || "" },
    true,
    (app, actor) => {
      const existing = id ? find(app, id) : null;
      if (existing && existing.getInt("revision") !== body.expectedVersion)
        r.fail("VERSION_CONFLICT", "邀请链接已被修改，请核对最新配置", 409);
      const values = fields(body, existing, app);
      const row = existing || new Record(collection(app));
      if (!existing) {
        row.set("code", newCode(app));
        row.set("createdBy", actor.id);
      }
      for (const key of Object.keys(values)) row.set(key, values[key]);
      app.save(row);
      db.audit(
        app,
        actor,
        existing ? "update_invitation" : "create_invitation",
        row,
        "",
        body.requestId,
        {
          changedFields: keys.filter((key) => !["requestId", "expectedVersion"].includes(key)),
          revision: values.revision,
          loginRevision: values.loginRevision,
          status: row.getString("status"),
        },
      );
      return { id: row.id };
    },
  );
  return detail(e.app, refs.id);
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

module.exports = { publicView, list, detail, save, remove };
