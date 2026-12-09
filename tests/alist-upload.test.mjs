import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

let vite;
let alistService;
let alistSession;
let mediaTypes;

before(async () => {
  // Load the actual browser service with Vite's import.meta.env handling.
  // No dev port, local env files, credentials or real Alist requests are used.
  vite = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    configFile: false,
    envFile: false,
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  ({ alistService, mediaTypes } = await vite.ssrLoadModule("/src/services/alist.ts"));
  ({ alistSession } = await vite.ssrLoadModule(
    "/src/services/alist-session.ts",
  ));
});

after(async () => {
  await vite?.close();
});

function fixture(t, { token = "test-token", response } = {}) {
  const descriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "localStorage",
  );
  const storage = new Map(
    token
      ? [
          ["alist_token", token],
          ["alist_username", "tester"],
        ]
      : [],
  );
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
  });
  t.after(() => {
    if (descriptor)
      Object.defineProperty(globalThis, "localStorage", descriptor);
    else delete globalThis.localStorage;
  });
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({ url, ...options });
    return typeof response === "function"
      ? response(url, options)
      : Response.json(response ?? { code: 200, data: null });
  });
  return calls;
}

test("Chinese image names are replaced before upload; CDN URL uses the same name", async (t) => {
  const calls = fixture(t);
  const file = new File(["image-bytes"], "关卡背景 图 #1.PNG", {
    type: "image/png",
  });
  const result = await alistService.uploadFile(file, "img");
  assert.match(result.filename, /^[a-f0-9]{32}\.png$/);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, "PUT");
  assert.match(calls[0].url, /\/api\/fs\/put$/);
  assert.equal(
    calls[0].headers["File-Path"],
    encodeURIComponent(alistService.getUploadPath(result.filename, "img")),
  );
  assert.equal(result.url, alistService.getPublicUrl(result.filename, "img"));
  assert.equal(calls[0].headers["Content-Type"], "image/png");
  assert.equal(calls[0].headers["As-Task"], undefined);
  assert.equal(calls[0].body, file);
  assert.equal(file.name, "关卡背景 图 #1.PNG");
  assert.equal(await file.text(), "image-bytes");
});

const lottieJson = JSON.stringify({ v: "5.13.0", fr: 30, ip: 0, op: 90, layers: [] });

test("Lottie 使用独立目录，合法 JSON 以上传原字节和正确类型写入", async (t) => {
  const calls = fixture(t);
  const directory = process.env.VITE_OSS_PATH_LOTTIE || "lottie";
  assert.deepEqual(mediaTypes.lottie, {
    label: "Lottie 动效", accept: ".json,application/json", directory,
  });
  const file = new File([lottieJson], "星轨 入场 #1.JSON");
  const uploaded = await alistService.uploadFile(file, "lottie");
  assert.match(uploaded.filename, /^[a-f0-9]{32}\.json$/);
  const path = alistService.getUploadPath(uploaded.filename, "lottie");
  assert(path.endsWith("/" + directory + "/" + uploaded.filename));
  assert.equal(uploaded.url, alistService.getPublicUrl(uploaded.filename, "lottie"));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].headers["Content-Type"], "application/json");
  assert.equal(decodeURIComponent(calls[0].headers["File-Path"]), path);
  assert.equal(await calls[0].body.text(), lottieJson);
});

test("Lottie 在上传之前拒绝错误扩展名、非法 JSON 和无效动画字段", async (t) => {
  const calls = fixture(t);
  for (const [name, body, message] of [
    ["星轨.txt", lottieJson, /\.json 格式/],
    ["星轨.json", "{", /不是有效的 JSON/],
    ["普通配置.json", "{}", /字段缺失或无效/],
    ["零帧率.json", lottieJson.replace('"fr":30', '"fr":0'), /字段缺失或无效/],
    ["倒序帧.json", lottieJson.replace('"op":90', '"op":0'), /字段缺失或无效/],
    ["无图层.json", lottieJson.replace('"layers":[]', '"layers":{}'), /字段缺失或无效/],
  ]) {
    await assert.rejects(alistService.uploadFile(new File([body], name), "lottie"), message);
  }
  assert.equal(calls.length, 0);
});

