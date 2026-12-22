import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { createTestServer } from "./server.mjs";
import deliveryDelta from "../deploy/1panel/allowed-delta.home-letter-delivery.json" with { type: "json" };
import immersiveDelta from "../deploy/1panel/allowed-delta.immersive-home-letters.json" with { type: "json" };

const migration = "1796600000_home_letters.js";
const letters = "game_home_letters";
const views = "game_home_letter_views";
const collections = [letters, views];
const root = "/api/questions/v1";
const admin = "/admin/home-letters";
const timeout = { timeout: 180_000 };
const missingId = "zzzzzzzzzzzzzzz";
const runner = fileURLToPath(new URL("../deploy/1panel/release-runner.py", import.meta.url));
const indexColumns = [
  [letters, "idx_game_home_letters_delivery", 0, [["status", 0], ["priority", 1], ["updated", 1], ["id", 1]]],
  [views, "idx_game_home_letter_views_player_letter", 1, [["player", 0], ["letter", 0]]],
  [views, "idx_game_home_letter_views_letter_updated", 0, [["letter", 0], ["updated", 1]]],
];
const delta = {
  schemaVersion: 1,
  verifier: "additive-empty-collections-v1",
  newMigrationFiles: [migration],
  newCollections: collections.map((name) => ({ name, requirePrivate: true })),
  newSchemaObjects: [
    ...collections.map((table) => ({ type: "table", name: table, table })),
    ...collections.map((table) => ({ type: "index", name: "sqlite_autoindex_" + table + "_1", table })),
    ...indexColumns.map(([table, name]) => ({ type: "index", name, table })),
  ],
  emptyTables: collections,
};

function runVerifier(directory, script, input) {
  return JSON.parse(execFileSync("python3", ["-c", `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("release_runner", sys.argv[1])
runner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runner)
${script}
`, runner, join(directory, "data.db")], {
    input,
    encoding: "utf8",
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  }));
}

const summary = (directory) => runVerifier(directory, "print(json.dumps(runner._sqlite_summary(sys.argv[2])))");

async function migrationNames(through = migration) {
  const names = await readdir(new URL("../pb_migrations", import.meta.url));
  return names.filter((name) => /^\d+_.+\.js$/.test(name) && name <= through).sort();
}

function sqlite(directory, read, readOnly = true) {
  const db = new DatabaseSync(join(directory, "data.db"), { readOnly });
  try {
    db.exec("PRAGMA busy_timeout = 5000");
    return read(db);
  } finally {
    db.close();
  }
}

test("首页信三项前向迁移保留旧视频静音和邀请记录，不改投递唯一索引", timeout, async (t) => {
  const previous = await migrationNames("1797292900_player_auth_token_30d.js");
  const targetMigrationNames = await migrationNames("1797380200_push_home_letter_kind.js");
  assert.equal(targetMigrationNames.length - previous.length, 3);
  const server = await createTestServer({ migrationNames: previous });
  t.after(() => server.stop());
  const list = async () => ok(await server.request(root + admin, { token: server.adminToken }));
  assert.equal((await list()).supportsDelivery, undefined);
  for (const template of ["immersive", "welcome"]) {
    ok(await server.request(root + admin, { token: server.adminToken, method: "POST", body: {
      title: template, template, heroType: "video", heroUrl: "https://example.test/media",
    } }));
  }
  const table = "game_push_deliveries";
  const index = () => sqlite(server.dataDirectory(), (db) => db.prepare(
    "SELECT sql FROM sqlite_master WHERE name='idx_game_push_deliveries_event'").get().sql);
  const before = index();
  // This fixture intentionally stops before invitation configuration is introduced.
  const card = ok(await server.request("/api/collections/game_invitations/records", {
    token: server.superToken, method: "POST", body: { code: "prior_card", status: "active", theme: "aurora" }
  }));
  sqlite(server.dataDirectory(), (db) => {
    db.prepare("INSERT INTO game_push_deliveries(id, kind, status) VALUES (?, 'inbox', 'discarded')")
      .run("oldpush00000000");
  }, false);
  const source = summary(server.dataDirectory());
  let rehearsal;
  await server.upgradeMigrations({
    restoreCopy: true, targetMigrationNames,
    verifyRehearsal: (directory) => { rehearsal = summary(directory); },
  });
  const evidence = runVerifier(server.dataDirectory(), `
import sqlite3, tempfile, os
before, rehearsal, delta = json.load(sys.stdin)
after = runner._sqlite_summary(sys.argv[2])
def verify(state):
    return runner._validate_migration_delta(before, state, delta, delta["newMigrationFiles"])
def reject(check, code, sql):
    try:
        check()
    except runner.ReleaseError as err:
        assert err.code == code, (sql, err.code)
    else:
        raise AssertionError(sql)
verify(rehearsal)
result = verify(after)
runner._equivalent_rehearsed_outcome(rehearsal, after, delta)
runner._validate_post_switch_structure(after, after, delta)
def drift(sql):
    with tempfile.TemporaryDirectory() as temp:
        path = os.path.join(temp, "copy.db")
        origin = sqlite3.connect("file:" + sys.argv[2] + "?mode=ro", uri=True)
        db = sqlite3.connect(path)
        origin.backup(db)
        origin.close()
        db.execute(sql)
        db.commit()
        db.close()
        return runner._sqlite_summary(path)
for sql in [
    "UPDATE game_home_letters SET deliveryScope='global'",
    "UPDATE game_home_letters SET triggerMode='direct'",
    "UPDATE game_home_letters SET bgmUrl='https://example.test/audio'",
    "UPDATE game_home_letters SET bgmLoop=1",
    "UPDATE game_home_letters SET heroMuted=0",
    "UPDATE game_home_letters SET heroMuted=1",
    "UPDATE game_invitations SET homeLetter=(SELECT id FROM game_home_letters LIMIT 1)",
    "UPDATE game_push_deliveries SET kind='home_letter'",
    "UPDATE game_push_deliveries SET pushTitle='early'",
    "UPDATE game_push_deliveries SET pushBody='early'",
]:
    altered = drift(sql)
    reject(lambda: verify(altered), "delta_mismatch", sql)
    reject(lambda: runner._validate_post_switch_structure(after, altered, delta), "activation_detected", sql)
for sql in [
    "UPDATE game_home_letters SET title='drift'",
    "DELETE FROM game_invitations",
    "UPDATE game_push_deliveries SET status='failed'",
    "DROP INDEX idx_game_push_deliveries_event",
    "ALTER TABLE game_home_letters ADD COLUMN extra TEXT",
    "UPDATE _collections SET listRule='' WHERE name='game_invitations'",
    "UPDATE _collections SET updated='2000-01-01 00:00:00.000Z' WHERE name='game_home_letters'",
    "UPDATE _collections SET fields=json_set(fields,'$[#-1].cascadeDelete',1) WHERE name='game_invitations'",
    "UPDATE _collections SET fields=json_set(fields,'$[#-1].hidden',0) WHERE name='game_push_deliveries'",
    "UPDATE _collections SET fields=replace(fields, 'home_letter', 'other') WHERE name='game_push_deliveries'",
    "DELETE FROM _migrations WHERE file='1797292900_player_auth_token_30d.js'",
]:
    reject(lambda: verify(drift(sql)), "delta_mismatch", sql)
runner._validate_post_switch_structure(after, drift("UPDATE game_home_letters SET title='live'"), delta)
print(json.dumps(result))
`, JSON.stringify([source, rehearsal, deliveryDelta]));
  assert.equal(evidence.addedMigrationCount, 3);
  assert.deepEqual(evidence.preservedDeliveryRows, { game_home_letters: 2, game_invitations: 1, game_push_deliveries: 1 });
  assert.equal(index(), before);
  assert.equal((await list()).supportsDelivery, true);
  const invitation = ok(await server.request("/api/collections/game_invitations/records/" + card.id, { token: server.superToken }));
  assert.equal(invitation.homeLetter, "");
  assert.equal(invitation.code, card.code);
  sqlite(server.dataDirectory(), (db) => {
    const records = db.prepare("SELECT * FROM game_home_letters ORDER BY template").all();
    assert.deepEqual(records.map((row) => [row.deliveryScope, row.triggerMode, row.bgmUrl, row.bgmLoop, row.heroMuted]),
      [["lobby", "auto", "", 0, 1], ["lobby", "auto", "", 0, 0]]);
    const fields = JSON.parse(db.prepare("SELECT fields FROM _collections WHERE name=?").get(table).fields);
    assert.deepEqual(fields.find((field) => field.name === "kind").values, ["assignment", "inbox", "home_letter"]);
  });
});

