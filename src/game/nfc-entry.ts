export const NFC_INVITE_PATH = "/nfc/invite";
const DEFAULT_ORIGIN = "https://starward.sitkin.top";
const CONTROLLED_ORIGINS = [DEFAULT_ORIGIN, "https://starward.sitkin.cn"];
const MAX_URL_LENGTH = 2048;
const fieldNames = ["v", "account", "initialPassword", "assignmentId", "letterId"] as const;
const targetId = /^[A-Za-z0-9_-]{1,100}$/;
// Unicode mode treats a valid surrogate pair as one scalar outside the surrogate range.
const forbiddenCharacters = /[\u0000-\u001f\u007f-\u009f\ud800-\udfff]/u;

export interface NfcEntry {
  account?: string;
  initialPassword?: string;
  assignmentId?: string;
  letterId?: string;
}

function httpsOrigin(value: string): string {
  // Inspect the authority before URL can discard empty userinfo or normalize a path.
  if (/^https:\/\/[a-z0-9.-]+(?::443)?$/i.test(value)) {
    try {
      return new URL(value).origin;
    } catch {
      // A native URL error can retain its input.
    }
  }
  throw new Error("邀请域名格式无效，请使用受控 HTTPS origin。");
}

export function resolveNfcInviteOrigin(configured = DEFAULT_ORIGIN): string {
  const origin = httpsOrigin(configured.replace(/\/$/, ""));
  if (!CONTROLLED_ORIGINS.includes(origin)) throw new Error("邀请域名未配置为受控域名。");
  return origin;
}

export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export function validateNfcPassword(password: string): void {
  if (typeof password !== "string" || password.length < 10 || password.length > 71)
    throw new Error("临时密码须为 10～71 个 UTF-16 代码单元。");
  if (forbiddenCharacters.test(password)) throw new Error("临时密码包含控制字符或无效 Unicode。");
  if (utf8ByteLength(password) > 72) throw new Error("临时密码的 UTF-8 编码最多为 72 字节。");
}

function normalizeEntry({
  account = "",
  initialPassword = "",
  assignmentId = "",
  letterId = "",
}: NfcEntry): Required<NfcEntry> {
  const normalizedAccount = typeof account === "string" ? account.trim().toLowerCase() : "";
  if (
    account !== "" &&
    (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(normalizedAccount) || forbiddenCharacters.test(account))
  )
    throw new Error("玩家账号格式无效，请核对登录账号。");
  if (typeof assignmentId !== "string" || (assignmentId !== "" && !targetId.test(assignmentId)))
    throw new Error("任务 ID 格式无效，请核对派发记录。");
  if (typeof letterId !== "string" || (letterId !== "" && !targetId.test(letterId)))
    throw new Error("首页信 ID 格式无效，请核对目标信件。");
  if (initialPassword !== "") {
    if (!normalizedAccount) throw new Error("不写入账号时不能单独携带临时密码。");
    validateNfcPassword(initialPassword);
  }
  return { account: normalizedAccount, initialPassword, assignmentId, letterId };
}

function checkLength(uri: string) {
  if (uri.length > MAX_URL_LENGTH) throw new Error("邀请链接超过 2048 个字符。");
}

export function buildNfcEntryUrl(entry: NfcEntry, trustedOrigin = DEFAULT_ORIGIN): string {
  const origin = httpsOrigin(trustedOrigin);
  const fields = { v: "1", ...normalizeEntry(entry) };
  const query = fieldNames
    .filter((key) => fields[key] !== "")
    .map((key) => `${key}=${encodeURIComponent(fields[key])}`)
    .join("&");
  const uri = `${origin}${NFC_INVITE_PATH}?${query}`;
  checkLength(uri);
  return uri;
}

