import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { inspect } from "node:util";
import { Window } from "happy-dom";
import jsQR from "jsqr";
import { createServer } from "vite";
import { parseCustomInviteUrl, parseNfcEntryUrl, parseShortInviteUrl } from "../src/game/nfc-entry.ts";

const api = "http://127.0.0.1:9183";
const window = new Window({
  url: "http://localhost/players",
  settings: {
    disableJavaScriptFileLoading: true,
    disableCSSFileLoading: true,
  },
});
const { document } = window;
const players = ["alpha", "bravo"].map((id) => ({
  id,
  account: "demo_" + id,
  displayName: "测试玩家 " + id,
  status: "active",
  level: { id: "demo-rank", order: 1 },
  totalXp: 0,
}));
const task = (id, player = "alpha", overrides = {}) => ({
  id,
  player,
  title: "虚拟场次 " + id,
  status: "assigned",
  sessionStatus: "published",
  endsAt: "",
  ...overrides,
});
const tasks = [task("A_1"), task("A_2"), task("B_1", "bravo")];
const secret = " Nfc+&=%#2026_Test? ";
const rasters = new WeakMap();
let vite, act, h, StrictMode, createRoot, ConfigProvider, OperationPage, pb;
let root, calls, readAssignments, readLetters, copies, invitations, readInvitations, writeInvitation;
const invitationApi = api + "/api/questions/v1/admin/invitations";
const letters = [
  { id: "letter-one", title: "星河入场", status: "published", audienceType: "all" },
  { id: "letter-two", title: "专属邀请", status: "draft", audienceType: "selected", recipientIds: ["alpha"] },
  { id: "letter-other", title: "其他玩家", status: "published", audienceType: "selected", recipientIds: ["bravo"] },
  { id: "letter-old", title: "过期信件", status: "archived", audienceType: "all" },
];
const invitation = (overrides = {}) => ({
  revision:1,loginRevision:1,name:"",fixedAccount:"",issues:[],homeLetter:"",
  fieldSources:Object.fromEntries(["account","assignmentId","letterId","theme","to","title","note","meta","cta"].map(key=>[key,"cloud"])),
  id: "invite_alpha",
  code: "NFc-Alpha1",
  player: "alpha",
  playerAccount: "demo_alpha",
  theme: "aurora",
  title: "",
  recipient: "",
  note: "",
  meta: "",
  cta: "",
  status: "active",
  assignment: "",
  sessionTitle: "",
  ...overrides,
});

// Happy DOM has no native 2D backend. Rasterize the actual QRCode fillRect calls
// at four pixels per module, then let an independent decoder read the image.
window.HTMLCanvasElement.prototype.getContext = function () {
  const canvas = this;
  return {
    scale() {},
    fillRect(x, y, w, h) {
      if (w > 1 && h > 1) {
        const size = w * 4;
        rasters.set(canvas, {
          size,
          pixels: new Uint8ClampedArray(size * size * 4).fill(255),
        });
        return;
      }
      const { size, pixels } = rasters.get(canvas);
      for (let dy = 0; dy < 4; dy++) {
        for (let dx = 0; dx < 4; dx++) {
          const pixel = ((y * 4 + dy) * size + x * 4 + dx) * 4;
          pixels.fill(0, pixel, pixel + 3);
        }
      }
    },
  };
};

before(async () => {
  for (const name of [
    "window",
    "document",
    "navigator",
    "localStorage",
    "sessionStorage",
    "HTMLElement",
    "HTMLInputElement",
    "HTMLBodyElement",
    "HTMLHtmlElement",
    "SVGElement",
    "ShadowRoot",
    "Element",
    "Node",
    "MutationObserver",
    "ResizeObserver",
    "getComputedStyle",
    "requestAnimationFrame",
    "cancelAnimationFrame",
    "innerWidth",
    "innerHeight",
    "scrollX",
    "scrollY",
  ])
    Object.defineProperty(globalThis, name, {
      configurable: true,
      value: window[name],
    });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  ({ act, createElement: h, StrictMode } = await import("react"));
  ({ createRoot } = await import("react-dom/client"));
  ({ ConfigProvider } = await import("antd"));
  vite = await createServer({
    configFile: false,
    envFile: false,
    esbuild: { jsx: "automatic" },
    resolve: {
      alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
    },
    define: { "import.meta.env.VITE_POCKET_BASE_HOST": JSON.stringify(api) },
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  ({ OperationPage } = await vite.ssrLoadModule(
    "/src/game/OperationPages.tsx",
  ));
  ({ pb } = await vite.ssrLoadModule("/src/pocketbase.ts"));
});
after(async () => {
  await vite?.close();
  await window.happyDOM.close();
});

const response = (body, status = 200) =>
  new Response(JSON.stringify(body), { status });
async function mount({ strict = false } = {}) {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const page = h(
    ConfigProvider,
    { theme: { token: { motion: false } } },
    h(OperationPage, { section: "players" }),
  );
  await act(() => root.render(strict ? h(StrictMode, null, page) : page));
}
beforeEach(async (t) => {
  calls = [];
  copies = [];
  readAssignments = () => response({ items: tasks });
  readLetters = () => response({ items: letters, supportsDelivery: true });
  invitations = [];
  readInvitations = (player) => response({
    invitations: invitations.filter((row) => row.player === player),
  });
  writeInvitation = (values, path) => {
    const previous = invitations.find((row) => invitationApi + "/" + row.id === path);
    const saved = invitation({ ...previous, ...values,revision:(previous?.revision??0)+1,
      fieldSources:{...invitation().fieldSources,...previous?.fieldSources,...values.fieldSources} });
    saved.homeLetterTitle = letters.find((row) => row.id === saved.homeLetter)?.title ?? "";
    invitations = [saved, ...invitations.filter((row) => row.id !== saved.id)];
    return response(saved);
  };
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push([url, init.method, init.body]);
    if (url === api + "/api/questions/v1/admin/home-letters" && init.method === "GET")
      return readLetters();
    if (url.startsWith(invitationApi + "/") && init.method==="GET")
      return response(invitations.find(row=>url===invitationApi+"/"+row.id));
    if (url.startsWith(invitationApi + "?player=") && init.method === "GET")
      return readInvitations(new URL(url).searchParams.get("player"));
    if (
      (url === invitationApi && init.method === "POST") ||
      (url.startsWith(invitationApi + "/") && init.method === "PATCH")
    ) return writeInvitation(JSON.parse(init.body), url);
    if (init.method !== "GET") throw new Error("unexpected write");
    if (url === api + "/api/questions/v1/admin/catalog")
      return response({ players, ranks: [] });
    if (url === api + "/api/questions/v1/admin/assignments")
      return readAssignments();
    throw new Error("unexpected request");
  });
  t.mock.method(navigator.clipboard, "writeText", async (value) => {
    copies.push(value);
  });
  pb.authStore.save("virtual-admin-token", {
    id: "demo-admin",
    collectionName: "game_admins",
  });
  await mount();
});
afterEach(async () => {
  await act(() => root?.unmount());
  document.body.replaceChildren();
  pb.authStore.clear();
});

