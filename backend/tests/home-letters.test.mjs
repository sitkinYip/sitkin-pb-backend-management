import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

globalThis.__hooks = fileURLToPath(new URL("../pb_hooks", import.meta.url));
const require = createRequire(import.meta.url);
const { frequencyAllows } = require("../pb_hooks/lib/home-letters.js");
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
