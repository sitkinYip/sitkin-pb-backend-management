import { ALIST_CONFIG } from "../config/alist";

const TOKEN = "alist_token";
const USER = "alist_username";
const OWNER = "alist_admin_owner";
const listeners = new Set<() => void>();
type Status =
  "disconnected" | "checking" | "connected" | "expired" | "unavailable";
interface Session {
  status: Status;
  username: string;
  version: number;
}
let state: Session = { status: "disconnected", username: "", version: 0 };
let token: string | null = null;
let lifetime = new AbortController();
let pending: Promise<void> | undefined;
let stopWatching: (() => void) | undefined;
let loginAttempt = 0;
let getOwner: (() => string | null) | undefined;
let owner: string | null | undefined;
const memory = new Map<string, string>();
let memoryOnly = false;

function read(key: string) {
  if (!memoryOnly) {
    try {
      return localStorage.getItem(key);
    } catch {
      memoryOnly = true;
    }
  }
  return memory.get(key) ?? null;
}
function write(key: string, value: string | null) {
  if (value === null) memory.delete(key);
  else memory.set(key, value);
  if (!memoryOnly) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      memoryOnly = true;
    }
  }
}

export class AlistError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}
const expiredMessage = "资源库登录已过期，请重新连接";
const unavailableMessage = "暂时无法连接资源库，请检查网络后重试";

function publish(status: Status, username = state.username) {
  if (state.status === status && state.username === username) return;
  state = { ...state, status, username };
  for (const notify of listeners) notify();
}

function replaceSession(next: string | null, status: Status, username: string) {
  lifetime.abort(
    status === "expired" ? new AlistError(401, expiredMessage) : undefined,
  );
  lifetime = new AbortController();
  pending = undefined;
  token = next;
  loginAttempt++;
  state = { status, username, version: state.version + 1 };
  for (const notify of listeners) notify();
}

function readStorage() {
  const saved = read(TOKEN);
  const username = read(USER);
  const currentOwner = getOwner?.();
  const ownerChanged = owner !== undefined && owner !== currentOwner;
  if (getOwner) {
    const bound = read(OWNER);
    owner = currentOwner;
    if (
      (saved || username !== null) &&
      (!owner || (bound ? bound !== owner : ownerChanged))
    ) {
      forget();
      return;
    }
    // Adopt existing installations only for the administrator already signed in at startup.
    if (owner && !bound && (saved || username !== null)) write(OWNER, owner);
  }
  const status = saved
    ? "checking"
    : username !== null
      ? "expired"
      : "disconnected";
  if (
    ownerChanged ||
    saved !== token ||
    (!saved && (state.status !== status || state.username !== (username ?? "")))
  )
    replaceSession(saved, status, username ?? "");
}

function expire() {
  write(USER, state.username);
  write(TOKEN, null);
  replaceSession(null, "expired", state.username);
}

async function request<T>(
  path: string,
  options: RequestInit,
  credential?: string,
): Promise<T> {
  // Uploading the body can legitimately take minutes. Bound the smaller API requests.
  const timeout = AbortSignal.timeout(
    options.method === "PUT" ? 30 * 60_000 : 12_000,
  );
  const signal = options.signal
    ? AbortSignal.any([options.signal, timeout])
    : timeout;
  try {
    const response = await fetch(ALIST_CONFIG.HOST.replace(/\/+$/, "") + path, {
      ...options,
      signal,
      cache: "no-store",
      credentials: "omit",
      headers: {
        ...options.headers,
        ...(credential ? { Authorization: credential } : {}),
      },
    });
    const body = await response.json().catch(() => null);
    if (!response.ok || body?.code !== 200) {
      const code = response.ok ? body?.code : response.status;
      if (code === 401) throw new AlistError(401, expiredMessage);
      if (code === 403)
        throw new AlistError(403, "当前资源库账号没有此操作的权限");
      if (code === 429) throw new AlistError(429, "请求过于频繁，请稍后重试");
      // Some earlier gateways return an explicit session error in a 200/500 envelope.
      if (
        credential &&
        /^(?:token is (?:expired|invalid(?:ated)?)|invalid or expired token|unauthorized)[.!]?$/i.test(
          body?.message ?? "",
        )
      )
        throw new AlistError(401, expiredMessage);
      throw new AlistError(
        code || 0,
        (typeof body?.message === "string" && body.message) ||
          "资源库未返回有效结果，请稍后重试",
      );
    }
    return body.data as T;
  } catch (error) {
    options.signal?.throwIfAborted();
    if (error instanceof AlistError) throw error;
    throw new AlistError(0, unavailableMessage);
  }
}

