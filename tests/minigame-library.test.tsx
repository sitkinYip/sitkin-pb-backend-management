import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { CodeSandboxOutlined } from "@ant-design/icons";
import { App, ConfigProvider } from "antd";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { navigationResources } from "../src/components/navigation";
import { ContentPage } from "../src/game/ContentPages";
import type { AdminCatalog, AdminMinigameEntry, AdminMinigameRelease, AdminQuestion } from "../src/game/contracts";
import { MinigameLibraryPage } from "../src/game/MinigameLibraryPage";

const libraryUrl = `${window.location.origin}/api/questions/v1/admin/minigames`;
const oldHash = "1111111111";
const newHash = "2222222222";
const extraHash = "3333333333";
const entryUrl = (hash: string, slug = "star-pulse") => `https://games.sitkin.top/minigames/${slug}/${hash}/index.html`;
const release = (hash: string, values: Partial<AdminMinigameRelease> = {}): AdminMinigameRelease => {
  const { slug = "star-pulse", minigame = slug, ...rest } = values;
  const url = entryUrl(hash, slug);
  return {
    id: `release-${slug}-${hash}`, minigame, slug, versionHash: hash, entryUrl: url,
    manifestUrl: url.replace("index.html", "starward-game.json"), protocolVersion: 1, fileCount: 3, totalBytes: 2048,
    publishedAt: "2026-12-05T01:00:00Z", created: "2026-12-05T01:00:00Z", updated: "2026-12-05T01:00:00Z",
    releaseNotes: "", status: "active", createdBy: "operator", isLatest: false, references: [],
    referenceCount: 0, onlineReferenceCount: 0, ...rest,
  };
};
const game = (values: Partial<AdminMinigameEntry> = {}): AdminMinigameEntry => ({
  id: "star-pulse", slug: "star-pulse", name: "星脉挑战", description: "躲避障碍并收集星光", status: "active",
  latestVersionHash: newHash, createdBy: "operator", created: "2026-12-05T01:00:00Z", updated: "2026-12-06T01:00:00Z",
  defaultJudgeMode: "score", defaultMinScore: 125, defaultMinDurationMs: 1500, defaultBgmPolicy: "keep_host",
  defaultOrientation: "landscape", defaultAllowReplay: false, defaultActionLabel: "进入星脉", defaultGameConfig: { stars: 3 },
  referenceCount: 3, onlineReferenceCount: 1,
  releases: [
    release(oldHash, {
      releaseNotes: "初次发布", referenceCount: 3, onlineReferenceCount: 1,
      references: [
        { questionId: "q-public", title: "现场星脉", revision: 2, status: "published" },
        { questionId: "q-old", title: "原有星脉题", revision: 3, status: "draft" },
        { questionId: "q-archive", title: "往期星脉", revision: 1, status: "archived" },
      ],
    }),
    release(newHash, { isLatest: true, releaseNotes: "星光加倍", publishedAt: "2026-12-06T01:00:00Z" }),
  ],
  ...values,
});
const oldQuestion: AdminQuestion = {
  id: "q-old", title: "原有星脉题", kind: "minigame", content: [], options: [], placeholder: "",
  seriesKey: "series-old", revision: 3, status: "draft", groupName: "游戏", commonClueCount: 0,
  acceptedAnswers: [], fuzzyMatch: false,
  minigame: {
    entryUrl: entryUrl(oldHash), slug: "star-pulse", versionHash: oldHash, judgeMode: "result", minScore: null,
    minDurationMs: 777, bgmPolicy: "pause_host", orientation: "portrait", allowReplay: true,
    actionLabel: "自定义挑战", gameConfig: { preserved: true },
  },
};
const catalogUrl = `${window.location.origin}/api/questions/v1/admin/catalog`;
const archiveHash = "456789abcd";
const calls: { url: string; method: string; values: Record<string, unknown> }[] = [];
let games: AdminMinigameEntry[];
let catalog: AdminCatalog;
let readLibrary: () => Response;
let write: (call: typeof calls[number]) => Response | Promise<Response>;
let root: Root;

