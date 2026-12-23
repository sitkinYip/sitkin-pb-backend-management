import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import delta from "../deploy/1panel/allowed-delta.milestones.json" with { type: "json" };
import { createTestServer } from "./server.mjs";

const folder = fileURLToPath(new URL("../deploy/1panel/", import.meta.url));
const migration = { mode: "required", verifier: delta.verifier, newFiles: delta.newMigrationFiles };

test("纪念日实际导入两次，校验停用档案、纯副标题、空档案、误改及多余数据", { timeout: 120000 }, async t => {
  const names = await readdir(new URL("../pb_migrations", import.meta.url));
  const previous = names.filter(name => /^\d+_.+\.js$/.test(name) && name < migration.newFiles[0]);
  const server = await createTestServer({ migrationNames: previous });
  t.after(() => server.stop());
  const create = async (collection, body) => {
    const response = await server.request("/api/collections/" + collection + "/records", {
      method: "POST", token: server.superToken, body,
    });
    assert.equal(response.status, 200);
    return response.data.id;
  };
  for (const [account, milestoneDate, milestoneLabel] of [
    ["date_one", "2024-02-29", "初次相遇"], ["date_two", "", "星港"], ["date_three", "", ""],
  ]) {
    const password = "Test-" + randomUUID();
    const player = await create("game_players", { account, displayName: account, status: "active",
      password, passwordConfirm: password });
    await create("game_wearable_profiles", { player, revision: 1, status: "disabled", milestoneDate,
      milestoneLabel, captionMode: "rank", radarTone: "idle" });
  }
  const prior = server.dataDirectory();
  await server.upgradeMigrations({
    restoreCopy: true, targetMigrationNames: [...previous, ...migration.newFiles],
    verifyRehearsal(trial, copy) {
      const result = execFileSync("python3", ["-B", "-c", `
import ast, json, runpy, sqlite3, sys
from pathlib import Path
folder = Path(sys.argv[1])
script = folder / 'release-runner.py'
ast.parse(script.read_text(), feature_version=(3, 6))
runner = runpy.run_path(str(script))
delta = json.loads((folder / 'allowed-delta.milestones.json').read_text())
migrations = runner['MILESTONE_MIGRATIONS']
for name in migrations:
    assert runner['_sha256_file'](str(folder.parent.parent / 'pb_migrations' / name)) == runner['MILESTONE_HASHES'][name]
plan = {'migration': {'mode':'required', 'newFiles':migrations, 'verifier':delta['verifier']}}
def denied(fn, *args):
    try: fn(*args)
    except runner['ReleaseError']: return
    raise AssertionError('invalid migration was accepted')
runner['_validate_delta'](delta, plan)
denied(runner['_validate_delta'], dict(delta, importFrom='game_players'), plan)
summary = runner['_sqlite_summary']
before, rehearsal, after = [summary(path) for path in sys.argv[2:5]]
validate = runner['_validate_migration_delta']
for target in (rehearsal, after):
    assert target['tables']['game_milestone_calendars']['rowCount'] == 2
    assert target['tables']['game_milestones']['rowCount'] == 1
    assert validate(before, target, delta, migrations)['addedSchemaObjectCount'] == 6
runner['_equivalent_rehearsed_outcome'](rehearsal, after, delta)
runner['_validate_post_switch_structure'](after, after, delta)
# Mutate only the disposable rehearsal copy, never the source or migrated test service.
with sqlite3.connect(sys.argv[3]) as db:
    for table, assignment in [('game_milestones', "day='2026-02-01'"), ('game_milestones', 'enabled=0'),
                              ('game_milestones', "repeat='solar'"),
                              ('game_milestone_calendars', "legacyCaption='改动'")]:
        db.execute('UPDATE ' + table + ' SET ' + assignment)
        db.commit()
        bad = summary(sys.argv[3])
        denied(validate, before, bad, delta, migrations)
        denied(runner['_equivalent_rehearsed_outcome'], bad, after, delta)
        denied(runner['_validate_post_switch_structure'], rehearsal, bad, delta)
        # Subsequent cases start from the pristine second copy.
        with sqlite3.connect(sys.argv[4]) as pristine:
            pristine.backup(db)
    db.execute("UPDATE game_milestones SET calendar='nonexistent'")
    db.commit()
    denied(validate, before, summary(sys.argv[3]), delta, migrations)
print('verified')
`, folder, ...[prior, trial, copy].map(path => join(path, "data.db"))], { encoding: "utf8" });
      assert.equal(result.trim(), "verified");
    },
  });
});
