import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import { createServer } from "vite";
import {
  buildQuestionSavePayload,
  evaluatePreviewSubmit,
  fetchMinigameManifest,
  gameConfigToFormText,
  JSAPI_UI_REQUEST_EXIT,
  JSAPI_VERSION,
  minigameFormDefaults,
  minigameToFormFields,
  MINIGAME_BOOT_TYPE,
  MINIGAME_CONNECT_TYPE,
  MINIGAME_PROTOCOL_VERSION,
  parseGameConfigText,
  parseMinigameBootMessage,
  parseMinigameEntryUrl,
  parseMinigameGameMessage,
} from "../src/game/minigame-form.ts";

const slug = "star-pulse";
const versionHash = "1a2b3c4d5e";
const directory = `https://games.sitkin.top/minigames/${slug}/${versionHash}/`;
const entryUrl = `${directory}index.html`;
const manifestUrl = `${directory}starward-game.json`;
const manifest = { schemaVersion: 1, slug, versionHash, fileCount: 3, totalBytes: 2048, createdAt: "2026-12-04T00:00:00Z" };

test("小游戏入口仅接受固定域名、规范路径和版本哈希", () => {
  assert.deepEqual(parseMinigameEntryUrl(entryUrl), { entryUrl, slug, versionHash, manifestUrl });
  assert.ok(parseMinigameEntryUrl(entryUrl.replace(slug, "a0")));
  assert.ok(parseMinigameEntryUrl(entryUrl.replace(slug, "a".repeat(48))));
  for (const invalid of [
    "", entryUrl.replace("https:", "http:"), entryUrl.replace("games.sitkin.top", "cdn.example.com"),
    entryUrl.replace("games.sitkin.top", "games.sitkin.top.evil.example"),
    entryUrl.replace("games.sitkin.top", "games.sitkin.top:443"),
    entryUrl.replace(`${versionHash}/`, ""), entryUrl.replace(versionHash, "A1b2c3d4e5"),
    entryUrl.replace(slug, "a"), entryUrl.replace(slug, "a".repeat(49)), entryUrl.replace(slug, "-no"),
    entryUrl.replace(slug, `${slug}/../${slug}`), entryUrl.replace(slug, "%2e%2e"),
    entryUrl.replace("index.html", "game.html"), `${entryUrl}?check=1`, `${entryUrl}#game`, `${entryUrl}\n`,
  ]) assert.equal(parseMinigameEntryUrl(invalid), null, invalid);
});

test("游戏参数接受 JSON 对象并按 UTF-8 字节限制大小", () => {
  assert.deepEqual(parseGameConfigText('{"主题":["星轨",2]}'), { ok: true, value: { 主题: ["星轨", 2] } });
  assert.deepEqual(parseGameConfigText("{}"), { ok: true, value: {} });
  for (const value of ["[]", "null", "42", '"字符串"', "{无效}", '{"number":1e999}']) {
    assert.equal(parseGameConfigText(value).ok, false, value);
  }
  const exactly = JSON.stringify({ a: "星".repeat(10920) });
  assert.equal(Buffer.byteLength(exactly), 32768);
  assert.equal(parseGameConfigText(exactly).ok, true);
  assert.match(parseGameConfigText(`${exactly} `).message, /32768 字节/);
  assert.match(parseGameConfigText(JSON.stringify({ a: "星".repeat(10921) })).message, /32768 字节/);
  assert.equal(gameConfigToFormText(JSON.parse(exactly)), exactly);
});

