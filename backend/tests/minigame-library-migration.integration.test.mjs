import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { createTestServer } from "./server.mjs";

const migration = "1796500000_minigame_library.js";
const questionMigration = "1796380000_minigame_questions.js";
const games = "game_minigames";
const releases = "game_minigame_releases";
const collectionNames = [games, releases];
const indexes = [
  [games, "idx_game_minigames_slug", 1, [["slug", 0]]],
  [releases, "idx_game_minigame_releases_slug_hash", 1, [["slug", 0], ["versionHash", 0]]],
  [releases, "idx_game_minigame_releases_minigame_created", 0, [["minigame", 0], ["created", 1]]],
];
const delta = {
  schemaVersion: 1,
  verifier: "additive-empty-collections-v1",
  newMigrationFiles: [migration],
  newCollections: collectionNames.map((name) => ({ name, requirePrivate: true })),
  newSchemaObjects: [
    ...collectionNames.map((table) => ({ type: "table", name: table, table })),
    ...collectionNames.map((table) => ({ type: "index", name: `sqlite_autoindex_${table}_1`, table })),
    ...indexes.map(([table, name]) => ({ type: "index", name, table })),
  ],
  emptyTables: collectionNames,
};
const runnerPath = fileURLToPath(new URL("../deploy/1panel/release-runner.py", import.meta.url));

function runVerifier(script, directory, input) {
  return JSON.parse(execFileSync("python3", ["-c", `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location('release_runner', sys.argv[1])
runner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runner)
${script}
`, runnerPath, path.join(directory, "data.db")], {
    encoding: "utf8", input, env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  }));
}

function summary(directory) {
  return runVerifier("print(json.dumps(runner._sqlite_summary(sys.argv[2])))", directory);
}

function inspectSchema(directory) {
  const db = new DatabaseSync(path.join(directory, "data.db"), { readOnly: true });
  try {
    const lookup = db.prepare("SELECT * FROM _collections WHERE name=?");
    const text = (max, required = false) => ({ type: "text", max, required });
    const select = (values) => ({ type: "select", values, required: true, maxSelect: 1 });
    const relation = (target, required = false) => ({
      type: "relation", collectionId: lookup.get(target).id, required, maxSelect: 1, cascadeDelete: false,
    });
    const number = (min) => ({ type: "number", onlyInt: true, min });
    const json = (maxSize) => ({ type: "json", maxSize });
    const schemas = {
      [games]: {
        slug: text(48, true), name: text(60, true), description: text(500),
        status: select(["active", "archived"]), latestVersionHash: text(16),
        defaultJudgeMode: select(["result", "score", "answer"]), defaultMinScore: json(128),
        defaultMinDurationMs: number(0), defaultBgmPolicy: select(["pause_host", "keep_host"]),
        defaultOrientation: select(["any", "portrait", "landscape"]), defaultAllowReplay: { type: "bool" },
        defaultActionLabel: text(30), defaultGameConfig: json(65536), createdBy: relation("game_admins"),
      },
      [releases]: {
        minigame: relation(games, true), slug: text(48, true), versionHash: text(16, true),
        entryUrl: text(500, true), manifestUrl: text(500, true), protocolVersion: number(1),
        fileCount: number(0), totalBytes: number(0), publishedAt: { type: "date", required: false },
        releaseNotes: text(500), status: select(["active", "deprecated"]), createdBy: relation("game_admins"),
      },
    };
    for (const [name, fields] of Object.entries(schemas)) {
      const collection = lookup.get(name);
      assert.equal(collection.type, "base");
      for (const rule of ["listRule", "viewRule", "createRule", "updateRule", "deleteRule"])
        assert.equal(collection[rule], null);
      const actual = Object.fromEntries(JSON.parse(collection.fields).map((field) => [field.name, field]));
      const expected = {
        ...fields,
        id: { type: "text" },
        created: { type: "autodate", onCreate: true, onUpdate: false },
        updated: { type: "autodate", onCreate: true, onUpdate: true },
      };
      assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort());
      for (const [key, field] of Object.entries(expected))
        for (const [property, value] of Object.entries(field))
          assert.deepEqual(actual[key][property], value, `${name}.${key}.${property}`);
    }
    for (const [table, index, unique, columns] of indexes) {
      assert.equal(db.prepare("SELECT [unique] FROM pragma_index_list(?) WHERE name=?").get(table, index).unique, unique);
      assert.deepEqual(db.prepare("SELECT name, [desc] AS descending FROM pragma_index_xinfo(?) WHERE key=1 ORDER BY seqno")
        .all(index).map((column) => [column.name, column.descending]), columns);
    }
  } finally {
    db.close();
  }
}

