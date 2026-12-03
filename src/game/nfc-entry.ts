export const NFC_INVITE_PATH = "/nfc/invite";
const DEFAULT_ORIGIN = "https://starward.sitkin.top";
const CONTROLLED_ORIGINS = [DEFAULT_ORIGIN, "https://starward.sitkin.cn"];
const MAX_URL_LENGTH = 2048;
const fieldNames = ["v", "account", "initialPassword", "assignmentId"] as const;
// Unicode mode treats a valid surrogate pair as one scalar outside the surrogate range.
const forbiddenCharacters = /[\u0000-\u001f\u007f-\u009f\ud800-\udfff]/u;

export interface NfcEntry {
  account?: string;
  initialPassword?: string;
  assignmentId?: string;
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
  if (!CONTROLLED_ORIGINS.includes(origin))
    throw new Error("邀请域名未配置为受控域名。");
  return origin;
}

export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export function validateNfcPassword(password: string): void {
  if (
    typeof password !== "string" ||
    password.length < 10 ||
    password.length > 71
  )
    throw new Error("临时密码须为 10～71 个 UTF-16 代码单元。");
  if (forbiddenCharacters.test(password))
    throw new Error("临时密码包含控制字符或无效 Unicode。");
  if (utf8ByteLength(password) > 72)
    throw new Error("临时密码的 UTF-8 编码最多为 72 字节。");
}

function normalizeEntry({
  account = "",
  initialPassword = "",
  assignmentId = "",
}: NfcEntry): Required<NfcEntry> {
  const normalizedAccount =
    typeof account === "string" ? account.trim().toLowerCase() : "";
  if (
    account !== "" &&
    (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(normalizedAccount) ||
      forbiddenCharacters.test(account))
  )
    throw new Error("玩家账号格式无效，请核对登录账号。");
  if (
    typeof assignmentId !== "string" ||
    (assignmentId !== "" && !/^[A-Za-z0-9_-]{1,100}$/.test(assignmentId))
  )
    throw new Error("任务 ID 格式无效，请核对派发记录。");
  if (initialPassword !== "") {
    if (!normalizedAccount)
      throw new Error("不写入账号时不能单独携带临时密码。");
    validateNfcPassword(initialPassword);
  }
  return { account: normalizedAccount, initialPassword, assignmentId };
}

function checkLength(uri: string) {
  if (uri.length > MAX_URL_LENGTH)
    throw new Error("邀请链接超过 2048 个字符。");
}

export function buildNfcEntryUrl(
  entry: NfcEntry,
  trustedOrigin = DEFAULT_ORIGIN,
): string {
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

export function parseNfcEntryUrl(
  uri: string,
  trustedOrigin = DEFAULT_ORIGIN,
): Required<NfcEntry> {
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
  });
}