test("Lottie 目录缺失时提示配置路径，存在时筛除非 JSON 资源", async (t) => {
  const files = ["星轨.JSON", "封面.png"].map((name) => ({ name, is_dir: false, size: 2, modified: "" }));
  let missing = true;
  const calls = fixture(t, {
    response: () => Response.json(missing
      ? { code: 500, message: "failed to get dir: object not found" }
      : { code: 200, data: { content: files, write: true } }),
  });
  await assert.rejects(alistService.listDirectory("lottie"), { code: 404, message: /Lottie 动效目录不存在.*创建/ });
  await assert.rejects(alistService.uploadFile(new File([lottieJson], "星轨.json"), "lottie"),
    { code: 404, message: /Lottie 动效目录不存在.*创建/ });
  const listed = JSON.parse(calls[0].body).path;
  assert.equal(listed, alistService.getUploadPath("demo.json", "lottie").replace(/\/demo\.json$/, ""));
  missing = false;
  assert.deepEqual((await alistService.listDirectory("lottie")).files, [files[0]]);
});

test("same-name uploads, including English names, get different object keys", async (t) => {
  fixture(t);
  const file = new File(["bytes"], "photo.jpg", { type: "image/jpeg" });
  const results = await Promise.all(
    Array.from({ length: 100 }, () => alistService.uploadFile(file, "img")),
  );
  assert.equal(new Set(results.map((item) => item.filename)).size, 100);
  assert(results.every((item) => /^[a-f0-9]{32}\.jpg$/.test(item.filename)));
});

test("extensions are normalized, with MIME fallback for missing or unsafe suffixes", async (t) => {
  const calls = fixture(t);
  for (const [name, mime, type, extension] of [
    ["片段.最终版.MP4", "video/mp4", "video", "mp4"],
    ["配音.MP3", "audio/mpeg", "audio", "mp3"],
    ["封面", "image/webp", "img", "webp"],
    ["背景.图片", "image/png", "img", "png"],
    ["背景.", "image/jpeg", "img", "jpg"],
    ["图.svg+xml", "image/svg+xml", "img", "svg"],
    ["clip", "video/quicktime", "video", "mov"],
    ["录音", "audio/mp4", "audio", "m4a"],
    ["截图.PNG", "", "img", "png"],
    ["未知", "", "img", "bin"],
    ["未知", "constructor", "img", "bin"],
    ["x.png?x=1#片段", "image/png", "img", "png"],
    ["文件.abcdefghijklmnop", "", "img", "bin"],
  ]) {
    const result = await alistService.uploadFile(
      new File(["bytes"], name, { type: mime }),
      type,
    );
    assert.match(result.filename, new RegExp(`^[a-f0-9]{32}\\.${extension}$`));
    assert.equal(
      decodeURIComponent(calls.at(-1).headers["File-Path"]),
      alistService.getUploadPath(result.filename, type),
    );
    assert.equal(result.url, alistService.getPublicUrl(result.filename, type));
    assert.equal(result.taskId, undefined);
  }
});

test("renaming works without crypto.randomUUID on the HTTP development domain", async (t) => {
  fixture(t);
  t.mock.method(globalThis.crypto, "randomUUID", () => {
    throw new Error("randomUUID must not be required");
  });
  const result = await alistService.uploadFile(
    new File(["x"], "中文.png"),
    "img",
  );
  assert.match(result.filename, /^[a-f0-9]{32}\.png$/);
});