beforeEach((t) => {
  calls.length = 0;
  games = [game(), game({
    id: "moon-jump", slug: "moon-jump", name: "月面跳跃", status: "archived", defaultActionLabel: "月面出发",
    latestVersionHash: "", referenceCount: 0, onlineReferenceCount: 0,
    releases: [release(archiveHash, { slug: "moon-jump" })],
  })];
  catalog = {
    capabilities: { minigameLibrary: true, minigameQuestions: true, playerTitles: false, extraConfig: false },
    players: [], questions: [oldQuestion], sessions: [], ranks: [], narratives: [], rewards: [],
  };
  readLibrary = () => Response.json({ items: games });
  write = (call) => { throw new Error(`unexpected request ${call.method} ${call.url}`); };
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const method = init.method ?? "GET";
    const call = { url, method, values: init.body ? JSON.parse(String(init.body)) : {} };
    calls.push(call);
    if (method === "GET" && url === catalogUrl) return Response.json(catalog);
    if (method === "GET" && url === libraryUrl) return readLibrary();
    if (method === "GET" && url === entryUrl(extraHash, "comet-dash").replace("index.html", "starward-game.json")) {
      assert.equal(init.credentials, "omit");
      return Response.json({ schemaVersion: 1, slug: "comet-dash", versionHash: extraHash, fileCount: 8, totalBytes: 8192, createdAt: "2026-12-06T14:15:00Z" });
    }
    return write(call);
  });
});

async function mount(page: ReactNode = <MinigameLibraryPage />) {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(
    <MemoryRouter><ConfigProvider theme={{ token: { motion: false } }}><App>{page}</App></ConfigProvider></MemoryRouter>,
  ));
}

afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.replaceChildren();
});

function required<T>(node: T | null | undefined, description: string): T {
  assert.ok(node, `找不到 ${description}`);
  return node;
}
const row = (id: string) => document.querySelector<HTMLElement>(`[data-row-key="${id}"]`);
const drawer = () => required(document.querySelector<HTMLElement>(".admin-editor"), "编辑抽屉");
const field = (id: string) => required(document.getElementById(id) as HTMLInputElement, id);
const button = (name: string, scope: ParentNode = document) => required(
  [...scope.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent.replace(/\s/g, "") === name.replace(/\s/g, "")), name,
);
const click = async (item: HTMLElement) => act(async () => { item.focus(); item.click(); });
async function fill(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value")?.set?.call(input, value);
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
}
async function select(input: HTMLInputElement, label: string | RegExp) {
  const selector = required(input.closest(".ant-select")?.querySelector(".ant-select-selector"), "下拉框");
  await act(async () => selector.dispatchEvent(new window.MouseEvent("mousedown", { bubbles: true })));
  const options = [...document.querySelectorAll<HTMLElement>(".ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option")];
  await click(required(options.find((option) => typeof label === "string" ? option.textContent === label : label.test(option.textContent)), String(label)));
}
function tab(name: string) {
  return required([...drawer().querySelectorAll<HTMLElement>('[role="tab"]')].find((item) => item.textContent === name), name);
}
const record = (hash: string) => required([...drawer().querySelectorAll<HTMLElement>(".admin-minigame-library-release")]
  .find((item) => item.querySelector("h3")?.textContent === hash), hash);
async function until(check: () => unknown, label: string) {
  const end = Date.now() + 1200;
  while (!check() && Date.now() < end) await act(async () => delay(15));
  assert.ok(check(), label);
}

test("导航图标随小游戏库插入，列表可按名称、标识、任意版本和状态筛选", async () => {
  const index = navigationResources.findIndex((item) => item.name === "questions");
  assert.equal(navigationResources[index + 1].name, "minigames");
  assert.equal(navigationResources[index + 1].meta.icon.type, CodeSandboxOutlined);
  assert.ok(navigationResources.every((item) => item.meta.icon));
  await mount();
  assert.equal(document.querySelector("h1")?.textContent, "小游戏库");
  assert.match(row("star-pulse")?.textContent ?? "", /星脉挑战.*2222222222.*横屏优先.*共 3 题.*线上 1 题.*启用中/);
  assert.match(row("moon-jump")?.textContent ?? "", /月面跳跃.*已归档/);
  const search = required(document.querySelector<HTMLInputElement>('[aria-label="搜索小游戏"]'), "搜索小游戏");
  for (const value of ["星脉", "STAR-PULSE", oldHash, entryUrl(oldHash)]) {
    await fill(search, value);
    assert.ok(row("star-pulse"), value);
    assert.equal(row("moon-jump"), null, value);
  }
  await fill(search, "");
  await select(required(document.querySelector('[aria-label="小游戏状态"]'), "小游戏状态"), "已归档");
  assert.equal(row("star-pulse"), null);
  assert.ok(row("moon-jump"));
  await fill(search, "星脉");
  assert.match(document.body.textContent, /没有符合筛选条件的小游戏/);
  await click(button("重置筛选"));
  assert.ok(row("star-pulse") && row("moon-jump"));
});

