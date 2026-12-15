import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

globalThis.__hooks = fileURLToPath(new URL("../pb_hooks", import.meta.url));
const require = createRequire(import.meta.url);
const { ack, frequencyAllows, supportedTemplates } = require("../pb_hooks/lib/home-letters.js");

test("未协商仅支持旧模板，声明列表取精确交集并去重", () => {
  for (const header of [undefined, "", " "])
    assert.deepEqual([...supportedTemplates(header)], ["welcome", "invitation", "announcement"]);
  assert.deepEqual([...supportedTemplates(" immersive,unknown, welcome,immersive")], ["immersive", "welcome"]);
  assert.equal(supportedTemplates("unknown").size, 0);
});

test("不可关闭的信件拒绝新 dismiss，原回执重试不写入也不重复计数", () => {
  const record = (fields) => ({
    id: fields.id,
    get: (key) => fields[key],
    getString: (key) => fields[key] ?? "",
    getBool: (key) => fields[key] === true,
  });
  const receipt = { id: "receipt", letter: "letter", viewCount: 1,
    lastViewedAt: "2026-12-15T00:00:00Z", lastRequestId: "previous", lastAction: "dismiss" };
  const rows = {
    game_players: record({ id: "player", status: "active" }),
    game_home_letters: record({ id: "letter", audienceType: "all", status: "published", dismissible: false }),
    game_home_letter_views: record(receipt),
  };
  const app = {
    runInTransaction: (run) => run(app),
    findCollectionByNameOrId: (key) => rows[key],
    findRecordsByFilter: (key) => [rows[key]],
    save: () => assert.fail("回执不应写入"),
  };
  const event = { app, auth: { id: "player", collection: () => ({ name: "game_players" }) } };
  assert.throws(() => ack(event, "letter", { action: "dismiss", requestId: "new" }),
    { businessCode: "INVALID_INPUT", status: 400, message: /主按钮确认/ });
  const replay = ack(event, "letter", { action: "dismiss", requestId: "previous" });
  assert.equal(replay.id, receipt.id);
  assert.equal(replay.viewCount, 1);
});

const lastViewedAt = "2026-12-09T15:59:59.999Z";
const view = { viewCount: 1, lastViewedAt };
const chinaMidnight = Date.parse("2026-12-09T16:00:00.000Z");

test("一次与每次启动使用不同的回执计数规则", () => {
  assert.equal(frequencyAllows({ frequencyType: "once" }, undefined, chinaMidnight), true);
  assert.equal(frequencyAllows({ frequencyType: "once" }, view, chinaMidnight), false);
  assert.equal(frequencyAllows({ frequencyType: "every_launch" }, view, chinaMidnight), true);
});

test("每日一次在北京时间零点恢复展示", () => {
  const letter = { frequencyType: "daily" };
  assert.equal(frequencyAllows(letter, undefined, chinaMidnight - 1), true);
  assert.equal(frequencyAllows(letter, view, chinaMidnight - 1), false);
  assert.equal(frequencyAllows(letter, view, chinaMidnight), true);
  assert.equal(frequencyAllows(letter, { ...view, lastViewedAt: "2026-12-10T00:00:00+08:00" }, chinaMidnight), false);
});

test("限次和冷却同时生效，等于冷却时长可以展示", () => {
  const letter = { frequencyType: "max_count", maxCount: 2, cooldownHours: 0.5 };
  const boundary = Date.parse(lastViewedAt) + 1_800_000;
  assert.equal(frequencyAllows(letter, undefined, boundary - 1), true);
  assert.equal(frequencyAllows(letter, view, boundary - 1), false);
  assert.equal(frequencyAllows(letter, view, boundary), true);
  assert.equal(frequencyAllows({ ...letter, cooldownHours: 0 }, view, boundary - 1), true);
  assert.equal(frequencyAllows(letter, { ...view, viewCount: 2 }, boundary), false);
});