test("large uploads keep task IDs and confirm the exact renamed object if the task is unavailable", async (t) => {
  const calls = fixture(t, {
    response: { code: 200, data: { task: { id: "upload-task" } } },
  });
  const file = new File(["bytes"], "影片.MP4", { type: "video/mp4" });
  // Avoid allocating 50 MB while still exercising the exact size boundary.
  Object.defineProperty(file, "size", { value: 50 * 1024 * 1024 + 1 });
  const result = await alistService.uploadFile(file, "video");
  assert.equal(result.taskId, "upload-task");
  assert.equal(calls[0].headers["As-Task"], "true");
  assert.match(result.filename, /^[a-f0-9]{32}\.mp4$/);
  assert.equal(result.url, alistService.getPublicUrl(result.filename, "video"));

  fastPolling(t);
  const seen = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    seen.push(new URL(url).pathname);
    if (url.includes("/info?tid=upload-task"))
      return Response.json({ code: 404, message: "task not found" });
    assert.equal(
      JSON.parse(opts.body).path,
      alistService.getUploadPath(result.filename, "video"),
    );
    return Response.json({
      code: 200,
      data: { name: result.filename, is_dir: false },
    });
  });
  assert.equal(
    await alistService.waitForUpload(
      result,
      "video",
      new AbortController().signal,
    ),
    true,
  );
  assert.deepEqual(seen, ["/api/task/upload/info", "/api/fs/get"]);
});

test("exactly 50 MB remains synchronous", async (t) => {
  const calls = fixture(t);
  const file = new File(["bytes"], "视频.mp4");
  Object.defineProperty(file, "size", { value: 50 * 1024 * 1024 });
  const result = await alistService.uploadFile(file, "video");
  assert.equal(calls[0].headers["As-Task"], undefined);
  assert.equal(result.taskId, undefined);
});

test("logged-out uploads do not send a request", async (t) => {
  const calls = fixture(t, { token: null });
  await assert.rejects(
    alistService.uploadFile(new File(["x"], "a.png"), "img"),
    {
      message: "请先登录",
    },
  );
  assert.equal(calls.length, 0);
});

test("Alist errors are surfaced without returning a CDN URL", async (t) => {
  fixture(t, { response: { code: 500, message: "storage unavailable" } });
  await assert.rejects(
    alistService.uploadFile(new File(["x"], "a.png"), "img"),
    {
      message: "storage unavailable",
    },
  );
});

function fastPolling(t) {
  t.mock.method(globalThis, "setTimeout", (callback) => {
    queueMicrotask(callback);
    return 0;
  });
}

test("existing special filenames are encoded as a single CDN path segment, new uploads preserve only the safe extension", async (t) => {
  const calls = fixture(t);
  const name = "开 场+50% #1?🎬.MP4";
  const publicLink = new URL(alistService.getPublicUrl(name, "video"));
  assert.equal(publicLink.hash + publicLink.search, "");
  assert.equal(decodeURIComponent(publicLink.pathname.split("/").at(-1)), name);
  assert.match(alistService.getPublicUrl("原%2F片.png", "img"), /%252F/);
  const result = await alistService.uploadFile(
    new File(["same bytes"], name, { type: "video/mp4" }),
    "video",
  );
  assert.match(result.filename, /^[a-f0-9]{32}\.mp4$/);
  assert.equal(calls[0].body.name, name);
  assert.equal(await calls[0].body.text(), "same bytes");
});

test("cached credentials are verified by /me; HTTP and envelope 401 expire the whole AList session", async (t) => {
  const calls = fixture(t);
  for (const reject of [
    () => new Response("login required", { status: 401 }),
    () => Response.json({ code: 401 }),
  ]) {
    localStorage.setItem("alist_token", "cached-token");
    t.mock.method(globalThis, "fetch", async (url, opts) => {
      calls.push({ url, ...opts });
      return url.endsWith("/api/me")
        ? Response.json({ code: 200, data: { username: "tester", role: 0 } })
        : reject();
    });
    await alistSession.verify();
    assert.equal(alistSession.snapshot().status, "connected");
    assert.equal(calls.at(-1).headers.Authorization, "cached-token");
    await assert.rejects(alistService.listDirectory("img"), { code: 401 });
    assert.equal(alistSession.snapshot().status, "expired");
    assert.equal(localStorage.getItem("alist_token"), null);
  }
});

