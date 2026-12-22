import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { createTestServer } from "./server.mjs";
import { installerEmails } from "./installer-emails.mjs";

const migration = "1796290000_game_invitations.js";
const collection = "game_invitations";
const root = "/api/questions/v1";
const installerEmail = "__pbinstaller@example.com";
const runnerPath = fileURLToPath(new URL("../deploy/1panel/release-runner.py", import.meta.url));
const deltaPath = fileURLToPath(new URL("./fixtures/allowed-delta-game-invitations.json", import.meta.url));

function runVerifier(script, args) {
  return JSON.parse(execFileSync("python3", ["-c", `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location('release_runner', sys.argv[1])
runner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runner)
${script}
`, runnerPath, ...args], {
    encoding: "utf8", env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  }));
}

function summary(directory) {
  return runVerifier("print(json.dumps(runner._sqlite_summary(sys.argv[2])))", [path.join(directory, "data.db")]);
}

function inspectSchema(directory) {
  const db = new DatabaseSync(path.join(directory, "data.db"), { readOnly: true });
  try {
    const definitions = db.prepare("SELECT name, id, type, fields, listRule, viewRule, createRule, updateRule, deleteRule FROM _collections WHERE name IN (?, ?, ?, ?)")
      .all(collection, "game_players", "game_assignments", "game_home_letters");
    const schema = definitions.find((row) => row.name === collection);
    assert.equal(schema.type, "base");
    for (const operation of ["list", "view", "create", "update", "delete"])
      assert.equal(schema[`${operation}Rule`], null);
    const fields = Object.fromEntries(JSON.parse(schema.fields).map((field) => [field.name, field]));
    assert.deepEqual(Object.keys(fields).sort(), [
      "assignment", "code", "created", "createdBy", "cta", "fieldSources", "fixedAccount", "homeLetter", "id", "loginRevision", "meta", "name", "note",
      "player", "recipient", "revision", "status", "theme", "title", "updated",
    ]);
    assert.equal(fields.code.type, "text");
    assert.equal(fields.code.pattern, "^[A-Za-z0-9_-]{6,32}$");
    assert.equal(fields.code.required, true);
    assert.equal(fields.code.min, 6);
    assert.equal(fields.code.max, 32);
    for (const key of ["status", "theme"]) {
      assert.equal(fields[key].type, "text");
      assert.equal(fields[key].required, true);
    }
    for (const [key, max] of Object.entries({ recipient: 32, title: 40, note: 160, meta: 48, cta: 18 })) {
      assert.equal(fields[key].type, "text");
      assert.equal(fields[key].required, false);
      assert.equal(fields[key].max, max);
    }
    assert.equal(fields.createdBy.type, "text");
    assert.equal(fields.homeLetter.cascadeDelete, false);
    for (const [relation, name] of [["player", "game_players"], ["assignment", "game_assignments"], ["homeLetter", "game_home_letters"]]) {
      assert.equal(fields[relation].type, "relation");
      assert.equal(fields[relation].required, false);
      assert.equal(fields[relation].maxSelect, 1);
      assert.equal(fields[relation].collectionId, definitions.find((row) => row.name === name).id);
    }
    assert.equal(fields.created.type, "autodate");
    assert.equal(fields.created.onCreate, true);
    assert.equal(fields.created.onUpdate, false);
    assert.equal(fields.updated.type, "autodate");
    assert.equal(fields.updated.onCreate, true);
    assert.equal(fields.updated.onUpdate, true);
    const index = db.prepare("SELECT name, [unique] FROM pragma_index_list(?) WHERE name=?")
      .get(collection, "idx_game_invitations_code");
    assert.equal(index.unique, 1);
    assert.deepEqual(db.prepare("SELECT name FROM pragma_index_info(?) ORDER BY seqno")
      .all(index.name).map((column) => column.name), ["code"]);
  } finally {
    db.close();
  }
}

test("real PocketBase: empty invitation schema and migration ledger stay stable through two launches", { timeout: 180000 }, async (t) => {
  let before;
  const server = await createTestServer({
    seedAdmin: false,
    beforeFirstServe: (directory) => { before = summary(directory); },
  });
  t.after(() => server.stop());
  assert.equal(before.migrationFiles.filter((file) => file === migration).length, 1);
  assert.equal(before.tables[collection].rowCount, 0);
  assert.equal(before.collections[collection].private, true);
  assert.equal(before.tables._superusers.rowCount, 0);
  const emails = await installerEmails(server.dataDirectory());
  assert.deepEqual(emails, [installerEmail]);
  const first = summary(server.dataDirectory());
  assert.equal(first.tables[collection].rowCount, 0);
  inspectSchema(server.dataDirectory());
  const { summarySha256: beforeDigest, tables: beforeTables, ...beforeState } = before;
  const { summarySha256: firstDigest, tables: firstTables, ...firstState } = first;
  const { _superusers: beforeUsers, ...beforeOtherTables } = beforeTables;
  const { _superusers: firstUsers, ...firstOtherTables } = firstTables;
  assert.deepEqual(firstUsers.columns, beforeUsers.columns);
  assert.equal(firstUsers.rowCount, 1);
  assert.notEqual(firstDigest, beforeDigest);
  assert.deepEqual(firstOtherTables, beforeOtherTables);
  assert.deepEqual(firstState, beforeState);
  await server.restart();
  assert.deepEqual(summary(server.dataDirectory()), first);
  t.diagnostic(`Empty database: ledger=${first.migrationFiles.length}, collections=${Object.keys(first.collections).length}, invitations=0, installerRecords=${emails.length}`);
});

