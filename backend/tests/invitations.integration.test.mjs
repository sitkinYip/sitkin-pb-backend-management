import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createTestServer } from "./server.mjs";

const root = "/api/questions/v1";
const adminInvitations = "/admin/invitations";
const invitationCollection = "/api/collections/game_invitations/records";
const unknownId = "zzzzzzzzzzzzzzz";
const forbiddenValue = "INVITATION_TEST_FORBIDDEN_SECRET";

function fixture(server) {
  const { request, adminToken, superToken } = server;
  const ok = (response) => {
    assert.equal(response.status, 200, JSON.stringify(response.data));
    return response.data;
  };
  const call = (path, method = "GET", body, token = adminToken) =>
    request(root + path, { method, body, token });
  const raw = (table, body, id) => request(
    `/api/collections/${table}/records${id ? `/${id}` : ""}`,
    { token: superToken, method: id ? "PATCH" : "POST", body },
  );
  const create = (body) => call(adminInvitations, "POST", { requestId: randomUUID(), ...body });
  const patch = async (id, body) => {
    const path = adminInvitations + "/" + id;
    const latest = await call(path);
    return call(path, "PATCH", { requestId: randomUUID(), expectedVersion: latest.data.revision ?? 1, ...body });
  };
  const remove = (id) => call(`${adminInvitations}/${id}`, "DELETE");
  const list = async (filter = "") =>
    ok(await call(adminInvitations + filter)).invitations;
  const player = async (account, displayName) => {
    const password = `T-${randomUUID()}`;
    const record = ok(await raw("game_players", {
      account, displayName, status: "active", email: `${account.toLowerCase()}@example.test`,
      password, passwordConfirm: password,
    }));
    const login = ok(await request("/api/collections/game_players/auth-with-password", {
      method: "POST", body: { identity: account, password },
    }));
    return { id: record.id, account: record.account, token: login.token, displayName };
  };
  const publicResponse = async (code, status = 200) => {
    const response = await fetch(`${server.base}${root}/invitations/${encodeURIComponent(code)}`);
    assert.equal(response.status, status, `Public invitation HTTP ${response.status}`);
    assert.equal(response.headers.get("cache-control"), "no-store");
    return response.json();
  };
  const audits = async () => ok(await call("/admin/audit")).items
    .filter((item) => item.entityType === "game_invitations");
  return { ok, call, raw, create, patch, remove, list, player, publicResponse, audits };
}