test("directory permission and upstream token failures leave the AList login intact; a lost connection can recover", async (t) => {
  fixture(t);
  const me = () =>
    Response.json({ code: 200, data: { username: "tester", role: 0 } });
  t.mock.method(globalThis, "fetch", async () => me());
  await alistSession.verify();
  for (const [code, message] of [
    [403, "Permission denied"],
    [500, "upstream storage token is expired"],
  ]) {
    t.mock.method(globalThis, "fetch", async () =>
      Response.json({ code, message }),
    );
    await assert.rejects(alistService.listDirectory("video"), { code });
    assert.equal(alistSession.snapshot().status, "connected");
  }
  t.mock.method(globalThis, "fetch", async () => {
    throw new TypeError("Network error");
  });
  await alistSession.verify();
  assert.equal(alistSession.snapshot().status, "unavailable");
  assert.ok(localStorage.getItem("alist_token"));
  t.mock.method(globalThis, "fetch", async () => me());
  await alistSession.verify();
  assert.equal(alistSession.snapshot().status, "connected");
});

test("overlapping identity checks coalesce; an old 401 cannot clear credentials from another tab", async (t) => {
  let finish;
  const calls = fixture(t, {
    response: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  const first = alistSession.verify();
  const second = alistSession.verify();
  assert.equal(first, second);
  assert.equal(calls.length, 1);
  localStorage.setItem("alist_token", "other-tab");
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ code: 200, data: { username: "next", role: 0 } }),
  );
  await alistSession.verify();
  finish(Response.json({ code: 401 }));
  await first;
  assert.equal(localStorage.getItem("alist_token"), "other-tab");
  assert.equal(alistSession.snapshot().username, "next");
});

test("a guest identity or a disabled identity cannot appear connected", async (t) => {
  fixture(t);
  for (const user of [
    { username: "visitor", role: 1 },
    { username: "visitor", role: [1] },
    { username: "tester", role: 0, disabled: true },
  ]) {
    localStorage.setItem("alist_token", "cached");
    t.mock.method(globalThis, "fetch", async () =>
      Response.json({ code: 200, data: user }),
    );
    await alistSession.verify();
    assert.equal(alistSession.snapshot().status, "expired");
  }
});

test("background uploads only complete on confirmed success; failure, timeout and abort are distinct", async (t) => {
  const receipt = { filename: "a.mp4", taskId: "t", url: "/a.mp4" };
  let state = 2;
  fixture(t, {
    response: () => Response.json({ code: 200, data: { id: "t", state } }),
  });
  t.mock.method(globalThis, "fetch", async (url) =>
    Response.json({
      code: 200,
      data: url.endsWith("/me") ? { username: "tester" } : { id: "t", state },
    }),
  );
  await alistSession.verify();
  fastPolling(t);
  for (state of [2, "succeeded"])
    assert.equal(
      await alistService.waitForUpload(
        receipt,
        "video",
        new AbortController().signal,
      ),
      true,
    );
  for (state of [4, 7, "canceled", "failed"])
    await assert.rejects(
      alistService.waitForUpload(
        receipt,
        "video",
        new AbortController().signal,
      ),
      { code: 422 },
    );
  state = "running";
  let time = 0;
  t.mock.method(Date, "now", () => (time += 45_000));
  assert.equal(
    await alistService.waitForUpload(
      receipt,
      "video",
      new AbortController().signal,
    ),
    false,
  );
  const stopped = new AbortController();
  stopped.abort();
  await assert.rejects(
    alistService.waitForUpload(receipt, "video", stopped.signal),
    { name: "AbortError" },
  );
});