test("real PocketBase: invitation upgrade passes the additive verifier on a populated restored copy", { timeout: 180000 }, async (t) => {
  const allNames = (await readdir(new URL("../pb_migrations", import.meta.url)))
    .filter((name) => /^\d+_.+\.js$/.test(name))
    .sort();
  const targetMigrationNames = allNames.filter((name) => name <= migration);
  assert.ok(targetMigrationNames.includes(migration));
  const server = await createTestServer({ migrationNames: targetMigrationNames.filter((name) => name !== migration) });
  t.after(() => server.stop());
  const newApi = () => server.request(root + "/admin/invitations", { token: server.adminToken });
  assert.equal((await newApi()).status, 404);
  const reward = await server.request("/api/collections/game_rewards/records", {
    method: "POST", token: server.superToken, body: { name: "保留的合成奖品", claimMethod: "staff", active: true },
  });
  assert.equal(reward.status, 200);
  const original = server.dataDirectory();
  const before = summary(original);
  assert.equal(before.tables.game_rewards.rowCount, 1);

  await server.upgradeMigrations({ restoreCopy: true, targetMigrationNames });
  const restored = server.dataDirectory();
  assert.notEqual(original, restored);
  assert.deepEqual(summary(original), before);
  const result = runVerifier(`
before = runner._sqlite_summary(sys.argv[2])
after = runner._sqlite_summary(sys.argv[3])
with open(sys.argv[4], encoding='utf-8') as handle:
    delta = json.load(handle)
print(json.dumps(runner._validate_migration_delta(before, after, delta, delta['newMigrationFiles'])))
`, [path.join(original, "data.db"), path.join(restored, "data.db"), deltaPath]);
  assert.equal(result.addedMigrationCount, 1);
  assert.equal(result.addedCollectionCount, 1);
  assert.equal(result.addedTableCount, 1);
  assert.equal(result.addedSchemaObjectCount, 4);
  const originalList = await server.request("/api/collections/game_invitations/records", { token: server.superToken });
  assert.equal(originalList.status, 200);
  assert.deepEqual(originalList.data.items, []);
  const after = summary(restored);
  await server.restart();
  assert.deepEqual(summary(restored), after);
  t.diagnostic(`Restored copy: ledger=${before.migrationFiles.length}→${after.migrationFiles.length}, collections=${Object.keys(before.collections).length}→${Object.keys(after.collections).length}, new schema objects=${result.addedSchemaObjectCount}`);
});

test("R2 restored copy preserves codes, relations, status, text and indexes across configuration upgrade", { timeout: 180000 }, async t => {
  const all = (await readdir(new URL("../pb_migrations",import.meta.url))).filter(x => /^\d+_.+\.js$/.test(x)).sort();
  const server = await createTestServer({migrationNames:all.filter(x=>x<"1797380300")});
  t.after(()=>server.stop());
  const records = "/api/collections/game_invitations/records";
  const old = [];
  for (const status of ["active","disabled"]) {
    const res = await server.request(records,{method:"POST",token:server.superToken,body:{
      code:"card_"+status, status, theme:"letter", title:"跨年", recipient:"旅客", note:"原文",
    }});
    assert.equal(res.status,200);
    old.push(res.data);
  }
  await server.upgradeMigrations({restoreCopy:true,targetMigrationNames:all});
  for (let run=0;run<2;run++) {
    inspectSchema(server.dataDirectory());
    for (const original of old) {
      const {data:current} = await server.request(records+"/"+original.id,{token:server.superToken});
      for(const key of Object.keys(original)) assert.deepEqual(current[key],original[key],key);
      assert.deepEqual([current.revision,current.loginRevision],[1,1]);
      assert.deepEqual(current.fieldSources,{account:"off",assignmentId:"off",letterId:"off",theme:"cloud",title:"cloud",note:"cloud",to:"cloud",meta:"off",cta:"off"});
      const view=await server.request(root+"/invitations/"+current.code);
      assert.equal(view.status,current.status==="active"?200:404);
    }
    if (!run) await server.restart();
  }
});

