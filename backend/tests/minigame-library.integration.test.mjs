import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createTestServer } from "./server.mjs";

const root = "/api/questions/v1";
const library = "/admin/minigames";
const releases = `${library}/releases`;
const firstHash = "0123456789";
const secondHash = "abcdef0123";
const thirdHash = "2266778899";
const entryUrl = (hash, slug = "star-race") =>
  `https://games.sitkin.top/minigames/${slug}/${hash}/index.html`;

function error(response, status, code) {
  assert.equal(response.status, status, JSON.stringify(response.data));
  assert.equal(response.data.error.code, code);
}

test("PocketBase 小游戏版本库权限、登记、推荐、题目引用与审计", { timeout: 180000 }, async (t) => {
  const server = await createTestServer();
  t.after(() => server.stop());
  const ok = (response) => {
    assert.equal(response.status, 200, `${JSON.stringify(response.data)}\n${server.logs()}`);
    return response.data;
  };
  const call = (path, method = "GET", body, token = server.adminToken) =>
    server.request(root + path, { method, body, token });
  const command = (path, body, method = "POST") =>
    call(path, method, { requestId: randomUUID(), ...body });
  const register = (hash, body, slug) => command(releases, { entryUrl: entryUrl(hash, slug), ...body });
  const patchGame = (id, body) => command(`${library}/${id}`, body, "PATCH");
  const patchRelease = (id, body) => command(`${releases}/${id}`, body, "PATCH");
  const deleteRelease = (id) => call(`${releases}/${id}`, "DELETE");
  const list = async () => ok(await call(library)).items;
  const admin = ok(await call("/admin/me"));
  assert.equal(ok(await call("/admin/catalog")).capabilities.minigameLibrary, true);

  await t.test("五个端点仅允许运营管理员访问", async () => {
    async function login(table, account, password) {
      return ok(await server.request(`/api/collections/${table}/auth-with-password`, {
        method: "POST", body: { identity: account, password },
      })).token;
    }
    async function createRecord(table, body) {
      return ok(await server.request(`/api/collections/${table}/records`, {
        method: "POST", token: server.superToken, body,
      }));
    }
    const playerPassword = `P-${randomUUID()}`;
    ok(await command("/admin/players", {
      account: "library_player", displayName: "版本库测试玩家", password: playerPassword,
    }));
    const playerToken = await login("game_players", "library_player", playerPassword);
    const auditorPassword = `A-${randomUUID()}`;
    const auditor = await createRecord("game_admins", {
      account: "library_auditor", displayName: "版本库测试审计员", status: "active",
      password: auditorPassword, passwordConfirm: auditorPassword,
    });
    await createRecord("game_admin_access", { admin: auditor.id, role: "auditor", revision: 1 });
    const auditorToken = await login("game_admins", auditor.account, auditorPassword);
    const unknown = "zzzzzzzzzzzzzzz";
    for (const [path, method, body] of [
      [library, "GET"],
      [releases, "POST", { requestId: randomUUID(), entryUrl: entryUrl(firstHash) }],
      [`${library}/${unknown}`, "PATCH", { requestId: randomUUID(), name: "无权限" }],
      [`${releases}/${unknown}`, "PATCH", { requestId: randomUUID(), status: "deprecated" }],
      [`${releases}/${unknown}`, "DELETE"],
    ]) {
      assert.equal((await call(path, method, body, null)).status, 401, `${method} ${path}`);
      error(await call(path, method, body, playerToken), 401, "AUTH_REQUIRED");
      error(await call(path, method, body, auditorToken), 403, "FORBIDDEN");
    }
    assert.deepEqual(await list(), []);
  });

  await t.test("拒绝不合法的入口、版本元数据和默认模板", async () => {
    for (const invalid of [
      { entryUrl: entryUrl(firstHash).replace("games.sitkin.top", "other.example.test") },
      { entryUrl: entryUrl(firstHash, "Star-Race") },
      { entryUrl: entryUrl("abcd") }, { entryUrl: entryUrl(firstHash) + "\n" },
      { entryUrl: entryUrl(firstHash) + "?redirect=1" },
      { slug: "override" }, { setAsLatest: "false" }, { name: " " },
      { description: "字".repeat(501) }, { releaseNotes: "字".repeat(501) },
      { protocolVersion: 0 }, { fileCount: 0.5 }, { totalBytes: -1 },
      { publishedAt: "2026-12-06T08:00:00" }, { defaults: null },
      ...[
        { entryUrl: entryUrl(firstHash) }, { defaultJudgeMode: "unknown" },
        { defaultJudgeMode: "score" }, { defaultJudgeMode: "score", defaultMinScore: -1e9 - 1 },
        { defaultJudgeMode: "score", defaultMinScore: "0" },
        { defaultMinDurationMs: 3600001 }, { defaultMinDurationMs: 0.5 },
        { defaultBgmPolicy: "unknown" }, { defaultOrientation: "auto" },
        { defaultAllowReplay: "false" }, { defaultActionLabel: "字".repeat(31) },
        { defaultGameConfig: [] }, { defaultGameConfig: { text: "星".repeat(10923) } },
      ].map((defaults) => ({ defaults })),
    ]) error(await register(firstHash, invalid), 400, "INVALID_INPUT");
    assert.deepEqual(await list(), []);
  });

  const defaults = {
    defaultJudgeMode: "score", defaultMinScore: 0, defaultMinDurationMs: 600,
    defaultBgmPolicy: "keep_host", defaultOrientation: "landscape", defaultAllowReplay: false,
    defaultActionLabel: "开始竞速", defaultGameConfig: { laps: 3, scenery: { snow: true } },
  };
  const input = {
    requestId: randomUUID(), entryUrl: entryUrl(firstHash), name: "星际竞速", description: "穿过星门",
    protocolVersion: 2, fileCount: 5, totalBytes: 1200, releaseNotes: "首发",
    publishedAt: "2026-12-01T08:00:00+08:00", defaults, setAsLatest: false,
  };
  const [first, replay] = (await Promise.all([
    call(releases, "POST", input), call(releases, "POST", input),
  ])).map(ok);
  assert.deepEqual(replay, first);
  error(await call(releases, "POST", { ...input, fileCount: 3 }), 409, "IDEMPOTENCY_CONFLICT");
  assert.equal(first.existed, false);
  const gameId = first.minigame.id;
  const gameRecord = (entry) => ({
    name: entry.name, description: entry.description,
    ...Object.fromEntries(Object.keys(defaults).map((key) => [key, entry[key]])),
  });
  assert.deepEqual(gameRecord(first.minigame), { name: input.name, description: input.description, ...defaults });
  assert.equal(first.minigame.slug, "star-race");
  assert.equal(first.minigame.status, "active");
  assert.equal(first.minigame.latestVersionHash, firstHash);
  assert.equal(first.minigame.createdBy, admin.id);
  assert.deepEqual(first.minigame.releases, [first.release]);
  assert.equal(first.release.minigame, gameId);
  assert.equal(first.release.createdBy, admin.id);
  assert.equal(first.release.status, "active");
  assert.equal(first.release.isLatest, true);
  assert.equal(first.release.slug, first.minigame.slug);
  assert.equal(first.release.versionHash, firstHash);
  assert.equal(first.release.entryUrl, input.entryUrl);
  assert.equal(first.release.manifestUrl, input.entryUrl.replace("index.html", "starward-game.json"));
  assert.equal(Date.parse(first.release.publishedAt), Date.parse(input.publishedAt));
  assert.deepEqual([first.release.protocolVersion, first.release.fileCount, first.release.totalBytes], [2, 5, 1200]);
  assert.deepEqual([first.release.references, first.release.referenceCount, first.release.onlineReferenceCount], [[], 0, 0]);

  const second = ok(await register(secondHash, {
    name: "另一个名称", description: "新的描述", defaults: { defaultActionLabel: "继续" },
    publishedAt: "2026-12-02T00:00:00Z", setAsLatest: false,
  }));
  assert.equal(second.existed, false);
  assert.equal(second.minigame.id, gameId);
  assert.equal(second.minigame.latestVersionHash, firstHash);
  assert.equal(second.release.isLatest, false);
  assert.deepEqual(gameRecord(second.minigame), gameRecord(first.minigame));
  assert.deepEqual([second.release.protocolVersion, second.release.fileCount, second.release.totalBytes], [1, 0, 0]);
  const duplicate = ok(await register(secondHash, {
    releaseNotes: "调整星门", protocolVersion: 3, fileCount: 7, totalBytes: 2500, publishedAt: "2026-12-05T00:00:00Z",
  }));
  assert.equal(duplicate.existed, true);
  assert.equal(duplicate.release.id, second.release.id);
  assert.equal(duplicate.release.isLatest, true);
  assert.equal(duplicate.minigame.latestVersionHash, secondHash);
  assert.equal(duplicate.release.releaseNotes, "调整星门");
  assert.deepEqual([duplicate.release.protocolVersion, duplicate.release.fileCount, duplicate.release.totalBytes], [3, 7, 2500]);
  const cleared = ok(await register(secondHash, { releaseNotes: "", fileCount: 0, totalBytes: 0 }));
  assert.equal(cleared.release.protocolVersion, 3);
  assert.equal(cleared.release.publishedAt, duplicate.release.publishedAt);
  assert.equal(Date.parse(cleared.release.publishedAt), Date.parse("2026-12-05T00:00:00Z"));
  assert.deepEqual([cleared.release.releaseNotes, cleared.release.fileCount, cleared.release.totalBytes], ["", 7, 0]);

  const third = ok(await register(thirdHash, { publishedAt: "2026-12-04T00:00:00Z", setAsLatest: false }));
  assert.deepEqual(third.minigame.releases.map((release) => release.versionHash), [secondHash, thirdHash, firstHash]);
  const other = ok(await register("fedcba9876", {}, "star-jump"));
  assert.deepEqual(gameRecord(other.minigame), {
    name: "star-jump", description: "", defaultJudgeMode: "result", defaultMinScore: null, defaultMinDurationMs: 0,
    defaultBgmPolicy: "pause_host", defaultOrientation: "any", defaultAllowReplay: true,
    defaultActionLabel: "", defaultGameConfig: {},
  });
  assert.ok(Number.isFinite(Date.parse(other.release.publishedAt)));

  for (const invalid of [
    {}, { slug: "changed-slug" }, { status: "draft" }, { latestVersionHash: other.release.versionHash },
    { latestVersionHash: `${firstHash}\n` }, { latestVersionHash: null }, { defaultGameConfig: null },
  ]) error(await patchGame(gameId, invalid), 400, "INVALID_INPUT");
  const patchInput = {
    requestId: randomUUID(), name: "星门挑战", description: "", status: "archived",
    latestVersionHash: firstHash, defaultJudgeMode: "answer", defaultMinScore: 250,
    defaultGameConfig: { laps: 2 }, defaultActionLabel: "   进入星门   ",
  };
  const edited = ok(await call(`${library}/${gameId}`, "PATCH", patchInput));
  assert.deepEqual(ok(await call(`${library}/${gameId}`, "PATCH", patchInput)), edited);
  error(await call(`${library}/${gameId}`, "PATCH", { ...patchInput, name: "冲突名称" }), 409, "IDEMPOTENCY_CONFLICT");
  assert.deepEqual(gameRecord(edited), {
    ...defaults, name: patchInput.name, description: "", defaultJudgeMode: "answer", defaultMinScore: null,
    defaultGameConfig: { laps: 2 }, defaultActionLabel: "进入星门",
  });
  assert.equal(edited.status, "archived");
  assert.equal(edited.latestVersionHash, firstHash);
  error(await patchGame(gameId, { defaultJudgeMode: "score" }), 400, "INVALID_INPUT");
  const active = ok(await patchGame(gameId, { status: "active", defaultJudgeMode: "score", defaultMinScore: -0.5 }));
  assert.equal(active.status, "active");
  assert.equal(active.defaultMinScore, -0.5);
  assert.deepEqual(active.defaultGameConfig, edited.defaultGameConfig);

  error(await patchRelease(first.release.id, { status: "deprecated", setAsLatest: true }), 400, "INVALID_INPUT");
  error(await patchRelease(first.release.id, { protocolVersion: 9 }), 400, "INVALID_INPUT");
  const deprecated = ok(await patchRelease(first.release.id, { status: "deprecated" }));
  assert.equal(deprecated.release.status, "deprecated");
  assert.equal(deprecated.release.isLatest, false);
  assert.equal(deprecated.minigame.latestVersionHash, secondHash);
  assert.equal(deprecated.minigame.releases[0].isLatest, true);
  error(await patchGame(gameId, { latestVersionHash: firstHash }), 400, "INVALID_INPUT");
  error(await patchRelease(first.release.id, { setAsLatest: true }), 400, "INVALID_INPUT");
  const stillDeprecated = ok(await register(firstHash, { releaseNotes: "等待恢复" }));
  assert.equal(stillDeprecated.existed, true);
  assert.equal(stillDeprecated.release.status, "deprecated");
  assert.equal(stillDeprecated.minigame.latestVersionHash, secondHash);
  assert.deepEqual(ok(await call(releases, "POST", input)), first);
  const restore = { requestId: randomUUID(), status: "active", setAsLatest: true, releaseNotes: "已恢复" };
  const restored = ok(await call(`${releases}/${first.release.id}`, "PATCH", restore));
  assert.deepEqual(ok(await call(`${releases}/${first.release.id}`, "PATCH", restore)), restored);
  error(await call(`${releases}/${first.release.id}`, "PATCH", { ...restore, releaseNotes: "冲突说明" }), 409, "IDEMPOTENCY_CONFLICT");
  assert.equal(restored.release.isLatest, true);
  assert.equal(restored.release.releaseNotes, "已恢复");
  assert.equal(restored.minigame.latestVersionHash, firstHash);

  const createQuestion = async (hash, title) => ok(await command("/admin/questions", {
    kind: "minigame", title, content: [], minigame: { entryUrl: entryUrl(hash), judgeMode: "result" },
  }));
  const question = await createQuestion(firstHash, "已发布竞速题");
  ok(await command(`/admin/questions/${question.id}/publish`));
  const draft = ok(await command(`/admin/questions/${question.id}`, { clone: true }));
  const archived = await createQuestion(secondHash, "已归档竞速题");
  ok(await command(`/admin/questions/${archived.id}/archive`, { reason: "测试历史引用" }));
  await createQuestion("0000000000", "手填入口的草稿");
  const items = await list();
  assert.deepEqual(items, [...items].sort((a, b) => b.updated.localeCompare(a.updated) || b.id.localeCompare(a.id)));
  const current = items.find(({ id }) => id === gameId);
  assert.deepEqual([current.referenceCount, current.onlineReferenceCount], [4, 1]);
  const byHash = new Map(current.releases.map((release) => [release.versionHash, release]));
  assert.deepEqual(byHash.get(firstHash).references, [
    { questionId: question.id, title: "已发布竞速题", status: "published", revision: 1 },
    { questionId: draft.id, title: "已发布竞速题", status: "draft", revision: 2 },
  ].sort((a, b) => a.questionId.localeCompare(b.questionId)));
  assert.deepEqual([byHash.get(firstHash).referenceCount, byHash.get(firstHash).onlineReferenceCount], [2, 1]);
  assert.deepEqual(byHash.get(secondHash).references, [
    { questionId: archived.id, title: "已归档竞速题", status: "archived", revision: 1 },
  ]);
  assert.equal(byHash.get(secondHash).onlineReferenceCount, 0);
  assert.equal(byHash.get(thirdHash).referenceCount, 0);
  const inUse = await deleteRelease(first.release.id);
  error(inUse, 409, "RELEASE_IN_USE");
  assert.equal(inUse.data.error.message, "该版本正被 2 道题目引用，无法删除台账记录");
  error(await deleteRelease(second.release.id), 409, "RELEASE_IN_USE");
  assert.deepEqual(await list(), items);

  assert.equal(ok(await patchRelease(third.release.id, { setAsLatest: true })).release.isLatest, true);
  const removed = ok(await deleteRelease(third.release.id));
  assert.equal(removed.id, third.release.id);
  assert.equal(removed.minigame.latestVersionHash, secondHash);
  assert.deepEqual(removed.minigame.releases.map(({ id, isLatest }) => [id, isLatest]), [
    [second.release.id, true], [first.release.id, false],
  ]);
  error(await deleteRelease(third.release.id), 404, "NOT_FOUND");
  const sameHash = ok(await register(firstHash, { setAsLatest: false }, other.minigame.slug));
  assert.equal(sameHash.release.referenceCount, 0);
  assert.equal(ok(await deleteRelease(sameHash.release.id)).minigame.latestVersionHash, other.release.versionHash);
  assert.equal(ok(await patchGame(other.minigame.id, { latestVersionHash: "" })).latestVersionHash, "");
  assert.equal(ok(await register(other.release.versionHash, { setAsLatest: false }, other.minigame.slug)).release.isLatest, true);
  const last = ok(await deleteRelease(other.release.id));
  assert.equal(last.minigame.latestVersionHash, "");
  assert.deepEqual(last.minigame.releases, []);

  const audit = ok(await call("/admin/audit")).items.filter((row) => row.action.includes("minigame"));
  assert.ok(audit.every((row) => row.actor === admin.id));
  const actions = (id) => audit.filter((row) => row.entityId === id).map((row) => row.action).sort();
  assert.deepEqual(actions(first.release.id), [
    "register_minigame_release", "register_minigame_release", "update_minigame_release", "update_minigame_release",
  ]);
  assert.deepEqual(actions(gameId), ["update_minigame", "update_minigame"]);
  assert.deepEqual(actions(third.release.id), ["delete_minigame_release", "register_minigame_release", "update_minigame_release"]);
  assert.deepEqual(audit.filter((row) => row.action === "delete_minigame_release").map((row) => row.entityId).sort(),
    [third.release.id, sameHash.release.id, other.release.id].sort());
});