test("an async upload with no task ID must confirm its own object before handing back its link", async (t) => {
  let receipt;
  const calls = fixture(t, {
    response: (url) =>
      Response.json({
        code: 200,
        data: url.endsWith("/get")
          ? { name: receipt.filename, is_dir: false }
          : null,
      }),
  });
  const file = new File(["test"], "庆典 #1.mp4");
  Object.defineProperty(file, "size", { value: 51 * 1024 * 1024 });
  receipt = await alistService.uploadFile(file, "video");
  assert.equal(receipt.confirmByPath, true);
  fastPolling(t);
  assert.equal(
    await alistService.waitForUpload(
      receipt,
      "video",
      new AbortController().signal,
    ),
    true,
  );
  assert.deepEqual(
    calls.map((c) => new URL(c.url).pathname),
    ["/api/fs/put", "/api/fs/get"],
  );
  assert.equal(
    JSON.parse(calls[1].body).path,
    alistService.getUploadPath(receipt.filename, "video"),
  );
});

test("an interrupted PUT checks its assigned filename without sending the bytes a second time", async (t) => {
  let filename;
  const calls = fixture(t, {
    response: (url, options) => {
      if (url.endsWith("/put")) {
        filename = decodeURIComponent(options.headers["File-Path"])
          .split("/")
          .at(-1);
        throw new TypeError("Connection interrupted after upload");
      }
      return Response.json({
        code: 200,
        data: url.endsWith("/me")
          ? { username: "tester" }
          : { name: filename, is_dir: false },
      });
    },
  });
  const receipt = await alistService.uploadFile(
    new File(["x"], "🙂 #1.png"),
    "img",
  );
  assert.equal(receipt.interrupted, true);
  assert.equal(receipt.filename, filename);
  fastPolling(t);
  assert.equal(
    await alistService.waitForUpload(
      receipt,
      "img",
      new AbortController().signal,
    ),
    true,
  );
  assert.equal(calls.filter((c) => c.method === "PUT").length, 1);
});

test("expiry detected elsewhere interrupts a pending upload as a login challenge and permits checking the same task", async (t) => {
  const entered = Promise.withResolvers();
  const oldResponse = Promise.withResolvers();
  let expired = false,
    hold = true;
  const calls = fixture(t, {
    response: (url) => {
      if (url.endsWith("/me"))
        return Response.json({
          code: expired ? 401 : 200,
          data: { username: "tester" },
        });
      if (hold) {
        entered.resolve();
        return oldResponse.promise;
      }
      return Response.json({ code: 200, data: { id: "submitted", state: 2 } });
    },
  });
  await alistSession.verify();
  const receipt = { taskId: "submitted", filename: "a.mp4", url: "/a.mp4" };
  fastPolling(t);
  const checking = alistService.waitForUpload(
    receipt,
    "video",
    new AbortController().signal,
  );
  await entered.promise;
  expired = true;
  await alistSession.verify();
  oldResponse.resolve(
    Response.json({ code: 200, data: { id: "submitted", state: 2 } }),
  );
  await assert.rejects(checking, { code: 401 });
  hold = expired = false;
  localStorage.setItem("alist_token", "reconnected");
  await alistSession.verify();
  assert.equal(
    await alistService.waitForUpload(
      receipt,
      "video",
      new AbortController().signal,
    ),
    true,
  );
  assert.equal(calls.filter((c) => c.method === "PUT").length, 0);
});

test("delayed business-account changes in another tab preserve the new owner's credentials and clear unrelated ones", async (t) => {
  fixture(t, { response: { code: 200, data: { username: "verified" } } });
  let owner = "previous-admin";
  const readOwner = () => owner;
  alistSession.bindOwner(readOwner);
  assert.equal(localStorage.getItem("alist_admin_owner"), owner);
  await alistSession.verify();
  // A background tab wakes after the foreground tab finished both account changes.
  owner = "new-admin";
  localStorage.setItem("alist_admin_owner", owner);
  localStorage.setItem("alist_token", "new-resource-session");
  alistSession.bindOwner(readOwner);
  await alistSession.verify();
  assert.equal(localStorage.getItem("alist_token"), "new-resource-session");
  assert.equal(alistSession.snapshot().status, "connected");
  owner = "unrelated-admin";
  alistSession.bindOwner(readOwner);
  assert.equal(localStorage.getItem("alist_token"), null);
  assert.equal(alistSession.snapshot().status, "disconnected");
});