test("real PocketBase: short invitation hooks, audit and restart persistence", { timeout: 180000 }, async (t) => {
  const server = await createTestServer();
  t.after(() => server.stop());
  const f = fixture(server);
  const admin = f.ok(await f.call("/admin/me"));
  const player = await f.player("invite_alpha", "星际旅客");
  const otherPlayer = await f.player("invite_beta", "另一个旅客");
  const auditorPassword = `T-${randomUUID()}`;
  const auditor = f.ok(await f.raw("game_admins", {
    account: "invite_auditor", displayName: "测试审计员", status: "active",
    password: auditorPassword, passwordConfirm: auditorPassword,
  }));
  f.ok(await f.raw("game_admin_access", { admin: auditor.id, role: "auditor", revision: 1 }));
  const auditorToken = f.ok(await server.request("/api/collections/game_admins/auth-with-password", {
    method: "POST", body: { identity: auditor.account, password: auditorPassword },
  })).token;
  const session = async (status, title) => f.ok(await f.raw("game_sessions", {
    seriesKey: randomUUID(), title, revision: 1, status,
  }));
  const assigned = async (owner, scene, status = "assigned") => f.ok(await f.raw("game_assignments", {
    player: owner.id, session: scene.id, seriesKey: scene.seriesKey, status, assignedBy: admin.id,
  }));
  const published = await session("published", "冰原旅途");
  const draft = await session("draft", "未发布旅途");
  const assignment = await assigned(player, published);
  const otherAssignment = await assigned(otherPlayer, published);
  const draftAssignment = await assigned(player, draft);
  const cancelled = await assigned(player, published, "cancelled");
  const expired = await assigned(player, await session("published", "过期任务"));
  f.ok(await f.raw("game_assignments", { endsAt: "2020-01-01 00:00:00.000Z" }, expired.id));
  const baseInput = {
    theme: "aurora", recipient: "银河来客", title: "日落集合", note: "一路顺风 🌌",
    meta: "周末 · 观测站", cta: "出发", player: player.id, assignment: assignment.id,
  };
  let invitation;
  let another;
  let expectedPublic;

  await t.test("all admin operations require an authorized business operator", async () => {
    const operations = [
      [adminInvitations, "GET"], [adminInvitations + "/" + unknownId, "GET"],
      [adminInvitations, "POST", baseInput],
      [`${adminInvitations}/${unknownId}`, "PATCH", { status: "disabled" }],
      [`${adminInvitations}/${unknownId}`, "DELETE"],
    ];
    for (const [path, method, body] of operations) {
      assert.equal((await f.call(path, method, body, null)).status, 401, `${method} requires login`);
      assert.equal((await f.call(path, method, body, player.token)).status, 401, `${method} requires a business admin`);
      assert.equal((await f.call(path, method, body, server.superToken)).status, 403, `${method} rejects a PocketBase superuser token`);
      assert.equal((await f.call(path, method, body, auditorToken)).status, 403, `${method} requires operator access`);
    }
    assert.deepEqual(await f.list(), []);
    assert.deepEqual(await f.audits(), []);
  });

  await t.test("create, normalized public DTO, private collection and unavailable short codes", async () => {
    invitation = f.ok(await f.create(baseInput));
    assert.match(invitation.code, /^[A-Za-z0-9_-]{8,10}$/);
    assert.equal(invitation.status, "active");
    assert.equal(invitation.player, player.id);
    assert.equal(invitation.playerAccount, player.account);
    assert.equal(invitation.playerNickname, player.displayName);
    assert.equal(invitation.assignment, assignment.id);
    assert.equal(invitation.sessionTitle, published.title);
    assert.ok([admin.id, admin.account].includes(invitation.createdBy));
    for (const value of [invitation.created, invitation.updated]) assert.ok(Number.isFinite(Date.parse(value)));
    expectedPublic = {
      code: invitation.code, revision: 1, loginRevision: 1, fieldSources: invitation.fieldSources, theme: baseInput.theme, to: baseInput.recipient,
      title: baseInput.title, note: baseInput.note, meta: baseInput.meta, cta: baseInput.cta,
      account: "invite_alpha", assignmentId: assignment.id, letterId: "",
    };
    assert.deepEqual(await f.publicResponse(invitation.code), expectedPublic);
    const absent = await f.publicResponse("absent-code", 404);
    assert.equal(absent.error.code, "INVITATION_NOT_FOUND");
    for (const code of ["short", "bad!code", "a".repeat(33), "无效邀请码"])
      assert.deepEqual(await f.publicResponse(code, 404), absent);
    for (const token of [undefined, player.token, server.adminToken]) {
      assert.equal((await server.request(invitationCollection, { token })).status, 403);
      assert.equal((await server.request(`${invitationCollection}/${invitation.id}`, { token })).status, 403);
    }
    assert.equal((await server.request(invitationCollection, {
      method: "POST", token: server.adminToken, body: baseInput,
    })).status, 403);
  });

  await t.test("validation rejects invalid input without persisting data or audit rows", async () => {
    const invalid = [
      { theme: null }, { theme: "unknown" }, { status: "paused" },
      { recipient: "字".repeat(33) }, { title: "字".repeat(41) }, { note: "字".repeat(161) },
      { meta: "字".repeat(49) }, { cta: "字".repeat(19) }, { cta: 123 },
      { to: "字".repeat(33), recipient: undefined },
      { title: "with\nline break" }, { note: "trailing\u007f" }, { meta: "embedded\u0085control" },
      { recipient: "leading\u0000control" }, { note: "orphan\ud800" }, { note: "\udfffshown" },
      { code: "admin-selected-code" }, { initialPassword: forbiddenValue },
      { player: unknownId }, { assignment: unknownId },
      { assignment: otherAssignment.id }, { assignment: draftAssignment.id }, { assignment: cancelled.id }, { assignment: expired.id },
    ];
    for (const override of invalid) {
      const response = await f.create({ ...baseInput, ...override });
      const label = Object.keys(override).join(", ");
      assert.equal(response.status, 400, `${label}: ${JSON.stringify(response.data)}`);
      assert.equal(response.data.error.code, "INVALID_INPUT", label);
      assert.equal(JSON.stringify(response.data).includes(forbiddenValue), false);
    }
    const accountChange = await f.patch(invitation.id, { player: otherPlayer.id });
    assert.equal(accountChange.status, 400);
    const badPatch = await f.patch(invitation.id, { initialPassword: forbiddenValue, title: "不应保存" });
    assert.equal(badPatch.status, 400);
    assert.equal(JSON.stringify(badPatch.data).includes(forbiddenValue), false);
    assert.deepEqual(await f.list(), [invitation]);
    assert.deepEqual((await f.audits()).map((item) => item.action), ["create_invitation"]);
  });

  await t.test("list filtering and update ordering, editing, toggle and explicit relation clears", async () => {
    another = f.ok(await f.create({ theme: "letter", player: otherPlayer.id }));
    assert.match(another.code, /^[A-Za-z0-9_-]{8,10}$/);
    assert.notEqual(another.code, invitation.code);
    assert.deepEqual(await f.list(`?player=${player.id}`), [invitation]);
    assert.deepEqual(await f.list(`?player=${otherPlayer.id}`), [another]);
    assert.deepEqual(await f.list(`?player=${unknownId}`), []);
    assert.deepEqual((await f.list()).map((row) => row.id), [another.id, invitation.id]);
    const changes = { theme: "frost", to: "远方来客", title: "题".repeat(40), note: "寄".repeat(159) + "🌌", meta: "地点", cta: "继续" };
    invitation = f.ok(await f.patch(invitation.id, changes));
    assert.deepEqual((await f.list()).map((row) => row.id), [invitation.id, another.id]);
    assert.equal(invitation.code, expectedPublic.code);
    assert.equal(invitation.recipient, changes.to);
    assert.equal(invitation.player, player.id);
    assert.equal(invitation.assignment, assignment.id);
    expectedPublic = { ...expectedPublic, revision: 2, ...changes };
    assert.deepEqual(await f.publicResponse(invitation.code), expectedPublic);

    const disabled = f.ok(await f.patch(invitation.id, { status: "disabled" }));
    assert.equal(disabled.status, "disabled");
    assert.deepEqual(await f.publicResponse(invitation.code, 404), await f.publicResponse("absent-code", 404));
    invitation = f.ok(await f.patch(invitation.id, { status: "active" }));
    expectedPublic.revision = 4;
    assert.deepEqual(await f.publicResponse(invitation.code), expectedPublic);

    another = f.ok(await f.patch(another.id, { player: "", assignment: otherAssignment.id }));
    assert.equal(another.player, "");
    assert.equal(another.assignment, otherAssignment.id);
    assert.equal((await f.publicResponse(another.code)).assignmentId, otherAssignment.id);
    assert.equal((await f.publicResponse(another.code)).account, "");
    another = f.ok(await f.patch(another.id, { assignment: "" }));
    assert.equal((await f.publicResponse(another.code)).assignmentId, "");
    assert.deepEqual(await f.list(`?player=${otherPlayer.id}`), []);
  });

  await t.test("public results dynamically track player, session and assignment changes", async () => {
    f.ok(await f.raw("game_players", { status: "disabled" }, player.id));
    expectedPublic.revision++;
    expectedPublic.loginRevision++;
    assert.deepEqual(await f.publicResponse(invitation.code), { ...expectedPublic, account: "" });
    f.ok(await f.raw("game_players", { status: "active" }, player.id));
    f.ok(await f.raw("game_sessions", { status: "archived" }, published.id));
    assert.deepEqual(await f.publicResponse(invitation.code), { ...expectedPublic, assignmentId: "" });
    invitation = f.ok(await f.patch(invitation.id, { title: "场次下线后仍可改文案" }));
    expectedPublic = { ...expectedPublic, revision: 6, title: invitation.title };

    f.ok(await f.raw("game_sessions", { status: "published" }, published.id));
    f.ok(await f.raw("game_assignments", { status: "cancelled" }, assignment.id));
    assert.deepEqual(await f.publicResponse(invitation.code), { ...expectedPublic, assignmentId: "" });
    f.ok(await f.raw("game_assignments", { status: "completed", player: otherPlayer.id }, assignment.id));
    assert.deepEqual(await f.publicResponse(invitation.code), { ...expectedPublic, assignmentId: "" });
    f.ok(await f.raw("game_assignments", { player: player.id, endsAt: "2020-01-01 00:00:00.000Z" }, assignment.id));
    assert.deepEqual(await f.publicResponse(invitation.code), expectedPublic);
  });

  await t.test("deletion revokes the URL and audited data persist across restart", async () => {
    assert.deepEqual(f.ok(await f.remove(another.id)), { id: another.id });
    assert.equal((await f.remove(another.id)).status, 404);
    assert.equal((await f.patch(another.id, { title: "已删除" })).status, 404);
    const logs = await f.audits();
    assert.deepEqual(logs.filter((row) => row.entityId === invitation.id).map((row) => row.action).sort(), [
      "create_invitation", "update_invitation", "update_invitation", "update_invitation", "update_invitation",
    ]);
    assert.deepEqual(logs.filter((row) => row.entityId === another.id).map((row) => row.action).sort(), [
      "create_invitation", "delete_invitation", "update_invitation", "update_invitation",
    ]);
    assert.ok(logs.every((row) => row.actor === admin.id));
    assert.doesNotMatch(JSON.stringify(logs), /initialPassword|INVITATION_TEST_FORBIDDEN_SECRET/);
    const records = f.ok(await server.request(invitationCollection, { token: server.superToken })).items;
    assert.equal(records.length, 1);
    assert.doesNotMatch(JSON.stringify(records), /initialPassword|INVITATION_TEST_FORBIDDEN_SECRET/);

    await server.restart();
    assert.deepEqual(await f.publicResponse(invitation.code), expectedPublic);
    assert.equal((await f.publicResponse(another.code, 404)).error.code, "INVITATION_NOT_FOUND");
    assert.deepEqual(invitation.issues, ["任务不可用或归属已变更"]);
    assert.deepEqual(await f.list(), [{ ...invitation, issues: [] }]);
    assert.deepEqual(await f.audits(), logs);
  });
});

