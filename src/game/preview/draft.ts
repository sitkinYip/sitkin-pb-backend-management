import type { EditorPreviewDraft } from "../contracts";
import { isLetterVariant } from "../display-labels";
import { cleanLetterCoverMeta } from "../letter-cover";
import { minigamePreviewConfig } from "../minigame-form";
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};
const text = (value: unknown) => (typeof value === "string" ? value : "");
const number = (value: unknown, fallback: number, minimum = 0) =>
  typeof value === "number" && Number.isFinite(value) && value >= minimum
    ? value
    : fallback;
const items = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];
/** 草稿仅传递展示字段，排除答案、操作原因、接收人和凭据。 */
export function previewDraft(
  kind: Exclude<EditorPreviewDraft["kind"], "session">,
  values: unknown,
): EditorPreviewDraft {
  const v = record(values);
  if (kind === "home_letter") {
    const template = v.template === "immersive" || v.template === "invitation" || v.template === "announcement"
      ? v.template : "welcome";
    const heroType = v.heroType === "image" || v.heroType === "video" || v.heroType === "lottie"
      ? v.heroType : "none";
    const playable = heroType === "video" || heroType === "lottie";
    return {
      kind,
      value: {
        template,
        hideTitle: template === "immersive" && v.hideTitle === true,
        themeMode: v.themeMode === "dark" || v.themeMode === "light" ? v.themeMode : "auto",
        title: text(v.title),
        subtitle: text(v.subtitle),
        badgeText: text(v.badgeText),
        heroType,
        heroUrl: heroType === "none" ? "" : text(v.heroUrl),
        heroPosterUrl: playable ? text(v.heroPosterUrl) : "",
        heroLoop: playable && v.heroLoop === true,
        deliveryScope: v.deliveryScope === "global" ? "global" : "lobby",
        triggerMode: v.triggerMode === "direct" ? "direct" : "auto",
        heroMuted: heroType === "video" && (v.heroMuted === undefined ? template === "immersive" : v.heroMuted === true),
        bgmUrl: text(v.bgmUrl),
        bgmLoop: Boolean(text(v.bgmUrl) && v.bgmLoop !== false),
        content: text(v.content),
        buttonText: text(v.buttonText),
        actionUrl: text(v.actionUrl),
        dismissible: v.dismissible !== false,
      },
    };
  }
  if (kind === "reward")
    return {
      kind,
      value: {
        name: text(v.name),
        image: text(v.image),
        description: text(v.description),
        publicInstructions: text(v.publicInstructions),
        claimMethod:
          v.claimMethod === "location" || v.claimMethod === "locker"
            ? v.claimMethod
            : "staff",
      },
    };
  if (kind === "narrative") {
    const p = record(v.payload);
    const narrativeKind = v.kind === "bless" ? "bless" : "letter";
    const coverMeta = narrativeKind === "letter" ? cleanLetterCoverMeta(p.coverMeta) : undefined;
    const line = (value: unknown) => {
      const l = record(value);
      return {
        text: text(l.text),
        audioUrl: text(l.audioUrl),
        durationMs: number(l.durationMs, 3000),
      };
    };
    return {
      kind,
      value: {
        id: "editor-narrative",
        kind: narrativeKind,
        title: text(v.title),
        payload: {
          from: text(p.from),
          mainAudioUrl: text(p.mainAudioUrl),
          ...(narrativeKind === "letter"
            ? {
                variant: isLetterVariant(p.variant) ? p.variant : "modern",
                description: text(p.description),
                hintText: typeof p.hintText === "string" ? p.hintText : "",
                typingSpeedMs: number(p.typingSpeedMs, 60, 1),
                pageBackgroundUrl: text(p.pageBackgroundUrl),
                coverImageUrl: text(p.coverImageUrl),
                ...(coverMeta ? { coverMeta } : {}),
                backgroundImages: items(p.backgroundImages).filter(
                  (url): url is string => typeof url === "string",
                ),
                paragraphs: items(p.paragraphs).map((value) => {
                  const paragraph = record(value);
                  return {
                    content: text(paragraph.content),
                    audioUrl: text(paragraph.audioUrl),
                    delayMs: number(paragraph.delayMs, 0),
                    align: ["center", "right", "top", "bottom"].includes(
                      text(paragraph.align),
                    )
                      ? text(paragraph.align)
                      : "left",
                  };
                }),
              }
            : {
                phrases: items(p.phrases).map(line),
                closingLines: items(p.closingLines).map(line),
              }),
        },
      },
    };
  }
  if (kind === "notification")
    return {
      kind,
      value: {
        title: text(v.title),
        content: text(v.content),
        popupTitle: text(v.popupTitle),
        buttonText: text(v.buttonText),
      },
    };
  const questionKind = v.kind === "minigame" || v.kind === "choice" ? v.kind : "text";
  return {
    kind,
    value: {
      id: "editor-question",
      kind: questionKind,
      title: text(v.title),
      placeholder: questionKind === "minigame" ? "" : text(v.placeholder),
      content: items(v.content).map((item) => {
        const b = record(item);
        return {
          text: text(b.text),
          hint: text(b.hint),
          imageUrl: text(b.imageUrl),
          videoUrl: text(b.videoUrl),
          imageUrls: items(b.imageUrls).filter(
            (url): url is string => typeof url === "string",
          ),
        };
      }),
      options: questionKind === "minigame" ? [] : items(v.options).map((item) => {
        const o = record(item);
        return {
          key: text(o.key),
          text: text(o.text),
          imageUrl: text(o.imageUrl),
          videoUrl: text(o.videoUrl),
        };
      }),
      ...(questionKind === "minigame" ? { minigame: minigamePreviewConfig(v.minigame) } : {}),
    },
  };
}
