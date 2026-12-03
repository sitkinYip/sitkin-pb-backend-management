import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdir } from "node:fs/promises";
import { setTimeout } from "node:timers/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { createTestServer } from "./server.mjs";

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
    const definitions = db.prepare("SELECT name, id, type, fields, listRule, viewRule, createRule, updateRule, deleteRule FROM _collections WHERE name IN (?, ?, ?)")
      .all(collection, "game_players", "game_assignments");
    const schema = definitions.find((row) => row.name === collection);
    assert.equal(schema.type, "base");
    for (const operation of ["list", "view", "create", "update", "delete"])
      assert.equal(schema[`${operation}Rule`], null);
    const fields = Object.fromEntries(JSON.parse(schema.fields).map((field) => [field.name, field]));
    assert.deepEqual(Object.keys(fields).sort(), [
      "assignment", "code", "created", "createdBy", "cta", "id", "meta", "note",
      "player", "recipient", "status", "theme", "title", "updated",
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
    for (const [relation, name] of [["player", "game_players"], ["assignment", "game_assignments"]]) {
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

async function installerEmails(directory) {
  const db = new DatabaseSync(path.join(directory, "data.db"), { readOnly: true });
  try {
    const select = db.prepare("SELECT email FROM _superusers ORDER BY id");
    // The pinned version initializes the installer asynchronously after starting HTTP.
    for (let attempt = 0; attempt < 400; attempt++) {
      const emails = select.all().map((row) => row.email);
      if (emails.length) return emails;
      await setTimeout(50);
    }
    throw new Error("PocketBase 0.40.1 did not provision the first-boot installer");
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
  assert.deepEqual(await newApi(), { status: 200, data: { invitations: [] } });
  const after = summary(restored);
  await server.restart();
  assert.deepEqual(summary(restored), after);
  t.diagnostic(`Restored copy: ledger=${before.migrationFiles.length}→${after.migrationFiles.length}, collections=${Object.keys(before.collections).length}→${Object.keys(after.collections).length}, new schema objects=${result.addedSchemaObjectCount}`);
});