test("能力关闭时保留页头且跳过列表请求", async () => {
  catalog.capabilities!.minigameLibrary = false;
  await mount();
  assert.equal(document.querySelector("h1")?.textContent, "小游戏库");
  assert.match(document.querySelector('[role="alert"]')?.textContent ?? "", /尚未迁移小游戏库集合.*手动填写/);
  assert.equal(button("登记新版本").disabled, true);
  assert.deepEqual(calls.map(({ url }) => url), [catalogUrl]);
});

test("列表 409 降级并可在后端迁移后刷新", async () => {
  readLibrary = () => Response.json({ error: { code: "BACKEND_NOT_READY", message: "小游戏库尚未完成迁移" } }, { status: 409 });
  await mount();
  assert.match(document.querySelector('[role="alert"]')?.textContent ?? "", /尚未迁移小游戏库集合/);
  assert.equal(button("登记新版本").disabled, true);
  readLibrary = () => Response.json({ items: games });
  await click(button("刷新"));
  assert.ok(row("star-pulse"));
  assert.equal(button("登记新版本").disabled, false);
});

test("登记前读取发布清单、自动建档，失败后用相同请求 ID 重试", async () => {
  games = [];
  const attempts: Record<string, unknown>[] = [];
  const newRelease = release(extraHash, { slug: "comet-dash", fileCount: 8, totalBytes: 8192, isLatest: true });
  write = ({ url, method, values }) => {
    assert.equal(url, `${libraryUrl}/releases`);
    assert.equal(method, "POST");
    attempts.push(values);
    if (attempts.length === 1) return Response.json({ error: { message: "测试服务暂不可用" } }, { status: 503 });
    const created = game({
      id: newRelease.minigame, slug: newRelease.slug, name: "彗星疾驰", description: "彗尾赛道",
      latestVersionHash: extraHash, releases: [newRelease], referenceCount: 0, onlineReferenceCount: 0,
    });
    games = [created];
    return Response.json({ minigame: created, release: newRelease, existed: attempts.length > 2 });
  };
  await mount();
  assert.match(document.body.textContent, /尚无已登记游戏.*publish --register.*sync-catalog/);
  const trigger = button("登记新版本");
  await click(trigger);
  await fill(field("minigame-register_entryUrl"), newRelease.entryUrl);
  await click(button("读取发布清单", drawer()));
  assert.match(drawer().textContent, /已读取发布清单.*comet-dash.*3333333333.*8,192 字节/);
  await fill(field("minigame-register_name"), "彗星疾驰");
  await fill(field("minigame-register_description"), "彗尾赛道");
  await fill(field("minigame-register_releaseNotes"), "首发版");
  await click(button("取消", drawer()));
  assert.match(document.querySelector(".ant-modal-confirm")?.textContent ?? "", /放弃未保存的版本登记/);
  await click(button("继续编辑"));
  await click(button("登记版本", drawer()));
  assert.match(drawer().querySelector('[role="alert"]')?.textContent ?? "", /测试服务暂不可用/);
  const { requestId, ...body } = attempts[0];
  assert.equal(typeof requestId, "string");
  assert.deepEqual(body, {
    entryUrl: newRelease.entryUrl, name: "彗星疾驰", description: "彗尾赛道", releaseNotes: "首发版",
    fileCount: 8, totalBytes: 8192, publishedAt: "2026-12-06T14:15:00Z", setAsLatest: true,
  });
  await click(button("登记版本", drawer()));
  assert.equal(attempts[1].requestId, requestId);
  await until(() => document.activeElement === trigger, "登记完成后恢复列表按钮焦点");
  assert.match(document.body.textContent, /新版本已登记入库/);
  await click(button("登记新版本", required(row("comet-dash"), "彗星疾驰行")));
  assert.equal(field("minigame-register_entryUrl").value, "https://games.sitkin.top/minigames/comet-dash/");
  await fill(field("minigame-register_entryUrl"), newRelease.entryUrl);
  assert.match(drawer().textContent, /将归入已有小游戏：《彗星疾驰》/);
  assert.equal(document.getElementById("minigame-register_name"), null);
  await click(button("登记版本", drawer()));
  assert.match(document.body.textContent, /该版本已存在，已同步更新版本信息/);
});