test("首页信三项迁移只允许空投递表重建次级索引时清理三条过期统计", timeout, async (t) => {
  const previous = await migrationNames("1797292900_player_auth_token_30d.js");
  const server = await createTestServer({ migrationNames: previous });
  t.after(() => server.stop());
  sqlite(server.dataDirectory(), (db) => {
    db.exec(`
      INSERT INTO game_push_deliveries(id, kind, status) VALUES ('stale0000000000', 'inbox', 'discarded');
      ANALYZE game_push_deliveries;
      DELETE FROM game_push_deliveries;
    `);
  }, false);
  const before = summary(server.dataDirectory());
  assert.equal(before.tables.game_push_deliveries.rowCount, 0);
  assert.equal(before.sqliteStat1.filter((item) => item.table === "game_push_deliveries").length, 4);
  let rehearsal;
  await server.upgradeMigrations({
    restoreCopy: true, targetMigrationNames: [...previous, ...deliveryDelta.newMigrationFiles],
    verifyRehearsal: (dir) => { rehearsal = summary(dir); },
  });
  const evidence = runVerifier(server.dataDirectory(), `
import copy
before, rehearsal, delta = json.load(sys.stdin)
after = runner._sqlite_summary(sys.argv[2])
def verify(old, new):
    return runner._validate_migration_delta(old, new, delta, delta["newMigrationFiles"])
def reject(fn, code):
    try:
        fn()
    except runner.ReleaseError as err:
        assert err.code == code, err.code
    else:
        raise AssertionError("unexpected statistic or schema change was allowed")
result = verify(before, after)
assert result["removedStaleStatistics"] == verify(before, rehearsal)["removedStaleStatistics"]
runner._equivalent_rehearsed_outcome(rehearsal, after, delta)
runner._validate_post_switch_structure(after, after, delta)
reject(lambda: runner._validate_sqlite_stat1_delta(before, after), "delta_mismatch")
table = "game_push_deliveries"
def prune(s, index):
    s["sqliteStat1"].remove(next(item for item in s["sqliteStat1"] if item["index"] == index))
    s["tables"]["sqlite_stat1"]["rowCount"] -= 1
bad = copy.deepcopy(after)
prune(bad, "sqlite_autoindex_game_push_deliveries_1")
reject(lambda: verify(before, bad), "delta_mismatch")
bad = copy.deepcopy(before)
prune(bad, "idx_game_push_deliveries_event")
reject(lambda: verify(bad, after), "delta_mismatch")
bad = copy.deepcopy(after)
bad["schemaObjects"] = [item for item in bad["schemaObjects"] if item["name"] != "idx_game_push_deliveries_event"]
reject(lambda: verify(before, bad), "delta_mismatch")
bad = copy.deepcopy(before)
bad["tables"][table]["rowCount"] = 1
reject(lambda: runner._validate_sqlite_stat1_delta(bad, after, delivery_upgrade=True), "delta_mismatch")
bad = copy.deepcopy(after)
bad["sqliteStat1"].append(next(item for item in before["sqliteStat1"] if item["index"] == "idx_game_push_deliveries_ready"))
bad["tables"]["sqlite_stat1"]["rowCount"] += 1
reject(lambda: runner._equivalent_rehearsed_outcome(rehearsal, bad, delta), "migration_outcome_mismatch")
print(json.dumps(result))
`, JSON.stringify([before, rehearsal, deliveryDelta]));
  assert.deepEqual(evidence.removedStaleStatistics,
    deliveryDelta.deliveryEvolution.game_push_deliveries.staleStatisticsWhenEmpty.map((index) => ["game_push_deliveries", index]));
});