export async function alistRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  readStorage();
  if (!token)
    throw new AlistError(
      401,
      state.status === "expired" ? expiredMessage : "请先登录",
    );
  const scope = lifetime.signal;
  const signal = options.signal
    ? AbortSignal.any([scope, options.signal])
    : scope;
  signal.throwIfAborted();
  try {
    const data = await request<T>(path, { ...options, signal }, token);
    readStorage();
    signal.throwIfAborted();
    return data;
  } catch (error) {
    readStorage();
    signal.throwIfAborted();
    if (error instanceof AlistError && error.code === 401) expire();
    else if (
      path !== "/api/me" &&
      error instanceof AlistError &&
      [0, 502, 503, 504].includes(error.code)
    )
      void verify();
    throw error;
  }
}

interface AlistUser {
  username?: string;
  role?: number | number[];
  disabled?: boolean;
}
function identity(data: AlistUser | null) {
  const role = data?.role;
  if (role === 1 || (Array.isArray(role) && role.includes(1)) || data?.disabled)
    throw new AlistError(401, expiredMessage);
  if (typeof data?.username !== "string" || !data.username.trim())
    throw new AlistError(0, "资源库未返回有效的账号信息，请重新检查");
  return data.username;
}

function verify(): Promise<void> {
  readStorage();
  if (!token) return Promise.resolve();
  if (pending) return pending;
  const scope = lifetime.signal;
  if (state.status !== "connected") publish("checking");
  pending = (async () => {
    try {
      const data = await alistRequest<AlistUser>("/api/me");
      const username = identity(data);
      if (scope.aborted) return;
      write(USER, username);
      publish("connected", username);
    } catch (error) {
      if (scope.aborted) return;
      if (error instanceof AlistError && error.code === 401) expire();
      else publish("unavailable");
    } finally {
      if (!scope.aborted) pending = undefined;
    }
  })();
  return pending;
}

function watch() {
  const visible = () => {
    if (document.visibilityState === "visible") void verify();
  };
  const offline = () => {
    if (token) publish("unavailable");
  };
  const storage = (e: StorageEvent) => {
    if (e.key === TOKEN || e.key === USER || e.key === null) {
      readStorage();
      if (state.status === "checking") void verify();
    }
  };
  window.addEventListener("storage", storage);
  window.addEventListener("online", visible);
  window.addEventListener("offline", offline);
  window.addEventListener("focus", visible);
  document.addEventListener("visibilitychange", visible);
  const interval = window.setInterval(visible, 60_000);
  void verify();
  return () => {
    window.removeEventListener("storage", storage);
    window.removeEventListener("online", visible);
    window.removeEventListener("offline", offline);
    window.removeEventListener("focus", visible);
    document.removeEventListener("visibilitychange", visible);
    window.clearInterval(interval);
  };
}

function forget() {
  write(TOKEN, null);
  write(USER, null);
  write(OWNER, null);
  replaceSession(null, "disconnected", "");
}

export const alistSession = {
  snapshot: () => state,
  signal() {
    readStorage();
    return lifetime.signal;
  },
  subscribe(notify: () => void) {
    listeners.add(notify);
    if (!stopWatching) stopWatching = watch();
    return () => {
      listeners.delete(notify);
      if (!listeners.size) {
        stopWatching?.();
        stopWatching = undefined;
      }
    };
  },
  verify,
  bindOwner(readOwner: () => string | null) {
    getOwner = readOwner;
    readStorage();
    if (listeners.size && state.status === "checking") void verify();
  },
  async login(username: string, password: string, otp?: string) {
    readStorage();
    const attempt = ++loginAttempt;
    const data = await request<{ token: string }>("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: username.trim(),
        password,
        ...(otp ? { otp_code: otp } : {}),
      }),
    });
    if (typeof data?.token !== "string" || !data.token)
      throw new AlistError(0, "资源库未返回登录凭据");
    const name = identity(await request("/api/me", {}, data.token));
    readStorage();
    if (attempt !== loginAttempt)
      throw new Error("资源库账号已切换，请重新确认");
    if (getOwner && !owner) throw new Error("请先登录管理后台");
    if (owner) write(OWNER, owner);
    write(USER, name);
    write(TOKEN, data.token);
    replaceSession(data.token, "connected", name);
  },
  async disconnect() {
    readStorage();
    const previous = token;
    forget();
    if (previous) {
      try {
        await request("/api/auth/logout", {}, previous);
      } catch (error) {
        if (!(error instanceof AlistError && error.code === 401))
          throw new Error(
            "本机已断开，暂时无法确认 AList 服务端是否已注销该会话",
          );
      }
    }
  },
};