const button = (label) =>
  [...document.querySelectorAll("button")].find(
    (b) => b.textContent.replace(/\s/g, "") === label.replace(/\s/g, ""),
  );
const drawer = () => document.querySelector(".admin-editor");
const includeAccount = () => document.getElementById("nfc-entry_includeAccount");
const password = () => document.getElementById("nfc-entry_initialPassword");
const inviteField = (name) => document.getElementById("nfc-entry_" + name);
const link = () => document.getElementById("nfc-entry-link");
const preview = () => drawer()?.querySelector("a[href]");
const radio = (value) =>
  [...document.querySelectorAll('input[type="radio"]')].find(
    (r) => r.value === value,
  );
async function click(el) {
  assert.ok(el, "expected control to be mounted");
  await act(async () => el.click());
}
function playerButton(id) {
  const row = document.querySelector(`[data-row-key="${id}"]`);
  return [...row.querySelectorAll("button")].find((b) =>
    b.textContent.includes("生成 NFC 内容"),
  );
}
async function fill(value, input = password()) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(input),
      "value",
    ).set.call(input, value);
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
}
async function expectFieldError(name, message) {
  const feedback = () =>
    document.getElementById("nfc-entry_" + name + "_help")?.textContent ??
    "";
  const deadline = Date.now() + 1000;
  // Ant Design debounces inline feedback separately from the field value.
  while (!message.test(feedback()) && Date.now() < deadline)
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
  assert.match(feedback(), message);
}
async function generate(id, value = secret) {
  await click(radio(id));
  await fill(value);
  await click(button("生成链接"));
  assert.ok(link());
}
async function openOffline() {
  await click(radio("custom"));
  await click(radio("offline"));
}
function checkDefaults() {
  assert.ok(radio("direct").checked);
  assert.equal(inviteField("to"), null);
  assert.ok(includeAccount().checked);
  assert.equal(password().value, "");
  assert.equal(password().type, "password");
  assert.equal(password().disabled, false);
  assert.equal(document.querySelector('input[name="nfc-target"]'), radio(""));
  assert.ok(radio("").checked);
  assert.equal(link(), null);
  assert.equal(document.querySelector(".ant-qrcode"), null);
}

function checkCard(fields, summary) {
  const uri = link().value;
  assert.deepEqual(parseNfcEntryUrl(uri), {
    account: "",
    initialPassword: "",
    assignmentId: "",
    letterId: "",
    ...fields,
  });
  const result = drawer().querySelector(".admin-nfc-result");
  assert.match(result.textContent, /链接类型：直达应用/);
  assert.equal(preview(), null);
  assert.equal(result.querySelector("strong").textContent, "包含：" + summary);
  assert.match(
    result.textContent,
    new RegExp(`占 ${Buffer.byteLength(uri)} 个 UTF-8 字节`),
  );
  checkQr(uri);
}

function checkQr(uri) {
  const { pixels, size } = rasters.get(drawer().querySelector("canvas"));
  assert.equal(jsQR(pixels, size, size)?.data, uri);
}

test("P07 the decoded local QR, displayed link and explicit clipboard copy match byte for byte", async () => {
  await click(playerButton("alpha"));
  await click(radio("offline"));
  assert.match(drawer().textContent, /demo_alpha/);
  assert.match(drawer().textContent, /测试玩家 alpha/);
  assert.equal(password().type, "password");
  await click(document.querySelector('[aria-label="显示临时密码"]'));
  assert.equal(password().type, "text");
  await generate("A_1");
  const uri = link().value;
  checkCard(
    { account: "demo_alpha", initialPassword: secret, assignmentId: "A_1" },
    "玩家账号、临时密码、目标场次",
  );
  assert.deepEqual(copies, []);
  await click(button("复制链接"));
  assert.deepEqual(copies, [uri]);
});

test("P07/P08 players without assignments can use account, prefilled or launch-only cards", async () => {
  readAssignments = () => response({ items: [] });
  await click(playerButton("alpha"));
  await click(radio("offline"));
  checkDefaults();
  assert.match(drawer().textContent, /此玩家还没有派发记录/);
  assert.match(drawer().textContent, /留空则由玩家自行输入密码/);
  await click(button("生成链接"));
  checkCard({ account: "demo_alpha" }, "玩家账号（不含密码）");
  await fill(secret);
  await click(button("生成链接"));
  checkCard({ account: "demo_alpha", initialPassword: secret }, "玩家账号、临时密码");
  await click(document.querySelector('[aria-label="显示临时密码"]'));
  await click(includeAccount());
  assert.equal(link(), null);
  assert.equal(drawer().querySelector("canvas"), null);
  assert.ok(password().disabled);
  assert.equal(password().type, "password");
  assert.equal(password().value, "");
  assert.match(drawer().textContent, /不写入账号时不能单独携带临时密码/);
  await click(button("生成链接"));
  checkCard({}, "仅打开应用");
  assert.equal(link().value, "https://starward.sitkin.top/nfc/invite?v=1");
  await click(includeAccount());
  checkDefaults();
});