test("归档日期基线双迁移：独立演练与实际升级均保留账号、首页信和回执，激活后按能力投放", timeout, async (context) => {
  const files = await migrationNames("1797206400_archive_dates.js");
  assert.deepEqual(await migrationNames(immersiveDelta.newMigrationFiles.at(-1)), [...files, ...immersiveDelta.newMigrationFiles]);
  const server = await createTestServer({ migrationNames: files });
  context.after(() => server.stop());
  const password = "L-" + randomUUID();
  ok(await server.request("/api/collections/game_players/records", {
    token: server.superToken, method: "POST",
    body: { account: "letter_upgrade", displayName: "升级验证", password, passwordConfirm: password, status: "active" },
  }));
  const { token } = ok(await server.request("/api/collections/game_players/auth-with-password", {
    method: "POST", body: { identity: "letter_upgrade", password },
  }));
  const publish = (body) => server.request(root + admin, {
    method: "POST", token: server.adminToken, body: { status: "published", ...body },
  });
  const ack = (id, action) => server.request(root + "/home-letters/" + id + "/ack", {
    method: "POST", token, body: { action, requestId: randomUUID() },
  });
  const home = async (header) => {
    const headers = new Headers({ Authorization: token });
    if (header) headers.set("X-Home-Letter-Templates", header);
    const response = await fetch(server.base + root + "/home", { headers });
    assert.equal(response.status, 200);
    return (await response.json()).homeLetters.items;
  };
  const seen = ok(await publish({ title: "已阅" }));
  ok(await ack(seen.id, "dismiss"));
  for (const [priority, template] of ["welcome", "invitation", "announcement"].entries())
    ok(await publish({ title: template, template, priority }));
  const legacy = await home();
  assert.equal(legacy.length, 3);
  const source = server.dataDirectory();
  sqlite(source, (db) => db.exec("ANALYZE game_players; ANALYZE game_admins; ANALYZE game_home_letters;"), false);
  const before = summary(source);
  let rehearsal;
  let baseline;
  await server.upgradeMigrations({
    restoreCopy: true,
    targetMigrationNames: [...files, ...immersiveDelta.newMigrationFiles],
    verifyRehearsal: (rehearsalDir, migratedDir) => {
      rehearsal = summary(rehearsalDir);
      baseline = summary(migratedDir);
    },
  });
  const restored = server.dataDirectory();
  assert.notEqual(source, restored);
  assert.deepEqual(summary(source), before);
  assert.equal(before.collections.game_players.authTokenDuration, 86400);
  assert.equal(before.collections.game_admins.authTokenDuration, 86400);
  assert.equal(rehearsal.collections.game_players.authTokenDuration, 2592000);
  assert.deepEqual(rehearsal.collections.game_admins, before.collections.game_admins);
  assert.deepEqual(summary(restored), baseline);
  assert.notEqual(rehearsal.collections.game_players.updated, baseline.collections.game_players.updated);
  assert.deepEqual(baseline.collections.game_admins, before.collections.game_admins);
  for (const name of ["game_players", "game_admins"]) {
    assert.deepEqual(rehearsal.tables[name], before.tables[name]);
    assert.deepEqual(baseline.tables[name], before.tables[name]);
  }
  const evidence = runVerifier(restored, `
import copy, sqlite3
before, delta, rehearsal = json.load(sys.stdin)
after = runner._sqlite_summary(sys.argv[2])
def verify(state):
    return runner._validate_migration_delta(before, state, delta, delta["newMigrationFiles"])
def reject(check, code, case):
    try:
        check()
    except runner.ReleaseError as err:
        assert err.code == code, (case, err.code)
    else:
        raise AssertionError(case)
verify(rehearsal)
result = verify(after)
runner._equivalent_rehearsed_outcome(rehearsal, after, delta)
runner._validate_post_switch_structure(after, after, delta)
for name in ("game_admins", "game_players"):
    wrong = copy.deepcopy(before)
    wrong["collections"][name]["authTokenDuration"] = 86401
    reject(lambda: runner._validate_migration_delta(wrong, after, delta, delta["newMigrationFiles"]), "delta_mismatch", name)
def drift(sql, args=()):
    origin = sqlite3.connect("file:" + sys.argv[2] + "?mode=ro", uri=True)
    path = sys.argv[2] + ".drift"
    db = sqlite3.connect(path)
    origin.backup(db)
    origin.close()
    db.execute(sql, args)
    db.commit()
    db.close()
    return runner._sqlite_summary(path)
for table in ("_collections", "game_home_letters", "game_players"):
    refreshed = drift("UPDATE sqlite_stat1 SET stat='999 1' WHERE tbl=? AND idx IS NOT NULL", (table,))
    assert verify(refreshed)["refreshedSqliteStatisticCount"] > 0, table
    runner._equivalent_rehearsed_outcome(rehearsal, refreshed, delta)
for stamp in (before["collections"]["game_players"]["updated"], "2000-01-01 00:00:00.000Z", "2099-02-30 00:00:00.000Z", "时间无效"):
    changed = drift("UPDATE _collections SET updated=? WHERE name='game_players'", (stamp,))
    reject(lambda: verify(changed), "delta_mismatch", stamp)
for sql in [
    "UPDATE game_home_letters SET title='drift'",
    "UPDATE game_home_letters SET hideTitle=1",
    "UPDATE game_home_letters SET template='immersive'",
    "DELETE FROM game_home_letter_views",
    "UPDATE game_home_letter_views SET viewCount=99",
    "DROP INDEX idx_game_home_letters_delivery",
    "ALTER TABLE game_home_letters ADD COLUMN unexpected TEXT",
    "UPDATE _collections SET listRule='' WHERE name='game_home_letters'",
    "UPDATE _collections SET viewRule='' WHERE name='game_home_letter_views'",
    "UPDATE _collections SET updated='2000-01-01 00:00:00.000Z' WHERE name='game_home_letters'",
    "UPDATE game_players SET displayName='drift'",
    "UPDATE game_admins SET displayName='drift'",
    "UPDATE _collections SET options=json_set(options,'$.authToken.duration',2591999) WHERE name='game_players'",
    "UPDATE _collections SET options=json_set(options,'$.authToken.secret','drift') WHERE name='game_players'",
    "UPDATE _collections SET options=json_set(options,'$.fileToken.duration',999) WHERE name='game_players'",
    "UPDATE _collections SET viewRule='' WHERE name='game_players'",
    "UPDATE _collections SET fields='[]' WHERE name='game_players'",
    "UPDATE _collections SET indexes='[]' WHERE name='game_players'",
    "DROP INDEX idx_game_players_account",
    "UPDATE _collections SET options=json_set(options,'$.authToken.duration',2592000) WHERE name='game_admins'",
    "UPDATE _collections SET updated='2099-01-01 00:00:00.000Z' WHERE name='game_admins'",
    "UPDATE _collections SET listRule='' WHERE name='game_admins'",
    "UPDATE sqlite_stat1 SET stat='999 1' WHERE tbl='game_admins'",
    "DELETE FROM sqlite_stat1 WHERE tbl='game_players'",
    "INSERT INTO sqlite_stat1 VALUES('game_players','idx_unreviewed','1 1')",
    "DELETE FROM _migrations WHERE file='1797292800_immersive_home_letters.js'",
    "DELETE FROM _migrations WHERE file='1797292900_player_auth_token_30d.js'",
    "INSERT INTO _migrations (file, applied) VALUES('1797293000_extra.js',1)",
    "UPDATE _collections SET fields=replace(fields,'|immersive','|other') WHERE name='game_home_letters'",
    "UPDATE _collections SET fields=replace(fields,'bool3305364207','bool3305364208') WHERE name='game_home_letters'",
    "UPDATE _migrations SET applied=1 WHERE file='1796600000_home_letters.js'",
]:
    changed = drift(sql)
    reject(lambda: verify(changed), "delta_mismatch", sql)
    if "game_players" in sql or "game_admins" in sql:
        reject(lambda: runner._equivalent_rehearsed_outcome(rehearsal, changed, delta), "migration_outcome_mismatch", sql)
        if "UPDATE _collections" in sql:
            reject(lambda: runner._validate_post_switch_structure(after, changed, delta), "data_verification_failed", sql)
    if "SET title=" in sql or "SET viewCount=" in sql:
        runner._validate_post_switch_structure(after, changed, delta)
    if "SET template=" in sql or "SET hideTitle" in sql:
        reject(lambda: runner._validate_post_switch_structure(after, changed, delta), "activation_detected", sql)
print(json.dumps(result))
`, JSON.stringify([before, immersiveDelta, rehearsal]));
  assert.equal(evidence.addedMigrationCount, 2);
  assert.deepEqual(evidence.playerAuthEvolution, immersiveDelta.playerAuthEvolution);
  assert.equal(evidence.preservedPlayerRowCount, 1);
  assert.equal(evidence.preservedAdminRowCount, 1);
  assert.equal(evidence.preservedLetterRowCount, 4);
  assert.equal(evidence.preservedReceiptRowCount, 1);
  assert.deepEqual(await home(), legacy);
  assert(legacy.every((letter) => letter.hideTitle === false));
  await server.restart();
  assert.deepEqual(summary(restored), baseline);
  const preflight = await fetch(server.base + root + "/home", {
    method: "OPTIONS",
    headers: {
      Origin: "http://127.0.0.1:5190",
      "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": "authorization,x-home-letter-templates,x-home-letter-capabilities",
    },
  });
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get("access-control-allow-headers"), /x-home-letter-templates/i);
  assert.match(preflight.headers.get("access-control-allow-headers"), /x-home-letter-capabilities/i);
  const immersive = { template: "immersive", title: "星轨", hideTitle: true, priority: 100 };
  const empty = await publish({ ...immersive, content: "  " });
  rejects(empty, 400, "INVALID_INPUT");
  assert.match(empty.data.error.message, /隐藏页面标题/);
  rejects(await publish({ ...immersive, hideTitle: "true" }), 400, "INVALID_INPUT");
  const forced = ok(await publish({ ...immersive, subtitle: "须确认", dismissible: false }));
  const all = "welcome,invitation,announcement,immersive";
  assert.deepEqual(await home(), legacy);
  const queue = await home(all);
  assert.equal(queue.length, 3);
  assert.equal(queue[0].id, forced.id);
  assert.equal(queue[0].hideTitle, true);
  assert.deepEqual(await home("unknown, immersive"), [queue[0]]);
  assert.deepEqual(await home("unknown"), []);
  for (const priority of [99, 98]) ok(await publish({ ...immersive, content: "星轨第 " + priority + " 封", priority }));
  assert.deepEqual(await home(), legacy);
  assert.deepEqual((await home(all)).map(({ template }) => template), Array(3).fill("immersive"));
  rejects(await ack(forced.id, "dismiss"), 400, "INVALID_INPUT");
  assert.equal(ok(await ack(forced.id, "cta")).viewCount, 1);
  const patch = (body) => server.request(root + admin + "/" + forced.id, {
    method: "PATCH", token: server.adminToken, body,
  });
  const next = ok(await patch({ expectedVersion: forced.version, hideTitle: false }));
  assert.notEqual(next.version, forced.version);
  rejects(await patch({ expectedVersion: forced.version, hideTitle: true }), 409, "VERSION_CONFLICT");
  ok(await patch({ template: "welcome", hideTitle: true }));
  const rows = ok(await server.request(root + admin, { token: server.adminToken })).items;
  assert.equal(rows.find(({ id }) => id === forced.id).hideTitle, false);
  assert.equal(sqlite(restored, (db) => db.prepare("SELECT hideTitle FROM game_home_letters WHERE id=?").get(forced.id).hideTitle), 0);
  const saved = summary(restored);
  await assert.rejects(() => server.attemptDowngrade(), (error) => {
    assert.match(String(error.stderr) + String(error.stdout), /玩家登录有效期只允许前向迁移，禁止降级/);
    return true;
  });
  assert.deepEqual(summary(restored), saved);
});

