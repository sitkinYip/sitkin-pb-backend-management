// Credentials are supplied privately by the maintenance operator.
const base = new URL(process.env.PB_URL || "http://127.0.0.1:8090");
if (base.username || base.password || base.search || base.hash || base.pathname !== "/" ||
    (base.protocol !== "https:" && !(base.protocol === "http:" && ["127.0.0.1", "localhost"].includes(base.hostname))))
  throw new Error("Use a loopback or trusted HTTPS PocketBase origin.");
const [apply, expectedId] = process.argv.slice(2);
if (process.argv.length > 4 || (apply !== undefined && (apply !== "--apply" || !/^[a-z0-9]{15}$/.test(expectedId || ""))))
  throw new Error("Usage: node backend/scripts/activate-admin-owner.mjs [--apply REVIEWED_RECORD_ID]");
const identity = process.env.PB_SUPERUSER_EMAIL;
const password = process.env.PB_SUPERUSER_PASSWORD;
if (!identity || !password) throw new Error("Supply the protected PocketBase maintenance credentials via environment.");

async function request(path, body, token) {
  const response = await fetch(new URL(path, base), {
    method: body ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new Error(`Maintenance request failed with HTTP ${response.status}.`);
  return response.json();
}
const { token } = await request("/api/collections/_superusers/auth-with-password", { identity, password });
const account = "sitkin_admin";
const query = new URLSearchParams({ filter: `account="${account}"`, fields: "id,account,status", perPage: "2" });
const { items } = await request(`/api/collections/game_admins/records?${query}`, undefined, token);
const [target] = items;
if (items.length !== 1 || target.account !== account || target.status !== "active")
  throw new Error("Expected exactly one active sitkin_admin business account.");
if (!apply) {
  console.log(`已核对 ${base.origin} 的 ${account}，记录 ${target.id}。使用 --apply 加此记录 ID 可执行首次授权。`);
} else {
  if (expectedId !== target.id) throw new Error("The reviewed account ID no longer matches.");
  const result = await request("/api/questions/maintenance/admin-owner", { account, expectedId }, token);
  if (result.id !== expectedId || result.role !== "superadmin") throw new Error("Unexpected activation result.");
  console.log(`${account} 业务超级管理员授权${result.changed ? "已生效，请重新登录" : "已存在"}。`);
}