export function parseNfcEntryUrl(uri: string, trustedOrigin = DEFAULT_ORIGIN): Required<NfcEntry> {
  if (typeof uri !== "string") throw new Error("邀请链接格式无效。");
  checkLength(uri);
  const match = /^(https:\/\/[^/?#]+)(\/[^?#]*)\?([^#]+)$/i.exec(uri);
  if (
    !match ||
    /[\u0000-\u0020\u007f-\u009f\\]/.test(uri) ||
    match[2] !== NFC_INVITE_PATH ||
    httpsOrigin(match[1]) !== httpsOrigin(trustedOrigin)
  )
    throw new Error("邀请链接的域名、路径或格式无效。");

  const fields = new Map<string, string>();
  for (const pair of match[3].split("&")) {
    const separator = pair.indexOf("=");
    const key = pair.slice(0, separator);
    if (
      separator < 1 ||
      separator === pair.length - 1 ||
      !fieldNames.some((name) => name === key) ||
      fields.has(key)
    )
      throw new Error("邀请参数缺失、重复或不受支持。");
    try {
      // URLSearchParams would silently repair invalid UTF-8 and turn '+' into a space.
      fields.set(key, decodeURIComponent(pair.slice(separator + 1)));
    } catch {
      throw new Error("邀请参数含有无效的百分号转义或 UTF-8。");
    }
  }
  if (fields.get("v") !== "1") throw new Error("不支持此邀请协议版本。");
  return normalizeEntry({
    account: fields.get("account"),
    initialPassword: fields.get("initialPassword"),
    assignmentId: fields.get("assignmentId"),
    letterId: fields.get("letterId"),
  });
}

export const CUSTOM_INVITE_PATH = "/invite";
export const CUSTOM_INVITE_THEMES = ["aurora", "letter", "frost"] as const;
export type CustomInviteTheme = (typeof CUSTOM_INVITE_THEMES)[number];

export interface CustomInviteConfig extends NfcEntry {
  theme?: CustomInviteTheme;
  to?: string;
  title?: string;
  note?: string;
  meta?: string;
  cta?: string;
}

export const CUSTOM_INVITE_TEXT_FIELDS = [
  { name: "to", label: "受邀人称呼", limit: 32 },
  { name: "title", label: "主标题", limit: 40 },
  { name: "note", label: "专属寄语", limit: 160 },
  { name: "meta", label: "时间 / 落款", limit: 48 },
  { name: "cta", label: "按钮文案", limit: 18 },
] as const;

const displayKeys = new Set<string>(["theme", ...CUSTOM_INVITE_TEXT_FIELDS.map(({ name }) => name)]);
const customInviteKeys = new Set<string>([...displayKeys, ...fieldNames.filter((key) => key !== "v")]);
const bidiControls = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u;

export function normalizeCustomInviteText(
  { name, label, limit }: (typeof CUSTOM_INVITE_TEXT_FIELDS)[number],
  value = "",
  allowMultilineNote = true,
): string {
  if (typeof value !== "string") throw new Error(`${label}须为文本。`);
  const multiline = name === "note" && allowMultilineNote;
  const text = multiline ? value.replace(/\r\n?/g, "\n") : value;
  if (forbiddenCharacters.test(multiline ? text.replace(/\n/g, " ") : text) || bidiControls.test(text))
    throw new Error(`${label}包含控制字符或无效 Unicode。`);
  const trimmed = text.trim();
  if (Array.from(trimmed).length > limit) throw new Error(`${label}最多 ${limit} 个字符。`);
  return trimmed;
}

function normalizeCustomInvite(config: CustomInviteConfig): Required<CustomInviteConfig> {
  const { theme = "aurora" } = config;
  if (!CUSTOM_INVITE_THEMES.includes(theme)) throw new Error("不支持此邀请函视觉风格。");
  const entry = normalizeEntry(config);
  const fields = {
    theme,
    to: "",
    title: "",
    note: "",
    meta: "",
    cta: "",
    ...entry,
  };
  for (const field of CUSTOM_INVITE_TEXT_FIELDS) {
    const text = normalizeCustomInviteText(field, config[field.name]);
    // The invitation page suppresses any display field containing an embedded credential.
    if (
      (entry.account && text.toLowerCase().includes(entry.account)) ||
      (entry.initialPassword && text.includes(entry.initialPassword))
    )
      throw new Error(`${field.label}不能包含写入链接的账号或临时密码。`);
    fields[field.name] = text;
  }
  return fields;
}

export function buildCustomInviteUrl(config: CustomInviteConfig, trustedOrigin = DEFAULT_ORIGIN): string {
  const origin = httpsOrigin(trustedOrigin);
  const query = Object.entries(normalizeCustomInvite(config))
    .filter(([, value]) => value !== "")
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join("&");
  const uri = `${origin}${CUSTOM_INVITE_PATH}?${query}`;
  checkLength(uri);
  return uri;
}

export function parseCustomInviteUrl(
  uri: string,
  trustedOrigin = DEFAULT_ORIGIN,
): Required<CustomInviteConfig> {
  return normalizeCustomInvite(
    Object.fromEntries(readInviteParameters(uri, trustedOrigin, customInviteKeys)),
  );
}

export interface ShortInviteConfig extends CustomInviteConfig {
  code: string;
  loginRevision?: number;
}

function shortParameters(input: ShortInviteConfig, web: boolean) {
  const { code, initialPassword = "", loginRevision } = input;
  if (typeof code !== "string" || !/^[A-Za-z0-9_-]{6,32}$/.test(code))
    throw new Error("邀请短码格式无效。");
  const values: Record<string, string> = web ? { id: code } : { v: "1", code };
  const entry = normalizeEntry({
    account: input.account,
    assignmentId: input.assignmentId,
    letterId: input.letterId,
  });
  for (const [key, value] of Object.entries(entry)) if (value) values[key] = value;
  if (initialPassword !== "") {
    validateNfcPassword(initialPassword);
    if (!Number.isSafeInteger(loginRevision) || !loginRevision || loginRevision < 1)
      throw new Error("含密短链需要有效的登录绑定版本。");
    values.initialPassword = initialPassword;
    values.loginRevision = String(loginRevision);
  } else if (loginRevision !== undefined) throw new Error("登录绑定版本仅随临时密码写入。");
  if (web) {
    const copy = normalizeCustomInvite({ ...input, initialPassword: "" });
    if (input.theme) values.theme = copy.theme;
    for (const { name } of CUSTOM_INVITE_TEXT_FIELDS) {
      if (initialPassword && copy[name].includes(initialPassword))
        throw new Error("邀请文案不能包含临时密码。");
      if (copy[name]) values[name] = copy[name];
    }
  }
  return values;
}

function buildShort(config: ShortInviteConfig, origin: string, web: boolean) {
  const query = Object.entries(shortParameters(config, web))
    .map(([key, value]) => key + "=" + encodeURIComponent(value))
    .join("&");
  const url = origin + (web ? CUSTOM_INVITE_PATH : NFC_INVITE_PATH) + "?" + query;
  checkLength(url);
  return url;
}

export function buildCloudInviteUrl(config: ShortInviteConfig, trustedOrigin = DEFAULT_ORIGIN): string {
  return buildShort(config, resolveNfcInviteOrigin(trustedOrigin), false);
}

export function buildShortInviteUrl(config: ShortInviteConfig, trustedOrigin = DEFAULT_ORIGIN): string {
  return buildShort(config, httpsOrigin(trustedOrigin), true);
}

export function parseShortInviteUrl(uri: string, trustedOrigin = DEFAULT_ORIGIN): ShortInviteConfig {
  const web = !/^https:\/\/[^/]+\/nfc\/invite\?/i.test(uri);
  const allowed = new Set<string>(
    web ? [...customInviteKeys, "id", "loginRevision"] : [...fieldNames, "code", "loginRevision"],
  );
  const fields = readInviteParameters(
    uri,
    trustedOrigin,
    allowed,
    web ? CUSTOM_INVITE_PATH : NFC_INVITE_PATH,
  );
  if (!web && fields.get("v") !== "1") throw new Error("邀请版本无效。");
  fields.delete("v");
  const key = web ? "id" : "code";
  const code = fields.get(key) ?? "";
  fields.delete(key);
  const version = fields.get("loginRevision");
  fields.delete("loginRevision");
  if (version && !/^[1-9][0-9]{0,15}$/.test(version)) throw new Error("登录绑定版本无效。");
  const result: ShortInviteConfig = { code, initialPassword: "", ...Object.fromEntries(fields) };
  if (version) result.loginRevision = Number(version);
  else if (result.initialPassword) {
    validateNfcPassword(result.initialPassword);
    result.initialPassword = "";
  }
  shortParameters(result, web);
  return result;
}

export function readControlledInvite(input: string) {
  const uri = input.trim();
  const match = /^(https:\/\/[^/]+)(\/[^?]+)\?/i.exec(uri);
  if (!match) throw new Error("请粘贴完整邀请链接。");
  const origin = resolveNfcInviteOrigin(match[1]);
  const web = match[2] === CUSTOM_INVITE_PATH;
  if (/[?&](id|code)=/.test(uri)) return { code: parseShortInviteUrl(uri, origin).code, web };
  const copy: CustomInviteConfig = web ? parseCustomInviteUrl(uri, origin) : parseNfcEntryUrl(uri, origin);
  delete copy.initialPassword;
  return { copy, web };
}

function readInviteParameters(
  uri: string,
  trustedOrigin: string,
  allowedKeys: ReadonlySet<string>,
  path = CUSTOM_INVITE_PATH,
) {
  if (typeof uri !== "string") throw new Error("邀请链接格式无效。");
  checkLength(uri);
  const match = /^(https:\/\/[^/?#]+)(\/[^?#]*)(?:\?([^#]+))?$/i.exec(uri);
  if (
    !match ||
    /[\u0000-\u0020\u007f-\u009f\\]/.test(uri) ||
    match[2] !== path ||
    httpsOrigin(match[1]) !== httpsOrigin(trustedOrigin)
  )
    throw new Error("邀请函的域名、路径或格式无效。");

  const fields = new Map<string, string>();
  for (const pair of match[3]?.split("&") ?? []) {
    const separator = pair.indexOf("=");
    const key = pair.slice(0, separator);
    if (!allowedKeys.has(key) || fields.has(key) || separator < 1 || separator === pair.length - 1)
      throw new Error("邀请函参数缺失、重复或不受支持。");
    const raw = pair.slice(separator + 1);
    try {
      // The web page reads display copy as form text and NFC fields as URI components.
      const value = displayKeys.has(key) ? raw.replace(/\+/g, " ") : raw;
      fields.set(key, decodeURIComponent(value));
    } catch {
      throw new Error("邀请函参数含有无效的百分号转义或 UTF-8。");
    }
  }
  return fields;
}