test("沉浸首页信禁止降级，玩家有效期基线异常时拒绝迁移且不写入账本", timeout, async (context) => {
  const [homeMigration, authMigration] = immersiveDelta.newMigrationFiles;
  const server = await createTestServer({ migrationNames: await migrationNames(homeMigration) });
  context.after(() => server.stop());
  const directory = server.dataDirectory();
  const saved = summary(directory);
  await assert.rejects(() => server.attemptDowngrade(), (error) => {
    assert.match(String(error.stderr) + String(error.stdout), /沉浸首页信只允许前向迁移，禁止降级/);
    return true;
  });
  assert.deepEqual(summary(directory), saved);
  sqlite(directory, (db) => db.exec("UPDATE _collections SET options=json_set(options,'$.authToken.duration',86401) WHERE name='game_players'"), false);
  const drifted = summary(directory);
  const targetMigrationNames = await migrationNames(authMigration);
  await assert.rejects(() => server.upgradeMigrations({ targetMigrationNames }), (error) => {
    assert.match(String(error.stderr) + String(error.stdout), /玩家登录有效期迁移基线不符/);
    return true;
  });
  assert.deepEqual(summary(directory), drifted);
});

function inspectSchema(directory) {
  sqlite(directory, (db) => {
    const definition = db.prepare("SELECT * FROM _collections WHERE name=?");
    const fields = new Map();
    for (const name of collections) {
      const collection = definition.get(name);
      assert.equal(collection.type, "base");
      for (const action of ["list", "view", "create", "update", "delete"])
        assert.equal(collection[action + "Rule"], null);
      const config = Object.fromEntries(JSON.parse(collection.fields).map((field) => [field.name, field]));
      fields.set(name, config);
      for (const [name, onUpdate] of [["created", false], ["updated", true]]) {
        assert.equal(config[name].type, "autodate");
        assert.equal(config[name].onCreate, true);
        assert.equal(config[name].onUpdate, onUpdate);
      }
    }
    const letter = fields.get(letters);
    for (const [name, alternatives] of Object.entries({
      status: "draft|published|archived", template: "welcome|invitation|announcement",
      themeMode: "auto|dark|light", heroType: "none|image|video|lottie",
      audienceType: "all|selected", frequencyType: "once|daily|every_launch|max_count",
    })) {
      assert.equal(letter[name].type, "text");
      assert.equal(letter[name].required, true);
      assert.equal(letter[name].pattern, "^(" + alternatives + ")$");
    }
    for (const [name, max] of Object.entries({
      badgeText: 32, title: 80, subtitle: 160, heroUrl: 2000, heroPosterUrl: 2000,
      content: 16000, buttonText: 40, actionUrl: 2000,
    })) {
      assert.equal(letter[name].type, "text");
      assert.equal(letter[name].max, max);
    }
    assert.equal(letter.title.required, true);
    assert.equal(letter.priority.onlyInt, true);
    assert.equal(letter.cooldownHours.min, 0);
    assert.equal(letter.recipientIds.type, "json");
    const view = fields.get(views);
    for (const [field, target] of [["letter", letters], ["player", "game_players"]]) {
      assert.equal(view[field].type, "relation");
      assert.equal(view[field].collectionId, definition.get(target).id);
      assert.equal(view[field].maxSelect, 1);
      assert.equal(view[field].cascadeDelete, false);
      assert.equal(view[field].required, true);
    }
    assert.equal(view.viewCount.onlyInt, true);
    assert.equal(view.lastAction.pattern, "^(cta|dismiss)$");
    for (const [table, index, unique, columns] of indexColumns) {
      assert.equal(db.prepare("SELECT [unique] FROM pragma_index_list(?) WHERE name=?").get(table, index).unique, unique);
      assert.deepEqual(
        db.prepare("SELECT name, [desc] AS descending FROM pragma_index_xinfo(?) WHERE key=1 ORDER BY seqno")
          .all(index).map((column) => [column.name, column.descending]),
        columns,
      );
    }
  });
}