test("P07/P08 a selected assignment can be used with an account or on its own", async () => {
  await click(playerButton("alpha"));
  await click(radio("offline"));
  await click(radio("A_1"));
  await click(button("生成链接"));
  checkCard(
    { account: "demo_alpha", assignmentId: "A_1" },
    "玩家账号、目标场次（不含密码）",
  );
  await click(includeAccount());
  assert.ok(radio("A_1").checked);
  await click(button("生成链接"));
  checkCard({ assignmentId: "A_1" }, "目标场次（不含密码）");
});

test("P08 editing, previewing again, copying and clipboard failure cause no extra requests or persistence", async (t) => {
  await click(playerButton("alpha"));
  await click(radio("offline"));
  const expected = [
    [api + "/api/questions/v1/admin/catalog", "GET", undefined],
    [invitationApi + "?player=alpha", "GET", undefined],
    [api + "/api/questions/v1/admin/assignments", "GET", undefined],
    [api + "/api/questions/v1/admin/home-letters", "GET", undefined],
  ];
  const writes = t.mock.method(window.Storage.prototype, "setItem");
  const beforeUrl = window.location.href;
  const logs = ["log", "debug", "info", "warn", "error"].map((name) =>
    t.mock.method(console, name, () => {}),
  );
  await generate("A_1");
  const first = link().value;
  await click(button("复制链接"));
  await fill("OtherDemo2026");
  assert.equal(link(), null);
  assert.equal(document.querySelector("canvas"), null);
  await click(button("生成链接"));
  await click(radio("A_2"));
  assert.equal(link(), null);
  await click(button("生成链接"));
  const second = link().value;
  assert.notEqual(second, first);
  navigator.clipboard.writeText.mock.mockImplementation(async () => {
    throw new Error(second);
  });
  await click(button("复制链接"));
  assert.match(
    drawer().querySelector('[role="status"]').textContent,
    /手动复制/,
  );
  await click(includeAccount());
  await click(radio(""));
  await click(button("生成链接"));
  checkCard({}, "仅打开应用");
  assert.deepEqual(copies, [first]);
  assert.deepEqual(calls, expected);
  assert.equal(writes.mock.callCount(), 0);
  assert.equal(window.location.href, beforeUrl);
  for (const spy of logs)
    for (const call of spy.mock.calls)
      assert.ok(
        !call.arguments
          .map((arg) => inspect(arg, { depth: 6 }))
          .some((arg) => [secret, first, second].some((s) => arg.includes(s))),
      );
});

test("P09 close, direct player switch, administrator logout and page unmount destroy all NFC state", async () => {
  await click(button("重置密码"));
  const resetPassword = document.getElementById("player-action_password");
  await fill(secret, resetPassword);
  await click(
    resetPassword.closest(".ant-modal").querySelector(".ant-modal-close"),
  );
  assert.equal(document.getElementById("player-action_password"), null);
  await click(playerButton("alpha"));
  await click(radio("offline"));
  checkDefaults();
  await generate("A_1");
  await click(document.querySelector('[aria-label="显示临时密码"]'));
  await click(button("关闭"));
  assert.equal(drawer(), null);
  assert.equal(document.activeElement, playerButton("alpha"));
  await click(playerButton("alpha"));
  await click(radio("offline"));
  checkDefaults();
  await generate("A_2");
  await click(includeAccount());
  await click(button("生成链接"));
  await click(playerButton("bravo"));
  await click(radio("offline"));
  checkDefaults();
  assert.equal(radio("A_2"), undefined);
  await generate("B_1");
  await act(() => pb.authStore.clear());
  assert.equal(drawer(), null);
  assert.equal(link(), null);
  assert.equal(password(), null);
  assert.equal(document.querySelector("canvas"), null);
  await act(() =>
    pb.authStore.save("next-admin-token", {
      id: "other-admin",
      collectionName: "game_admins",
    }),
  );
  await click(playerButton("alpha"));
  await click(radio("offline"));
  checkDefaults();
  await generate("A_1");
  await act(() => root.unmount());
  assert.equal(drawer(), null);
  await mount({ strict: true });
  await click(playerButton("alpha"));
  await click(radio("offline"));
  checkDefaults();
  await click(button("生成链接"));
  checkCard({ account: "demo_alpha" }, "玩家账号（不含密码）");
});

test("P08/P09 assignments are player-scoped; failed, empty and late reads cannot enable an old target", async () => {
  const pending = Promise.withResolvers();
  readAssignments = () => pending.promise;
  await click(playerButton("alpha"));
  await click(radio("offline"));
  assert.match(drawer().textContent, /正在加载/);
  await click(button("生成链接"));
  checkCard({ account: "demo_alpha" }, "玩家账号（不含密码）");
  readAssignments = () => response({ error: { message: secret } }, 503);
  await click(playerButton("bravo"));
  await click(radio("offline"));
  assert.match(drawer().textContent, /加载失败/);
  assert.ok(!drawer().textContent.includes(secret));
  await fill(secret);
  await click(button("生成链接"));
  checkCard({ account: "demo_bravo", initialPassword: secret }, "玩家账号、临时密码");
  await click(includeAccount());
  await click(button("生成链接"));
  checkCard({}, "仅打开应用");
  readAssignments = () => response({ items: [tasks[0]] });
  await click(button("重试加载任务"));
  assert.match(drawer().textContent, /此玩家还没有派发记录/);
  await act(() => pending.resolve(response({ items: tasks })));
  assert.equal(radio("B_1"), undefined);
  assert.ok(radio("").checked);
  readAssignments = () => response({ items: tasks });
  await click(button("刷新任务"));
  assert.ok(radio("B_1"));
  assert.equal(radio("A_1"), undefined);
  await click(radio("B_1"));
  await click(button("生成链接"));
  readAssignments = () => response({}, 503);
  await click(button("刷新任务"));
  assert.equal(link(), null);
  assert.equal(radio("B_1"), undefined);
  assert.ok(radio("").checked);
  await click(button("生成链接"));
  checkCard({}, "仅打开应用");
});

