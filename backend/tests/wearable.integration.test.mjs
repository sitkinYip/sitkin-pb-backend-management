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

test("剧情图标随短句保存和清除，严格校验，鸿蒙可读取同一份剧情", { timeout: 120000 }, async () => {
  const server = await createTestServer();
  try {
    const request = async (path, method = "GET", body) => server.request("/api/questions/v1/admin/" + path, {
      method, token: server.adminToken, body: body ? { requestId: randomUUID(), ...body } : undefined,
    });
    const draft = { kind: "bless", title: "共振", payload: {
      phrases: [{ text: "启程" }], wearableLine: "共赴星海", wearableIcon: "moon", wearableHaloColor: "#68dec7",
    } };
    const { id } = ok(await request("narratives", "POST", draft));
    const story = async () => ok(await request("catalog")).narratives.find(row => row.id === id);
    const edit = fields => request("narratives/" + id, "PATCH", { ...draft, payload: { ...draft.payload, ...fields } });
    const first = await story();
    assert.equal(first.payload.wearableIcon, "moon");
    assert.equal(first.payload.wearableHaloColor, "#68DEC7");
    assert.equal(first.payload.wearableLine, "共赴星海");
    if (process.env.STARWARD_PROGRESS_NATIVE_CHECKOUT) {
      const native = await loadNativeWearableContract(process.env.STARWARD_PROGRESS_NATIVE_CHECKOUT);
      const decoded = native.decodeNarrative(JSON.stringify(first));
      assert.equal(decoded.wearableIcon, "moon");
      assert.equal(decoded.wearableHaloColor, "#68DEC7");
      assert.equal(decoded.wearableLine, "共赴星海");
    }
    assert.equal((await edit({ wearableIcon: "invalid" })).status, 400);
    assert.equal((await edit({ wearableHaloColor: "#fff" })).status, 400);
    assert.equal((await story()).payload.wearableHaloColor, "#68DEC7");
    assert.equal((await story()).payload.wearableIcon, "moon");
    ok(await edit({ wearableIcon: "" }));
    const cleared = (await story()).payload;
    assert.equal(cleared.wearableLine, "共赴星海");
    assert.ok(!Object.hasOwn(cleared, "wearableIcon"));
    assert.equal(cleared.wearableHaloColor, "#68DEC7");
    ok(await edit({ wearableHaloColor: "" }));
    const automatic = (await story()).payload;
    assert.ok(!Object.hasOwn(automatic, "wearableHaloColor"));
    assert.equal(automatic.wearableIcon, "moon");
    ok(await edit({ wearableLine: "" }));
    assert.ok(!Object.hasOwn((await story()).payload, "wearableIcon"));
    assert.ok(!Object.hasOwn((await story()).payload, "wearableHaloColor"));
  } finally {
    await server.stop();
  }
});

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
  const override = { assignment, tone: "gold", label: "夜航", icon: "compass" };
  for (const profile of [{ milestoneDate: "2025-02-29" }, { effects: { autoSeconds: 1 } },
    { effects: { pulseMs: 4001 } }, { effects: { vibration: 1 } }, { radarLabel: "星".repeat(9) },
    { radarOverrides: [override, override] }, { radarOverrides: [{ ...override, assignment: foreign }] },
    { effects: { icons: { home: "unknown" } } }, { effects: { icons: { unknown: "heart" } } },
    { effects: { icons: { waiting: ["heart"] } } }, { radarOverrides: [{ ...override, icon: "https://example.org" }] },
    { captionMode: "label" }, { arbitrary: true }])
    assert.equal((await post("profile", { profile, expectedRevision: 0 })).status, 400);
  const icons = { home: "planet", radar: "comet", waiting: "letter", ready: "bloom", pending: "moon", pulse: "gem" };
  ok(await write("milestones/" + a.id, { items: [{ date: "2024-02-29", label: "", type: "anniversary", enabled: true }], expectedRevision: 0 }));
  const profile = { radarLabel: "默认", radarOverrides: [override],
    effects: { autoSeconds: 0, pulse: false, icons } };
  const input = { profile, expectedRevision: 0, requestId: randomUUID() };
  const saved = ok(await post("profile", input));
  assert.deepEqual(ok(await post("profile", input)), saved);
  assert.equal((await post("profile", { profile, expectedRevision: 0 })).status, 409);
  const task = await config("?assignmentId=" + assignment);
  assert.equal(task.milestone.date, "2024-02-29");
  assert.deepEqual(task.radar, { tone: "gold", label: "夜航", icon: "compass" });
  assert.deepEqual(task.effects.icons, icons);
  assert.deepEqual((await detail()).profile.effects.icons, icons);
  assert.equal((await config("?assignmentId=" + foreign)).radar.icon, "comet");
  if (process.env.STARWARD_PROGRESS_NATIVE_CHECKOUT) {
    const native = await loadNativeWearableContract(process.env.STARWARD_PROGRESS_NATIVE_CHECKOUT);
    const decoded = native.decodeWearConfig(JSON.stringify(task), a.id);
    assert.deepEqual({ ...decoded.icons }, { ...icons, radar: "compass" });
  }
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
  assert.equal((await server.request("/api/questions/v1/admin/" + account, { token: server.adminToken })).status, 409);
  // Seed the previous schema directly, before the stand-alone milestone migration exists.
  ok(await server.request("/api/collections/game_wearable_profiles/records", {
    token: server.superToken, method: "POST", body: { player: player.id, revision: 2, status: "disabled",
      milestoneDate: "2025-07-12", milestoneLabel: "启程", captionMode: "label", radarTone: "idle",
      effects: { icons: { home: "planet" } } },
  }));
  await server.upgradeMigrations();
  await server.restart();
  const calendar = await admin("milestones/" + player.id);
  assert.equal(calendar.revision, 1);
  assert.ok(calendar.defaultId);
  assert.deepEqual(calendar.items, [{ id: calendar.defaultId, date: "2025-07-12", label: "启程",
    type: "anniversary", enabled: true }]);
  const migrated = (await admin(account)).profile;
  assert.equal(migrated.milestoneDate, "2025-07-12");
  assert.equal(migrated.revision, 2);
  assert.deepEqual(migrated.effects.icons, { home: "planet" });
  await admin("milestones/" + player.id, { expectedRevision: 1, items: [], removedIds: [calendar.defaultId] });
  await server.restart();
  const cleared = (await admin(account)).profile;
  assert.equal(cleared.milestoneDate, "");
  assert.equal(cleared.captionMode, "rank");
  assert.equal(cleared.status, "disabled");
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

