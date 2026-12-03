const db = require(`${__hooks}/lib/db.js`);
const r = require(`${__hooks}/lib/rules.js`);
const accessTable = "game_admin_access";

function fields(body, allowed) {
  if (Object.keys(body).some((key) => !allowed.includes(key)))
    r.fail("INVALID_INPUT", "请求包含不能修改的字段");
}
function accountDto(row, grant) {
  return {
    ...db.pick(row, ["account", "displayName", "status"]),
    role: db.accessRole(grant),
    revision: grant ? grant.getInt("revision") : 0,
  };
}
function requireManager(app, e) {
  if (db.adminIdentity(app, e).role !== "superadmin")
    r.fail("FORBIDDEN", "仅业务超级管理员可以管理后台账号", 403);
}
function write(e, managerOnly, apply) {
  let result;
  e.app.runInTransaction((app) => {
    if (managerOnly) requireManager(app, e);
    const actor = db.actor(app, e, true);
    result = apply(app, actor);
  });
  return result;
}
function profile(e, body) {
  return write(e, false, (app, actor) => {
    fields(body, ["displayName", "expectedDisplayName"]);
    const name = r.text(body.displayName, "显示名称", 40);
    if (actor.getString("displayName") !== body.expectedDisplayName)
      r.fail("PROFILE_CONFLICT", "显示名称已更新，请载入最新资料", 409);
    if (name !== actor.getString("displayName")) {
      actor.set("displayName", name);
      app.save(actor);
      db.audit(app, actor, "update_admin_profile", actor);
    }
    return accountDto(actor, db.adminAccess(app, actor.id));
  });
}
function password(e, body) {
  return write(e, false, (app, actor) => {
    fields(body, ["oldPassword", "password", "passwordConfirm"]);
    r.text(body.oldPassword, "当前密码", 72);
    r.password(body.password, "新密码");
    if (body.password !== body.passwordConfirm || body.password === body.oldPassword)
      r.fail("INVALID_INPUT", "请确认两次新密码一致，并与当前密码不同");
    if (!actor.validatePassword(body.oldPassword))
      r.fail("INVALID_PASSWORD", "当前密码不正确");
    actor.setPassword(body.password);
    actor.refreshTokenKey();
    app.save(actor);
    db.audit(app, actor, "change_admin_password", actor);
    return { changed: true };
  });
}
function list(e) {
  requireManager(e.app, e);
  const query = e.requestInfo().query;
  const page = r.integer(Number(query.page || 1), "页码", 1);
  const perPage = r.integer(Number(query.perPage || 20), "每页条数", 1, 100);
  const items = arrayOf(new DynamicModel({
    id: "", account: "", displayName: "", status: "", role: "", revision: 0,
  }));
  e.app.db().newQuery(`SELECT a.id, a.account, a.displayName, a.status,
    COALESCE(g.role, 'operator') AS role, COALESCE(g.revision, 0) AS revision
    FROM game_admins a LEFT JOIN game_admin_access g ON g.admin = a.id
    ORDER BY a.created DESC, a.id LIMIT {:limit} OFFSET {:offset}`)
    .bind({ limit: perPage, offset: (page - 1) * perPage }).all(items);
  return { items, totalItems: e.app.countRecords("game_admins"), page, perPage };
}
function assignableRole(role) {
  if (role !== "operator" && role !== "auditor")
    r.fail("INVALID_INPUT", "请选择运营管理员或审计员");
  return role;
}
function create(e, body) {
  return write(e, true, (app, actor) => {
    fields(body, ["account", "displayName", "password", "passwordConfirm", "role"]);
    const account = r.text(body.account, "登录账号", 32).toLowerCase();
    if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(account))
      r.fail("INVALID_INPUT", "登录账号须为 3～32 位，以字母或数字开头");
    const displayName = r.text(body.displayName, "显示名称", 40);
    const role = assignableRole(body.role);
    r.password(body.password, "初始密码");
    if (body.password !== body.passwordConfirm)
      r.fail("INVALID_INPUT", "两次密码输入不一致");
    if (db.maybe(app, "game_admins", "account={:account}", { account }))
      r.fail("ACCOUNT_EXISTS", "该后台登录账号已存在", 409);
    const row = db.create(app, "game_admins", { account, displayName, status: "active", password: body.password });
    const grant = db.create(app, accessTable, { admin: row.id, role, revision: 1 });
    db.audit(app, actor, "create_admin_account", row, "", "", { role });
    return accountDto(row, grant);
  });
}
function setRole(e, id, body) {
  return write(e, true, (app, actor) => {
    fields(body, ["role", "expectedRevision", "reason"]);
    const role = assignableRole(body.role);
    const reason = r.text(body.reason, "修改原因", 200);
    const expected = r.integer(body.expectedRevision, "权限版本");
    const row = db.get(app, "game_admins", id);
    let grant = db.adminAccess(app, id);
    const previous = accountDto(row, grant);
    if (actor.id === id || previous.role === "superadmin")
      r.fail("FORBIDDEN", "此处不能修改超级管理员的角色", 403);
    if (previous.revision !== expected)
      r.fail("ROLE_CONFLICT", "此账号的权限已更新，请载入最新权限", 409);
    if (previous.role === role) return previous;
    if (grant) {
      grant.set("role", role);
      grant.set("revision", previous.revision + 1);
      app.save(grant);
    } else {
      grant = db.create(app, accessTable, { admin: id, role, revision: 1 });
    }
    row.refreshTokenKey();
    app.save(row);
    db.audit(app, actor, "change_admin_role", row, reason, "", { before: previous.role, after: role });
    return accountDto(row, grant);
  });
}
function activateOwner(app, body) {
  fields(body, ["account", "expectedId"]);
  if (body.account !== "sitkin_admin")
    r.fail("INVALID_INPUT", "本次首次授权只适用于指定的后台账号");
  const id = r.text(body.expectedId, "目标记录", 32);
  let changed = false;
  app.runInTransaction((tx) => {
    const target = db.get(tx, "game_admins", id);
    if (target.getString("account") !== body.account || target.getString("status") !== "active")
      r.fail("ACCOUNT_MISMATCH", "目标账号或启用状态已变化", 409);
    const existing = db.maybe(tx, accessTable, 'role="superadmin"');
    if (existing) {
      if (existing.getString("admin") === id) return;
      r.fail("OWNER_EXISTS", "已经有业务超级管理员", 409);
    }
    if (db.adminAccess(tx, id))
      r.fail("ROLE_CONFLICT", "目标已有显式授权，请先复核", 409);
    db.create(tx, accessTable, { admin: id, role: "superadmin", revision: 1 });
    target.refreshTokenKey();
    tx.save(target);
    changed = true;
  });
  return { account: body.account, id, role: "superadmin", changed };
}
module.exports = { profile, password, list, create, setRole, activateOwner };