test("题型保存按判题模式裁剪字段，服务端值按秒和格式化 JSON 回显", () => {
  const defaults = {
    judgeMode: "result", minScore: 300, minDurationSec: 0, bgmPolicy: "pause_host",
    orientation: "any", allowReplay: true, actionLabel: "", gameConfigText: "{}",
  };
  assert.deepEqual(minigameFormDefaults(), defaults);
  assert.deepEqual(minigameToFormFields(null), defaults);
  const base = {
    kind: "minigame", title: "星轨", placeholder: "旧填空提示", groupName: "游戏",
    content: [{ text: "星轨挑战" }], options: [{ key: "A" }],
    acceptedAnswers: ["  星轨  ", "", "  ", "光点"], fuzzyMatch: true,
    reason: "更新挑战", requestId: "不从表单提交",
  };
  for (const judgeMode of ["result", "score", "answer"]) {
    const actual = buildQuestionSavePayload({
      ...base,
      minigame: {
        ...defaults, entryUrl, judgeMode, minScore: 321.5,
        minDurationSec: 1.2348, bgmPolicy: "keep_host", orientation: "portrait",
        allowReplay: false, actionLabel: " 开始 ", gameConfigText: '{"difficulty":2}',
      },
    });
    assert.deepEqual(actual, {
      kind: "minigame", title: "星轨", placeholder: "", groupName: "游戏",
      content: base.content, options: [], reason: "更新挑战",
      acceptedAnswers: judgeMode === "answer" ? ["星轨", "光点"] : [],
      fuzzyMatch: judgeMode === "answer",
      minigame: {
        entryUrl, slug, versionHash, judgeMode, minScore: judgeMode === "score" ? 321.5 : null,
        minDurationMs: 1235, bgmPolicy: "keep_host", orientation: "portrait",
        allowReplay: false, actionLabel: "开始", gameConfig: { difficulty: 2 },
      },
    });
    assert.deepEqual(minigameToFormFields({ ...actual.minigame, minDurationMs: 1500 }), {
      entryUrl, judgeMode, minScore: actual.minigame.minScore, minDurationSec: 1.5,
      bgmPolicy: "keep_host", orientation: "portrait", allowReplay: false,
      actionLabel: "开始", gameConfigText: '{\n  "difficulty": 2\n}',
    });
  }
  const choice = buildQuestionSavePayload({ ...base, kind: "choice", minigame: defaults });
  assert.equal("minigame" in choice, false);
  assert.deepEqual(choice.options, base.options);
  assert.equal(choice.fuzzyMatch, false);
  assert.equal(buildQuestionSavePayload({ ...base, kind: "text" }).fuzzyMatch, true);
  assert.throws(() => buildQuestionSavePayload({ ...base, minigame: { entryUrl, gameConfigText: "[]" } }), /JSON 对象/);
});

test("发布清单请求忽略凭据并核对版本、统计字段和错误提示", async (t) => {
  const signal = new AbortController().signal;
  const response = t.mock.method(globalThis, "fetch", async () => Response.json(manifest));
  await assert.rejects(fetchMinigameManifest("https://games.sitkin.top"), /发布地址/);
  assert.equal(response.mock.callCount(), 0);
  assert.deepEqual(await fetchMinigameManifest(entryUrl, signal), manifest);
  assert.deepEqual(response.mock.calls[0].arguments, [manifestUrl, {
    method: "GET", cache: "no-store", credentials: "omit", redirect: "error", signal,
  }]);
  for (const [field, value, message] of [
    ["slug", "another-game", /游戏标识.*不一致/], ["versionHash", "0000000000", /版本哈希.*不一致/],
    ["schemaVersion", 2, /schemaVersion/], ["fileCount", -1, /非负整数/], ["totalBytes", 0.5, /非负整数/],
    ["createdAt", 1, /发布时间.*字符串/],
  ]) {
    response.mock.mockImplementationOnce(async () => Response.json({ ...manifest, [field]: value }));
    await assert.rejects(fetchMinigameManifest(entryUrl), message);
  }
  for (const [status, message] of [[403, /403.*访问权限/], [404, /404.*已发布/], [500, /HTTP 500/]]) {
    response.mock.mockImplementationOnce(async () => new Response(null, { status }));
    await assert.rejects(fetchMinigameManifest(entryUrl), message);
  }
  response.mock.mockImplementationOnce(async () => new Response("<html>"));
  await assert.rejects(fetchMinigameManifest(entryUrl), /有效的 JSON/);
  response.mock.mockImplementationOnce(async () => { throw new TypeError("Failed to fetch"); });
  await assert.rejects(fetchMinigameManifest(entryUrl), /网络.*跨域/);
});