test("P08 withdrawn, offline, unpublished and expired unfinished assignments show their disabled reasons", async () => {
  readAssignments = () =>
    response({
      items: [
        task("cancelled", "alpha", { status: "cancelled" }),
        task("offline-task", "alpha", { sessionStatus: "archived" }),
        task("draft", "alpha", { sessionStatus: "draft" }),
        task("expired", "alpha", { endsAt: "2000-01-01T00:00:00Z" }),
        task("completed", "alpha", { status: "completed" }),
        task("future", "alpha", { startsAt: "2099-01-01T00:00:00Z" }),
        task("foreign", "bravo"),
      ],
    });
  await click(playerButton("alpha"));
  await click(radio("offline"));
  for (const [id, reason] of [
    ["cancelled", "已撤回"],
    ["offline-task", "已下线"],
    ["draft", "未发布"],
    ["expired", "已过期"],
  ]) {
    assert.ok(radio(id).disabled);
    assert.ok(radio(id).closest("label").textContent.includes(reason));
  }
  assert.equal(radio("foreign"), undefined);
  assert.ok(!radio("future").disabled);
  assert.ok(!radio("completed").disabled);
  await click(radio("future"));
  await fill("Short");
  await click(button("生成链接"));
  await expectFieldError("initialPassword", /10～71/);
  assert.equal(link(), null);
  await fill("Demo\u0085Password2026");
  await click(button("生成链接"));
  await expectFieldError("initialPassword", /控制字符/);
  assert.equal(link(), null);
  await click(includeAccount());
  await click(button("生成链接"));
  checkCard({ assignmentId: "future" }, "目标场次（不含密码）");
});

test("P08 a selected assignment that expires before generation is rejected until the operator picks another option", async (t) => {
  const deadline = Date.now() + 60_000;
  readAssignments = () => response({
    items: [task("ending", "alpha", { endsAt: new Date(deadline).toISOString() })],
  });
  await click(playerButton("alpha"));
  await click(radio("offline"));
  await click(radio("ending"));
  t.mock.method(Date, "now", () => deadline);
  await click(button("生成链接"));
  assert.equal(link(), null);
  assert.match(drawer().textContent, /该任务当前不可用于制卡/);
  assert.ok(radio("ending").disabled);
  await click(radio(""));
  await click(button("生成链接"));
  checkCard({ account: "demo_alpha" }, "玩家账号（不含密码）");
});

test("P06/P08 pasting a line break clears the old preview instead of silently changing the password", async () => {
  await click(playerButton("alpha"));
  await click(radio("offline"));
  await generate("A_1");
  const clipboardData = new window.DataTransfer();
  clipboardData.setData("text", "Demo\nPassword2026");
  const paste = new window.ClipboardEvent("paste", {
    clipboardData,
    bubbles: true,
    cancelable: true,
  });
  await act(async () => password().dispatchEvent(paste));
  assert.ok(paste.defaultPrevented);
  assert.equal(password().value, "");
  assert.equal(link(), null);
  await expectFieldError("initialPassword", /不能包含换行符/);
});

test("P09 a late 401 for the previous administrator cannot close the next administrator's drawer", async () => {
  const pending = Promise.withResolvers();
  readAssignments = () => pending.promise;
  await click(playerButton("alpha"));
  await click(radio("offline"));
  await fill(secret);
  await act(() =>
    pb.authStore.save("other-token", {
      id: "other-admin",
      collectionName: "game_admins",
    }),
  );
  assert.equal(drawer(), null);
  readAssignments = () => response({ items: tasks });
  await click(playerButton("bravo"));
  await click(radio("offline"));
  checkDefaults();
  await act(async () => pending.resolve(response({}, 401)));
  assert.equal(pb.authStore.token, "other-token");
  assert.ok(radio("B_1"));
  assert.equal(radio("A_1"), undefined);
  assert.equal(password().value, "");
});