test("台账倒序显示引用，支持复制、推荐、废弃、恢复、编辑说明和删除无引用版本", async (t) => {
  const copies: string[] = [];
  t.mock.method(navigator.clipboard, "writeText", async (url: string) => { copies.push(url); });
  const actions: typeof calls = [];
  write = (call) => {
    actions.push(call);
    const original = games[0];
    const id = call.url.split("/").at(-1);
    const prior = required(original.releases.find((version) => version.id === id), "版本台账记录");
    const updated = { ...prior, ...(call.values as Partial<AdminMinigameRelease>) };
    const releases = call.method === "DELETE" ? original.releases.filter((version) => version.id !== id)
      : original.releases.map((version) => version.id === id ? updated : version);
    const latestVersionHash = call.values.setAsLatest ? prior.versionHash
      : original.latestVersionHash === prior.versionHash && (updated.status !== "active" || call.method === "DELETE")
        ? releases.find((version) => version.status === "active")?.versionHash ?? "" : original.latestVersionHash;
    const minigame = { ...original, releases, latestVersionHash };
    games = [minigame, games[1]];
    return Response.json({ minigame, release: updated, id });
  };
  await mount();
  await click(button("版本与配置", required(row("star-pulse"), "星脉挑战行")));
  assert.equal(drawer().querySelector(".admin-minigame-library-release h3")?.textContent, newHash);
  assert.match(record(oldHash).textContent, /现场星脉 · 修订 2已发布.*原有星脉题 · 修订 3草稿.*往期星脉 · 修订 1已归档/);
  assert.match(record(newHash).textContent, /暂未被题目引用/);
  assert.ok(button("删除台账", record(oldHash)).disabled);
  assert.match(record(oldHash).textContent, /3 道题目引用此版本，无法删除台账/);
  await click(button("复制入口链接", record(oldHash)));
  assert.deepEqual(copies, [entryUrl(oldHash)]);
  assert.match(record(oldHash).textContent, /入口链接已复制/);
  await click(button("设为推荐", record(oldHash)));
  assert.match(record(oldHash).querySelector("header")?.textContent ?? "", /推荐/);
  assert.ok(button("设为推荐", record(oldHash)).disabled);
  await click(button("废弃", record(oldHash)));
  assert.match(record(oldHash).querySelector("header")?.textContent ?? "", /已废弃/);
  assert.ok(button("设为推荐", record(oldHash)).disabled);
  await click(button("恢复启用", record(oldHash)));
  await click(button("编辑说明", record(oldHash)));
  await fill(field("minigame-release-notes"), "修正星光路径");
  await click(button("保存说明"));
  assert.match(record(oldHash).textContent, /修正星光路径/);
  await click(button("删除台账", record(newHash)));
  const confirmation = required(document.querySelector(".ant-modal-confirm"), "删除确认框");
  assert.match(confirmation.textContent, /仅删除后台台账记录，不会删除 OSS 静态文件/);
  await click(button("删除台账", confirmation));
  assert.deepEqual(actions.map(({ method, values }) => [method, values.status ?? values.setAsLatest ?? values.releaseNotes]), [
    ["PATCH", true], ["PATCH", "deprecated"], ["PATCH", "active"], ["PATCH", "修正星光路径"], ["DELETE", undefined],
  ]);
  assert.ok(actions.slice(0, -1).every(({ values }) => typeof values.requestId === "string"));
  assert.equal(drawer().querySelectorAll(".admin-minigame-library-release").length, 1);
});

test("档案保存验证 JSON、定位首错，并换算秒为毫秒", async () => {
  const actions: typeof calls = [];
  write = (call) => {
    actions.push(call);
    const saved = { ...games[0], ...call.values };
    games = [saved, games[1]];
    return Response.json(saved);
  };
  await mount();
  await click(button("版本与配置", required(row("star-pulse"), "星脉挑战行")));
  await click(tab("档案与默认模板"));
  await fill(field("minigame-profile_name"), "星脉大挑战");
  await fill(field("minigame-profile_defaultMinDurationSec"), "1.234");
  await select(field("minigame-profile_status"), "已归档");
  await select(field("minigame-profile_latestVersionHash"), "无推荐版本");
  const json = field("minigame-profile_defaultGameConfigText");
  await fill(json, JSON.stringify({ stars: "星".repeat(10922) }));
  await click(button("保存档案与模板", drawer()));
  await until(() => drawer().textContent.includes("32768 字节"), "JSON 大小校验");
  assert.equal(tab("档案与默认模板").getAttribute("aria-selected"), "true");
  assert.equal(actions.length, 0);
  await fill(json, '{"stars":7}');
  await click(button("格式化 JSON", drawer()));
  assert.equal(json.value, '{\n  "stars": 7\n}');
  await click(button("保存档案与模板", drawer()));
  const [{ method, url, values: { requestId, ...patch } }] = actions;
  assert.equal(method, "PATCH");
  assert.equal(url, `${libraryUrl}/star-pulse`);
  assert.equal(typeof requestId, "string");
  assert.deepEqual(patch, { name: "星脉大挑战", defaultMinDurationMs: 1234, status: "archived", latestVersionHash: "", defaultGameConfig: { stars: 7 } });
  assert.match(row("star-pulse")?.textContent ?? "", /星脉大挑战.*已归档/);
});

