import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createTestServer } from "./server.mjs";

const migration = "1796380000_minigame_questions.js";
const collections = ["game_question_minigames", "game_minigame_attempts"];
const root = "/api/questions/v1";

function inspect(directory, read) {
  const db = new DatabaseSync(path.join(directory, "data.db"), { readOnly: true });
  try {
    return read(db);
  } finally {
    db.close();
  }
}
function businessRows(directory) {
  return inspect(directory, (db) => {
    const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name GLOB 'game_*' ORDER BY name").all();
    return Object.fromEntries(tables.map(({ name }) => {
      const rows = db.prepare(`SELECT * FROM "${name}" ORDER BY id`).all();
      return [name, name === "game_answer_submissions" ? rows.map(({ meta, ...row }) => row) : rows];
    }));
  });
}
function schema(directory) {
  return inspect(directory, (db) => {
    const definitions = db.prepare("SELECT * FROM _collections ORDER BY name").all();
    const byName = Object.fromEntries(definitions.map((row) => [row.name, row]));
    const fields = (name) => Object.fromEntries(JSON.parse(byName[name].fields).map((field) => [field.name, field]));
    const relation = (field, target) => {
      assert.equal(field.type, "relation");
      assert.equal(field.collectionId, byName[target].id);
      assert.equal(field.required, true);
      assert.equal(field.maxSelect, 1);
      assert.equal(field.cascadeDelete, false);
    };
    const index = (table, name, unique, columns) => {
      assert.equal(db.prepare("SELECT [unique] FROM pragma_index_list(?) WHERE name=?").get(table, name).unique, unique);
      assert.deepEqual(db.prepare("SELECT name, [desc] AS descending FROM pragma_index_xinfo(?) WHERE key=1 ORDER BY seqno")
        .all(name).map((column) => [column.name, column.descending]), columns);
    };
    for (const name of collections) {
      assert.equal(byName[name].type, "base");
      for (const rule of ["listRule", "viewRule", "createRule", "updateRule", "deleteRule"])
        assert.equal(byName[name][rule], null);
      for (const [key, onUpdate] of [["created", false], ["updated", true]]) {
        const field = fields(name)[key];
        assert.equal(field.type, "autodate");
        assert.equal(field.onCreate, true);
        assert.equal(field.onUpdate, onUpdate);
      }
    }
    assert.deepEqual(fields("game_questions").kind.values, ["text", "choice", "minigame"]);
    const { meta } = fields("game_answer_submissions");
    assert.deepEqual([meta.type, meta.maxSize, meta.required], ["json", 32768, false]);
    const config = fields(collections[0]);
    relation(config.question, "game_questions");
    for (const [name, max, required] of [["entryUrl", 500, true], ["slug", 48, true], ["versionHash", 16, true], ["actionLabel", 30, false]])
      assert.deepEqual([config[name].type, config[name].max, config[name].required], ["text", max, required]);
    for (const [name, values] of [
      ["judgeMode", ["result", "score", "answer"]],
      ["bgmPolicy", ["pause_host", "keep_host"]],
      ["orientation", ["any", "portrait", "landscape"]],
    ])
      assert.deepEqual([config[name].type, config[name].values, config[name].required, config[name].maxSelect], ["select", values, true, 1]);
    assert.deepEqual([config.minScore.type, config.minScore.maxSize], ["json", 128]);
    assert.deepEqual([config.gameConfig.type, config.gameConfig.maxSize], ["json", 65536]);
    assert.deepEqual([config.minDurationMs.type, config.minDurationMs.min, config.minDurationMs.onlyInt], ["number", 0, true]);
    assert.equal(config.allowReplay.type, "bool");
    const attempt = fields(collections[1]);
    assert.deepEqual([attempt.token.type, attempt.token.max, attempt.token.required], ["text", 128, true]);
    for (const [name, target] of [
      ["player", "game_players"], ["assignment", "game_assignments"],
      ["sessionLevel", "game_session_levels"], ["question", "game_questions"],
    ])
      relation(attempt[name], target);
    for (const name of ["startedAt", "effectiveFrom", "expiresAt", "consumedAt"])
      assert.deepEqual([attempt[name].type, attempt[name].required], ["date", name !== "consumedAt"]);
    index(collections[0], "idx_game_question_minigames_question", 1, [["question", 0]]);
    index(collections[1], "idx_game_minigame_attempts_token", 1, [["token", 0]]);
    index(collections[1], "idx_game_minigame_attempts_scope", 0, [
      ["assignment", 0], ["sessionLevel", 0], ["player", 0], ["startedAt", 1],
    ]);
    const ledger = db.prepare("SELECT file FROM _migrations ORDER BY file").all().map(({ file }) => file);
    assert.equal(ledger.filter((file) => file === migration).length, 1);
    return { definitions, ledger };
  });
}
function ok(response) {
  assert.equal(response.status, 200, JSON.stringify(response.data));
  return response.data;
}

test("PocketBase 空库迁移建立私有小游戏集合，重启后表结构一致", { timeout: 180000 }, async (t) => {
  let beforeServe;
  const server = await createTestServer({
    beforeFirstServe: (directory) => { beforeServe = schema(directory); },
  });
  t.after(() => server.stop());
  const directory = server.dataDirectory();
  assert.deepEqual(schema(directory), beforeServe);
  const beforeRestart = businessRows(directory);
  for (const name of collections) {
    assert.deepEqual(beforeRestart[name], []);
    const records = `/api/collections/${name}/records`;
    for (const [method, suffix, body] of [
      ["GET", ""], ["GET", "/zzzzzzzzzzzzzzz"],
      ["POST", "", {}], ["PATCH", "/zzzzzzzzzzzzzzz", {}], ["DELETE", "/zzzzzzzzzzzzzzz"],
    ]) {
      const response = await server.request(records + suffix, { method, body });
      assert.ok([403, 404].includes(response.status), `${method} ${records}: ${response.status}`);
    }
  }
  await server.restart();
  assert.deepEqual(schema(directory), beforeServe);
  assert.deepEqual(businessRows(directory), beforeRestart);
});

