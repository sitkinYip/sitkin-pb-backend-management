import type { LetterCoverMeta } from "../interfaces";

export const letterCoverLimits = {
  badge: 16,
  seal: 12,
  footer: 24,
  lead: 40,
  route: 32,
  stampCenter: 16,
  stampBottom: 12,
} satisfies Record<keyof LetterCoverMeta, number>;

export const letterCoverGroups = {
  celadon: {
    title: "青瓷装帧文案（选填，留空使用默认）",
    fields: [
      ["badge", "右侧竖排题签", "默认：星海素笺"],
      ["seal", "方印印字（渲染取首字）", "留空自动取标题首字"],
      ["footer", "右下角小签", "默认：青瓷松烟"],
    ],
  },
  postmark: {
    title: "邮简与邮戳文案（选填，留空使用默认）",
    fields: [
      ["lead", "邮简上方引语", "默认：一封跨越山海的来信"],
      ["badge", "左上邮简标签", "默认：航空邮简"],
      ["route", "左上寄件署名", "默认：星海驿站 · 亲启"],
      ["footer", "左下底栏落款", "默认：星海实寄"],
      ["seal", "邮戳上行文字", "默认：星海邮驿"],
      ["stampCenter", "邮戳中行文字", "默认：STARWARD"],
      ["stampBottom", "邮戳下行文字", "默认：实寄信笺"],
    ],
  },
} as const;

export function cleanLetterCoverMeta(input: unknown): LetterCoverMeta | undefined {
  if (!input || typeof input !== "object" || Array.isArray(input)) return;
  const coverMeta: LetterCoverMeta = {};
  for (const [key, value] of Object.entries(input)) {
    if (!Object.hasOwn(letterCoverLimits, key) || typeof value !== "string") continue;
    const text = value.trim();
    if (text) coverMeta[key as keyof LetterCoverMeta] = text;
  }
  return Object.keys(coverMeta).length ? coverMeta : undefined;
}
