import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createTestServer } from "./server.mjs";

const migration = "1797206400_archive_dates.js";
const deployment = fileURLToPath(new URL("../deploy/1panel/", import.meta.url));

test("纪念日期迁移仅在恢复副本增加私有空表，旧奖品仍可覆盖和恢复日期", { timeout: 180000 }, async (t) => {
  const names = await readdir(new URL("../pb_migrations", import.meta.url));
  const prior = names.filter((name) => /^\d+_.+\.js$/.test(name) && name < migration);
  const server = await createTestServer({ migrationNames: prior });
  t.after(() => server.stop());
  const admin = async (route, values) => {
    const response = await server.request("/api/questions/v1/admin/" + route, {
      token: server.adminToken,
      method: values ? "POST" : "GET",
      body: values && { requestId: randomUUID(), ...values },
    });
    assert.equal(response.status, 200, response.data.error?.message);
    return response.data;
  };
  const player = await admin("players", {
    account: "archive_date_upgrade", displayName: "迁移验收", password: "Test-" + randomUUID(),
  });
  const reward = await admin("rewards", { name: "原有纪念品", claimMethod: "staff" });
  const gift = await admin("grants", { playerId: player.id, rewardId: reward.id, reason: "历史发放" });
  const read = async () => (await admin("grants")).items.find((row) => row.id === gift.id);
  const old = await read();
  assert.ok(old);
  assert.equal(old.dateSettings, undefined);
  const source = server.dataDirectory();
  await server.upgradeMigrations({ restoreCopy: true, targetMigrationNames: [...prior, migration] });
  const copy = server.dataDirectory();
  assert.notEqual(source, copy);
  const evidence = JSON.parse(execFileSync("python3", ["-c", `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("release_runner", sys.argv[1])
runner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runner)
with open(sys.argv[4]) as file:
    delta = json.load(file)
print(json.dumps(runner._validate_migration_delta(
    runner._sqlite_summary(sys.argv[2]), runner._sqlite_summary(sys.argv[3]), delta, delta["newMigrationFiles"]
)))
`, join(deployment, "release-runner.py"), join(source, "data.db"), join(copy, "data.db"),
    join(deployment, "allowed-delta.archive-dates.json")], {
    encoding: "utf8", env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  }));
  assert.equal(evidence.addedMigrationCount, 1);
  assert.equal(evidence.addedCollectionCount, 1);
  assert.equal(evidence.addedSchemaObjectCount, 5);
  const { dateSettings, ...unchanged } = await read();
  assert.deepEqual(unchanged, old);
  assert.deepEqual(dateSettings, { revision: 0, override: null, inherited: { mode: "actual" } });
  const change = (dateDisplay, expectedRevision) => admin("grants/" + gift.id + "/actions", {
    action: "date_display", dateDisplay, expectedRevision, reason: "纪念日补录",
  });
  const day = { mode: "custom", date: "2026-03-17" };
  await change(day, 0);
  await server.restart();
  assert.deepEqual((await read()).dateSettings.override, day);
  await change(null, 1);
  assert.deepEqual(await read(), { ...old, dateSettings: { ...dateSettings, revision: 2 } });
});
