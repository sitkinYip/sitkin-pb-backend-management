import assert from "node:assert/strict";
import { test } from "node:test";
import {
  homeLetterContentError, homeLetterCooldownError, homeLetterCountError, homeLetterDateError,
  homeLetterDefaults, homeLetterHeroMedia, homeLetterLinkError, toHomeLetterInput,
} from "../src/game/home-letter-form.ts";
import {
  auditActionLabels, entityLabels, homeLetterAudienceLabels, homeLetterFrequencyLabels,
  homeLetterHeroLabels, homeLetterStatusLabels, homeLetterTemplateLabels, homeLetterThemeLabels,
} from "../src/game/display-labels.ts";

test("在后端完成迁移前，旧版首页信保存不发送新字段", () => {
  const input = toHomeLetterInput({ ...homeLetterDefaults, title: "旧版编辑" }, false);
  for (const key of ["deliveryScope", "triggerMode", "bgmUrl", "bgmLoop", "heroMuted"])
    assert.ok(!Object.hasOwn(input, key));
  assert.equal(input.title, "旧版编辑");
  assert.equal(input.hideTitle, false);
});

test("首页信表单区分可选跳转地址和必填主视觉链接", () => {
  for (const url of ["", "/", "/play/test", "/notifications", "/collections?q=%E6%98%9F", "https://example.test/x", "http://example.test"])
    assert.equal(homeLetterLinkError(url, { internal: true }), undefined, url);
  for (const url of ["//external.test", "/\\external.test", "/%5Cexternal.test", "/%2Fexternal.test", "/a\nb", "/abc\u0000", "javascript:alert(1)", "https://user@external.test", "/" + "a".repeat(2000)])
    assert(homeLetterLinkError(url, { internal: true }), url);
  assert(homeLetterLinkError("", { required: true }));
  assert(homeLetterLinkError("/collections", { required: true }));
  assert.equal(homeLetterLinkError("https://cdn.example.test/hero.json", { required: true }), undefined);
});

test("首页信表单校验有效期顺序、展示次数和冷却小时数", () => {
  const start = "2026-12-09T18:00:00+08:00";
  assert.equal(homeLetterDateError(start, undefined), undefined);
  assert.equal(homeLetterDateError(start, "2026-12-09T10:01:00Z"), undefined);
  assert(homeLetterDateError(start, "2026-12-09T10:00:00Z"));
  assert(homeLetterDateError(start, "2026-12-09T09:59:00Z"));
  for (const count of [undefined, null, 0, -1, 1.1, Infinity]) assert(homeLetterCountError(count));
  assert.equal(homeLetterCountError(1), undefined);
  for (const hours of [undefined, null, 0, 0.5]) assert.equal(homeLetterCooldownError(hours), undefined);
  for (const hours of [-0.1, Infinity, "1"]) assert(homeLetterCooldownError(hours));
});

test("首页信保存裁剪条件字段并阻止回传统计和账号信息", () => {
  const draft = {
    ...homeLetterDefaults,
    title: "试用首页信",
    heroUrl: "https://cdn.example.test/hero.json",
    heroPosterUrl: "https://cdn.example.test/poster.png",
    heroLoop: true,
    recipientIds: ["player-test"],
    maxCount: 2,
    cooldownHours: 0.5,
    reachedPlayers: 8,
    totalViews: 20,
    createdBy: "admin-test",
    reason: " 修改样式  ",
  };
  const cleared = toHomeLetterInput(draft);
  assert.deepEqual([cleared.heroUrl, cleared.heroPosterUrl, cleared.heroLoop], ["", "", false]);
  assert.deepEqual([cleared.recipientIds, cleared.maxCount, cleared.cooldownHours], [[], 0, 0]);
  assert.equal(cleared.reason, "修改样式");
  for (const key of ["reachedPlayers", "totalViews", "createdBy"]) assert(!Object.hasOwn(cleared, key));
  const active = toHomeLetterInput({
    ...draft, heroType: "lottie", audienceType: "selected", frequencyType: "max_count",
  });
  assert.deepEqual([active.heroUrl, active.heroPosterUrl, active.heroLoop], [draft.heroUrl, draft.heroPosterUrl, true]);
  assert.deepEqual([active.recipientIds, active.maxCount, active.cooldownHours], [draft.recipientIds, 2, 0.5]);
});

