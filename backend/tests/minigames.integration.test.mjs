import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createTestServer } from "./server.mjs";

const root = "/api/questions/v1";
const entryUrl = "https://games.sitkin.top/minigames/star-race/0123456789/index.html";
const baseQuestion = {
  kind: "minigame", title: "星际竞速", content: [{ text: "穿过星门" }],
};
const defaultConfig = {
  entryUrl, slug: "star-race", versionHash: "0123456789", judgeMode: "result",
  minScore: null, minDurationMs: 0, bgmPolicy: "pause_host", orientation: "any",
  allowReplay: true, actionLabel: "", gameConfig: {},
};

function fixture(server) {
  const { request, adminToken, superToken } = server;
  const ok = (response) => {
    assert.equal(response.status, 200, `${JSON.stringify(response.data)}\n${server.logs()}`);
    return response.data;
  };
  const error = (response, status, code) => {
    assert.equal(response.status, status, JSON.stringify(response.data));
    assert.equal(response.data.error.code, code);
  };
  const call = (route, method = "GET", body, token = adminToken) =>
    request(root + route, { method, body, token });
  const command = (route, body, token, method = "POST") =>
    call(route, method, { requestId: randomUUID(), ...body }, token);
  const records = (table, suffix = "", token = superToken, method = "GET", body) =>
    request(`/api/collections/${table}/records${suffix}`, { token, method, body });
  const rawPatch = async (table, id, body) => ok(await records(table, `/${id}`, superToken, "PATCH", body));
  const find = async (table, filter) => ok(await records(table, `?filter=${encodeURIComponent(filter)}`)).items;
  const player = async (account) => {
    const password = `P-${randomUUID()}`;
    const record = ok(await command("/admin/players", { account, password, displayName: "小游戏玩家" }));
    const login = ok(await request("/api/collections/game_players/auth-with-password", {
      method: "POST", body: { identity: account, password },
    }));
    const next = `N-${randomUUID()}`;
    const auth = ok(await call("/me/change-password", "POST", {
      oldPassword: password, password: next, passwordConfirm: next,
    }, login.token));
    return { id: record.id, token: auth.token };
  };
  const createQuestion = (config, input) =>
    command("/admin/questions", { ...baseQuestion, ...input, minigame: { entryUrl, ...config } });
  const publish = async (table, id) => ok(await command(`/admin/${table}/${id}/publish`));
  const question = async (config, input) => {
    const { id } = ok(await createQuestion(config, input));
    await publish("questions", id);
    return id;
  };
  const catalog = async () => ok(await call("/admin/catalog"));
  const assign = async (levels, players, options = {}, window = {}) => {
    const session = ok(await command("/admin/sessions", { title: "星门旅程", levels, ...options }));
    await publish("sessions", session.id);
    const assigned = ok(await command("/admin/assignments", {
      sessionId: session.id, target: "selected", playerIds: players.map((owner) => owner.id), ...window,
    }));
    const steps = (await catalog()).sessions.find(({ id }) => id === session.id).levels;
    return {
      sessionId: session.id,
      steps,
      paths: assigned.results.map(({ assignmentId }) => `/assignments/${assignmentId}`),
    };
  };
  const enter = async (path, owner) => ok(await command(path + "/start", {}, owner.token));
  const start = (path, owner, sessionLevelId, requestId = randomUUID()) =>
    call(path + "/minigame/start", "POST", { sessionLevelId, requestId }, owner.token);
  const submit = (path, owner, sessionLevelId, attemptToken, payload = {}, extra = {}) =>
    command(path + "/answers", { sessionLevelId, minigame: { attemptToken, outcome: "passed", ...payload }, ...extra }, owner.token);
  const ticket = async (token) => {
    const items = await find("game_minigame_attempts", `token="${token}"`);
    assert.equal(items.length, 1);
    return items[0];
  };
  const auditSubmissions = async (path) => ok(await call("/admin" + path + "/submissions")).items;
  return {
    ok, error, call, command, records, rawPatch, find, player, createQuestion,
    publish, question, catalog, assign, enter, start, submit, ticket, auditSubmissions,
  };
}