test("custom themes, nickname, multiline copy and passwordless previews follow the generated link", async () => {
  await click(playerButton("alpha"));
  await click(radio("offline"));
  checkDefaults();
  await openOffline();
  assert.ok(radio("aurora").checked);
  assert.match(drawer().textContent, /自适应日\/夜模式/);
  await click(radio("A_1"));
  await fill("  旧称呼  ", inviteField("to"));
  await fill(" 致 A+B ", inviteField("title"));
  await fill(" 第一天\n星空下 %26 ", inviteField("note"));
  await fill("2026.12.24 · 20:00", inviteField("meta"));
  await fill("开启邀请", inviteField("cta"));
  await click(button("生成链接"));
  assert.equal(parseCustomInviteUrl(link().value).to, "旧称呼");
  await click(button("填入玩家昵称"));
  assert.equal(inviteField("to").value, players[0].displayName);
  assert.equal(link(), null);
  assert.equal(preview(), null);
  assert.equal(drawer().querySelector("canvas"), null);
  for (const [theme, label] of [["aurora", "星穹极光"], ["letter", "星笺信封"], ["frost", "晨雾冰晶"]]) {
    await click(radio(theme));
    assert.equal(link(), null);
    await click(button("生成链接"));
    const uri = link().value;
    assert.deepEqual(parseCustomInviteUrl(uri), {
      theme, to: players[0].displayName, title: "致 A+B", note: "第一天\n星空下 %26",
      meta: "2026.12.24 · 20:00", cta: "开启邀请", account: "demo_alpha", initialPassword: "", assignmentId: "A_1", letterId: "",
    });
    const result = drawer().querySelector(".admin-nfc-result").textContent;
    assert.ok(result.includes("定制邀请函 · " + label));
    assert.ok(result.includes("包含：视觉风格、受邀人称呼、主标题、专属寄语、时间 / 落款、按钮文案、玩家账号、目标场次（不含密码）"));
    assert.ok(result.includes(`占 ${Buffer.byteLength(uri)} 个 UTF-8 字节`));
    assert.equal(preview().textContent, "新标签打开预览");
    assert.equal(preview().getAttribute("href"), uri);
    assert.equal(preview().target, "_blank");
    assert.ok(preview().relList.contains("noreferrer"));
    checkQr(uri);
  }
});

test("protected custom invitations only expose copy and local QR, with zero generation requests or storage writes", async (t) => {
  await click(playerButton("alpha"));
  await click(radio("offline"));
  const location = window.location.href;
  const storage = t.mock.method(window.Storage.prototype, "setItem");
  const open = t.mock.method(window, "open", () => {});
  await openOffline();
  const callsBeforeGeneration = calls.length;
  await click(button("填入玩家昵称"));
  await generate("A_2");
  const uri = link().value;
  const decoded = parseCustomInviteUrl(uri);
  assert.equal(decoded.initialPassword, secret);
  assert.equal(decoded.assignmentId, "A_2");
  assert.equal(preview(), null);
  assert.ok(!drawer().textContent.includes("新标签打开预览"));
  assert.equal(copies.length, 0);
  await click(button("复制链接"));
  assert.deepEqual(copies, [uri]);
  checkQr(uri);
  assert.equal(calls.length, callsBeforeGeneration);
  await click(radio("direct"));
  assert.equal(link(), null);
  assert.equal(inviteField("to"), null);
  await click(button("生成链接"));
  checkCard({ account: "demo_alpha", assignmentId: "A_2", initialPassword: secret }, "玩家账号、临时密码、目标场次");
  await openOffline();
  await click(includeAccount());
  assert.equal(password().value, "");
  assert.ok(password().disabled);
  await click(button("生成链接"));
  assert.equal(parseCustomInviteUrl(link().value).to,players[0].displayName);
  assert.equal(parseCustomInviteUrl(link().value).assignmentId,"A_2");
  assert.equal(parseCustomInviteUrl(link().value).account,"");
  assert.equal(preview().href, link().value);
  await fill("",inviteField("to"));
  assert.equal(preview(),null);
  await click(radio(""));
  await click(button("生成链接"));
  assert.equal(link().value, "https://starward.sitkin.top/invite?theme=aurora");
  assert.equal(window.location.href, location);
  assert.equal(open.mock.callCount(), 0);
  assert.equal(storage.mock.callCount(), 0);
  assert.deepEqual(calls, [
    [api + "/api/questions/v1/admin/catalog", "GET", undefined],
    [invitationApi + "?player=alpha", "GET", undefined],
    [api + "/api/questions/v1/admin/assignments", "GET", undefined],
    [api + "/api/questions/v1/admin/home-letters", "GET", undefined],
  ]);
});

test("capacity advice starts above 480 UTF-8 bytes, and validation removes stale links and QR", async () => {
  await click(playerButton("alpha"));
  await click(radio("offline"));
  await openOffline();
  await click(includeAccount());
  const note = "星".repeat(47) + "A".repeat(4);
  await fill(note, inviteField("note"));
  await click(button("生成链接"));
  assert.equal(Buffer.byteLength(link().value), 480);
  assert.ok(drawer().querySelector(".ant-qrcode svg"));
  assert.ok(!drawer().textContent.includes("NTAG216"));
  await fill(note + "A", inviteField("note"));
  assert.equal(preview(), null);
  await click(button("生成链接"));
  assert.equal(Buffer.byteLength(link().value), 481);
  assert.match(drawer().textContent, /二维码或微信分享.*NTAG216/);
  assert.ok(drawer().querySelector('.ant-qrcode svg[aria-label="邀请链接二维码"]'));
  await fill("🌟".repeat(33), inviteField("to"));
  await click(button("生成链接"));
  await expectFieldError("to", /32/);
  assert.equal(link(), null);
  await fill("🌟".repeat(32), inviteField("to"));
  await fill("第一行\n\u007f", inviteField("note"));
  await click(button("生成链接"));
  await expectFieldError("note", /控制字符/);
  assert.equal(drawer().querySelector(".ant-qrcode"), null);
  await fill("🌟".repeat(160), inviteField("note"));
  await click(button("生成链接"));
  assert.match(drawer().textContent, /超过 2048/);
  assert.equal(preview(), null);
});