test("release verifier compares two R2 upgrades, rejects drift and checks activation after restart", { timeout: 180000 }, async (t) => {
  const files = (await readdir(new URL("../pb_migrations", import.meta.url)))
    .filter((name) => name.endsWith(".js")).sort();
  const baseline = files.filter((name) => name <= "1797380200_push_home_letter_kind.js");
  const targetMigrationNames = [...baseline, "1797380300_invitation_configuration.js"];
  const server = await createTestServer({ migrationNames: baseline });
  t.after(() => server.stop());
  const original = server.dataDirectory();
  const row = await server.request("/api/collections/game_invitations/records", {
    method: "POST", token: server.superToken,
    body: { code: "R2_Only_01", status: "disabled", theme: "letter", note: "冻结内容", recipient: "测试" },
  });
  assert.equal(row.status, 200);
  const db = new DatabaseSync(path.join(original, "data.db"));
  try {
    db.exec("ANALYZE");
  } finally {
    db.close();
  }
  const delta = fileURLToPath(new URL("../deploy/1panel/allowed-delta.invitation-configuration.json", import.meta.url));
  let target;
  await server.upgradeMigrations({
    restoreCopy: true, targetMigrationNames,
    verifyRehearsal(rehearsal, production) {
      const result = runVerifier(`
import sqlite3
from pathlib import Path
def snapshot(dirname):
    return runner._sqlite_summary(str(Path(dirname) / 'data.db'))
before, trial, upgraded = [snapshot(name) for name in sys.argv[2:5]]
with open(sys.argv[5]) as f:
    delta = json.load(f)
def verify(state):
    return runner._validate_migration_delta(before, state, delta, delta["newMigrationFiles"])
assert len(before["migrationRows"]) == 30 and len(upgraded["migrationRows"]) == 31
assert len([r for r in before["sqliteStat1"] if r["table"] == "game_invitations"]) == 3
verify(trial)
result = verify(upgraded)
runner._equivalent_rehearsed_outcome(trial, upgraded, delta)
runner._validate_post_switch_structure(trial, trial, delta)
def drift(sql):
    path = str(Path(sys.argv[4]) / "mutated.db")
    db = sqlite3.connect(path)
    origin = sqlite3.connect(str(Path(sys.argv[4]) / "data.db"))
    try:
        origin.backup(db)
        db.executescript(sql)
        db.commit()
    finally:
        origin.close()
        db.close()
    return runner._sqlite_summary(path)
def reject(check, reason):
    try:
        check()
    except runner.ReleaseError as error:
        assert error.code == reason, error.code
    else:
        raise AssertionError("unexpected verifier success")
for sql in [
    "UPDATE game_invitations SET code='Other_01'",
    "UPDATE game_invitations SET note='other'",
    "UPDATE game_invitations SET status='active'",
    "UPDATE game_invitations SET name='name'",
    "UPDATE game_invitations SET revision=2",
    "UPDATE game_invitations SET loginRevision=2",
    "UPDATE game_invitations SET fixedAccount='unknown'",
    "UPDATE game_invitations SET fieldSources='{}'",
    "UPDATE game_invitations SET fieldSources=json_set(fieldSources,'$.account','cloud')",
    "UPDATE game_invitations SET assignment='unknown'",
    "UPDATE game_invitations SET homeLetter='unknown'",
    "UPDATE game_admins SET displayName='change'",
    "DELETE FROM game_invitations",
    "INSERT INTO game_retired_invitation_codes VALUES('Retired_1')",
    "DROP INDEX idx_game_invitations_code",
    "DROP TRIGGER invitation_player_change",
    "DROP TRIGGER invitation_unbind",
    "DROP TRIGGER invitation_retire; CREATE TRIGGER invitation_retire AFTER DELETE ON game_invitations BEGIN SELECT 1; END",
    "ALTER TABLE game_invitations ADD COLUMN other TEXT",
    "ALTER TABLE game_retired_invitation_codes ADD COLUMN other TEXT",
    "UPDATE _collections SET listRule='' WHERE name='game_invitations'",
    "UPDATE _collections SET fields=replace(fields,'text1579384326','text0000000000') WHERE name='game_invitations'",
    "UPDATE _collections SET updated='2000-01-01 00:00:00.000Z' WHERE name='game_invitations'",
    "UPDATE _migrations SET applied=1 WHERE file='1797380200_push_home_letter_kind.js'",
    "DELETE FROM sqlite_stat1 WHERE tbl='game_invitations'",
    "UPDATE sqlite_stat1 SET stat='999 1' WHERE tbl='game_admins'",
]:
    changed = drift(sql)
    reject(lambda: verify(changed), "delta_mismatch")
    if "SET code=" in sql:
        reject(lambda: runner._equivalent_rehearsed_outcome(trial, changed, delta), "migration_outcome_mismatch")
    if "SET revision=" in sql or "SET status=" in sql or "INSERT INTO game_retired" in sql:
        reject(lambda: runner._validate_post_switch_structure(upgraded, changed, delta), "activation_detected")
    if "game_admins SET displayName" in sql:
        runner._validate_post_switch_structure(upgraded, changed, delta)
print(json.dumps(result))
`, [original, rehearsal, production, delta]);
      assert.equal(result.addedMigrationCount, 1);
      assert.equal(result.addedCollectionCount, 0);
      assert.equal(result.addedTableCount, 1);
      assert.equal(result.addedSchemaObjectCount, 4);
      assert.deepEqual(result.preservedInvitations, { total: 1, disabled: 1, active: 0, invalidBindings: 0 });
      target = summary(production);
    },
  });
  assert.deepEqual(summary(server.dataDirectory()), target);
  await server.restart();
  assert.deepEqual(summary(server.dataDirectory()), target);
});
