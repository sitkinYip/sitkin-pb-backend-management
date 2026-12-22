import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "vite";
import { createTestServer } from "../backend/tests/server.mjs";

const backend = await createTestServer();
let vite;
try {
  const password = randomUUID();
  const result = await backend.request("/api/collections/game_players/records", {
    method: "POST", token: backend.superToken, body: { account: "wear_browser", displayName: "星海旅人",
      status: "active", mustChangePassword: false, password, passwordConfirm: password },
  });
  assert.equal(result.status, 200);
  const player = result.data.id;
  const stats = await backend.request("/api/collections/game_player_stats/records", {
    method: "POST", token: backend.superToken, body: { player, totalXp: 0 },
  });
  assert.equal(stats.status, 200);
  const letter = await backend.request("/api/questions/v1/admin/home-letters", {
    token: backend.adminToken, method: "POST", body: {
      status: "published", template: "immersive", triggerMode: "direct", title: "隔离测试信",
      audienceType: "selected", recipientIds: [player], requestId: randomUUID(),
    },
  });
  assert.equal(letter.status, 200);
  process.env.VITE_POCKET_BASE_HOST = backend.base;
  vite = await createServer({ server: { host: "127.0.0.1", port: 0 }, logLevel: "error" });
  await vite.listen();
  const port = vite.httpServer.address().port;
  const browser = spawn(process.env.PYTHON || "python3", ["tests/wearable-browser.py"], {
    stdio: "inherit", env: { ...process.env, ADMIN_TEST_ORIGIN: "http://127.0.0.1:" + port,
      ADMIN_TEST_API: backend.base, ADMIN_TEST_ACCOUNT: backend.adminAccount, ADMIN_TEST_PASSWORD: backend.adminPassword },
  });
  const [code] = await once(browser, "exit");
  assert.equal(code, 0, "Browser flow failed");
  const detail = await backend.request("/api/questions/v1/admin/wearable/" + player, { token: backend.adminToken });
  assert.equal(detail.data.profile.revision, 1);
  assert.equal(detail.data.profile.milestoneDate, "2025-07-12");
  assert.equal(detail.data.profile.radarLabel, "夜航");
  assert.equal(detail.data.profile.effects.autoSeconds, 0);
  assert.equal(detail.data.history.length, 1);
  assert.equal(detail.data.history[0].status, "revoked");
  console.log("Isolated wearable admin flow verified.");
} finally {
  await vite?.close();
  await backend.stop();
}