test("close, player switch, logout and unmount discard every custom field, password and QR", async () => {
  async function enterInvitation(taskId) {
    checkDefaults();
    await openOffline();
    assert.ok(radio("aurora").checked);
    for (const name of ["to", "title", "note", "meta", "cta"]) {
      assert.equal(inviteField(name).value, "");
      await fill("上位玩家的" + name, inviteField(name));
    }
    await click(radio("frost"));
    await generate(taskId);
    assert.ok(drawer().querySelector(".ant-qrcode"));
    assert.equal(preview(), null);
  }
  await click(playerButton("alpha"));
  await click(radio("offline"));
  await enterInvitation("A_1");
  await click(button("关闭"));
  assert.equal(drawer(), null);
  await click(playerButton("alpha"));
  await click(radio("offline"));
  await enterInvitation("A_2");
  await click(playerButton("bravo"));
  await click(radio("offline"));
  await enterInvitation("B_1");
  await act(() => pb.authStore.clear());
  assert.equal(drawer(), null);
  await act(() => pb.authStore.save("next-token", { id: "next-admin", collectionName: "game_admins" }));
  await click(playerButton("alpha"));
  await click(radio("offline"));
  await enterInvitation("A_1");
  await act(() => root.unmount());
  assert.equal(drawer(), null);
  await mount({ strict: true });
  await click(playerButton("bravo"));
  await click(radio("offline"));
  checkDefaults();
  await openOffline();
  await click(button("生成链接"));
  assert.equal(link().value, "https://starward.sitkin.top/invite?theme=aurora&account=demo_bravo");
});

const writes = () => calls
  .filter(([, method]) => method !== "GET")
  .map(([url, method, body]) => [url, method, JSON.parse(body)]);

async function selectLetter(name) {
  const offline = inviteField("letterId");
  const selector = (offline ?? inviteField("homeLetter")).closest(".ant-select-selector");
  await act(async () => selector.dispatchEvent(new window.MouseEvent("mousedown", { bubbles: true })));
  const option = (title) => [...document.querySelectorAll(".ant-select-item-option")]
    .find((item) => item.textContent.includes(title));
  const disabled = (title) => option(title).classList.contains("ant-select-item-option-disabled");
  assert.ok(disabled("其他玩家"));
  assert.ok(disabled("过期信件"));
  assert.equal(disabled("专属邀请"), !!offline);
  assert.ok(!disabled(name));
  await click(option(name));
}

test("直达应用可单独指定首页信，清空选择立即移除旧预览，制卡和复制无需请求", async () => {
  readAssignments = () => response({ items: [] });
  await click(playerButton("alpha"));
  await click(radio("offline"));
  const before = calls.length;
  await click(includeAccount());
  await selectLetter("星河入场");
  await click(button("生成链接"));
  checkCard({ letterId: "letter-one" }, "首页信（不含密码）");
  assert.equal(link().value, "https://starward.sitkin.top/nfc/invite?v=1&letterId=letter-one");
  await click(button("复制链接"));
  assert.deepEqual(copies, [link().value]);
  await selectLetter("不指定首页信");
  assert.equal(link(), null);
  assert.equal(drawer().querySelector(".ant-qrcode"), null);
  await click(button("生成链接"));
  checkCard({}, "仅打开应用");
  assert.equal(calls.length, before);
});

test("离线邀请函与直达卡可同时指定信和任务，切换到短链不带入静态目标", async () => {
  await click(playerButton("alpha"));
  await click(radio("offline"));
  await openOffline();
  const before = calls.length;
  await click(radio("letter"));
  await selectLetter("星河入场");
  await generate("A_2");
  const uri = link().value;
  assert.equal(parseCustomInviteUrl(uri).letterId, "letter-one");
  assert.match(uri, /&assignmentId=A_2&letterId=letter-one$/);
  assert.doesNotMatch(uri, /homeLetter|code=|&id=|title=/);
  assert.equal(preview(), null);
  checkQr(uri);
  await fill("");
  await click(button("生成链接"));
  assert.equal(preview().href, link().value);
  assert.equal(parseCustomInviteUrl(preview().href).letterId, "letter-one");
  await click(radio("direct"));
  await click(button("生成链接"));
  checkCard({ account: "demo_alpha", assignmentId: "A_2", letterId: "letter-one" }, "玩家账号、目标场次、首页信（不含密码）");
  assert.equal(calls.length, before);
  await click(radio("custom"));
  await click(radio("short"));
  await click(button("保存并生成链接"));
  assert.equal(link().value, "https://starward.sitkin.top/invite?id=NFc-Alpha1");
  assert.equal(writes()[0][2].homeLetter,"");
});

test("短码绑定的草稿不会写入两种离线链接", async () => {
  invitations = [invitation({ homeLetter: "letter-two", homeLetterTitle: "专属邀请" })];
  await click(playerButton("alpha"));
  await click(radio("custom"));
  await click(button("编辑"));
  assert.match(drawer().textContent, /专属邀请/);
  await click(radio("offline"));
  await click(button("生成链接"));
  assert.equal(parseCustomInviteUrl(link().value).letterId, "");
  await click(radio("short"));
  await click(button("编辑"));
  await click(radio("direct"));
  await click(radio("offline"));
  await click(button("生成链接"));
  checkCard({ account: "demo_alpha" }, "玩家账号（不含密码）");
  assert.deepEqual(writes(), []);
});

test("首页信读取失败可继续制卡并重试，旧后端不提供指定信件选项", async () => {
  readLetters = () => response({}, 503);
  await click(playerButton("alpha"));
  await click(radio("offline"));
  assert.ok(inviteField("letterId").disabled);
  await click(button("生成链接"));
  checkCard({ account: "demo_alpha" }, "玩家账号（不含密码）");
  readLetters = () => response({ items: letters, supportsDelivery: true });
  await click(button("重试加载首页信"));
  await selectLetter("星河入场");
  assert.equal(link(), null);
  await click(button("关闭"));
  readLetters = () => response({ items: letters });
  await click(playerButton("bravo"));
  await click(radio("offline"));
  assert.equal(inviteField("letterId"), null);
  await openOffline();
  assert.equal(inviteField("letterId"), null);
  await click(button("生成链接"));
  assert.equal(parseCustomInviteUrl(link().value).letterId, "");
  assert.deepEqual(writes(), []);
});

