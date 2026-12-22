import { execFileSync } from "node:child_process";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import wearableDelta from "../deploy/1panel/allowed-delta.wearable.json" with { type: "json" };
import { validateAllowedDelta } from "../scripts/lib/release-plan.mjs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { loadNativeWearableContract } from "./progress-watch-native-contract.mjs";
import { createTestServer } from "./server.mjs";

function ok(response) {
  assert.equal(response.status, 200, JSON.stringify(response.data.error));
  return response.data;
}

async function fixture(t) {
  const server = await createTestServer();
  t.after(() => server.stop());
  const request = (path, token, body, method = body ? "POST" : "GET") =>
    server.request(path, { token, body, method });
  const call = (path, token, body) => request("/api/questions/v1" + path, token, body);
  const write = (path, values = {}) => call("/admin/" + path, server.adminToken, { requestId: randomUUID(), ...values });
  const raw = (name, body) => request("/api/collections/" + name + "/records", server.superToken, body).then(ok);
  async function player(account) {
    const password = "T-" + randomUUID();
    const row = await raw("game_players", { account, displayName: account, status: "active", mustChangePassword: false,
      password, passwordConfirm: password });
    await raw("game_player_stats", { player: row.id, totalXp: 0 });
    const auth = ok(await request("/api/collections/game_players/auth-with-password", "", { identity: account, password }));
    return { id: row.id, token: auth.token };
  }
  const a = await player("wearalice"), b = await player("wearbob");
  const admin = "wearable/" + a.id;
  const detail = () => call("/admin/" + admin, server.adminToken).then(ok);
  const config = (suffix = "") => call("/me/wearable" + suffix, a.token).then(ok);
  const post = (action, body) => write(admin + "/" + action, body);
  const letter = ok(await write("home-letters", {
    title: "星海", status: "published", template: "immersive", audienceType: "selected",
    recipientIds: [a.id], triggerMode: "direct", content: "仅定向",
  }));
  return { server, a, b, admin, call, write, detail, config, post, letter, request };
}

test("独立档案校验、任务雷达、并发版本与账号隔离", { timeout: 120000 }, async t => {
  const { a, b, server, admin, call, config, write, post, request, detail } = await fixture(t);
  assert.equal((await call("/admin/" + admin, a.token)).status, 401);
  assert.equal((await call("/me/wearable")).status, 401);
  for (const table of ["profiles", "activations"])
    assert.equal((await request("/api/collections/game_wearable_" + table + "/records", a.token)).status, 403);
  const initial = await config();
  assert.deepEqual(initial.effects, { pulse: true, finale: true, vibration: true, autoSeconds: 8, pulseMs: 1800 });
  assert.equal(initial.player, a.id);
  assert.equal(initial.enabled, true);
  assert.equal(initial.awakening, undefined);
  const question = ok(await write("questions", { title: "谜面", kind: "text", content: [{ text: "题" }], acceptedAnswers: ["星"] }));
  ok(await write("questions/" + question.id + "/publish"));
  const session = ok(await write("sessions", { title: "夜航", levels: [{ question: question.id, xp: 0 }] }));
  ok(await write("sessions/" + session.id + "/publish"));
  const assign = async (player) => ok(await write("assignments", { target: "selected", sessionId: session.id,
    playerIds: [player] })).results[0].assignmentId;
  const assignment = await assign(a.id), foreign = await assign(b.id);
  assert.deepEqual((await detail()).tasks, [{ id: assignment, title: "夜航" }]);
  assert.equal((await call("/admin/wearable", a.token)).status, 401);
  assert.equal(ok(await call("/admin/wearable", server.adminToken)).items.length, 2);
  const override = { assignment, tone: "gold", label: "夜航" };
  for (const profile of [{ milestoneDate: "2025-02-29" }, { effects: { autoSeconds: 1 } },
    { effects: { pulseMs: 4001 } }, { effects: { vibration: 1 } }, { radarLabel: "星".repeat(9) },
    { radarOverrides: [override, override] }, { radarOverrides: [{ ...override, assignment: foreign }] },
    { captionMode: "label" }, { arbitrary: true }])
    assert.equal((await post("profile", { profile, expectedRevision: 0 })).status, 400);
  const profile = { milestoneDate: "2024-02-29", radarLabel: "默认", radarOverrides: [override],
    effects: { autoSeconds: 0, pulse: false } };
  const input = { profile, expectedRevision: 0, requestId: randomUUID() };
  const saved = ok(await post("profile", input));
  assert.deepEqual(ok(await post("profile", input)), saved);
  assert.equal((await post("profile", { profile, expectedRevision: 0 })).status, 409);
  const task = await config("?assignmentId=" + assignment);
  assert.equal(task.milestone.date, profile.milestoneDate);
  assert.deepEqual(task.radar, { tone: "gold", label: "夜航" });
  assert.equal((await config("?assignmentId=" + foreign)).radar.label, "默认");
  assert.equal(task.effects.pulse, false);
  assert.equal(task.effects.autoSeconds, 0);
  assert.equal((await detail()).profile.revision, 1);
  assert.equal(ok(await call("/me/wearable", b.token)).milestone.date, "");
  const responses = await Promise.all([1, 2].map(() => post("profile", { profile: { status: "disabled" }, expectedRevision: 1 })));
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
  assert.deepEqual(await config(), { v: 1, enabled: false, player: a.id });
  assert.equal(ok(await request("/api/collections/game_admin_audit_logs/records", server.superToken))
    .items.filter(record => record.action === "wearable_profile").length, 2);
});