test("协议 v1 只接受结构正确的启动和游戏消息", () => {
  const boot = { type: "starward:boot", protocolVersion: 1 };
  assert.equal(MINIGAME_PROTOCOL_VERSION, 1);
  assert.equal(MINIGAME_BOOT_TYPE, boot.type);
  assert.equal(MINIGAME_CONNECT_TYPE, "starward:connect");
  assert.deepEqual(parseMinigameBootMessage(boot), boot);
  assert.equal(parseMinigameBootMessage({ ...boot, protocolVersion: 2 }), null);
  const ready = { type: "game:ready", payload: { capabilities: { inGameCooldown: true, inGameRetry: false } } };
  const submit = { type: "game:submit", requestId: "submit-1", payload: { outcome: "passed", durationMs: 12, stats: { stars: 2 } } };
  const exit = { type: "game:exit", payload: { reason: "user_cancel", message: "退出" } };
  const event = { type: "game:event", payload: { name: "round_started", payload: { round: 1 } } };
  assert.deepEqual(parseMinigameGameMessage(ready)?.payload.capabilities, { ...ready.payload.capabilities, customExit: false });
  const customExit = { ...ready, payload: { capabilities: { ...ready.payload.capabilities, customExit: true } } };
  const jsapi = { type: "game:jsapi", requestId: "exit-1", payload: { method: JSAPI_UI_REQUEST_EXIT } };
  assert.equal(JSAPI_VERSION, 1);
  assert.equal(JSAPI_UI_REQUEST_EXIT, "ui.requestExit");
  for (const message of [customExit, submit, exit, event, jsapi, { ...jsapi, payload: { ...jsapi.payload, params: {} } }]) {
    assert.deepEqual(parseMinigameGameMessage(message), message);
  }
  for (const bad of [
    null, [], { ...ready, payload: { capabilities: { inGameCooldown: true } } },
    { ...submit, requestId: " " }, { ...submit, payload: { outcome: "win" } },
    { ...submit, payload: { ...submit.payload, score: Infinity } },
    { ...submit, payload: { ...submit.payload, durationMs: -1 } },
    { ...submit, payload: { ...submit.payload, stats: { stars: false } } },
    { ...exit, payload: { reason: "unknown" } }, { ...event, payload: { name: "", payload: [] } },
    { ...ready, payload: { capabilities: { ...ready.payload.capabilities, customExit: "true" } } },
    { ...jsapi, requestId: "  " }, { ...jsapi, requestId: "r".repeat(101) }, { ...jsapi, requestId: 1 },
    ...["ui", "UI.requestExit", "ui.requestExit\n", "ui..requestExit", `ui.${"r".repeat(78)}`].map((method) => ({ ...jsapi, payload: { method } })),
    ...[[], null, 0, new Date()].map((params) => ({ ...jsapi, payload: { ...jsapi.payload, params } })),
  ]) assert.equal(parseMinigameGameMessage(bad), null);
});

