const rules = require(`${__hooks}/lib/rules.js`);
function all(app, table, filter = "", params = {}, sort = "created,id") {
  return app.findRecordsByFilter(table, filter, sort, 0, 0, params);
}
function maybe(app, table, filter, params = {}) {
  const records = app.findRecordsByFilter(table, filter, "", 1, 0, params);
  return records.length ? records[0] : null;
}
function get(app, table, id) {
  const result = maybe(app, table, "id = {:id}", { id });
  if (!result) rules.fail("NOT_FOUND", "记录不存在", 404);
  return result;
}
function create(app, table, fields) {
  const record = new Record(app.findCollectionByNameOrId(table));
  for (const name of Object.keys(fields)) record.set(name, fields[name]);
  app.save(record);
  return record;
}
function json(record, field, fallback = null) {
  const value = record.getString(field);
  return value ? JSON.parse(value) : fallback;
}
function pick(record, fields, jsonFields = []) {
  const value = { id: record.id };
  for (const key of fields) value[key] = record.get(key);
  for (const key of jsonFields) value[key] = json(record, key);
  return value;
}
function actor(app, e, admin = false, allowPasswordChange = false) {
  const expected = admin ? "game_admins" : "game_players";
  if (!e.auth || e.auth.collection().name !== expected)
    rules.fail("AUTH_REQUIRED", "请使用正确类型的账号登录", 401);
  const result = get(app, expected, e.auth.id);
  if (result.getString("status") !== "active")
    rules.fail("ACCOUNT_DISABLED", "账号已停用", 403);
  if (admin && result.tokenKey() !== e.auth.tokenKey())
    rules.fail("AUTH_REQUIRED", "登录状态已变化，请重新登录", 401);
  if (!admin && !allowPasswordChange && result.getBool("mustChangePassword"))
    rules.fail("PASSWORD_CHANGE_REQUIRED", "请先修改初始密码", 403);
  return result;
}
function adminAccess(app, id) {
  return maybe(app, "game_admin_access", "admin={:id}", { id });
}
function accessRole(grant) {
  // Before this feature, every active business administrator was an operator.
  return grant ? grant.getString("role") : "operator";
}
function adminIdentity(app, e) {
  if (!e.auth || e.auth.collection().name !== "game_admins")
    rules.fail("AUTH_REQUIRED", "请使用后台账号登录", 401);
  // Role and key must come from the same snapshot during a concurrent promotion.
  const rows = arrayOf(new DynamicModel({
    account: "", displayName: "", status: "", tokenKey: "", role: "", revision: 0,
  }));
  app.db().newQuery(`SELECT a.account, a.displayName, a.status, a.tokenKey,
    COALESCE(g.role, 'operator') AS role, COALESCE(g.revision, 0) AS revision
    FROM game_admins a LEFT JOIN game_admin_access g ON g.admin = a.id WHERE a.id = {:id}`)
    .bind({ id: e.auth.id }).all(rows);
  const row = rows[0];
  if (!row || row.tokenKey !== e.auth.tokenKey()) rules.fail("AUTH_REQUIRED", "登录状态已变化，请重新登录", 401);
  if (row.status !== "active") rules.fail("ACCOUNT_DISABLED", "账号已停用", 403);
  return { id: e.auth.id, account: row.account, displayName: row.displayName, status: row.status,
    role: row.role, revision: row.revision };
}
function requireOperator(app, e) {
  if (!["operator", "superadmin"].includes(adminIdentity(app, e).role))
    rules.fail("FORBIDDEN", "此账号没有运营权限", 403);
}
function command(e, operation, input, admin, execute, beforeReplay) {
  const requestId = rules.text(input.requestId, "请求标识", 100);
  const hash = $security.sha256(rules.canonical(input));
  let result;
  e.app.runInTransaction((app) => {
    if (admin) requireOperator(app, e);
    const owner = actor(app, e, admin);
    // Some commands lose authorization when their session is closed. Check
    // inside the transaction even when an earlier successful receipt exists.
    if (beforeReplay) beforeReplay(app, owner);
    const collection = owner.collection().name;
    const prior = maybe(
      app,
      "game_command_receipts",
      "actorCollection={:collection} && actorId={:owner} && operation={:operation} && requestId={:requestId}",
      { collection, owner: owner.id, operation, requestId },
    );
    if (prior) {
      if (prior.getString("requestHash") !== hash)
        rules.fail("IDEMPOTENCY_CONFLICT", "请求标识已用于不同内容", 409);
      result = json(prior, "resultRefs");
      return;
    }
    result = execute(app, owner);
    create(app, "game_command_receipts", {
      actorCollection: collection,
      actorId: owner.id,
      operation,
      requestId,
      requestHash: hash,
      resultRefs: result,
    });
  });
  return result;
}
function audit(app, actor, action, entity, reason, requestId, safeDiff = {}) {
  create(app, "game_admin_audit_logs", {
    actor: actor.id,
    action,
    entityType: entity.collection().name,
    entityId: entity.id,
    reason: reason || "",
    requestId: requestId || "",
    safeDiff,
  });
}
function now() {
  return new Date().toISOString();
}
module.exports = {
  all,
  maybe,
  get,
  create,
  json,
  pick,
  actor,
  adminAccess,
  accessRole,
  adminIdentity,
  requireOperator,
  command,
  audit,
  now,
};