test("云端短码制卡仅写入短码，原卡可在后台改绑", async () => {
  await click(playerButton("alpha"));
  assert.ok(radio("short").checked);
  await selectLetter("星河入场");
  await click(radio("A_1"));
  await click(button("保存并生成链接"));
  assert.equal(link().value, "https://starward.sitkin.top/nfc/invite?v=1&code=NFc-Alpha1");
  assert.equal(writes()[0][2].assignment, "A_1");
  assert.equal(writes()[0][2].homeLetter, "letter-one");
  assert.match(drawer().querySelector(".admin-nfc-invitation-items").textContent, /星河入场/);
  const uri = link().value;
  checkQr(uri);
  await click(button("编辑"));
  await selectLetter("专属邀请");
  await click(button("保存原短链"));
  await click(button("确认保存"));
  assert.equal(writes()[1][1], "PATCH");
  assert.equal(writes()[1][2].homeLetter, "letter-two");
  assert.equal(link().value, uri);
  checkQr(uri);
});

test("short invitation creates a card by default and keeps a temporary password local", async (t) => {
  const storage = t.mock.method(window.Storage.prototype, "setItem");
  await click(playerButton("alpha"));
  await click(radio("custom"));
  assert.ok(radio("short").checked);
  assert.match(drawer().textContent, /此玩家还没有短链邀请函/);
  await click(radio("frost"));
  await click(radio("A_1"));
  await fill("  小星  ", inviteField("to"));
  await fill("上行\n下行", inviteField("note"));
  assert.equal(inviteField("note").value,"上行\n下行");
  await fill(secret);
  await fill("临时密码" + secret, inviteField("title"));
  await click(button("保存并生成链接"));
  assert.match(drawer().textContent, /不能包含临时密码/);
  assert.deepEqual(writes(), []);
  await fill("本地制卡", inviteField("title"));
  await click(button("保存并生成链接"));
  const uri = link().value;
  assert.deepEqual(parseShortInviteUrl(uri), { code: "NFc-Alpha1", initialPassword: secret,loginRevision:1 });
  assert.match(drawer().textContent, /邀请函已保存/);
  assert.match(drawer().textContent, /短链邀请函 · 晨雾冰晶/);
  assert.match(drawer().textContent, new RegExp(`占 ${Buffer.byteLength(uri)} 个 UTF-8 字节`));
  assert.equal(preview(), null);
  assert.equal(storage.mock.callCount(), 0);
  assert.deepEqual(writes(), [[invitationApi, "POST", {
    requestId:writes()[0][2].requestId,fieldSources:invitation().fieldSources,homeLetter:"",name:"",
    theme: "frost", recipient: "小星", title: "本地制卡", note: "上行\n下行",
    meta: "", cta: "", player: "alpha", assignment: "A_1",
  }]]);
  checkQr(uri);
  const card = drawer().querySelector(".admin-nfc-invitation-items li");
  assert.match(card.textContent, /NFc-Alpha1.*已启用.*本地制卡.*晨雾冰晶/s);
});

test("existing short cards can be selected, edited, stopped and restored without changing their code", async () => {
  invitations = [
    invitation({ theme: "letter", title: "旧标题", assignment: "A_2", sessionTitle: "虚拟节庆" }),
    invitation({ id: "other", player: "bravo", code: "NFc-Bravo1" }),
  ];
  await click(playerButton("alpha"));
  await click(radio("custom"));
  assert.doesNotMatch(drawer().textContent, /NFc-Bravo1/);
  await click(button("选用生成"));
  assert.equal(inviteField("title"), null);
  const uri = "https://starward.sitkin.top/invite?id=NFc-Alpha1";
  assert.equal(link().value, uri);
  assert.equal(preview().href, uri);
  assert.equal(preview().target, "_blank");
  assert.ok(preview().relList.contains("noreferrer"));
  assert.deepEqual(writes(), []);
  await fill(secret);
  assert.equal(link(), null);
  await click(button("生成链接"));
  assert.equal(parseShortInviteUrl(link().value).initialPassword, secret);
  assert.equal(preview(), null);
  await fill("");
  await click(button("编辑"));
  assert.equal(inviteField("title").value, "旧标题");
  assert.ok(radio("A_2").checked);
  await fill("新标题", inviteField("title"));
  await click(button("保存原短链"));
  await click(button("确认保存"));
  assert.equal(link().value, uri);
  assert.equal(writes()[0][0], invitationApi + "/invite_alpha");
  assert.equal(writes()[0][1], "PATCH");
  assert.equal(writes()[0][2].title, "新标题");
  assert.ok(!Object.hasOwn(writes()[0][2], "assignment"));
  const cardButton = (label) =>
    [...drawer().querySelectorAll(".admin-nfc-invitation-items button")].find(
      (b) => b.textContent.replace(/\s/g, "") === label,
    );
  await click(cardButton("停用"));
  await click(button("确认操作"));
  assert.equal(link(), null);
  assert.ok(cardButton("选用生成").disabled);
  assert.ok(button("保存原短链"));
  assert.match(drawer().textContent, /邀请函已停用/);
  await click(cardButton("启用"));
  await click(button("确认操作"));
  assert.ok(!cardButton("选用生成").disabled);
  await click(cardButton("选用生成"));
  assert.equal(link().value, uri);
  assert.deepEqual(writes().slice(1).map(([, method, body]) => [method, {status:body.status}]), [
    ["PATCH", { status: "disabled" }], ["PATCH", { status: "active" }],
  ]);
  await click(button("新建邀请函"));
  assert.equal(link(), null);
  assert.equal(inviteField("title").value, "");
  assert.ok(radio("aurora").checked);
  assert.ok(radio("").checked);
});