test("沙箱模拟游戏结果、分数、机关答案与最短游玩时长", () => {
  const nowMs = Date.parse("2026-12-04T00:00:00Z");
  const passed = { outcome: "passed" };
  const failed = { outcome: "failed" };
  const result = { judgeMode: "result", minScore: null, nowMs };
  assert.equal(evaluatePreviewSubmit(passed, result).result, "correct");
  assert.equal(evaluatePreviewSubmit(failed, result).result, "incorrect");
  assert.equal(evaluatePreviewSubmit(passed, { ...result, completed: true }).result, "already_completed");
  const early = evaluatePreviewSubmit({ ...passed, durationMs: 5000 }, { ...result, minDurationMs: 1000, startedAtMs: nowMs - 500 });
  assert.equal(early.result, "incorrect");
  assert.equal(early.reason, "MIN_DURATION_NOT_MET");
  const score = { ...result, judgeMode: "score", minScore: 300 };
  assert.equal(evaluatePreviewSubmit({ ...passed, score: 300 }, score).result, "correct");
  assert.equal(evaluatePreviewSubmit({ ...passed, score: 299.99 }, score).result, "incorrect");
  assert.equal(evaluatePreviewSubmit(passed, score).result, "incorrect");
  assert.equal(evaluatePreviewSubmit({ ...failed, score: 999 }, score).result, "incorrect");
  const answer = { ...result, judgeMode: "answer", acceptedAnswers: ["星轨Ａ", "另一种答案"] };
  assert.equal(evaluatePreviewSubmit({ ...passed, answer: "星 轨 - a。" }, answer).result, "correct");
  assert.equal(evaluatePreviewSubmit({ ...passed, answer: "星轨B" }, answer).result, "incorrect");
  assert.equal(evaluatePreviewSubmit({ ...failed, answer: "星轨Ａ" }, answer).result, "incorrect");
  assert.equal(evaluatePreviewSubmit(passed, answer).reason, "INVALID_INPUT");
  const fuzzy = { ...answer, acceptedAnswers: ["星轨", "A"], fuzzyMatch: true };
  assert.equal(evaluatePreviewSubmit({ ...passed, answer: "Ａ点亮星轨！" }, fuzzy).result, "correct");
  assert.equal(evaluatePreviewSubmit({ ...passed, answer: "点亮星轨！" }, fuzzy).result, "incorrect");
  assert.equal(evaluatePreviewSubmit({ ...passed, answer: "点亮星轨！" }, { ...fuzzy, acceptedAnswers: [] }).result, "incorrect");
});

test("沙箱模拟无惩罚、宿主和游戏内冷却、两次失败锁定", () => {
  const nowMs = Date.parse("2026-12-04T00:00:00Z");
  const failed = { outcome: "failed" };
  const passed = { outcome: "passed" };
  const options = { judgeMode: "result", minScore: null, nowMs, penalty: "none" };
  assert.deepEqual(evaluatePreviewSubmit(failed, options), {
    result: "incorrect", wrongCount: 1, locked: false, cooldownUntil: null,
    serverTime: new Date(nowMs).toISOString(), hostWillClose: false,
  });
  const cooldown = { ...options, penalty: "cooldown" };
  const hostCooldown = evaluatePreviewSubmit(failed, cooldown);
  assert.equal(hostCooldown.cooldownUntil, new Date(nowMs + 10_000).toISOString());
  assert.equal(hostCooldown.hostWillClose, true);
  const gameCooldown = evaluatePreviewSubmit(failed, { ...cooldown, capabilities: { inGameCooldown: true } });
  assert.deepEqual(gameCooldown, { ...hostCooldown, hostWillClose: false });
  assert.equal(evaluatePreviewSubmit(passed, { ...cooldown, state: gameCooldown }).reason, "COOLING_DOWN");
  const afterCooldown = evaluatePreviewSubmit(passed, { ...cooldown, nowMs: nowMs + 10_000, state: gameCooldown });
  assert.equal(afterCooldown.cooldownUntil, null);
  assert.equal(afterCooldown.result, "correct");
  const lock = { ...options, penalty: "lock" };
  const first = evaluatePreviewSubmit(failed, lock);
  assert.equal(first.locked, false);
  const second = evaluatePreviewSubmit(failed, { ...lock, state: first });
  assert.equal(second.locked, true);
  assert.equal(second.wrongCount, 2);
  assert.equal(second.hostWillClose, false);
  assert.equal(evaluatePreviewSubmit(passed, { ...lock, state: second }).reason, "LOCKED");
});

let vite;
before(async () => {
  vite = await createServer({
    configFile: false, envFile: false, optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  });
});
after(async () => { await vite?.close(); });

