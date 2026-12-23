import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

globalThis.__hooks = fileURLToPath(new URL("../pb_hooks", import.meta.url));
const require = createRequire(import.meta.url);
const { payload } = require("../pb_hooks/lib/narratives.js");
const paragraphs = [{ content: "信笺正文" }];
const traditional = ["modern", "classical", "magic"];
const literary = ["aurora", "editorial", "celestial", "celadon", "nocturne", "postmark"];

test("九种信件样式保留封面链接，只有传统样式补通用开启提示", () => {
  const coverImageUrl = "https://cdn.example.test/cover.png";
  for (const variant of [...traditional, ...literary]) {
    const input = { variant, paragraphs, coverImageUrl };
    const letter = payload("letter", input);
    assert.equal(letter.variant, variant);
    assert.equal(letter.coverImageUrl, coverImageUrl);
    const fallback = traditional.includes(variant) ? "点击开启信件" : "";
    assert.equal(letter.hintText, fallback);
    for (const hintText of [null, "", "  "])
      assert.equal(payload("letter", { ...input, hintText }).hintText, fallback);
    const custom = traditional.includes(variant) ? "请启封" : "  请启封  ";
    assert.equal(payload("letter", { ...input, hintText: custom }).hintText, custom);
  }
  assert.throws(() => payload("letter", { variant: "unknown", paragraphs }), {
    businessCode: "INVALID_INPUT",
    message: "信件样式无效",
  });
});

test("封面装帧只保留去掉首尾空白后的非空文案，青瓷方印保留完整印文", () => {
  const letter = { variant: "celadon", paragraphs };
  assert.ok(!Object.hasOwn(payload("letter", letter), "coverMeta"));
  for (const coverMeta of [undefined, null, {}, { badge: "", seal: "  ", footer: null }])
    assert.ok(!Object.hasOwn(payload("letter", { ...letter, coverMeta }), "coverMeta"));
  assert.deepEqual(payload("letter", {
    ...letter,
    coverMeta: { badge: "  远山  ", seal: " 𠮷光邮驿 ", footer: "\t", route: " 亲启 " },
  }).coverMeta, { badge: "远山", seal: "𠮷光邮驿", route: "亲启" });
});

test("七项装帧文案分别校验类型和长度，切换样式不改变上限", () => {
  const limits = { badge: 16, seal: 12, footer: 24, lead: 40, route: 32, stampCenter: 16, stampBottom: 12 };
  for (const variant of ["celadon", "postmark"]) {
    for (const [key, limit] of Object.entries(limits)) {
      const save = (value) => payload("letter", { variant, paragraphs, coverMeta: { [key]: value } });
      const full = "星".repeat(limit);
      assert.deepEqual(save(full).coverMeta, { [key]: full });
      for (const value of [full + "海", 1, ["星"]])
        assert.throws(() => save(value), { businessCode: "INVALID_INPUT" });
    }
  }
});

test("装帧必须是对象，拒绝任何未知键，包括与原型同名的键", () => {
  const save = (coverMeta) => payload("letter", { variant: "postmark", paragraphs, coverMeta });
  for (const value of ["", [], 1, false])
    assert.throws(() => save(value), { businessCode: "INVALID_INPUT", message: "封面装帧文案须为对象" });
  for (const key of ["unknown", "Badge", "constructor", "toString", "__proto__"])
    assert.throws(() => save({ badge: "星海", [key]: "" }), {
      businessCode: "INVALID_INPUT",
      message: "封面装帧文案包含不支持的字段",
    });
});

test("信件封面缺省或清空时保存为空串，并拒绝非法链接", () => {
  const letter = { variant: "editorial", paragraphs };
  assert.equal(payload("letter", letter).coverImageUrl, "");
  assert.equal(
    payload("letter", { ...letter, coverImageUrl: "" }).coverImageUrl,
    "",
  );
  assert.throws(
    () =>
      payload("letter", {
        ...letter,
        coverImageUrl: "//cdn.example.test/cover.png",
      }),
    { businessCode: "INVALID_INPUT" },
  );
});

test("腕上共振短句跟随剧情保存，留空移除，过长或多行拒绝", () => {
  const save = wearableLine => payload("letter", { variant: "modern", paragraphs, wearableLine });
  assert.equal(save("  同行  ").wearableLine, "同行");
  assert.equal(save("").wearableLine, undefined);
  assert.throws(() => save("星".repeat(17)));
  assert.throws(() => save("星\n空"));
  assert.equal(payload("bless", { phrases: [{ text: "星" }], wearableLine: "星" }).wearableLine, "星");
});

test("星环颜色可独立于图标设置，自动配色与无短句均不存色值", () => {
  for (const kind of ["letter", "bless"]) {
    const make = (wearableHaloColor, wearableLine = "星海", wearableIcon) =>
      payload(kind, { variant: "modern", paragraphs, phrases: [{ text: "星" }], wearableLine, wearableIcon, wearableHaloColor });
    assert.equal(make("#12bedC").wearableHaloColor, "#12BEDC");
    assert.equal(make("#000000", "同行", "moon").wearableHaloColor, "#000000");
    assert.equal(make("#FFFFFF", "同行", "heart").wearableIcon, "heart");
    assert.deepEqual(make("#92BCEA", ""), make(undefined, ""));
    for (const value of [null, "", undefined]) assert.ok(!Object.hasOwn(make(value), "wearableHaloColor"));
    for (const value of [false, 0, {}, ["#123456"], "#fff", "FF0000", "#12345678", "#123456\n", "var(--c)", "#1g2345"])
      assert.throws(() => make(value), { businessCode: "INVALID_INPUT" });
  }
});

test("信件和祝福都只接受内置的共振图标，缺省不改变原有内容", () => {
  for (const kind of ["letter", "bless"]) {
    const make = (wearableIcon, wearableLine = "星海") =>
      payload(kind, { variant: "modern", paragraphs, phrases: [{ text: "星" }], wearableLine, wearableIcon });
    for (const icon of ["orbit", "heart", "moon", "rings", "compass", "comet", "planet", "letter", "gem", "bloom"]) {
      assert.equal(make(icon).wearableIcon, icon);
      assert.deepEqual(make(icon, ""), make(undefined, ""));
    }
    for (const value of [null, "", undefined]) assert.ok(!Object.hasOwn(make(value), "wearableIcon"));
    for (const value of [true, 23, {}, ["moon"], "../file", "https://example.test/icon.png", "unknown"])
      assert.throws(() => make(value), { businessCode: "INVALID_INPUT" });
  }
});
