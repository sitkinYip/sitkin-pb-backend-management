import type {
  AdminInvitationItem,
  AdminInvitationInput,
  InvitationSources,
  InvitationField,
  GamePlayer,
} from "./contracts";
import {
  CUSTOM_INVITE_TEXT_FIELDS,
  buildCloudInviteUrl,
  buildShortInviteUrl,
  normalizeCustomInviteText,
  resolveNfcInviteOrigin,
  type CustomInviteConfig,
  type ShortInviteConfig,
} from "./nfc-entry";

export type CardDraft = Omit<CustomInviteConfig, "account"> & {
  mode: "direct" | "custom";
  homeLetter?: string;
  inviteMode: "short" | "offline";
  name?: string;
  includeAccount: boolean;
};
export const fieldLabels: Record<InvitationField, string> = {
  account: "预填账号",
  assignmentId: "派发任务",
  letterId: "首页信",
  theme: "主题",
  to: "称呼",
  title: "主标题",
  note: "寄语",
  meta: "时间或落款",
  cta: "按钮文案",
};
export const fields = Object.keys(fieldLabels) as InvitationField[];
export const sourceLabels = { cloud: "后台配置", link: "写入链接", off: "不使用 / 默认" };
export function initialSources(bound: boolean): InvitationSources {
  return {
    account: bound ? "cloud" : "off",
    assignmentId: "cloud",
    letterId: "cloud",
    theme: "cloud",
    to: "cloud",
    title: "cloud",
    note: "cloud",
    meta: "cloud",
    cta: "cloud",
  };
}
export function draftOf(item?: AdminInvitationItem) {
  return {
    name: item?.name ?? "",
    theme: item?.theme ?? "aurora",
    to: item?.recipient ?? "",
    title: item?.title ?? "",
    note: item?.note ?? "",
    meta: item?.meta ?? "",
    cta: item?.cta ?? "",
    assignmentId: item?.assignment ?? "",
    homeLetter: item?.homeLetter ?? "",
    initialPassword: "",
  };
}

type Settings = Omit<AdminInvitationInput, "requestId" | "to" | "status"> & {
  fieldSources: InvitationSources;
};
const fieldColumn = {
  account: "player",
  assignmentId: "assignment",
  letterId: "homeLetter",
  theme: "theme",
  to: "recipient",
  title: "title",
  note: "note",
  meta: "meta",
  cta: "cta",
} as const;

export function configuration(
  input: CardDraft,
  person: GamePlayer | undefined,
  sources: InvitationSources,
  previous?: AdminInvitationItem,
): Settings {
  const password = input.initialPassword || "";
  const settings: Settings = {
    name: input.name?.trim() ?? "",
    player: person?.id ?? "",
    theme: sources.theme === "off" ? "aurora" : (input.theme ?? "aurora"),
    fieldSources: sources,
    assignment: sources.assignmentId === "off" ? "" : input.assignmentId || "",
    homeLetter: sources.letterId === "off" ? "" : input.homeLetter || "",
  };
  if (!person && sources.account !== "off") throw new Error("请先选择关联玩家。");
  if (password && sources.account === "off") throw new Error("不预填账号时不能携带密码。");
  for (const field of CUSTOM_INVITE_TEXT_FIELDS) {
    const key = field.name;
    settings[key === "to" ? "recipient" : key] =
      sources[key] === "off" ? "" : normalizeCustomInviteText(field, input[key]);
  }
  for (const key of fields) {
    const value = settings[fieldColumn[key]];
    if (sources[key] === "link" && !value)
      throw new Error(fieldLabels[key] + "选择了写入链接，请填写内容或更改来源。");
  }
  if (
    password &&
    [settings.name, settings.recipient, settings.title, settings.note, settings.meta, settings.cta].some(
      (value) =>
        value && (value.includes(password) || (password.trim() && value.includes(password.trim()))),
    )
  )
    throw new Error("管理名称和邀请文案不能包含临时密码。");
  // Validate both paths before saving. A fixed web field can push the exported
  // URI over the limit even when this edit was made in the direct entry mode.
  const account = person?.account.toLowerCase() ?? "";
  const preview: Exportable = {
    ...settings,
    code: previous?.code ?? "0".repeat(10),
    playerAccount: account,
    fixedAccount: account,
    status: "active",
    issues: [],
    loginRevision: previous?.loginRevision ?? 1,
  };
  exportInvitation(preview, true, input.mode === "custom" ? password : "");
  exportInvitation(preview, false, input.mode === "direct" ? password : "");
  return settings;
}

// Select only intentional changes, including source-only changes. Never spread a form into a request.
export function differences(item: AdminInvitationItem, next: Settings) {
  const patch: Partial<AdminInvitationInput> = {};
  const changes: string[] = [];
  const changed: Partial<InvitationSources> = {};
  if (next.name !== item.name) {
    patch.name = next.name;
    changes.push("管理名称 · " + (item.name || "空") + " → " + (next.name || "空"));
  }
  for (const key of fields) {
    const column = fieldColumn[key];
    const before = item.fieldSources[key],
      after = next.fieldSources[key];
    const value = next[column] ?? "";
    if (item[column] === value && before === after) continue;
    if (before !== after) changed[key] = after;
    if (item[column] !== value) Object.assign(patch, { [column]: value });
    const scope = ["account", "assignmentId", "letterId"].includes(key) ? "" : "仅网页 · ";
    const impact =
      after === "link" ? "需重写卡 / 重新分享" : before === "link" ? "原码生效，卡内仍有旧值" : "原码生效";
    changes.push(
      scope +
        fieldLabels[key] +
        " · " +
        sourceLabels[before] +
        "（" +
        (item[column] || "空") +
        "）→ " +
        sourceLabels[after] +
        "（" +
        (value || "空") +
        "） · " +
        impact,
    );
  }
  if (Object.keys(changed).length) patch.fieldSources = changed;
  return { patch, changes };
}

type Exportable = Settings & Pick<AdminInvitationItem,
  "code" | "status" | "fixedAccount" | "playerAccount" | "loginRevision" | "issues"
>;

export function exportInvitation(item: Exportable, web: boolean, password = "") {
  if (item.status !== "active") throw new Error("请先启用该短链。");
  const cfg: ShortInviteConfig = { code: item.code };
  for (const key of fields) {
    if (
      item.fieldSources[key] !== "link" ||
      (!web && !["account", "assignmentId", "letterId"].includes(key))
    )
      continue;
    const value = key === "account" ? item.fixedAccount : item[fieldColumn[key]];
    if (!value || (key === "account" && value !== item.playerAccount.toLowerCase()))
      throw new Error(fieldLabels[key] + "已失效，请更改配置后再制卡。");
    Object.assign(cfg, { [key]: value });
  }
  if (password) {
    if (
      !item.playerAccount ||
      item.fieldSources.account === "off" ||
      item.issues.some((issue) => issue.includes("账号"))
    )
      throw new Error("关联账号不可用于预填。");
    cfg.initialPassword = password;
    cfg.loginRevision = item.loginRevision;
  }
  const origin = resolveNfcInviteOrigin(import.meta.env.VITE_NFC_INVITE_ORIGIN);
  return (web ? buildShortInviteUrl : buildCloudInviteUrl)(cfg, origin);
}