test("mixed sources, revision conflicts, replay, public cards and rebinding", {timeout:180000}, async t=>{
  const server = await createTestServer();
  t.after(()=>server.stop());
  const f=fixture(server);
  const a=await f.player("first_user","甲");
  const b=await f.player("second_user","乙");
  const requestId=randomUUID();
  const input={name:"内部搜索",theme:"frost",note:"甲\r\n乙\r丙",player:a.id,requestId,
    fieldSources:{account:"link",theme:"off",note:"link"}};
  const card=f.ok(await f.create(input));
  assert.equal(card.fixedAccount,a.account);
  assert.deepEqual(f.ok(await f.create(input)),card);
  assert.equal((await f.create({...input,name:"其他"})).status,409);
  assert.equal((await f.create({...input,requestId:randomUUID(),fieldSources:{redirect:"link"}})).status,400);
  assert.equal((await f.create({...input,requestId:randomUUID(),fieldSources:{title:"link"}})).status,400);
  const view=await f.publicResponse(card.code);
  assert.equal(view.theme,"aurora");
  assert.equal(view.note,"甲\n乙\n丙");
  assert.equal(view.account,a.account);
  assert.ok(!("name" in view || "fixedAccount" in view || "player" in view));
  for (const filter of ["?q=内部","?q=first_user","?q=甲","?code="+card.code,"?status=active"])
    assert.equal((await f.list(filter))[0].id,card.id);
  const edits=await Promise.all(["编辑甲","编辑乙"].map(title=>f.patch(card.id,{title,expectedVersion:1})));
  assert.deepEqual(edits.map(x=>x.status).sort(),[200,409]);
  assert.equal((await f.publicResponse(card.code)).loginRevision,1);
  const body={expectedVersion:2,requestId:randomUUID(),fieldSources:{account:"off"}};
  const hidden=f.ok(await f.patch(card.id,body));
  assert.deepEqual(f.ok(await f.patch(card.id,body)),hidden);
  assert.equal(hidden.player,a.id);
  assert.equal((await f.publicResponse(card.code)).account,"");
  assert.equal(hidden.loginRevision,2);
  for (const person of [b,a]) {
    const next=f.ok(await f.patch(card.id,{player:person.id,fieldSources:{account:"link"}}));
    assert.equal(next.loginRevision,person===a?4:3);
    assert.equal(next.fixedAccount,person.account);
  }
  assert.equal(f.ok(await f.patch(card.id,{revokeLogin:true})).loginRevision,5);
  f.ok(await f.raw("game_players",{account:"other_name"},a.id));
  const renamed=await f.publicResponse(card.code);
  assert.equal(renamed.loginRevision,6);
  assert.equal(renamed.account,"");
  const unbound=f.ok(await f.patch(card.id,{player:"",fieldSources:{account:"off"}}));
  assert.equal(unbound.loginRevision,7);
  assert.equal(unbound.fixedAccount,"");
  f.ok(await f.create({theme:"aurora",status:"disabled"}));
  const paged=f.ok(await f.call(adminInvitations+"?page=2&perPage=1"));
  assert.equal(paged.total,2);
  assert.equal(paged.invitations.length,1);
  assert.equal((await f.list("?status=disabled")).length,1);
  assert.equal((await f.call(adminInvitations+"/"+card.id,"PATCH",{title:"缺版本",requestId:randomUUID()})).status,400);
});