test("PocketBase 小游戏管理、签票、判题、结算与审计", { timeout: 180000 }, async (t) => {
  const server = await createTestServer();
  t.after(() => server.stop());
  const f = fixture(server);
  const alice = await f.player("minigame_alice");
  const bob = await f.player("minigame_bob");
  assert.equal((await f.catalog()).capabilities.minigameQuestions, true);

  await t.test("校验入口和配置，保存、编辑、发布并复制版本", async () => {
    for (const invalidUrl of [
      entryUrl.replace("games.sitkin.top", "games.example.test"),
      entryUrl.replace("games.sitkin.top", "games.sitkin.top:443"),
      entryUrl.replace("0123456789/", ""),
      entryUrl.replace("star-race/", "star-race/../"),
      entryUrl.replace("index.html", "game.html"),
      entryUrl + "?x=1", entryUrl + "#launch", entryUrl + "\n",
    ]) f.error(await f.createQuestion({ judgeMode: "result", entryUrl: invalidUrl }), 400, "INVALID_INPUT");
    for (const config of [
      { judgeMode: "score" }, { judgeMode: "score", minScore: "0" },
      { judgeMode: "score", minScore: 1e9 + 1 }, { judgeMode: "answer" },
      { judgeMode: "result", minDurationMs: 3600001 },
      { judgeMode: "result", bgmPolicy: "unknown" },
      { judgeMode: "result", orientation: "sideways" },
      { judgeMode: "result", allowReplay: "false" },
      { judgeMode: "result", actionLabel: "字".repeat(31) },
      { judgeMode: "result", gameConfig: null }, { judgeMode: "result", gameConfig: [] },
      { judgeMode: "result", gameConfig: { title: "星".repeat(10923) } },
    ]) f.error(await f.createQuestion(config), 400, "INVALID_INPUT");
    assert.deepEqual((await f.catalog()).questions, []);

    const { id } = f.ok(await f.createQuestion({ judgeMode: "result", minScore: 10 }, {
      options: [{ key: "discarded" }],
    }));
    const lookup = async (questionId = id) => (await f.catalog()).questions.find((row) => row.id === questionId);
    const created = await lookup();
    assert.deepEqual(created.minigame, defaultConfig);
    assert.deepEqual(created.options, []);
    assert.deepEqual(created.acceptedAnswers, []);
    assert.equal((await f.find("game_answer_keys", `question="${id}"`)).length, 1);
    const edited = {
      ...baseQuestion,
      minigame: {
        entryUrl: entryUrl.replace("0123456789", "abcdef0123"),
        judgeMode: "score", minScore: 0, minDurationMs: 450,
        bgmPolicy: "keep_host", orientation: "landscape", allowReplay: false,
        actionLabel: "   开始竞速   ", gameConfig: { laps: 3, world: { rain: true } },
      },
    };
    f.ok(await f.command(`/admin/questions/${id}`, edited, undefined, "PATCH"));
    const normalized = (await lookup()).minigame;
    assert.deepEqual(normalized, {
      ...edited.minigame, slug: "star-race", versionHash: "abcdef0123", actionLabel: "开始竞速",
    });
    await f.publish("questions", id);
    f.error(await f.command("/admin/sessions", {
      title: "非法惩罚", levels: [{ question: id, xp: 0, penaltyPolicy: [{ type: "cooldown", seconds: -1 }] }],
    }), 400, "INVALID_INPUT");
    await f.assign([{ question: id, xp: 2 }], [alice]);
    f.error(await f.command(`/admin/questions/${id}`, edited, undefined, "PATCH"), 409, "QUESTION_IN_USE");
    const copy = f.ok(await f.command(`/admin/questions/${id}`, { clone: true }));
    const cloned = await lookup(copy.id);
    assert.equal(cloned.seriesKey, created.seriesKey);
    assert.equal(cloned.revision, 2);
    assert.equal(cloned.status, "draft");
    assert.deepEqual(cloned.minigame, normalized);
    assert.equal((await f.find("game_question_minigames", `question="${copy.id}"`)).length, 1);
    const edits = f.ok(await f.call("/admin/audit")).items.filter((item) => item.entityId === id);
    const audit = edits.find((item) => item.action === "save_question" && item.safeDiff.after);
    assert.deepEqual(audit.safeDiff.after.minigame, normalized);
    assert.deepEqual(audit.safeDiff.before.minigame, defaultConfig);
  });

  await t.test("结果模式只结算一次，隐藏后续题目并隔离玩家票据", async () => {
    const resultQuestion = await f.question({ judgeMode: "result", minDurationMs: 1 });
    const answerQuestion = await f.question({ judgeMode: "answer" }, { acceptedAnswers: ["Star Gate"] });
    const reward = f.ok(await f.command("/admin/rewards", { name: "星门勋章", claimMethod: "staff" }));
    const scene = await f.assign(
      [{ question: resultQuestion, xp: 12 }, { question: answerQuestion, xp: 8 }],
      [alice, bob],
      {
        rewardRules: [{ trigger: "level_completed", levelIndex: 0, reward: reward.id, quantity: 1 }],
        clues: [{ trigger: "level_completed", levelIndex: 0, kind: "text", content: { text: "星门坐标" } }],
      },
    );
    const [a, b] = scene.paths;
    const [first, second] = scene.steps.map(({ id }) => id);
    const waiting = f.ok(await f.call(a, "GET", undefined, alice.token));
    assert.ok(waiting.levels.every((step) => step.question === null && !Object.hasOwn(step, "hasPenalty")));
    f.error(await f.start(a, alice, first), 409, "NOT_STARTED");
    f.error(await f.start(a, bob, first), 404, "NOT_FOUND");
    assert.equal((await f.start(a, { token: null }, first)).status, 401);
    assert.equal((await f.start(a, { token: server.adminToken }, first)).status, 401);
    const entered = await f.enter(a, alice);
    await f.enter(b, bob);
    assert.equal(entered.levels[0].hasPenalty, false);
    const { minDurationMs: _hidden, ...publicConfig } = defaultConfig;
    assert.deepEqual(entered.levels[0].question.minigame, publicConfig);
    assert.equal(f.ok(await f.call("/admin" + a)).levels[0].question.minigame.minDurationMs, 1);
    assert.equal(entered.levels[1].question, null);
    f.error(await f.start(a, alice, second), 409, "PREVIOUS_LEVEL_REQUIRED");
    const requestId = randomUUID();
    const [started, repeated] = (await Promise.all([
      f.start(a, alice, first, requestId), f.start(a, alice, first, requestId),
    ])).map(f.ok);
    assert.deepEqual(repeated, started);
    assert.equal(started.mode, "play");
    assert.match(started.attemptToken, /^[A-Za-z0-9]{48}$/);
    assert.equal(Date.parse(started.expiresAt) - Date.parse(started.startedAt), 7200000);
    f.error(await f.start(a, alice, second, requestId), 409, "IDEMPOTENCY_CONFLICT");
    const ticket = await f.ticket(started.attemptToken);
    assert.equal(ticket.player, alice.id);
    assert.equal(ticket.assignment, a.split("/").at(-1));
    assert.equal(ticket.sessionLevel, first);
    assert.equal(ticket.question, resultQuestion);
    assert.equal(ticket.effectiveFrom, ticket.startedAt);
    assert.equal(ticket.consumedAt, "");
    for (const token of [alice.token, server.adminToken])
      assert.equal((await f.records("game_minigame_attempts", "", token)).status, 403);
    f.error(await f.submit(b, bob, first, started.attemptToken), 409, "INVALID_ATTEMPT");
    const submitBody = {
      requestId: randomUUID(), sessionLevelId: first,
      minigame: {
        attemptToken: started.attemptToken, outcome: "passed", score: 12.5,
        summary: "  已穿过星门  ", durationMs: 900, stats: { stars: 3, route: "北" },
      },
    };
    const inputs = [submitBody, { ...submitBody, requestId: randomUUID() }];
    const responses = await Promise.all(inputs.map((input) => f.call(a + "/answers", "POST", input, alice.token)));
    assert.deepEqual(responses.map(({ status }) => status).sort(), [200, 409], JSON.stringify(responses));
    const winner = responses.findIndex((response) => response.status === 200);
    const finished = f.ok(responses[winner]);
    f.error(responses.find((response) => response.status === 409), 409, "INVALID_ATTEMPT");
    assert.equal(finished.result, "correct");
    assert.equal(finished.nextAttemptToken, null);
    assert.equal(finished.xpDelta, 12);
    assert.equal(finished.player.totalXp, 12);
    assert.equal(finished.rewardIds.length, 1);
    assert.deepEqual(finished.effects, [{ type: "clue", clueId: finished.assignment.clues[0].id, autoPlay: false }]);
    assert.equal(finished.assignment.clues[0].content.text, "星门坐标");
    const meta = { outcome: "passed", score: 12.5, summary: "已穿过星门", durationMs: 900, stats: { stars: 3, route: "北" } };
    assert.deepEqual(finished.assignment.levels[0].lastSubmissionMeta, meta);
    assert.equal(finished.assignment.levels[0].lastAnswer, meta.summary);
    assert.equal(finished.assignment.levels[1].question.kind, "minigame");
    assert.ok((await f.ticket(started.attemptToken)).consumedAt);
    const [{ meta: stored }] = await f.auditSubmissions(a);
    assert.deepEqual(stored, { ...meta, attemptId: ticket.id, serverDurationMs: stored.serverDurationMs });
    assert.ok(stored.serverDurationMs >= 1);
    const [{ rulesRevision }] = await f.find("game_answer_submissions", `assignment="${ticket.assignment}"`);
    assert.equal(rulesRevision, "minigame-v1:result");
    const receipt = f.ok(await f.call(a + "/answers", "POST", inputs[winner], alice.token));
    assert.deepEqual(receipt.effects, finished.effects);
    assert.deepEqual(receipt.rewardIds, finished.rewardIds);
    assert.equal(receipt.xpDelta, 12);
    f.error(await f.submit(a, alice, first, started.attemptToken), 409, "INVALID_ATTEMPT");
    const replay = f.ok(await f.start(a, alice, first));
    assert.deepEqual(replay, { mode: "replay", attemptToken: null, startedAt: replay.serverTime, expiresAt: null, serverTime: replay.serverTime });
    f.error(await f.submit(a, alice, second, started.attemptToken, { answer: "stargate" }), 409, "INVALID_ATTEMPT");
    const answerTicket = f.ok(await f.start(a, alice, second)).attemptToken;
    const failedWithoutAnswer = f.ok(await f.submit(a, alice, second, answerTicket, { outcome: "failed" }));
    assert.equal(failedWithoutAnswer.result, "incorrect");
    assert.ok(failedWithoutAnswer.nextAttemptToken);
    const failed = f.ok(await f.submit(a, alice, second, failedWithoutAnswer.nextAttemptToken, { answer: "错误密文" }));
    assert.equal(failed.result, "incorrect");
    const cleared = f.ok(await f.submit(a, alice, second, failed.nextAttemptToken, {}, { answer: "  ＳＴＡＲ   gate  " }));
    assert.equal(cleared.result, "correct");
    assert.equal(cleared.assignment.status, "completed");
    assert.equal(cleared.player.totalXp, 20);
  });

  await t.test("分数与服务端耗时判题，失败无惩罚可立即轮换", async () => {
    const question = await f.question({
      judgeMode: "score", minScore: 0, minDurationMs: 3600000, allowReplay: false,
    });
    const { steps: [{ id: level }], paths: [a] } = await f.assign([{ question, xp: 4 }], [alice]);
    await f.enter(a, alice);
    const started = f.ok(await f.start(a, alice, level));
    const original = await f.ticket(started.attemptToken);
    for (const payload of [
      { attemptToken: "" }, { attemptToken: "x".repeat(129) }, { outcome: "maybe" },
      { score: "0" }, { score: -1e9 - 1 }, { answer: "x".repeat(4001) },
      { summary: "字".repeat(121) }, { durationMs: 86400001 }, { durationMs: 0.1 },
      { stats: [] }, { stats: { ["x".repeat(41)]: 1 } }, { stats: { a: true } },
      { stats: { a: "x".repeat(81) } }, { stats: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i, 0])) },
    ])
      f.error(await f.submit(a, alice, level, started.attemptToken, payload), 400, "INVALID_INPUT");
    assert.equal((await f.ticket(started.attemptToken)).consumedAt, "");
    assert.deepEqual(await f.auditSubmissions(a), []);
    const rushed = f.ok(await f.submit(a, alice, level, started.attemptToken, { score: 20, durationMs: 86400000 }));
    assert.equal(rushed.result, "incorrect");
    assert.equal(rushed.rejectedReason, "MIN_DURATION_NOT_MET");
    assert.equal(rushed.xpDelta, 0);
    assert.deepEqual(rushed.rewardIds, []);
    assert.deepEqual(rushed.effects, []);
    assert.ok(rushed.nextAttemptToken);
    const levelAfter = rushed.assignment.levels[0];
    assert.equal(levelAfter.locked, false);
    assert.equal(levelAfter.wrongCount, 0);
    assert.equal(levelAfter.cooldownUntil, "");
    assert.equal(levelAfter.lastSubmissionMeta.durationMs, 86400000);
    const [{ meta }] = await f.auditSubmissions(a);
    assert.equal(meta.attemptId, original.id);
    assert.equal(meta.rejectedReason, "MIN_DURATION_NOT_MET");
    assert.ok(meta.serverDurationMs < 3600000);
    assert.equal(Object.hasOwn(levelAfter.lastSubmissionMeta, "rejectedReason"), false);
    f.error(await f.submit(a, alice, level, started.attemptToken), 409, "INVALID_ATTEMPT");
    const rotate = await f.ticket(rushed.nextAttemptToken);
    assert.equal(rotate.effectiveFrom, rotate.startedAt);
    const age = new Date(Date.now() - 3601000).toISOString();
    await f.rawPatch("game_minigame_attempts", rotate.id, { effectiveFrom: age });
    const lowScore = f.ok(await f.submit(a, alice, level, rotate.token, { score: -0.5 }));
    assert.equal(lowScore.result, "incorrect");
    assert.equal(lowScore.rejectedReason, undefined);
    const retry = await f.ticket(lowScore.nextAttemptToken);
    await f.rawPatch("game_minigame_attempts", retry.id, { effectiveFrom: age });
    const passed = f.ok(await f.submit(a, alice, level, retry.token, { score: 0, durationMs: 0 }));
    assert.equal(passed.result, "correct");
    assert.equal(passed.assignment.levels[0].lastSubmissionMeta.score, 0);
    assert.equal((await f.auditSubmissions(a)).length, 3);
    f.error(await f.start(a, alice, level), 409, "ALREADY_COMPLETED");
  });

  await t.test("关键词判题复用题库设置，冷却后的轮换票与锁定一致", async () => {
    const question = await f.question({ judgeMode: "answer" }, {
      acceptedAnswers: ["Star", " 北 门 "], fuzzyMatch: true,
    });
    const { steps: [{ id: level }], paths: [a, b] } = await f.assign([{
      question, xp: 2, penaltyPolicy: [{ type: "cooldown", seconds: 60 }, { type: "lock" }],
    }], [alice, bob]);
    assert.equal((await f.enter(a, alice)).levels[0].hasPenalty, true);
    await f.enter(b, bob);
    const token = f.ok(await f.start(a, alice, level)).attemptToken;
    const body = { sessionLevelId: level, requestId: randomUUID(), minigame: { attemptToken: token, outcome: "passed", answer: "只有 star" } };
    const wrong = f.ok(await f.call(a + "/answers", "POST", body, alice.token));
    const repeated = f.ok(await f.call(a + "/answers", "POST", body, alice.token));
    assert.equal(repeated.nextAttemptToken, wrong.nextAttemptToken);
    assert.equal((await f.auditSubmissions(a)).length, 1);
    assert.equal(wrong.assignment.levels[0].wrongCount, 1);
    const wrongLevel = wrong.assignment.levels[0];
    const retry = await f.ticket(wrong.nextAttemptToken);
    assert.equal(Date.parse(retry.effectiveFrom), Date.parse(wrongLevel.cooldownUntil));
    assert.equal(Date.parse(retry.expiresAt) - Date.parse(retry.effectiveFrom), 7200000);
    f.error(await f.start(a, alice, level), 409, "COOLDOWN");
    f.error(await f.submit(a, alice, level, retry.token, { answer: "ＳＴＡＲ，北门" }), 409, "COOLDOWN");
    assert.equal((await f.ticket(retry.token)).consumedAt, "");
    const [{ id: progress }] = await f.find("game_level_progress", `assignment="${retry.assignment}" && sessionLevel="${level}"`);
    const past = new Date(Date.now() - 1000).toISOString();
    await f.rawPatch("game_level_progress", progress, { cooldownUntil: past });
    await f.rawPatch("game_minigame_attempts", retry.id, { effectiveFrom: past });
    const locked = f.ok(await f.submit(a, alice, level, retry.token, { outcome: "failed", answer: "ＳＴＡＲ，北 门" }));
    assert.equal(locked.result, "incorrect");
    assert.equal(locked.assignment.levels[0].wrongCount, 2);
    assert.equal(locked.assignment.levels[0].locked, true);
    assert.equal(locked.nextAttemptToken, null);
    f.error(await f.start(a, alice, level), 409, "LOCKED");
    const other = f.ok(await f.start(b, bob, level));
    const pass = f.ok(await f.submit(b, bob, level, other.attemptToken, { answer: "穿过北 门看见 ＳＴＡＲ！" }));
    assert.equal(pass.result, "correct");
    assert.equal(pass.xpDelta, 2);
  });

  await t.test("过期、限流和场次下线均可阻止签票或结算", async () => {
    const question = await f.question({ judgeMode: "result" });
    const scene = await f.assign([{ question, xp: 0 }], [alice, bob]);
    const [a, b] = scene.paths;
    const level = scene.steps[0].id;
    await f.enter(a, alice);
    await f.enter(b, bob);
    const requestId = randomUUID();
    const issued = f.ok(await f.start(a, alice, level, requestId));
    const expired = await f.ticket(issued.attemptToken);
    await f.rawPatch("game_minigame_attempts", expired.id, { expiresAt: new Date(Date.now() - 1000).toISOString() });
    f.error(await f.submit(a, alice, level, issued.attemptToken), 409, "INVALID_ATTEMPT");
    assert.equal((await f.ticket(issued.attemptToken)).consumedAt, "");
    for (let n = 1; n < 20; n++) f.ok(await f.start(a, alice, level));
    f.error(await f.start(a, alice, level), 429, "RATE_LIMITED");
    assert.deepEqual(f.ok(await f.start(a, alice, level, requestId)), issued);
    let next = f.ok(await f.start(b, bob, level)).attemptToken;
    for (let n = 0; n < 30; n++) {
      const failed = f.ok(await f.submit(b, bob, level, next, { outcome: "failed" }));
      assert.equal(failed.result, "incorrect");
      next = failed.nextAttemptToken;
    }
    f.error(await f.submit(b, bob, level, next), 429, "RATE_LIMITED");
    assert.equal((await f.ticket(next)).consumedAt, "");
    const past = new Date(Date.now() - 1000).toISOString();
    await f.rawPatch("game_assignments", b.split("/").at(-1), { endsAt: past });
    f.error(await f.start(b, bob, level), 409, "EXPIRED");
    f.ok(await f.command(`/admin/sessions/${scene.sessionId}/archive`, { reason: "隔离测试下线" }));
    f.error(await f.start(a, alice, level, requestId), 409, "SESSION_OFFLINE");
  });
});