test("多条纪念日与倒数日按玩家隔离，保留标识，防止误删、过期写入及错误计日", { timeout: 120000 }, async t => {
  const { server, a, b, call, config, write, post, request, detail } = await fixture(t);
  const url = "milestones/" + a.id;
  const mine = async () => ok(await call("/me/milestones", a.token));
  const admin = async () => ok(await call("/admin/" + url, server.adminToken));
  assert.equal((await call("/me/milestones")).status, 401);
  assert.equal((await call("/admin/" + url, a.token)).status, 401);
  for (const table of ["game_milestone_calendars", "game_milestones"])
    assert.equal((await request("/api/collections/" + table + "/records", a.token)).status, 403);
  assert.equal(ok(await call("/admin/milestones", server.adminToken)).items.length, 2);
  assert.deepEqual(await mine(), { v: 1, player: a.id, items: [], defaultId: "" });
  const first = { date: "2024-02-29", label: "初见", type: "anniversary", enabled: true };
  const second = { date: "2030-06-02", label: "去看海", type: "countdown", enabled: true };
  const hidden = { ...first, enabled: false, label: "惊喜" };
  const input = { items: [hidden, first, second], expectedRevision: 0, requestId: randomUUID() };
  for (const bad of [{ date: "2026-02-29" }, { date: "0000-01-01" }, { date: "2024-1-01" }, { date: "" },
    { label: "多\n行" }, { label: "星".repeat(9) }, { player: b.id }, { date: null }, { enabled: "true" },
    { type: "annual" }, { background: "https://example.org" }])
    assert.equal((await write(url, { items: [{ ...first, ...bad }], expectedRevision: 0 })).status, 400);
  assert.equal((await write(url, { items: Array(33).fill(first), expectedRevision: 0 })).status, 400);
  assert.deepEqual(ok(await write(url, input)), { revision: 1 });
  assert.deepEqual(ok(await write(url, input)), { revision: 1 });
  const [draft, one, two] = (await admin()).items;
  const live = await mine();
  assert.equal(live.defaultId, one.id);
  assert.equal(live.items.length, 2);
  assert.deepEqual(live.items[1], { id: two.id, type: "countdown", label: second.label, date: second.date });
  assert.ok(!JSON.stringify(live).includes(hidden.label));
  assert.deepEqual(ok(await call("/me/milestones?player=" + a.id, b.token)).items, []);
  assert.equal((await write("milestones/" + b.id, { items: [one], expectedRevision: 0 })).status, 400);
  assert.equal((await detail()).profile.revision, 0);
  assert.deepEqual((await config()).milestone, { date: first.date, label: first.label });
  assert.equal((await write(url, { items: [], expectedRevision: 0 })).status, 409);
  const old = { status: "disabled", milestoneDate: first.date, milestoneLabel: first.label };
  ok(await post("profile", { profile: old, expectedRevision: 0 }));
  assert.equal((await config()).enabled, false);
  assert.deepEqual(await mine(), live);
  for (const items of [[one], [draft, one, two, two]])
    assert.equal((await write(url, { items, expectedRevision: 1 })).status, 400);
  const race = await Promise.all([1, 2].map(() => write(url,
    { items: [two, { ...one, label: "相遇" }], removedIds: [draft.id], expectedRevision: 1 })));
  assert.deepEqual(race.map(r => r.status).sort(), [200, 409]);
  assert.equal((await post("profile", { expectedRevision: 1, profile: old })).status, 409);
  ok(await post("profile", { expectedRevision: 1, profile: { captionMode: "label" } }));
  assert.equal((await config()).milestone.date, "");
  const typed = await config("?milestoneTypes=1");
  assert.deepEqual(typed.milestone, { label: second.label, date: second.date, type: "countdown" });
  const reordered = await mine();
  assert.deepEqual(reordered.items.map(x => x.id), [two.id, one.id]);
  assert.equal(reordered.defaultId, two.id);
  if (process.env.STARWARD_PROGRESS_NATIVE_CHECKOUT) {
    const native = await loadNativeWearableContract(process.env.STARWARD_PROGRESS_NATIVE_CHECKOUT);
    assert.deepEqual(native.decodeMilestones(JSON.stringify(reordered), a.id).items, reordered.items);
    assert.equal(native.decodeWearConfig(JSON.stringify(typed), a.id).milestone.type, "countdown");
  }
  ok(await write(url, { items: [{ ...two, enabled: false }, one], expectedRevision: 2 }));
  assert.equal((await mine()).defaultId, one.id);
  ok(await write(url, { items: [], removedIds: [one.id, two.id], expectedRevision: 3 }));
  assert.deepEqual((await mine()).items, []);
  assert.equal((await config()).captionMode, "rank");
  assert.equal((await detail()).profile.milestoneDate, "");
  const logs = ok(await request("/api/collections/game_admin_audit_logs/records", server.superToken));
  assert.equal(logs.items.filter(row => row.action === "milestone_save").length, 4);
  assert.equal(JSON.stringify(logs).includes(second.label), false);
});

