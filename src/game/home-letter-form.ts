import type { MediaType } from "../services/alist";
import type { AdminHomeLetter, AdminHomeLetterInput, HomeLetterHeroType } from "./contracts";

export type HomeLetterList = { items: AdminHomeLetter[]; supportsDelivery?: boolean };
export type HomeLetterFormValues = Omit<AdminHomeLetterInput, "requestId" | "expectedVersion">;

export const homeLetterDefaults: HomeLetterFormValues = {
  title: "",
  subtitle: "",
  badgeText: "",
  status: "draft",
  template: "welcome",
  deliveryScope: "lobby",
  triggerMode: "auto",
  bgmUrl: "",
  bgmLoop: true,
  heroMuted: false,
  hideTitle: false,
  themeMode: "auto",
  heroType: "none",
  heroUrl: "",
  heroPosterUrl: "",
  heroLoop: false,
  content: "",
  buttonText: "",
  actionUrl: "",
  dismissible: true,
  priority: 0,
  audienceType: "all",
  recipientIds: [],
  frequencyType: "once",
  cooldownHours: 0,
  startsAt: "",
  endsAt: "",
};

export const homeLetterHeroMedia = {
  none: { mediaType: null, hasPlayback: false },
  image: { mediaType: "img", hasPlayback: false },
  video: { mediaType: "video", hasPlayback: true },
  lottie: { mediaType: "lottie", hasPlayback: true },
} satisfies Record<HomeLetterHeroType, { mediaType: MediaType | null; hasPlayback: boolean }>;

export function homeLetterLinkError(value?: string, options: { required?: boolean; internal?: boolean } = {}) {
  if (!value) return options.required ? "请填写主视觉链接" : undefined;
  if (value.length > 2000 || /[\s\\\x00-\x1f\x7f]/.test(value))
    return "链接最长 2000 字符，且不能包含空格、换行或反斜杠";
  if (/^https?:\/\/[^/\s@\\?#]+(?:[/?#][^\s\\]*)?$/i.test(value)) return;
  if (options.internal && /^\/(?!\/|%(?:2f|5c))/i.test(value)) return;
  return options.internal
    ? "请输入以单个 / 开头的站内路径或 HTTP(S) 链接"
    : "请输入可访问的 HTTP(S) 链接";
}

export function homeLetterContentError(values: HomeLetterFormValues) {
  if (values.template === "immersive" && values.hideTitle && (values.heroType ?? "none") === "none" &&
      ![values.content, values.badgeText, values.subtitle].some((value) => value?.trim()))
    return "隐藏页面标题时，请至少设置主视觉、正文、角标或副说明中的一项";
}

export function homeLetterDateError(start?: string, end?: string) {
  if (start && end && Date.parse(start) >= Date.parse(end)) return "结束时间须晚于开始时间";
}

export function homeLetterCountError(count?: number) {
  if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 1)
    return "请输入大于或等于 1 的整数";
}

export function homeLetterCooldownError(hours?: number | null) {
  if (hours != null && (!Number.isFinite(hours) || hours < 0))
    return "请输入大于或等于 0 的冷却小时数";
}

export function toHomeLetterInput(values: HomeLetterFormValues, supportsDelivery = true): AdminHomeLetterInput {
  const heroType = values.heroType ?? "none";
  const { mediaType, hasPlayback } = homeLetterHeroMedia[heroType];
  const selected = values.audienceType === "selected";
  const counted = values.frequencyType === "max_count";
  return {
    title: values.title,
    subtitle: values.subtitle ?? "",
    badgeText: values.badgeText ?? "",
    status: values.status,
    template: values.template,
    ...(supportsDelivery ? {
      deliveryScope: values.deliveryScope ?? "lobby",
      triggerMode: values.triggerMode ?? "auto",
      bgmUrl: values.bgmUrl ?? "",
      bgmLoop: Boolean(values.bgmUrl && (values.bgmLoop ?? true)),
      heroMuted: heroType === "video" && (values.heroMuted ?? values.template === "immersive"),
    } : {}),
    hideTitle: values.template === "immersive" && values.hideTitle === true,
    themeMode: values.themeMode,
    heroType,
    heroUrl: mediaType ? values.heroUrl ?? "" : "",
    heroPosterUrl: hasPlayback ? values.heroPosterUrl ?? "" : "",
    heroLoop: hasPlayback && Boolean(values.heroLoop),
    content: values.content ?? "",
    buttonText: values.buttonText ?? "",
    actionUrl: values.actionUrl ?? "",
    dismissible: values.dismissible,
    priority: values.priority ?? 0,
    audienceType: values.audienceType,
    recipientIds: selected ? values.recipientIds ?? [] : [],
    frequencyType: values.frequencyType,
    maxCount: counted ? values.maxCount : 0,
    cooldownHours: counted ? values.cooldownHours ?? 0 : 0,
    startsAt: values.startsAt ?? "",
    endsAt: values.endsAt ?? "",
    reason: values.reason?.trim(),
  };
}
