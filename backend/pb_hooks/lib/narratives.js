const r = require(`${__hooks}/lib/rules.js`);
const traditionalLetterVariants = ["modern", "classical", "magic"];
const letterVariants = [
  ...traditionalLetterVariants,
  "aurora",
  "editorial",
  "celestial",
  "celadon",
  "nocturne",
  "postmark",
];
const coverMetaFields = {
  badge: ["封面签标", 16],
  seal: ["印章或印戳主文", 12],
  footer: ["底栏落款或角签", 24],
  lead: ["封面引语", 40],
  route: ["寄件或启封行", 32],
  stampCenter: ["邮戳中行文字", 16],
  stampBottom: ["邮戳下行文字", 12],
};

function normalizeCoverMeta(input) {
  if (input == null) return;
  const source = r.object(input, "封面装帧文案");
  const keys = Object.keys(source);
  if (keys.some((key) => !Object.prototype.hasOwnProperty.call(coverMetaFields, key)))
    r.fail("INVALID_INPUT", "封面装帧文案包含不支持的字段");
  const coverMeta = {};
  for (const key of keys) {
    const [label, maxLength] = coverMetaFields[key];
    const text = r.text(source[key] || "", label, maxLength, false);
    if (text) coverMeta[key] = text;
  }
  return Object.keys(coverMeta).length ? coverMeta : undefined;
}

function openingHint(variant, value) {
  const hint = r.text(value || "", "开启提示", 200, false);
  if (traditionalLetterVariants.includes(variant))
    return hint || "点击开启信件";
  return hint ? value : "";
}

function payload(kind, input) {
  const p = r.object(input, "叙事内容");
  const wearable = require("./wearable-profile.js");
  const wearableLine = wearable.singleLine(p.wearableLine, "腕上共振短句", 16);
  const wearableIcon = wearable.optionalIcon(p.wearableIcon);
  const halo = p.wearableHaloColor ?? "";
  if (halo !== "" && (typeof halo !== "string" || !/^#[0-9a-fA-F]{6}$/.test(halo)))
    r.fail("INVALID_INPUT", "腕上外环颜色应为 # 加六位十六进制色值");
  const companion = wearableLine ? { wearableLine } : {};
  if (wearableLine && wearableIcon) companion.wearableIcon = wearableIcon;
  if (wearableLine && halo) companion.wearableHaloColor = halo.toUpperCase();
  const mainAudioUrl = r.safeUrl(p.mainAudioUrl || "");
  if (kind === "letter") {
    if (!letterVariants.includes(p.variant))
      r.fail("INVALID_INPUT", "信件样式无效");
    const paragraphs = r.list(p.paragraphs, "信件段落", 100).map((item) => {
      r.object(item, "信件段落");
      const align = item.align || "left";
      if (!["left", "center", "right", "top", "bottom"].includes(align))
        r.fail("INVALID_INPUT", "段落对齐方式无效");
      return {
        content: r.text(item.content, "段落文字", 16000),
        align,
        delayMs: r.integer(item.delayMs ?? 0, "段落延迟", 0, 600000),
        audioUrl: r.safeUrl(item.audioUrl || ""),
      };
    });
    if (!paragraphs.length) r.fail("INVALID_INPUT", "请添加至少一段信件内容");
    const coverMeta = normalizeCoverMeta(p.coverMeta);
    return {
      ...companion,
      variant: p.variant,
      description: r.text(p.description || "", "说明", 2000, false),
      hintText: openingHint(p.variant, p.hintText),
      paragraphs,
      backgroundImages: r
        .list(p.backgroundImages || [], "背景图片", 30)
        .map((url) => r.safeUrl(url)),
      pageBackgroundUrl: r.safeUrl(p.pageBackgroundUrl || ""),
      coverImageUrl: r.safeUrl(p.coverImageUrl || ""),
      ...(coverMeta ? { coverMeta } : {}),
      mainAudioUrl,
      typingSpeedMs: r.integer(p.typingSpeedMs ?? 60, "打字间隔", 1, 2000),
    };
  }
  const lines = (items, name) =>
    r.list(items, name, 100).map((item) => {
      r.object(item, name);
      return {
        text: r.text(item.text, name, 16000),
        durationMs: r.integer(item.durationMs ?? 3000, "展示时长", 0, 600000),
        audioUrl: r.safeUrl(item.audioUrl || ""),
      };
    });
  const phrases = lines(p.phrases, "祝福段落");
  if (!phrases.length) r.fail("INVALID_INPUT", "请添加至少一段祝福内容");
  return {
    ...companion,
    phrases,
    closingLines: lines(p.closingLines || [], "谢幕文字"),
    mainAudioUrl,
  };
}
module.exports = { payload };
