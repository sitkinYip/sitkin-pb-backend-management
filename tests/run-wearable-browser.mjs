import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { createTestServer } from "../backend/tests/server.mjs";

// Catch drift before opening the browser when the companion checkout is available.
if (process.env.STARWARD_PROGRESS_NATIVE_CHECKOUT || existsSync(new URL("../../starward_hm/", import.meta.url))) {
  const sync = fileURLToPath(new URL("../backend/scripts/sync-wearable-art.mjs", import.meta.url));
  execFileSync(process.execPath, [sync, "--check"], { stdio: "inherit" });
}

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
  const create = async (path, fields = {}) => {
    const result = await backend.request("/api/questions/v1/admin/" + path, {
      token: backend.adminToken, method: "POST", body: { requestId: randomUUID(), ...fields },
    });
    assert.equal(result.status, 200);
    return result.data;
  };
  const question = await create("questions", { title: "星图", kind: "text", content: [{ text: "谜" }], acceptedAnswers: ["星"] });
  await create("questions/" + question.id + "/publish");
  const session = await create("sessions", { title: "寻星之旅", levels: [{ question: question.id, xp: 0 }] });
  await create("sessions/" + session.id + "/publish");
  await create("assignments", { sessionId: session.id, target: "selected", playerIds: [player] });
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
  const dates = await backend.request("/api/questions/v1/admin/milestones/" + player, { token: backend.adminToken });
  assert.equal(dates.data.revision, 3);
  assert.equal(dates.data.items.length, 2);
  assert.equal(dates.data.defaultId, dates.data.items[1].id);
  assert.equal(detail.data.profile.milestoneDate, dates.data.items[1].date);
  assert.equal(detail.data.profile.milestoneLabel, "星辰旅人");
  assert.equal(detail.data.profile.radarLabel, "夜航");
  assert.equal(detail.data.profile.effects.autoSeconds, 0);
  assert.deepEqual(detail.data.profile.effects.icons,
    { home: "planet", radar: "comet", waiting: "letter", ready: "bloom", pending: "moon", pulse: "gem" });
  assert.equal(detail.data.profile.radarOverrides[0].icon, "compass");
  assert.equal(detail.data.history.length, 1);
  assert.equal(detail.data.history[0].status, "revoked");
  console.log("Isolated wearable admin flow verified.");
} finally {
  await vite?.close();
  await backend.stop();
}