test("沉浸模板裁剪隐藏标题，并拒绝仅有按钮的空展示", () => {
  const draft = { ...homeLetterDefaults, title: "读屏标题", template: "immersive", hideTitle: true,
    content: "   ", buttonText: "确认", actionUrl: "/rewards" };
  assert.match(homeLetterContentError(draft), /隐藏页面标题/);
  for (const field of ["content", "subtitle", "badgeText"])
    assert.equal(homeLetterContentError({ ...draft, [field]: "可见" }), undefined);
  assert.equal(homeLetterContentError({ ...draft, heroType: "lottie" }), undefined);
  assert.equal(toHomeLetterInput(draft).hideTitle, true);
  for (const template of ["welcome", "invitation", "announcement"]) {
    assert.equal(homeLetterContentError({ ...draft, template }), undefined);
    assert.equal(toHomeLetterInput({ ...draft, template }).hideTitle, false);
  }
});

test("定向首页信独立保存音效与视频偏好，无音频时关闭循环", () => {
  const fields = {
    ...homeLetterDefaults, template: "immersive", heroType: "video",
    deliveryScope: "global", triggerMode: "direct", heroUrl: "https://example.test/scene.mp4",
    bgmUrl: "https://example.test/music.mp3", heroMuted: false,
  };
  const input = toHomeLetterInput(fields);
  assert.equal(input.deliveryScope, "global");
  assert.equal(input.triggerMode, "direct");
  assert.equal(input.bgmUrl, fields.bgmUrl);
  assert.equal(input.bgmLoop, true);
  assert.equal(input.heroMuted, false);
  assert.equal(toHomeLetterInput({ ...fields, bgmLoop: false }).bgmLoop, false);
  assert.equal(toHomeLetterInput({ ...fields, bgmUrl: "" }).bgmLoop, false);
  assert.equal(toHomeLetterInput({ ...fields, heroMuted: undefined }).heroMuted, true);
  assert.equal(toHomeLetterInput({ ...fields, heroType: "image", heroMuted: true }).heroMuted, false);
});

test("Lottie 文件接受 10 MiB 边界并在读取超限文件前拒绝", async () => {
  const { validateLottieFile } = await import("../src/services/lottie.ts");
  const file = { name: "star.json", size: 10 * 1024 * 1024,
    text: async () => JSON.stringify({ v: "5", fr: 30, ip: 0, op: 60, layers: [] }) };
  await validateLottieFile(file);
  await assert.rejects(validateLottieFile({ ...file, size: file.size + 1, text: () => assert.fail() }), /10 MiB/);
});

test("首页信选择项和审计标签都使用运营术语", () => {
  assert.deepEqual(homeLetterTemplateLabels, { welcome: "星遇欢迎礼卡", invitation: "星轨邀请函", announcement: "星闻公告卡", immersive: "极光沉浸玻璃" });
  assert.deepEqual(Object.values(homeLetterThemeLabels), ["跟随应用", "强制暗夜", "强制日间"]);
  assert.deepEqual(Object.values(homeLetterStatusLabels), ["草稿", "已发布", "已归档"]);
  assert.deepEqual(Object.values(homeLetterAudienceLabels), ["全体玩家", "指定玩家"]);
  assert.deepEqual(Object.values(homeLetterFrequencyLabels), ["仅一次", "每日一次", "每次启动", "最多 N 次"]);
  assert.equal(homeLetterHeroLabels.lottie, "Lottie 动效");
  assert.deepEqual(homeLetterHeroMedia.lottie, { mediaType: "lottie", hasPlayback: true });
  assert.equal(entityLabels.game_home_letters, "首页信");
  assert.equal(auditActionLabels.archive_home_letter, "归档首页信");
});