test("每年倒数按端能力投影，保留参照日和标识，旧表单不可覆盖循环规则", { timeout: 120000 }, async t => {
  const { server, a, call, write, config, detail } = await fixture(t);
  const url = "milestones/" + a.id;
  const festival = { date: "2024-02-10", label: "春节", type: "countdown", repeat: "lunar", enabled: true };
  const leap = { ...festival, date: "2000-02-29", label: "闰日", repeat: "solar" };
  for (const bad of [{ repeat: "monthly" }, { repeat: null }, { type: "anniversary" }, { date: "1899-01-01" }])
    assert.equal((await write(url, { items: [{ ...festival, ...bad }], expectedRevision: 0 })).status, 400);
  ok(await write(url, { items: [festival, leap], expectedRevision: 0 }));
  const admin = () => call("/admin/" + url, server.adminToken).then(ok);
  const [one, two] = (await admin()).items;
  const modern = ok(await call("/me/milestones?recurrence=1", a.token));
  assert.deepEqual(modern.items.map(x => [x.id, x.date, x.repeat]),
    [[one.id, festival.date, "lunar"], [two.id, leap.date, "solar"]]);
  const profile = (await detail()).profile;
  assert.equal(profile.milestoneRepeat, "lunar");
  assert.equal((await config()).milestone.date, "");
  const current = await config("?milestoneTypes=1&recurrence=1");
  assert.deepEqual(current.milestone, { date: festival.date, type: "countdown", repeat: "lunar", label: festival.label });
  if (process.env.STARWARD_PROGRESS_NATIVE_CHECKOUT) {
    const native = await loadNativeWearableContract(process.env.STARWARD_PROGRESS_NATIVE_CHECKOUT);
    assert.deepEqual(native.decodeMilestones(JSON.stringify(modern), a.id).items, modern.items);
    assert.equal(native.decodeWearConfig(JSON.stringify(current), a.id).milestone.repeat, "lunar");
  }
  const old = ok(await call("/me/milestones", a.token));
  assert.equal(old.items[0].repeat, undefined);
  assert.ok(old.items[0].date >= new Date(Date.now() + 28800000).toISOString().slice(0, 10));
  assert.equal((await config("?milestoneTypes=1")).milestone.date, old.items[0].date);
  const { repeat, ...plain } = one;
  assert.equal(repeat, "lunar");
  assert.equal((await write(url, { items: [{ ...plain, date: leap.date }, two], expectedRevision: 1 })).status, 400);
  ok(await write(url, { items: [plain, two], expectedRevision: 1 }));
  assert.equal((await admin()).items[0].repeat, "lunar");
  ok(await write(url, { items: [{ ...one, repeat: "" }, two], expectedRevision: 2 }));
  assert.equal((await admin()).items[0].repeat, undefined);
});
