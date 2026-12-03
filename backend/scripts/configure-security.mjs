import { pathToFileURL } from "node:url";

const adminPasswordRule = {
  label: "POST /api/questions/v1/admin/me/change-password",
  audience: "",
  duration: 60,
  maxRequests: 5,
};
export const gameRateRules = [
  {
    label: "POST /api/collections/game_players/auth-with-password",
    audience: "",
    duration: 60,
    maxRequests: 30,
  },
  {
    label: "POST /api/collections/game_admins/auth-with-password",
    audience: "",
    duration: 60,
    maxRequests: 20,
  },
  {
    label: "POST /api/questions/v1/me/change-password",
    audience: "",
    duration: 60,
    maxRequests: 5,
  },
  adminPasswordRule,
];
export function withGameRateLimits(existing) {
  return {
    enabled: true,
    rules: [
      ...gameRateRules,
      ...(existing?.rules || []).filter(
        (rule) => !gameRateRules.some((ours) => ours.label === rule.label),
      ),
    ],
  };
}
export function withAdminPasswordLimit(existing) {
  if (!existing?.enabled) throw new Error("全局限速未启用，需单独复核已有规则。");
  if (existing.rules.some((item) => item.label === adminPasswordRule.label)) return existing;
  return { ...existing, rules: [adminPasswordRule, ...existing.rules] };
}
async function main() {
  const base = (process.env.PB_URL || "http://127.0.0.1:8090").replace(
    /\/$/,
    "",
  );
  const url = new URL(base);
  if (
    !["127.0.0.1", "localhost"].includes(url.hostname) &&
    (url.protocol !== "https:" || !process.argv.includes("--allow-remote"))
  )
    throw new Error(
      "Remote settings changes require HTTPS and --allow-remote.",
    );
  if (!process.env.PB_SUPERUSER_EMAIL || !process.env.PB_SUPERUSER_PASSWORD)
    throw new Error(
      "Provide PB_SUPERUSER_EMAIL and PB_SUPERUSER_PASSWORD via environment.",
    );
  async function request(route, method, body, token) {
    const response = await fetch(base + route, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok)
      throw new Error(`Security configuration failed: HTTP ${response.status}`);
    return response.json();
  }
  const { token } = await request(
    "/api/collections/_superusers/auth-with-password",
    "POST",
    {
      identity: process.env.PB_SUPERUSER_EMAIL,
      password: process.env.PB_SUPERUSER_PASSWORD,
    },
  );
  const current = await request("/api/settings", "GET", undefined, token);
  if (process.argv.includes("--admin-password-only")) {
    const rateLimits = withAdminPasswordLimit(current.rateLimits);
    if (process.argv.includes("--apply") && rateLimits !== current.rateLimits)
      await request("/api/settings", "PATCH", { rateLimits }, token);
    const saved = await request("/api/settings", "GET", undefined, token);
    const rule = saved.rateLimits.rules.find((item) => item.label === adminPasswordRule.label);
    if (process.argv.includes("--apply") && (!saved.rateLimits.enabled || !rule))
      throw new Error("管理员改密限速未通过回读。");
    console.log(JSON.stringify({ enabled: saved.rateLimits.enabled, adminPasswordRule: rule || null }));
    return;
  }
  const rateLimits = withGameRateLimits(current.rateLimits);
  console.log(
    JSON.stringify({
      currentlyEnabled: current.rateLimits.enabled,
      proposed: rateLimits,
      applied: process.argv.includes("--apply"),
      warning:
        "Enabling the limiter also activates retained existing rules. Review effects on other applications before --apply; trusted proxy headers are not changed.",
    }),
  );
  if (process.argv.includes("--apply"))
    await request("/api/settings", "PATCH", { rateLimits }, token);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main();