async function installerEmails(directory) {
  // PocketBase can create the installer after health succeeds. On a Docker
  // bind mount an open host reader can keep seeing the pre-install snapshot.
  for (let attempt = 0; attempt < 400; attempt++) {
    const db = new DatabaseSync(path.join(directory, "data.db"), { readOnly: true });
    try {
      const emails = db.prepare("SELECT email FROM _superusers ORDER BY id").all().map((row) => row.email);
      if (emails.length) return emails;
    } finally {
      db.close();
    }
    await setTimeout(50);
  }
  throw new Error("PocketBase 0.40.1 did not provision the first-boot installer");
}

test("PocketBase 空库创建两张私有版本库新表，首次启动及重启保持空表", { timeout: 180000 }, async (t) => {
  let beforeServe;
  const server = await createTestServer({
    seedAdmin: false,
    beforeFirstServe: (directory) => { beforeServe = summary(directory); },
  });
  t.after(() => server.stop());
  const directory = server.dataDirectory();
  inspectSchema(directory);
  assert.equal(beforeServe.migrationFiles.filter((file) => file === migration).length, 1);
  for (const name of collectionNames) assert.equal(beforeServe.tables[name].rowCount, 0);
  assert.deepEqual(await installerEmails(directory), ["__pbinstaller@example.com"]);
  const firstServe = summary(directory);
  const { summarySha256: _beforeHash, tables: { _superusers: beforeUsers, ...beforeTables }, ...beforeState } = beforeServe;
  const { summarySha256: _afterHash, tables: { _superusers: firstUsers, ...firstTables }, ...firstState } = firstServe;
  assert.equal(beforeUsers.rowCount, 0);
  assert.equal(firstUsers.rowCount, 1);
  assert.deepEqual(firstUsers.columns, beforeUsers.columns);
  assert.deepEqual(firstTables, beforeTables);
  assert.deepEqual(firstState, beforeState);
  await server.restart();
  assert.deepEqual(summary(directory), firstServe);
});