test("并发佩戴只发给一个领取者，展示回执独立，支持幂等补发及撤销", { timeout: 120000 }, async t => {
  const { server, a, b, letter, post, config, call, detail, write, request } = await fixture(t);
  const schedule = { homeLetter: letter.id, requestId: randomUUID() };
  assert.equal((await write("wearable/" + b.id + "/schedule", schedule)).status, 400);
  assert.equal((await post("schedule", { ...schedule, endsAt: "2020-01-01T00:00:00Z" })).status, 400);
  const start = ok(await post("schedule", schedule));
  assert.deepEqual(ok(await post("schedule", schedule)), start);
  assert.equal((await post("schedule", { homeLetter: letter.id })).status, 409);
  const snapshot = await config();
  assert.equal(snapshot.awakening.key, start.id);
  assert.equal(JSON.stringify(await config()).includes("仅定向"), false);
  const action = (id, name, claimId, user = a) => call("/me/wearable/" + id + "/" + name, user.token, { claimId });
  const claims = [randomUUID(), randomUUID()];
  assert.equal((await action(start.id, "trigger", claims[0], b)).status, 404);
  assert.equal((await action(start.id, "presented", claims[0])).status, 404);
  const results = await Promise.all(claims.map(id => action(start.id, "trigger", id)));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  const i = results.findIndex(r => r.status === 200);
  assert.equal(ok(results[i]).content, "仅定向");
  assert.equal(ok(await action(start.id, "trigger", claims[i])).id, letter.id);
  assert.equal((await action(start.id, "presented", claims[1-i])).status, 404);
  assert.equal((await detail()).history[0].status, "triggered");
  const ack = ok(await action(start.id, "presented", claims[i]));
  assert.deepEqual(ok(await action(start.id, "presented", claims[i])), ack);
  const nativeCheckout = process.env.STARWARD_PROGRESS_NATIVE_CHECKOUT;
  if (nativeCheckout) await t.test("真实配置、定向信及回执可由鸿蒙生产解码器读取", async () => {
    const native = await loadNativeWearableContract(nativeCheckout);
    const dto = native.decodeWearConfig(JSON.stringify(snapshot), a.id);
    assert.equal(dto.awakening.key, start.id);
    assert.equal(dto.timing.autoSeconds, 8);
    const decoded = native.decodeDirectLetter(JSON.stringify(ok(results[i])), dto.awakening.letterId);
    assert.equal(decoded.template, "immersive");
    assert.equal(decoded.triggerMode, "direct");
    native.validateWearReceipt(JSON.stringify(ack), dto.awakening.key);
  });
  assert.equal((await action(start.id, "trigger", claims[i])).status, 404);
  assert.equal((await config()).awakening, undefined);
  const row = (await detail()).history[0];
  assert.equal(row.status, "presented");
  assert.ok(row.presentedAt && row.triggeredAt && !row.claimHash);
  const later = ok(await post("schedule", { homeLetter: letter.id, startsAt: new Date(Date.now()+3600000).toISOString() }));
  assert.equal((await config()).awakening, undefined);
  assert.equal((await action(later.id, "trigger", claims[i])).status, 404);
  ok(await post("revoke", { id: later.id, expectedRevision: 1 }));
  const immediate = ok(await post("schedule", { homeLetter: letter.id }));
  ok(await action(immediate.id, "trigger", claims[i]));
  assert.equal((await post("revoke", { id: immediate.id, expectedRevision: 1 })).status, 409);
  ok(await post("revoke", { id: immediate.id, expectedRevision: 2 }));
  const withdrawn = await action(immediate.id, "presented", claims[i]);
  assert.equal(withdrawn.status, 404);
  assert.equal(withdrawn.data.error.code, "WEARABLE_CLOSED");
  assert.equal((await action(immediate.id, "trigger", claims[i])).status, 404);
  assert.equal(ok(await request("/api/collections/game_home_letter_views/records", server.superToken)).totalItems, 0);
  assert.equal(ok(await call("/home-letters/" + letter.id + "/ack", a.token, { action: "dismiss" })).viewCount, 1);
  assert.equal((await post("schedule", { homeLetter: letter.id })).status, 400);
});