test("新建小游戏题默认选推荐版并带出模板，换游戏只更新 URL", async () => {
  await mount(<ContentPage section="questions" />);
  assert.equal(calls.some(({ url }) => url === libraryUrl), false);
  await click(button("新建题目"));
  await select(field("question-editor_kind"), "H5 小游戏");
  await select(field("question-library-game"), "星脉挑战 (star-pulse)");
  assert.equal(field("question-editor_minigame_entryUrl").value, entryUrl(newHash));
  assert.equal(field("question-editor_minigame_minScore").value, "125");
  assert.equal(field("question-editor_minigame_minDurationSec").value, "1.5");
  assert.equal(field("question-editor_minigame_actionLabel").value, "进入星脉");
  assert.match(drawer().textContent, /已填入「星脉挑战」的默认配置.*保持场次背景音乐.*横屏优先/);
  assert.deepEqual(JSON.parse(field("question-editor_minigame_gameConfigText").value), { stars: 3 });
  await select(field("question-library-version"), new RegExp(`${oldHash}.*初次发布`));
  assert.equal(field("question-editor_minigame_entryUrl").value, entryUrl(oldHash));
  await select(field("question-library-game"), "月面跳跃 (moon-jump) · 已归档");
  assert.equal(field("question-editor_minigame_entryUrl").value, entryUrl(archiveHash, "moon-jump"));
  assert.equal(field("question-editor_minigame_actionLabel").value, "进入星脉");
  await click(button("套用该游戏默认配置", drawer()));
  assert.equal(field("question-editor_minigame_actionLabel").value, "月面出发");
});

test("已有题目升级版本保留原配置，手动套用才更新模板", async () => {
  await mount(<ContentPage section="questions" />);
  await click(button("编辑", required(row("q-old"), "原有题目")));
  assert.match(drawer().textContent, /该游戏已有推荐新版 2222222222/);
  assert.equal(field("question-editor_minigame_actionLabel").value, "自定义挑战");
  await click(button("切换到推荐版", drawer()));
  assert.equal(field("question-editor_minigame_entryUrl").value, entryUrl(newHash));
  assert.equal(field("question-editor_minigame_minDurationSec").value, "0.777");
  assert.deepEqual(JSON.parse(field("question-editor_minigame_gameConfigText").value), { preserved: true });
  await select(field("question-library-game"), "月面跳跃 (moon-jump) · 已归档");
  assert.equal(field("question-editor_minigame_actionLabel").value, "自定义挑战");
  await click(button("套用该游戏默认配置", drawer()));
  assert.equal(field("question-editor_minigame_actionLabel").value, "月面出发");
});

test("只读题目可核对推荐新版，不提供切换或套用操作", async () => {
  catalog.questions = [{ ...oldQuestion, status: "archived" }];
  await mount(<ContentPage section="questions" />);
  const scope = required(document.querySelector<HTMLInputElement>('[aria-label="题库范围"]'), "题库范围");
  await select(scope, "已移出题库");
  await click(button("查看", required(row("q-old"), "已移出题目")));
  assert.match(drawer().textContent, /该游戏已有推荐新版 2222222222/);
  assert.equal(field("question-library-game").disabled, true);
  assert.equal(field("question-library-version").disabled, true);
  assert.doesNotMatch(drawer().textContent, /切换到推荐版|套用该游戏默认配置/);
});

