import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "vite";
import { createTestServer } from "../backend/tests/server.mjs";

// Both servers are disposable and bound to loopback. Never accept a remote API here.
const backend = await createTestServer();
let vite;
try {
  const password = randomUUID();
  const account = "sitkin_admin";
  const target = await backend.request("/api/collections/game_admins/records", {
    method: "POST", token: backend.superToken, body: { account, displayName: "测试负责人",
      status: "active", password, passwordConfirm: password },
  });
  assert.equal(target.status, 200);
  assert.equal((await backend.request("/api/questions/maintenance/admin-owner", {
    method: "POST", token: backend.superToken, body: { account, expectedId: target.data.id },
  })).status, 200);
  process.env.VITE_POCKET_BASE_HOST = backend.base;
  vite = await createServer({ server: { host: "127.0.0.1", port: 0 }, logLevel: "error" });
  await vite.listen();
  const port = vite.httpServer.address().port;
  const browser = spawn(process.env.PYTHON || "python3", ["tests/admin-accounts-browser.py"], {
    stdio: "inherit", env: { ...process.env, ADMIN_TEST_ORIGIN: `http://127.0.0.1:${port}`,
      ADMIN_TEST_API: backend.base, ADMIN_TEST_PASSWORD: password },
  });
  const [code] = await once(browser, "exit");
  assert.equal(code, 0, "Browser flow failed");
} finally {
  await vite?.close();
  await backend.stop();
}