test("an older backend's 404 offers a one-click offline fallback without writes", async () => {
  readInvitations = () => response({}, 404);
  await click(playerButton("alpha"));
  await click(radio("custom"));
  assert.match(drawer().textContent, /当前后端尚未支持短链邀请函/);
  assert.ok(button("保存并生成链接").disabled);
  await fill("草稿", inviteField("title"));
  await click(button("切换到纯参数离线链接"));
  assert.ok(radio("offline").checked);
  assert.equal(inviteField("title").value, "草稿");
  await fill("第一行\n第二行", inviteField("note"));
  await click(button("生成链接"));
  assert.equal(parseCustomInviteUrl(link().value).note, "第一行\n第二行");
  assert.deepEqual(writes(), []);
});

test("an invitation conflict preserves the draft and close requires an explicit discard", async () => {
  invitations = [invitation({ title: "已保存的标题" })];
  writeInvitation = () => response({ error: { message: "conflict" } }, 409);
  await click(playerButton("alpha"));
  await click(radio("custom"));
  await click(button("编辑"));
  await fill("本地修改", inviteField("title"));
  await click(button("保存原短链"));
  await click(button("确认保存"));
  assert.equal(link(), null);
  assert.match(drawer().textContent, /当前表单已保留/);
  await click(button("刷新邀请函"));
  assert.equal(inviteField("title").value, "本地修改");
  await click(radio("offline"));
  assert.ok(radio("short").checked);
  await click(button("继续编辑"));
  assert.equal(inviteField("title").value, "本地修改");
  await click(button("关闭"));
  await click(button("继续编辑"));
  assert.equal(inviteField("title").value, "本地修改");
  await click(button("关闭"));
  await click(button("放弃修改"));
  assert.equal(drawer(), null);
});

test("a delayed short-link save locks the drawer and drops its result after an administrator change", async () => {
  const pending = Promise.withResolvers();
  writeInvitation = () => pending.promise;
  await click(playerButton("alpha"));
  await click(radio("custom"));
  await fill(secret);
  await click(button("保存并生成链接"));
  assert.ok(button("关闭").disabled);
  assert.ok(radio("offline").disabled);
  await act(() => pb.authStore.save("new-token", { id: "other-admin", collectionName: "game_admins" }));
  assert.equal(drawer(), null);
  await click(playerButton("bravo"));
  await click(radio("custom"));
  await act(async () => pending.resolve(response(invitation())));
  assert.match(drawer().textContent, /demo_bravo/);
  assert.equal(password().value, "");
  assert.equal(link(), null);
  assert.deepEqual(writes(), [[invitationApi, "POST", {
    requestId:writes()[0][2].requestId,fieldSources:invitation().fieldSources,homeLetter:"",name:"",
    theme: "aurora", recipient: "", title: "", note: "", meta: "", cta: "",
    player: "alpha", assignment: "",
  }]]);
});

test("直达编辑只提交目标变化，切换首跳保留网页草稿，另存前清除密码",async()=>{
  invitations=[invitation({title:"已发网页标题",recipient:"已有称呼",theme:"frost",note:"保留寄语",revision:8})];
  await click(playerButton("alpha"));
  assert.ok(radio("direct").checked && radio("short").checked);
  await click(button("编辑"));
  assert.equal(inviteField("title"),null);
  await click(radio("A_2"));
  await click(button("保存原短链"));
  await click(button("确认保存"));
  const patch=writes()[0][2];
  assert.deepEqual(Object.keys(patch).sort(),["assignment","expectedVersion","requestId"]);
  assert.equal(patch.expectedVersion,8);
  assert.equal(patch.assignment,"A_2");
  assert.equal(invitations[0].note,"保留寄语");
  await click(radio("custom"));
  assert.equal(inviteField("title").value,"已发网页标题");
  await fill("自定义网页标题",inviteField("title"));
  await click(radio("direct"));
  await click(radio("custom"));
  assert.equal(inviteField("title").value,"自定义网页标题");
  await fill(secret);
  await click(button("另存为新短链"));
  assert.equal(password().value,"");
  await click(button("另存为新短链"));
  assert.equal(writes()[1][1],"POST");
  assert.equal(writes()[1][2].title,"自定义网页标题");
  assert.ok(!JSON.stringify(writes()).includes(secret));
});

test("不确定的新建重试保留相同请求标识，账号预填与管理归属独立",async()=>{
  const save=writeInvitation;
  let first=true;
  writeInvitation=(body,path)=>{
    if(first){first=false;throw new TypeError("interrupted");}
    return save(body,path);
  };
  await click(playerButton("alpha"));
  await fill(secret);
  const prefill=drawer().querySelector('input[type="checkbox"]');
  await click(prefill);
  assert.equal(password().value,"");
  assert.equal(password().disabled,true);
  await click(button("保存并生成链接"));
  assert.match(drawer().textContent,/结果未确认/);
  await click(button("保存并生成链接"));
  const [firstWrite,secondWrite]=writes();
  assert.deepEqual(firstWrite,secondWrite);
  assert.ok(firstWrite[2].requestId);
  assert.equal(firstWrite[2].player,"alpha");
  assert.equal(firstWrite[2].fieldSources.account,"off");
  assert.ok(!JSON.stringify(firstWrite).includes(secret));
  assert.equal(link().value,"https://starward.sitkin.top/nfc/invite?v=1&code=NFc-Alpha1");
});

test("长固定文案必须在写库前校验两个入口，云端文案不占用卡片空间",async()=>{
  const {configuration,initialSources}=await vite.ssrLoadModule("/src/game/invitation-config.ts");
  const text={mode:"direct",theme:"letter",note:"星".repeat(160),meta:"星".repeat(48),title:"星".repeat(40)};
  const fixed={...initialSources(true),note:"link",title:"link",meta:"link"};
  assert.throws(()=>configuration(text,players[0],fixed),/2048/);
  assert.equal(configuration(text,players[0],initialSources(true)).note,text.note);
  assert.deepEqual(writes(),[]);
});
