import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir } from "node:fs/promises";
import { createTestServer } from "./server.mjs";

test("business admin accounts on an upgraded PocketBase database", { timeout: 180000 }, async (t) => {
  const migration = "1796256000_admin_access.js";
  const names = await readdir(new URL("../pb_migrations/", import.meta.url));
  const server = await createTestServer({ migrationNames: names.filter((n) => n !== migration) });
  t.after(() => server.stop());
  const { request, superToken } = server;
  const api = (path, token, body, method = body ? "POST" : "GET") =>
    request("/api/questions/v1/admin" + path, { token, body, method });
  const ok = (response) => {
    assert.equal(response.status, 200, response.data.error?.message || response.data.message);
    return response.data;
  };
  const ownerPassword = randomUUID();
  const ownerAccount = "sitkin_admin";
  const legacy = ok(await request("/api/collections/game_admins/records", {
    method: "POST", token: superToken, body: { account: ownerAccount, displayName: "负责人",
      status: "active", password: ownerPassword, passwordConfirm: ownerPassword },
  }));
  const signIn = (account, password) => request("/api/collections/game_admins/auth-with-password",
    { method: "POST", body: { identity: account, password } });
  const activate = (token, id = legacy.id) => request("/api/questions/maintenance/admin-owner",
    { method: "POST", token, body: { account: ownerAccount, expectedId: id } });
  const oldToken = ok(await signIn(ownerAccount, ownerPassword)).token;
  let owner, auditor, auditToken, currentPassword = randomUUID();
  await server.upgradeMigrations({ restoreCopy: true, targetMigrationNames: names });

  await t.test("migration leaves existing accounts operational and grants no owner by name", async () => {
    assert.equal(ok(await api("/me", oldToken)).role, "operator");
    assert.equal(ok(await api("/me", server.adminToken)).role, "operator");
    assert.equal((await api("/accounts", oldToken)).status, 403);
    assert.equal((await activate(oldToken)).status, 403);
    assert.equal((await activate(superToken, ok(await api("/me", server.adminToken)).id)).status, 409);
    assert.equal(ok(await activate(superToken)).changed, true);
    assert.equal((await api("/me", oldToken)).status, 401);
    assert.equal(ok(await activate(superToken)).changed, false);
    owner = ok(await signIn(ownerAccount, ownerPassword)).token;
    assert.equal(ok(await api("/me", owner)).role, "superadmin");
    assert.equal(ok(await api("/accounts", owner)).totalItems, 2);
  });

  await t.test("create a login with an explicit role; duplicate accounts are atomic", async () => {
    const body = { account: "  TEST_AUDITOR ", displayName: "审计测试", role: "auditor",
      password: currentPassword, passwordConfirm: currentPassword };
    assert.equal((await api("/accounts", server.adminToken, body)).status, 403);
    assert.equal((await api("/accounts", owner, { ...body, role: "superadmin" })).status, 400);
    assert.equal((await api("/accounts", owner, { ...body, role: undefined })).status, 400);
    const both = await Promise.all([api("/accounts", owner, body), api("/accounts", owner, body)]);
    assert.deepEqual(both.map((v) => v.status).sort(), [200, 409]);
    auditor = ok(both.find((v) => v.status === 200));
    assert.equal(auditor.account, "test_auditor");
    assert.deepEqual(Object.keys(auditor).sort(), ["account", "displayName", "id", "revision", "role", "status"]);
    auditToken = ok(await signIn(auditor.account, currentPassword)).token;
    const list = ok(await api("/accounts?perPage=1", owner));
    assert.equal(list.items.length, 1);
    assert.equal(list.totalItems, 3);
    assert.equal(list.items[0].displayName, "审计测试");
  });

  await t.test("auditors can read audit and change their own display name only", async () => {
    assert.equal((await api("/audit", auditToken)).status, 200);
    for (const path of ["/accounts", "/catalog", "/grants", "/push-settings"])
      assert.equal((await api(path, auditToken)).status, 403);
    assert.equal((await api("/players", auditToken, {})).status, 403);
    assert.equal((await api("/me/profile", auditToken, { displayName: "新人", role: "operator" }, "PATCH")).status, 400);
    const edit = { displayName: "  新名称  ", expectedDisplayName: "审计测试" };
    assert.equal(ok(await api("/me/profile", auditToken, edit, "PATCH")).displayName, "新名称");
    assert.equal((await api("/me/profile", auditToken, edit, "PATCH")).status, 409);
    assert.equal((await request("/api/collections/game_admin_access/records", { token: auditToken })).status, 403);
    assert.equal((await request("/api/collections/game_admins/records", { token: owner })).status, 403);
  });

  await t.test("password rotation invalidates every old session without writing passwords to receipts or audit", async () => {
    const second = ok(await signIn(auditor.account, currentPassword)).token;
    const next = randomUUID();
    const body = { oldPassword: currentPassword, password: next, passwordConfirm: next };
    assert.equal((await api("/me/change-password", auditToken, { ...body, oldPassword: randomUUID() })).status, 400);
    assert.equal((await api("/me/change-password", auditToken, { ...body, passwordConfirm: "wrong" })).status, 400);
    assert.equal(ok(await api("/me/change-password", auditToken, body)).changed, true);
    for (const token of [auditToken, second]) assert.equal((await api("/me", token)).status, 401);
    assert.equal((await signIn(auditor.account, currentPassword)).status, 400);
    auditToken = ok(await signIn(auditor.account, next)).token;
    const logs = ok(await api("/audit", owner)).items;
    assert.deepEqual(logs.map((a) => a.action).sort(), ["change_admin_password", "create_admin_account", "update_admin_profile"]);
    for (const secret of [next, currentPassword]) assert.equal(JSON.stringify(logs).includes(secret), false);
    const receipts = ok(await request("/api/collections/game_command_receipts/records", { token: superToken }));
    assert.equal(receipts.totalItems, 0);
    currentPassword = next;
  });

  await t.test("role changes are versioned, revoke existing sessions and survive restart", async () => {
    const edit = { role: "operator", expectedRevision: 1, reason: "调整任务" };
    const path = `/accounts/${auditor.id}/role`;
    assert.equal((await api(path, auditToken, edit, "PATCH")).status, 403);
    assert.equal((await api(`/accounts/${legacy.id}/role`, owner, edit, "PATCH")).status, 403);
    assert.equal(ok(await api(path, owner, edit, "PATCH")).revision, 2);
    assert.equal((await api(path, owner, edit, "PATCH")).status, 409);
    assert.equal((await api("/audit", auditToken)).status, 401);
    const operator = ok(await signIn(auditor.account, currentPassword)).token;
    assert.equal((await api("/catalog", operator)).status, 200);
    assert.equal((await api("/accounts", operator)).status, 403);
    ok(await api(path, owner, { ...edit, expectedRevision: 2, role: "auditor" }, "PATCH"));
    assert.equal((await api("/catalog", operator)).status, 401);
    await server.restart();
    const fresh = ok(await signIn(auditor.account, currentPassword)).token;
    assert.equal(ok(await api("/me", fresh)).role, "auditor");
    assert.equal((await api("/catalog", fresh)).status, 403);
    assert.equal(ok(await api("/me", owner)).role, "superadmin");
  });
});