test("首页信空库迁移保持私有，首次启动及重启符合固定版本约束", timeout, async (t) => {
  let before;
  const server = await createTestServer({
    seedAdmin: false,
    migrationNames: await migrationNames(),
    beforeFirstServe: (directory) => { before = summary(directory); },
  });
  t.after(() => server.stop());
  const directory = server.dataDirectory();
  inspectSchema(directory);
  assert.equal(before.migrationFiles.filter((name) => name === migration).length, 1);
  for (const table of collections) assert.equal(before.tables[table].rowCount, 0);
  assert.equal(before.tables._superusers.rowCount, 0);
  let installer;
  for (let attempt = 0; attempt < 100 && !installer?.length; attempt++) {
    installer = sqlite(directory, (db) => db.prepare("SELECT email FROM _superusers ORDER BY id").all());
    if (!installer.length) await setTimeout(50);
  }
  assert.deepEqual(installer.map(({ email }) => email), ["__pbinstaller@example.com"]);
  const first = summary(directory);
  assert.deepEqual(first.collections, before.collections);
  assert.deepEqual(first.schemaObjects, before.schemaObjects);
  assert.deepEqual(first.migrationRows, before.migrationRows);
  for (const [table, state] of Object.entries(before.tables))
    if (table !== "_superusers") assert.deepEqual(first.tables[table], state, table);
  await server.restart();
  assert.deepEqual(summary(directory), first);
});

