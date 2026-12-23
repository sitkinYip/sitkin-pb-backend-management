import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  createHeadingSlugger,
  filterApiDocs,
  parseApiDoc,
  parseEndpointHeading,
  stripLeadingTitle,
} from "../src/pages/api-docs/parser.ts";
import { apiDocMetas } from "../src/pages/api-docs/meta.ts";
import { canOpenAdminPage } from "../src/providers/admin-roles.ts";
import { adminResources, adminReturnPath } from "../src/providers/admin-routing.ts";
import { pageGuides } from "../src/game/guidance.ts";

const root = new URL("..", import.meta.url);

async function loadAllDocs() {
  return Promise.all(
    apiDocMetas.map(async (meta) => {
      const raw = await readFile(fileURLToPath(new URL(meta.sourcePath, root)), "utf8");
      return parseApiDoc(meta, raw);
    }),
  );
}

test("parseEndpointHeading 与 createHeadingSlugger 保持稳定解析与唯一锚点", () => {
  assert.deepEqual(
    parseEndpointHeading("GET `/api/questions/v1/me` — 获取当前玩家资料"),
    { method: "GET", path: "/api/questions/v1/me", title: "获取当前玩家资料" },
  );
  assert.deepEqual(
    parseEndpointHeading("DELETE /api/questions/v1/admin/invitations/{id} - 删除邀请函"),
    { method: "DELETE", path: "/api/questions/v1/admin/invitations/{id}", title: "删除邀请函" },
  );
  assert.equal(parseEndpointHeading("统一错误格式"), null);

  const nextId = createHeadingSlugger();
  assert.equal(nextId("统一错误格式"), "doc-统一错误格式");
  assert.equal(nextId("统一错误格式"), "doc-统一错误格式-2");
  assert.equal(stripLeadingTitle("# 标题\n\n正文内容"), "正文内容");
});

test("接口文档路由、图标映射、只读权限与页面指引齐全", async () => {
  const entry = adminResources.find((item) => item.list === "/api-docs");
  assert.deepEqual(entry, { name: "api-docs", list: "/api-docs", meta: { label: "接口文档" } });
  assert.equal(adminReturnPath("/api-docs?doc=player-gameplay#doc-test"), "/api-docs?doc=player-gameplay#doc-test");
  for (const role of ["superadmin", "operator", "auditor", "legacy"]) {
    assert.equal(canOpenAdminPage(role, "/api-docs"), true);
  }
  assert.equal(canOpenAdminPage(null, "/api-docs"), false);
  assert.ok(pageGuides["接口文档"]?.description);
  assert.ok(pageGuides["接口文档"]?.steps.length >= 2);

  const navSource = await readFile(fileURLToPath(new URL("src/components/navigation.tsx", root)), "utf8");
  const iconMatches = navSource.match(/<[A-Z][A-Za-z]+Outlined \/>/g) || [];
  assert.equal(iconMatches.length, adminResources.length);
});

test("全部分类 Markdown 均有效解析、锚点唯一且支持跨文档筛选", async () => {
  const docs = await loadAllDocs();
  assert.equal(docs.length, 8);
  for (const doc of docs) {
    assert.ok(doc.headings.length > 0, `${doc.sourcePath} 应包含章节标题`);
    assert.ok(doc.endpoints.length > 0, `${doc.sourcePath} 应包含至少一条接口`);
    const ids = new Set(doc.headings.map((h) => h.id));
    assert.equal(ids.size, doc.headings.length, `${doc.sourcePath} 锚点 ID 不可重复`);
    assert.ok(!doc.bodyMarkdown.trimStart().startsWith("# "), `${doc.sourcePath} 正文首行 H1 应被剥离`);
  }

  const byPath = filterApiDocs(docs, "/home-letters", "POST", "all");
  assert.ok(byPath.endpoints.some((e) => e.path === "/api/questions/v1/home-letters/{id}/ack"));
  assert.ok(byPath.endpoints.some((e) => e.path === "/api/questions/v1/admin/home-letters"));

  const playerDelete = filterApiDocs(docs, "", "DELETE", "player");
  assert.equal(playerDelete.endpoints.length, 0);
  assert.equal(playerDelete.matchedDocs.length, 0);

  const bodyOnly = filterApiDocs(docs, "IDEMPOTENCY_CONFLICT", "ALL", "common");
  assert.ok(bodyOnly.matchedDocs.some((doc) => doc.id === "overview-and-auth"));
});

