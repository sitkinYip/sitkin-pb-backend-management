import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { inspect } from "node:util";
import { Window } from "happy-dom";
import jsQR from "jsqr";
import { createServer } from "vite";
import { parseNfcEntryUrl } from "../src/game/nfc-entry.ts";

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
let root, calls, readAssignments, copies;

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
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push([url, init.method, init.body]);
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
const link = () => document.getElementById("nfc-entry-link");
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
      window.HTMLInputElement.prototype,
      "value",
    ).set.call(input, value);
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
}
async function expectPasswordError(message) {
  const feedback = () =>
    document.getElementById("nfc-entry_initialPassword_help")?.textContent ??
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
function checkDefaults() {
  assert.ok(includeAccount().checked);
  assert.equal(password().value, "");
  assert.equal(password().type, "password");
  assert.equal(password().disabled, false);
  assert.equal(document.querySelector('input[type="radio"]'), radio(""));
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
    ...fields,
  });
  const result = drawer().querySelector(".admin-nfc-result");
  assert.equal(result.querySelector("strong").textContent, "包含：" + summary);
  assert.match(
    result.textContent,
    new RegExp(`占 ${Buffer.byteLength(uri)} 个 UTF-8 字节`),
  );
  const { pixels, size } = rasters.get(result.querySelector("canvas"));
  assert.equal(jsQR(pixels, size, size)?.data, uri);
}

test("P07 the decoded local QR, displayed link and explicit clipboard copy match byte for byte", async () => {
  await click(playerButton("alpha"));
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
  const expected = [
    [api + "/api/questions/v1/admin/catalog", "GET", undefined],
    [api + "/api/questions/v1/admin/assignments", "GET", undefined],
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
  checkDefaults();
  await generate("A_1");
  await click(document.querySelector('[aria-label="显示临时密码"]'));
  await click(button("关闭"));
  assert.equal(drawer(), null);
  assert.equal(document.activeElement, playerButton("alpha"));
  await click(playerButton("alpha"));
  checkDefaults();
  await generate("A_2");
  await click(includeAccount());
  await click(button("生成链接"));
  await click(playerButton("bravo"));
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
  checkDefaults();
  await generate("A_1");
  await act(() => root.unmount());
  assert.equal(drawer(), null);
  await mount({ strict: true });
  await click(playerButton("alpha"));
  checkDefaults();
  await click(button("生成链接"));
  checkCard({ account: "demo_alpha" }, "玩家账号（不含密码）");
});

test("P08/P09 assignments are player-scoped; failed, empty and late reads cannot enable an old target", async () => {
  const pending = Promise.withResolvers();
  readAssignments = () => pending.promise;
  await click(playerButton("alpha"));
  assert.match(drawer().textContent, /正在加载/);
  await click(button("生成链接"));
  checkCard({ account: "demo_alpha" }, "玩家账号（不含密码）");
  readAssignments = () => response({ error: { message: secret } }, 503);
  await click(playerButton("bravo"));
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
        task("offline", "alpha", { sessionStatus: "archived" }),
        task("draft", "alpha", { sessionStatus: "draft" }),
        task("expired", "alpha", { endsAt: "2000-01-01T00:00:00Z" }),
        task("completed", "alpha", { status: "completed" }),
        task("future", "alpha", { startsAt: "2099-01-01T00:00:00Z" }),
        task("foreign", "bravo"),
      ],
    });
  await click(playerButton("alpha"));
  for (const [id, reason] of [
    ["cancelled", "已撤回"],
    ["offline", "已下线"],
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
  await expectPasswordError(/10～71/);
  assert.equal(link(), null);
  await fill("Demo\u0085Password2026");
  await click(button("生成链接"));
  await expectPasswordError(/控制字符/);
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
  await expectPasswordError(/不能包含换行符/);
});

test("P09 a late 401 for the previous administrator cannot close the next administrator's drawer", async () => {
  const pending = Promise.withResolvers();
  readAssignments = () => pending.promise;
  await click(playerButton("alpha"));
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
  checkDefaults();
  await act(async () => pending.resolve(response({}, 401)));
  assert.equal(pb.authStore.token, "other-token");
  assert.ok(radio("B_1"));
  assert.equal(radio("A_1"), undefined);
  assert.equal(password().value, "");
});