const migration = "1797900000_wearable.js";
const deployment = fileURLToPath(new URL("../deploy/1panel/", import.meta.url));

test("腕上档案逐库升级仅增加两张私有空表，旧玩家和首页信不变", { timeout: 180000 }, async (t) => {
  const names = await readdir(new URL("../pb_migrations", import.meta.url));
  const prior = names.filter((name) => /^\d+_.+\.js$/.test(name) && name < migration);
  const server = await createTestServer({ migrationNames: prior });
  t.after(() => server.stop());
  const admin = async (route, values) => {
    const response = await server.request("/api/questions/v1/admin/" + route, {
      token: server.adminToken,
      method: values ? "POST" : "GET",
      body: values && { requestId: randomUUID(), ...values },
    });
    assert.equal(response.status, 200, response.data.error?.message);
    return response.data;
  };
  const player = await admin("players", {
    account: "wearable_upgrade", displayName: "迁移验收", password: "Test-" + randomUUID(),
  });
  await admin("home-letters", { title: "原有信件", status: "published" });
  const before = await admin("home-letters");
  const account = "wearable/" + player.id;
  assert.equal((await server.request("/api/questions/v1/admin/" + account, { token: server.adminToken })).status, 409);
  validateAllowedDelta(wearableDelta);
  const source = server.dataDirectory();
  const db = new DatabaseSync(join(source, "data.db"));
  try {
    db.exec("ANALYZE");
  } finally {
    db.close();
  }
  await server.upgradeMigrations({
    restoreCopy: true, targetMigrationNames: [...prior, migration],
    verifyRehearsal(trial, copy) {
      assert.notEqual(source, copy);
      const evidence = JSON.parse(execFileSync("python3", ["-c", `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("release_runner", sys.argv[1])
runner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runner)
with open(sys.argv[5]) as file:
    delta = json.load(file)
before, trial, copy = [runner._sqlite_summary(path) for path in sys.argv[2:5]]
assert len(before["migrationRows"]) == 31 and len(copy["migrationRows"]) == 32
runner._validate_migration_delta(before, trial, delta, delta["newMigrationFiles"])
result = runner._validate_migration_delta(before, copy, delta, delta["newMigrationFiles"])
runner._equivalent_rehearsed_outcome(trial, copy, delta)
runner._validate_post_switch_structure(trial, trial, delta)
print(json.dumps(result))
`, join(deployment, "release-runner.py"), join(source, "data.db"), join(trial, "data.db"),
        join(copy, "data.db"), join(deployment, "allowed-delta.wearable.json")], {
        encoding: "utf8", env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
      }));
      assert.equal(evidence.addedMigrationCount, 1);
      assert.equal(evidence.addedCollectionCount, 2);
      assert.equal(evidence.addedSchemaObjectCount, 7);
    },
  });
  assert.deepEqual(await admin("home-letters"), before);
  assert.equal((await admin(account)).profile.revision, 0);
  await admin(account + "/profile", { expectedRevision: 0, profile: { milestoneDate: "2025-07-12" } });
  await server.restart();
  assert.equal((await admin(account)).profile.milestoneDate, "2025-07-12");
});

test("活动过期、转移展示资格、停用与首页信归档不会重复投放", { timeout: 120000 }, async t => {
  const { a, server, request, call, post, letter, config, detail } = await fixture(t);
  const event = ok(await post("schedule", { homeLetter: letter.id }));
  const path = "/me/wearable/" + event.id + "/";
  const first = { claimId: randomUUID() }, second = { claimId: randomUUID() };
  const deliver = (action, body) => call(path + action, a.token, body);
  const patch = body => request("/api/collections/game_wearable_activations/records/" + event.id,
    server.superToken, body, "PATCH").then(ok);
  ok(await post("profile", { profile: { status: "disabled" }, expectedRevision: 0 }));
  assert.equal((await deliver("trigger", first)).status, 404);
  ok(await post("profile", { profile: {}, expectedRevision: 1 }));
  ok(await deliver("trigger", first));
  const start = (await detail()).history[0];
  await patch({ leaseUntil: "2020-01-01T00:00:00Z" });
  ok(await deliver("trigger", second));
  assert.equal((await detail()).history[0].triggeredAt, start.triggeredAt);
  assert.equal((await deliver("presented", first)).status, 404);
  await patch({ endsAt: "2020-01-01T00:00:00Z" });
  assert.equal((await config()).awakening, undefined);
  assert.equal((await deliver("trigger", second)).status, 404);
  const archived = ok(await request("/api/questions/v1/admin/home-letters/" + letter.id, server.adminToken,
    { requestId: randomUUID(), expectedVersion: letter.version }, "DELETE"));
  assert.equal(archived.status, "archived");
  assert.equal((await detail()).history.length, 1);
  assert.equal((await detail()).letters.length, 0);
});