function ok(response) {
  assert.equal(response.status, 200, JSON.stringify(response.data));
  return response.data;
}

function rejects(response, status, code) {
  assert.equal(response.status, status, JSON.stringify(response.data));
  if (code) assert.equal(response.data.error?.code, code, JSON.stringify(response.data));
}

test("首页信在旧库恢复副本上增量部署，投放与回执按用户隔离", timeout, async (t) => {
  const allMigrations = await migrationNames();
  const server = await createTestServer({
    migrationNames: allMigrations.filter((name) => name !== migration),
    testHooks:
      'routerAdd("POST", "/__test/set-home-letter-updated", e => {' +
      ' const body = e.requestInfo().body;' +
      ' e.app.db().newQuery("UPDATE game_home_letters SET updated={:updated} WHERE id={:id}").bind({ updated: body.updated, id: body.id }).execute();' +
      ' return e.json(200, { ok: true });' +
      '}, $apis.requireAuth("_superusers"));\n',
  });
  t.after(() => server.stop());
  const call = (path, method = "GET", body, token = server.adminToken) =>
    server.request(root + path, { method, body, token });
  const record = (table, body) => server.request("/api/collections/" + table + "/records", {
    token: server.superToken, method: "POST", body,
  }).then(ok);
  async function login(table, account, extra, prepare) {
    const password = "T-" + randomUUID();
    const row = await record(table, {
      account, displayName: account, status: "active", password, passwordConfirm: password, ...extra,
    });
    await prepare?.(row);
    const { token } = ok(await server.request("/api/collections/" + table + "/auth-with-password", {
      method: "POST", body: { identity: account, password },
    }));
    return { id: row.id, token };
  }
  const alice = await login("game_players", "home_letters_alice", { mustChangePassword: false });
  const bob = await login("game_players", "home_letters_bob", { mustChangePassword: false });
  const getHome = async (player) => ok(await call("/home", "GET", undefined, player.token));
  const ids = async (player = alice) => (await getHome(player)).homeLetters.items.map(({ id }) => id);
  const ack = (id, player = alice, body = { action: "dismiss" }) =>
    call("/home-letters/" + id + "/ack", "POST", body, player.token);
  const list = async (token) => ok(await call(admin, "GET", undefined, token)).items;
  async function savedLetter(path, method, body) {
    const { id, version } = ok(await call(path, method, body));
    const result = (await list()).find((item) => item.id === id);
    assert.equal(result?.version, version);
    return result;
  }
  const create = (body) => savedLetter(admin, "POST", body);
  const update = (id, body) => savedLetter(admin + "/" + id, "PATCH", body);
  const publish = (title, input) => create({ title, status: "published", ...input });

  ok(await call("/admin/notifications", "POST", {
    target: "selected", title: "恢复副本原有来信", content: "迁移前已存在", playerIds: [alice.id], requestId: randomUUID(),
  }));
  const legacyHome = await getHome(alice);
  assert.equal(legacyHome.homeLetters, undefined);
  assert.equal(legacyHome.notifications.items.length, 1);
  rejects(await call(admin), 409, "BACKEND_NOT_READY");
  rejects(await ack(missingId), 404, "NOT_FOUND");
  const source = server.dataDirectory();
  const before = summary(source);
  await server.upgradeMigrations({ restoreCopy: true, targetMigrationNames: allMigrations });
  const restored = server.dataDirectory();
  assert.notEqual(restored, source);
  assert.deepEqual(summary(source), before);
  inspectSchema(restored);
  const evidence = runVerifier(restored, `
state = json.load(sys.stdin)
delta = state["delta"]
print(json.dumps(runner._validate_migration_delta(
    state["before"], runner._sqlite_summary(sys.argv[2]), delta, delta["newMigrationFiles"]
)))
`, JSON.stringify({ before, delta }));
  assert.equal(evidence.addedCollectionCount, 2);
  assert.equal(evidence.addedSchemaObjectCount, 7);
  assert.equal(evidence.addedMigrationCount, 1);
  assert.deepEqual(await getHome(alice), { ...legacyHome, homeLetters: { items: [] } });
  assert.deepEqual(await list(), []);

  await t.test("主动接口和私有集合按玩家、审计员及运营角色校验", async () => {
    const auditor = await login("game_admins", "home_letters_auditor", {}, (row) =>
      record("game_admin_access", { admin: row.id, role: "auditor", revision: 1 }),
    );
    assert.deepEqual(await list(auditor.token), []);
    for (const [path, method, body] of [
      [admin, "GET"], [admin, "POST", { title: "草稿" }],
      [admin + "/" + missingId, "PATCH", { title: "修改" }],
      [admin, "DELETE"],
      [admin + "/" + missingId, "DELETE", { reason: "测试" }],
    ]) {
      rejects(await call(path, method, body, null), 401);
      rejects(await call(path, method, body, alice.token), 403, "FORBIDDEN");
      if (method !== "GET") rejects(await call(path, method, body, auditor.token), 403, "FORBIDDEN");
    }
    rejects(await call("/home", "GET", undefined, null), 401);
    rejects(await call("/home-letters/" + missingId + "/ack", "POST", { action: "dismiss" }, null), 401);
    rejects(await call("/home-letters/" + missingId + "/ack", "POST", { action: "dismiss" }), 401, "AUTH_REQUIRED");
    for (const table of collections) {
      const path = "/api/collections/" + table + "/records";
      for (const token of [undefined, alice.token, auditor.token, server.adminToken]) {
        rejects(await server.request(path, { token }), 403);
        rejects(await server.request(path, { token, method: "POST", body: {} }), 403);
      }
    }
  });

  await t.test("校验链接、主视觉必填、时间范围、指定玩家及限次字段", async () => {
    for (const invalid of [
      { title: " " }, { title: "星".repeat(81) }, { status: null }, { heroLoop: "true" },
      { priority: 1.2 }, { themeMode: "system" }, { createdBy: bob.id },
      { heroType: "lottie" }, { heroType: "image", heroUrl: "/media/photo.png" },
      { heroUrl: "javascript:alert(1)" }, { heroPosterUrl: "file:///preview.png" },
      { heroPosterUrl: "https://static.example.test/image\n" },
      { actionUrl: "//external.example.test" }, { actionUrl: "/\\external.example.test" },
      { actionUrl: "/%2Fexternal.example.test" }, { actionUrl: "/play/\nnext" },
      { actionUrl: "javascript:alert(1)" }, { actionUrl: null },
      { startsAt: "2026-12-09T10:00" }, { endsAt: "2026-02-30T18:00:00Z" },
      { startsAt: "2026-12-09T18:00:00+08:00", endsAt: "2026-12-09T10:00:00Z" },
      { startsAt: "2026-12-10T10:00:00Z", endsAt: "2026-12-09T10:00:00Z" },
      { audienceType: "selected", recipientIds: [] }, { audienceType: "selected", recipientIds: [6] },
      { audienceType: "selected", recipientIds: [alice.id, missingId] },
      { frequencyType: "max_count", maxCount: 0 }, { frequencyType: "max_count", maxCount: 2.5 },
      { frequencyType: "max_count", maxCount: 2, cooldownHours: -0.5 },
    ]) {
      rejects(await call(admin, "POST", { title: "无效配置", ...invalid }), 400, "INVALID_INPUT");
    }
    assert.deepEqual(await list(), []);
    const input = {
      title: "首页信草稿", badgeText: "播报", template: "invitation", themeMode: "dark",
      heroType: "lottie", heroUrl: "https://static.example.test/welcome.json",
      heroPosterUrl: "http://static.example.test/poster.png", heroLoop: true,
      buttonText: "去答题", actionUrl: "/play/start?q=%E6%98%9F#first",
      audienceType: "selected", recipientIds: [alice.id, alice.id], requestId: randomUUID(),
    };
    const draft = await create(input);
    assert.deepEqual(await create(input), draft);
    assert.equal(draft.status, "draft");
    assert.equal(draft.priority, 0);
    assert.deepEqual(draft.recipientIds, [alice.id]);
    assert.equal(draft.heroLoop, true);
    assert.equal(draft.actionUrl, input.actionUrl);
    assert.match(draft.version, /^[0-9a-f]{64}$/);
    assert.deepEqual(await ids(), []);
    rejects(await ack(draft.id), 404, "NOT_FOUND");
    const published = await update(draft.id, {
      status: "published", buttonText: "查看", actionUrl: "https://public.example.test/play",
      expectedVersion: draft.version, reason: "发布测试首页信",
    });
    assert.notEqual(published.version, draft.version);
    rejects(await call(admin + "/" + draft.id, "PATCH", { title: "冲突变更", expectedVersion: draft.version }), 409, "VERSION_CONFLICT");
    const [playerLetter] = (await getHome(alice)).homeLetters.items;
    assert.deepEqual(Object.keys(playerLetter).sort(), [
      "actionUrl", "badgeText", "buttonText", "content", "dismissible", "heroLoop", "heroPosterUrl",
      "heroType", "heroUrl", "hideTitle", "id", "subtitle", "template", "themeMode", "title",
    ]);
    assert.equal(playerLetter.heroUrl, input.heroUrl);
    assert.equal(playerLetter.actionUrl, published.actionUrl);
    assert.deepEqual(await ids(bob), []);
    rejects(await ack(draft.id, bob), 404, "NOT_FOUND");
    const cleared = await update(draft.id, { heroType: "none", audienceType: "all", status: "archived" });
    assert.deepEqual([cleared.heroUrl, cleared.heroPosterUrl, cleared.heroLoop, cleared.recipientIds], ["", "", false, []]);
    const removal = { expectedVersion: cleared.version, reason: "删除未触达的测试信", requestId: randomUUID() };
    const path = admin + "/" + draft.id;
    assert.deepEqual(ok(await call(path, "DELETE", removal)), { id: draft.id, status: "deleted" });
    assert.deepEqual(ok(await call(path, "DELETE", removal)), { id: draft.id, status: "deleted" });
  });

  await t.test("有效期、受众和三重降序过滤在截断前执行", async () => {
    const day = 86_400_000;
    const ago = new Date(Date.now() - day).toISOString();
    const future = new Date(Date.now() + day).toISOString();
    const expired = await publish("已过期", { priority: 100, endsAt: ago });
    const scheduled = await publish("尚未开始", { priority: 100, startsAt: future });
    const selected = await publish("指定玩家", {
      priority: 50, audienceType: "selected", recipientIds: [alice.id],
    });
    const older = await publish("高优先级较早", { priority: 20 });
    const first = await publish("高优先级较新一", { priority: 20, startsAt: ago, endsAt: future });
    const second = await publish("高优先级较新二", { priority: 20 });
    const low = await publish("低优先级较新", { priority: 10 });
    const setTime = (id, updated) => server.request("/__test/set-home-letter-updated", {
      method: "POST", body: { id, updated }, token: server.superToken,
    }).then(ok);
    await setTime(older.id, "2026-12-01 00:00:00.000Z");
    await setTime(first.id, "2026-12-02 00:00:00.000Z");
    await setTime(second.id, "2026-12-02 00:00:00.000Z");
    await setTime(low.id, "2026-12-03 00:00:00.000Z");
    const newer = [first.id, second.id].sort().reverse();
    assert.deepEqual(await ids(alice), [selected.id, ...newer]);
    assert.deepEqual(await ids(bob), [...newer, older.id]);
    for (const id of [expired.id, scheduled.id, missingId]) rejects(await ack(id), 404, "NOT_FOUND");
    for (const item of [selected, first, second, older, low])
      await update(item.id, { status: "archived" });
    assert.deepEqual(await ids(), []);
  });

  const received = [];
  await t.test("四种频次、最新请求重放、玩家自己的计数和归档统计", async () => {
    const once = await publish("仅一次", { frequencyType: "once" });
    assert.deepEqual(await ids(), [once.id]);
    rejects(await ack(once.id, alice, { action: "unknown" }), 400, "INVALID_INPUT");
    const input = { action: "cta", requestId: randomUUID() };
    const [first, duplicate] = (await Promise.all([ack(once.id, alice, input), ack(once.id, alice, input)])).map(ok);
    assert.equal(first.viewCount, 1);
    assert.equal(first.lastAction, "cta");
    assert.equal(first.lastRequestId, input.requestId);
    assert.deepEqual(first, duplicate);
    assert.deepEqual(ok(await ack(once.id, alice, { ...input, action: "dismiss" })), first);
    assert.deepEqual(await ids(), []);
    rejects(await ack(once.id), 404, "NOT_FOUND");
    assert.equal(ok(await ack(once.id, bob, input)).viewCount, 1);
    const archived = ok(await call(admin + "/" + once.id, "DELETE", { reason: "保留展示统计" }));
    assert.deepEqual(archived, { id: once.id, status: "archived" });
    rejects(await ack(once.id, alice, input), 404, "NOT_FOUND");
    received.push(once.id);

    const editView = (receipt, lastViewedAt) => server.request("/api/collections/" + views + "/records/" + receipt.id, {
      method: "PATCH", body: { lastViewedAt }, token: server.superToken,
    }).then(ok);
    const daily = await publish("每日一次", { frequencyType: "daily" });
    assert.deepEqual(await ids(), [daily.id]);
    const today = ok(await ack(daily.id));
    assert.deepEqual(await ids(), []);
    rejects(await ack(daily.id), 404, "NOT_FOUND");
    const day = 86_400_000;
    const offset = 8 * 3_600_000;
    const start = Math.floor((Date.now() + offset) / day) * day - offset;
    await editView(today, new Date(start - 1).toISOString());
    assert.deepEqual(await ids(), [daily.id]);
    assert.equal(ok(await ack(daily.id)).viewCount, 2);
    received.push(daily.id);

    const every = await publish("每次启动", { frequencyType: "every_launch" });
    assert.deepEqual(await ids(), [every.id]);
    assert.equal(ok(await ack(every.id, alice, { action: "dismiss", requestId: randomUUID() })).viewCount, 1);
    assert.deepEqual(await ids(), [every.id]);
    const withoutId = ok(await ack(every.id));
    assert.equal(withoutId.viewCount, 2);
    assert.equal(withoutId.lastRequestId, "");
    assert.deepEqual(await ids(), [every.id]);
    await update(every.id, { status: "archived" });
    received.push(every.id);

    const capped = await publish("最多两次", { frequencyType: "max_count", maxCount: 2, cooldownHours: 0.5 });
    assert.deepEqual(await ids(), [capped.id]);
    const counted = ok(await ack(capped.id));
    assert.equal(counted.viewCount, 1);
    assert.deepEqual(await ids(), []);
    rejects(await ack(capped.id), 404, "NOT_FOUND");
    const cooled = new Date(Date.now() - 31 * 60_000).toISOString();
    await editView(counted, cooled);
    assert.deepEqual(await ids(), [capped.id]);
    const second = ok(await ack(capped.id));
    assert.equal(second.viewCount, 2);
    await editView(second, cooled);
    assert.deepEqual(await ids(), []);
    rejects(await ack(capped.id), 404, "NOT_FOUND");
    received.push(capped.id);

    const records = new Map((await list()).map((item) => [item.id, item]));
    assert.deepEqual(received.map((id) => [records.get(id).reachedPlayers, records.get(id).totalViews]),
      [[2, 2], [1, 2], [1, 2], [1, 2]]);
    assert.deepEqual((await getHome(alice)).notifications, legacyHome.notifications);
    assert.deepEqual((await getHome(bob)).notifications.items, []);
    const audit = ok(await call("/admin/audit")).items.filter(({ entityType }) => entityType === letters);
    const actions = new Set(audit.map(({ action }) => action));
    for (const action of ["create_home_letter", "publish_home_letter", "archive_home_letter", "delete_home_letter"])
      assert(actions.has(action));
    assert(audit.some(({ entityId, reason }) => entityId === once.id && reason === "保留展示统计"));
  });

  const data = await list();
  const saved = summary(restored);
  assert.equal(saved.tables[views].rowCount, 5);
  await server.restart();
  assert.deepEqual(await list(), data);
  assert.deepEqual(summary(restored), saved);
  await assert.rejects(() => server.attemptDowngrade(), (error) => {
    assert.match(String(error.stderr) + String(error.stdout), /首页信只允许通过前向迁移变更，禁止降级/);
    return true;
  });
  assert.deepEqual(summary(restored), saved);
});