test("后端全量业务接口均已在 docs/api/ 文档中登记覆盖", async () => {
  const docs = await loadAllDocs();
  const documented = new Set(
    docs.flatMap((doc) => doc.endpoints.map((e) => `${e.method} ${e.path}`)),
  );

  // 对照 backend/pb_hooks/admin-owner.pb.js、questions.pb.js 与 lib/api.js 的全部正式路由
  const expectedRoutes = [
    "GET /api/health",
    "POST /api/collections/game_players/auth-with-password",
    "POST /api/collections/game_admins/auth-with-password",
    "POST /api/files/token",
    "GET /api/questions/v1/invitations/{code}",
    "POST /api/questions/maintenance/admin-owner",

    "GET /api/questions/v1/me",
    "GET /api/questions/v1/me/milestones",
    "GET /api/questions/v1/admin/milestones",
    "GET /api/questions/v1/admin/milestones/{player}",
    "POST /api/questions/v1/admin/milestones/{player}",
    "GET /api/questions/v1/me/wearable",
    "POST /api/questions/v1/me/wearable/{id}/trigger",
    "POST /api/questions/v1/me/wearable/{id}/presented",
    "GET /api/questions/v1/admin/wearable",
    "GET /api/questions/v1/admin/wearable/{player}",
    "POST /api/questions/v1/admin/wearable/{player}/profile",
    "POST /api/questions/v1/admin/wearable/{player}/schedule",
    "POST /api/questions/v1/admin/wearable/{player}/revoke",
    "PATCH /api/questions/v1/me/profile",
    "POST /api/questions/v1/me/change-password",
    "GET /api/questions/v1/home",
    "GET /api/questions/v1/home-letters/global",
    "GET /api/questions/v1/home-letters/{id}",
    "POST /api/questions/v1/home-letters/{id}/ack",
    "GET /api/questions/v1/rewards",
    "GET /api/questions/v1/notifications",
    "POST /api/questions/v1/notifications/{id}/read",
    "POST /api/questions/v1/notifications/read-all",
    "GET /api/questions/v1/mailbox/archive",
    "GET /api/questions/v1/mailbox/session-clues/{assignmentId}",

    "GET /api/questions/v1/assignments",
    "GET /api/questions/v1/assignments/{id}",
    "POST /api/questions/v1/assignments/{id}/start",
    "POST /api/questions/v1/assignments/{id}/minigame/start",
    "POST /api/questions/v1/assignments/{id}/answers",
    "GET /api/questions/v1/assignments/{id}/narratives/{narrativeId}",

    "POST /api/questions/v1/me/push/register",
    "POST /api/questions/v1/me/push/unregister",
    "POST /api/questions/v1/push/revoke",
    "GET /api/questions/v1/me/push/journey-subscription",
    "PUT /api/questions/v1/me/push/journey-subscription",
    "GET /api/questions/v1/me/push/subscriptions",
    "GET /api/questions/v1/assignments/{id}/push-subscription",
    "PUT /api/questions/v1/assignments/{id}/push-subscription",
    "GET /api/questions/v1/me/progress-watches",
    "GET /api/questions/v1/me/progress-watches/{id}",
    "PUT /api/questions/v1/me/progress-watches/{id}",
    "GET /api/questions/v1/admin/push-settings",
    "PATCH /api/questions/v1/admin/push-settings",
    "GET /api/questions/v1/admin/progress-watches",
    "PUT /api/questions/v1/admin/progress-watches",

    "GET /api/questions/v1/admin/me",
    "PATCH /api/questions/v1/admin/me/profile",
    "POST /api/questions/v1/admin/me/change-password",
    "GET /api/questions/v1/admin/accounts",
    "POST /api/questions/v1/admin/accounts",
    "PATCH /api/questions/v1/admin/accounts/{id}/role",
    "GET /api/questions/v1/admin/catalog",
    "GET /api/questions/v1/admin/audit",

    "POST /api/questions/v1/admin/questions",
    "PATCH /api/questions/v1/admin/questions/{id}",
    "POST /api/questions/v1/admin/questions/{id}/publish",
    "POST /api/questions/v1/admin/questions/{id}/archive",
    "PATCH /api/questions/v1/admin/questions/{id}/group",
    "GET /api/questions/v1/admin/questions/{id}/clues",
    "PATCH /api/questions/v1/admin/questions/{id}/clues",
    "POST /api/questions/v1/admin/sessions",
    "PATCH /api/questions/v1/admin/sessions/{id}",
    "POST /api/questions/v1/admin/sessions/{id}/publish",
    "PATCH /api/questions/v1/admin/sessions/{id}/live-settings",
    "POST /api/questions/v1/admin/sessions/{id}/archive",
    "POST /api/questions/v1/admin/narratives",
    "PATCH /api/questions/v1/admin/narratives/{id}",
    "POST /api/questions/v1/admin/narratives/{id}/publish",
    "POST /api/questions/v1/admin/narratives/{id}/archive",
    "GET /api/questions/v1/admin/minigames",
    "POST /api/questions/v1/admin/minigames/releases",
    "PATCH /api/questions/v1/admin/minigames/{id}",
    "PATCH /api/questions/v1/admin/minigames/releases/{id}",
    "DELETE /api/questions/v1/admin/minigames/releases/{id}",

    "POST /api/questions/v1/admin/players",
    "POST /api/questions/v1/admin/players/{id}/actions",
    "POST /api/questions/v1/admin/ranks",
    "GET /api/questions/v1/admin/assignments",
    "POST /api/questions/v1/admin/assignments",
    "GET /api/questions/v1/admin/assignments/{id}",
    "POST /api/questions/v1/admin/assignments/{id}/actions",
    "GET /api/questions/v1/admin/assignments/{id}/submissions",
    "POST /api/questions/v1/admin/rewards",
    "PATCH /api/questions/v1/admin/rewards/{id}",
    "GET /api/questions/v1/admin/grants",
    "POST /api/questions/v1/admin/grants",
    "POST /api/questions/v1/admin/grants/{id}/actions",
    "GET /api/questions/v1/admin/notifications",
    "POST /api/questions/v1/admin/notifications",
    "POST /api/questions/v1/admin/notifications/{id}/withdraw",
    "GET /api/questions/v1/admin/home-letters",
    "POST /api/questions/v1/admin/home-letters",
    "PATCH /api/questions/v1/admin/home-letters/{id}",
    "POST /api/questions/v1/admin/home-letters/{id}/push",
    "DELETE /api/questions/v1/admin/home-letters/{id}",
    "GET /api/questions/v1/admin/invitations",
    "GET /api/questions/v1/admin/invitations/{id}",
    "POST /api/questions/v1/admin/invitations",
    "PATCH /api/questions/v1/admin/invitations/{id}",
    "DELETE /api/questions/v1/admin/invitations/{id}",

    "GET /api/questions/v1/admin/players/{id}/titles",
    "POST /api/questions/v1/admin/players/{id}/titles",
    "GET /api/questions/v1/admin/extra-definitions",
    "POST /api/questions/v1/admin/extra-definitions",
    "POST /api/questions/v1/admin/extra-configs/query",
    "POST /api/questions/v1/admin/extra-configs/preview",
    "POST /api/questions/v1/admin/extra-configs/dispatch",
    "POST /api/questions/v1/admin/extra-configs/revoke-batch",
    "POST /api/questions/v1/admin/extra-configs/inspect",
  ];

  const missing = expectedRoutes.filter((route) => !documented.has(route));
  assert.deepEqual(missing, [], `以下后端接口缺少文档登记：${missing.join(", ")}`);
  assert.equal(documented.size, expectedRoutes.length);
});