test("旧库保持普通题可用，恢复副本增量迁移保留题目、答题与进度", { timeout: 180000 }, async (t) => {
  const targetMigrationNames = (await readdir(new URL("../pb_migrations", import.meta.url)))
    .filter((name) => /^\d+_.+\.js$/.test(name) && name <= migration)
    .sort();
  const migrationNames = targetMigrationNames.filter((name) => name !== migration);
  const server = await createTestServer({ migrationNames });
  t.after(() => server.stop());
  const call = (route, method = "GET", body, token = server.adminToken) =>
    server.request(root + route, { method, body, token });
  const command = (route, body, token) =>
    call(route, "POST", { requestId: randomUUID(), ...body }, token);
  const catalog = async () => ok(await call("/admin/catalog"));
  assert.equal((await catalog()).capabilities.minigameQuestions, false);
  const unavailable = await command("/admin/questions", {
    kind: "minigame", title: "未迁移小游戏", content: [],
    minigame: { judgeMode: "result", entryUrl: "https://games.sitkin.top/minigames/race/0123456789/index.html" },
  });
  assert.equal(unavailable.status, 409);
  assert.equal(unavailable.data.error.code, "BACKEND_NOT_READY");
  const textQuestion = ok(await command("/admin/questions", {
    kind: "text", title: "旧填空题", content: [{ text: "写下星名" }], acceptedAnswers: ["北极星"],
  }));
  const choiceQuestion = ok(await command("/admin/questions", {
    kind: "choice", title: "旧选择题", content: [{ text: "选出方向" }],
    options: [{ key: "a", text: "北" }, { key: "b", text: "南" }], acceptedAnswers: ["a"],
  }));
  for (const question of [textQuestion, choiceQuestion])
    ok(await command(`/admin/questions/${question.id}/publish`));
  const session = ok(await command("/admin/sessions", {
    title: "历史场次",
    levels: [
      { question: textQuestion.id, xp: 5 },
      { question: choiceQuestion.id, xp: 7, penaltyPolicy: [{ type: "lock" }] },
    ],
  }));
  ok(await command(`/admin/sessions/${session.id}/publish`));
  const password = `P-${randomUUID()}`;
  const player = ok(await command("/admin/players", { account: "legacy_player", displayName: "旧库玩家", password }));
  const login = ok(await server.request("/api/collections/game_players/auth-with-password", {
    method: "POST", body: { identity: "legacy_player", password },
  }));
  const nextPassword = `N-${randomUUID()}`;
  const { token } = ok(await call("/me/change-password", "POST", {
    oldPassword: password, password: nextPassword, passwordConfirm: nextPassword,
  }, login.token));
  const { results } = ok(await command("/admin/assignments", {
    sessionId: session.id, target: "selected", playerIds: [player.id],
  }));
  const assignment = `/assignments/${results[0].assignmentId}`;
  const { levels } = ok(await command(assignment + "/start", {}, token));
  const notMinigame = await command(assignment + "/minigame/start", { sessionLevelId: levels[0].id }, token);
  assert.equal(notMinigame.status, 400);
  assert.equal(notMinigame.data.error.code, "INVALID_INPUT");
  const submit = async (index, answer) => ok(await command(assignment + "/answers", {
    sessionLevelId: levels[index].id, answer,
  }, token));
  assert.equal((await submit(0, "北极星")).result, "correct");
  assert.equal((await submit(1, "b")).assignment.levels[1].locked, true);
  const submissions = "/admin" + assignment + "/submissions";
  const beforeSubmissions = ok(await call(submissions));
  assert.ok(beforeSubmissions.items.every((item) => !Object.hasOwn(item, "meta")));
  const beforeDetail = ok(await call(assignment, "GET", undefined, token));
  assert.ok(beforeDetail.levels.every((level) => !Object.hasOwn(level, "hasPenalty") && !Object.hasOwn(level.question, "minigame")));
  const original = server.dataDirectory();
  const before = businessRows(original);

  await server.upgradeMigrations({ restoreCopy: true, targetMigrationNames });
  const restored = server.dataDirectory();
  assert.notEqual(restored, original);
  assert.deepEqual(businessRows(original), before);
  const after = businessRows(restored);
  assert.deepEqual(after, { ...before, game_question_minigames: [], game_minigame_attempts: [] });
  const afterSchema = schema(restored);
  const afterDetail = ok(await call(assignment, "GET", undefined, token));
  const { serverTime: _beforeTime, ...previous } = beforeDetail;
  const { serverTime: _afterTime, ...current } = afterDetail;
  assert.deepEqual(current, previous);
  assert.deepEqual(ok(await call(submissions)), beforeSubmissions);
  assert.equal((await catalog()).capabilities.minigameQuestions, true);
  await server.restart();
  assert.deepEqual(schema(restored), afterSchema);
  assert.deepEqual(businessRows(restored), after);
  assert.deepEqual(ok(await call(submissions)), beforeSubmissions);
  assert.equal(ok(await call("/me", "GET", undefined, token)).totalXp, 5);
});