test("题目和场次预览仅透出玩家侧小游戏字段", async () => {
  const { previewDraft } = await vite.ssrLoadModule("/src/game/preview/draft.ts");
  const { sessionPreviewDraft } = await vite.ssrLoadModule("/src/game/preview/session-draft.ts");
  const publicConfig = {
    entryUrl, slug, versionHash, judgeMode: "answer", minScore: null,
    orientation: "landscape", bgmPolicy: "keep_host", allowReplay: false,
    actionLabel: "挑战", gameConfig: { level: 7 },
  };
  const question = {
    id: "q1", title: "星轨", kind: "minigame", content: [], options: [{ key: "隐藏选项" }],
    placeholder: "隐藏提示", acceptedAnswers: ["标准答案"], fuzzyMatch: true, status: "published",
    minigame: {
      ...publicConfig, minDurationMs: 1200, acceptedAnswers: ["内层答案"],
      gameConfig: { level: 7, minDurationMs: 1200, acceptedAnswers: ["误填答案"] },
    },
  };
  const draft = previewDraft("question", {
    ...question,
    minigame: { ...question.minigame, gameConfigText: '{"level":7,"acceptedAnswers":["误填答案"]}' },
  });
  assert.deepEqual(draft.value, { id: "editor-question", title: "星轨", kind: "minigame", content: [], options: [], placeholder: "", minigame: publicConfig });
  const invalid = previewDraft("question", { ...question, minigame: { ...question.minigame, gameConfigText: "[]" } });
  assert.deepEqual(invalid.value.minigame.gameConfig, {});

  const session = sessionPreviewDraft({ levels: [
    { id: "l1", question: "q1", penaltyPolicy: [{ type: "cooldown", seconds: 10 }] },
    { id: "l2", question: "q1", penaltyPolicy: [] },
  ] }, { questions: [question], ranks: [], narratives: [] });
  const [withPenalty, withoutPenalty] = session.assignment.levels;
  assert.deepEqual(withPenalty.question, { ...draft.value, id: "q1" });
  assert.equal(withPenalty.hasPenalty, true);
  assert.equal(withoutPenalty.hasPenalty, undefined);
  for (const output of [draft, invalid, session]) {
    assert.doesNotMatch(JSON.stringify(output), /minDurationMs|acceptedAnswers|标准答案|内层答案|误填答案|fuzzyMatch|penaltyPolicy/);
  }
});

test("小游戏字段的控件保持唯一直接子节点，iframe 保存隔离属性", async () => {
  for (const [fileName, fieldCount] of [
    ["MinigameConfigFields.tsx", 1], ["MinigameSettingsFields.tsx", 8],
    ["MinigameReleaseDrawer.tsx", 5], ["MinigameLibraryDetailDrawer.tsx", 5], ["MinigameLibrarySelector.tsx", 2],
  ]) {
    const source = await readFile(new URL(`../src/game/components/${fileName}`, import.meta.url), "utf8");
    const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    let fields = 0;
    function visit(node) {
      if (ts.isJsxElement(node) && node.openingElement.tagName.getText(file) === "Field") {
        const children = node.children.filter((child) => !ts.isJsxText(child) || child.getText(file).trim());
        assert.equal(children.length, 1, node.openingElement.getText(file));
        assert.ok(ts.isJsxSelfClosingElement(children[0]));
        fields++;
      }
      ts.forEachChild(node, visit);
    }
    visit(file);
    assert.equal(fields, fieldCount, fileName);
  }
  const sandbox = await readFile(new URL("../src/game/components/MinigameSandboxModal.tsx", import.meta.url), "utf8");
  assert.match(sandbox, /sandbox="allow-scripts allow-same-origin allow-pointer-lock"/);
  assert.match(sandbox, /referrerPolicy="strict-origin-when-cross-origin"/);
  assert.match(sandbox, /event\.origin !== origin \|\| event\.source !== iframe\?\.contentWindow/);
});