test("PocketBase 旧库恢复副本按顺序迁移，版本库通过加性校验并持久化", { timeout: 180000 }, async (t) => {
  const names = (await readdir(new URL("../pb_migrations", import.meta.url)))
    .filter((name) => /^\d+_.+\.js$/.test(name) && name <= migration).sort();
  const server = await createTestServer({ migrationNames: names.filter((name) => name < questionMigration) });
  t.after(() => server.stop());
  const root = "/api/questions/v1";
  const library = "/admin/minigames";
  const entryUrl = "https://games.sitkin.top/minigames/star-race/0123456789/index.html";
  const call = (route, method = "GET", body) => server.request(root + route, { token: server.adminToken, method, body });
  const ok = (response) => {
    assert.equal(response.status, 200, `${JSON.stringify(response.data)}\n${server.logs()}`);
    return response.data;
  };
  const command = async (route, body) => ok(await call(route, "POST", { requestId: randomUUID(), ...body }));
  const catalog = async () => ok(await call("/admin/catalog"));
  const unavailable = async (route, method, body) => {
    const response = await call(route, method, body);
    assert.equal(response.status, 409, JSON.stringify(response.data));
    assert.deepEqual(response.data.error, { code: "BACKEND_NOT_READY", message: "小游戏库尚未完成迁移" });
  };

  assert.equal((await catalog()).capabilities.minigameQuestions, false);
  assert.equal((await catalog()).capabilities.minigameLibrary, false);
  const unknown = "zzzzzzzzzzzzzzz";
  for (const [route, method, body] of [
    [library, "GET"],
    [`${library}/releases`, "POST", { requestId: randomUUID(), entryUrl }],
    [`${library}/${unknown}`, "PATCH", { requestId: randomUUID(), name: "测试档案" }],
    [`${library}/releases/${unknown}`, "PATCH", { requestId: randomUUID(), status: "deprecated" }],
    [`${library}/releases/${unknown}`, "DELETE"],
  ]) await unavailable(route, method, body);
  const legacy = await command("/admin/questions", {
    kind: "text", title: "迁移前的合成填空题", content: [{ text: "写下星名" }], acceptedAnswers: ["北极星"],
  });
  await command(`/admin/questions/${legacy.id}/publish`);
  const legacyQuestion = (await catalog()).questions.find(({ id }) => id === legacy.id);
  const original = server.dataDirectory();
  const originalState = summary(original);

  await server.upgradeMigrations({ restoreCopy: true, targetMigrationNames: names.filter((name) => name < migration) });
  const restored = server.dataDirectory();
  assert.notEqual(restored, original);
  assert.deepEqual(summary(original), originalState);
  const intermediate = await catalog();
  assert.equal(intermediate.capabilities.minigameQuestions, true);
  assert.equal(intermediate.capabilities.minigameLibrary, false);
  assert.deepEqual(intermediate.questions, [legacyQuestion]);
  await unavailable(library, "GET");
  const bound = await command("/admin/questions", {
    kind: "minigame", title: "登记前已绑定的小游戏题", content: [], minigame: { entryUrl, judgeMode: "result" },
  });
  await command(`/admin/questions/${bound.id}/publish`);
  const before = summary(restored);
  assert.equal(before.tables.game_question_minigames.rowCount, 1);

  await server.upgradeMigrations({ targetMigrationNames: names });
  inspectSchema(restored);
  const evidence = runVerifier(`
state = json.load(sys.stdin)
before, delta = state['before'], state['delta']
after = runner._sqlite_summary(sys.argv[2])
print(json.dumps(runner._validate_migration_delta(before, after, delta, delta['newMigrationFiles'])))
`, restored, JSON.stringify({ before, delta }));
  assert.equal(evidence.addedCollectionCount, 2);
  assert.equal(evidence.addedTableCount, 2);
  assert.equal(evidence.addedSchemaObjectCount, 7);
  assert.equal(evidence.addedMigrationCount, 1);
  assert.equal((await catalog()).capabilities.minigameLibrary, true);
  assert.deepEqual(ok(await call(library)), { items: [] });

  const registered = await command(`${library}/releases`, { entryUrl });
  assert.deepEqual(registered.release.references, [
    { questionId: bound.id, title: "登记前已绑定的小游戏题", status: "published", revision: 1 },
  ]);
  for (const [table, id] of [[games, registered.minigame.id], [releases, registered.release.id]]) {
    const records = `/api/collections/${table}/records`;
    for (const token of [undefined, server.adminToken]) {
      for (const [method, suffix, body] of [
        ["GET", ""], ["GET", `/${id}`], ["POST", "", {}],
        ["PATCH", `/${id}`, {}], ["DELETE", `/${id}`],
      ]) {
        const response = await server.request(records + suffix, { method, body, token });
        assert.equal(response.status, 403, `${method} ${records}${suffix}: ${JSON.stringify(response.data)}`);
      }
    }
  }
  const persisted = summary(restored);
  assert.equal(persisted.tables[games].rowCount, 1);
  assert.equal(persisted.tables[releases].rowCount, 1);
  await server.restart();
  assert.deepEqual(summary(restored), persisted);
  assert.deepEqual(ok(await call(library)), { items: [registered.minigame] });
});