test("未迁移小游戏库的题库仍可手填 URL 和试玩", async () => {
  catalog.capabilities!.minigameLibrary = false;
  await mount(<ContentPage section="questions" />);
  await click(button("编辑", required(row("q-old"), "原有题目")));
  assert.equal(document.getElementById("question-library-game"), null);
  assert.equal(field("question-editor_minigame_entryUrl").value, entryUrl(oldHash));
  assert.equal(button("沙箱试玩验收", drawer()).disabled, false);
  assert.equal(calls.some(({ url }) => url === libraryUrl), false);
});

type SandboxMessage = { type: string; requestId?: string; payload?: Record<string, unknown>; error?: { code: string } };

async function connectSandbox(closePort: (cleanup: () => void) => void) {
  const frame = required(document.querySelector<HTMLIFrameElement>('iframe[title="H5 小游戏试玩"]'), "沙箱 iframe");
  const received: SandboxMessage[] = [];
  let port: MessagePort;
  Object.defineProperty(frame, "contentWindow", { value: {
    postMessage(connect: { type: string }, origin: string, [peer]: MessagePort[]) {
      assert.equal(connect.type, "starward:connect");
      assert.equal(origin, "https://games.sitkin.top");
      port = peer;
      closePort(() => peer.close());
      peer.onmessage = ({ data }) => received.push(data);
    },
  } });
  await act(async () => frame.dispatchEvent(new window.Event("load")));
  await until(() => received[0], "收到初始化消息");
  const send = (data: unknown) => act(async () => { port.postMessage(data); await delay(10); });
  return { frame, received, send };
}

test("列表直接试玩推荐版本，JSAPI v1 先回包再退出沙箱", async (t) => {
  await mount();
  await click(button("沙箱试玩", required(row("star-pulse"), "星脉挑战行")));
  const { frame, received, send } = await connectSandbox((cleanup) => t.after(cleanup));
  assert.equal(frame.src, entryUrl(newHash));
  assert.equal(received[0].type, "host:init");
  assert.deepEqual(received[0].payload?.jsapi, { version: 1, methods: ["ui.requestExit"] });
  assert.deepEqual(received[0].payload?.config, { stars: 3 });
  assert.deepEqual(received[0].payload?.rules, { hasPenalty: false, judgeMode: "score", minScore: 125 });
  const jsapi = (requestId: string, method = "ui.requestExit", params?: object) => send({ type: "game:jsapi", requestId, payload: { method, params } });
  const response = (requestId: string) => received.find((result) => result.type === "host:jsapiResponse" && result.requestId === requestId);
  await jsapi("early");
  assert.equal(response("early")?.error?.code, "NOT_READY");
  await send({ type: "game:ready", payload: { capabilities: { inGameCooldown: true, inGameRetry: false, customExit: true } } });
  assert.match(document.querySelector(".admin-minigame-capabilities")?.textContent ?? "", /customExit · 游戏自绘退出/);
  await jsapi("extra", "ui.requestExit", { skipConfirm: true });
  assert.equal(response("extra")?.error?.code, "INVALID_PARAMS");
  await jsapi("unknown", "ui.unknown");
  assert.equal(response("unknown")?.error?.code, "METHOD_NOT_FOUND");
  assert.ok(frame.isConnected);
  await jsapi("exit", "ui.requestExit", {});
  assert.deepEqual(response("exit"), { type: "host:jsapiResponse", requestId: "exit", ok: true, data: { outcome: "closed" } });
  await until(() => document.querySelector(".admin-minigame-overlay")?.textContent.includes("游戏通过 JSAPI 请求退出"), "JSAPI 请求触发退场");
  assert.equal(frame.isConnected, false);
  await click(button("返回游戏"));
  const legacy = await connectSandbox((cleanup) => t.after(cleanup));
  await legacy.send({ type: "game:ready", payload: { capabilities: { inGameCooldown: true, inGameRetry: false } } });
  assert.match(document.querySelector(".admin-minigame-capabilities")?.textContent ?? "", /customExit · 宿主退出/);
  const theme = required(document.querySelector<HTMLInputElement>('[aria-label="游戏主题"]'), "游戏主题");
  await select(theme, "深色");
  await until(() => legacy.received.some((packet) => packet.type === "host:contextUpdate"), "收到上下文更新");
  assert.deepEqual(legacy.received.find((packet) => packet.type === "host:contextUpdate")?.payload,
    { theme: "dark", muted: false, reducedMotion: false });
  await legacy.send({ type: "game:event", payload: { name: "exit_requested" } });
  assert.match(document.querySelector(".admin-minigame-overlay")?.textContent ?? "", /游戏通过 exit_requested 事件请求退出/);
});
