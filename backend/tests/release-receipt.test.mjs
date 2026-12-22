import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";

test("发布回执要求定稿、事件匹配、无活动标记，且不输出业务数据和容器标识", () => {
  const path = fileURLToPath(new URL("../scripts/lib/release-receipt.py", import.meta.url));
  const result = spawnSync("python3", ["-B", "-c", `
from types import SimpleNamespace
from contextlib import nullcontext
import runpy,sys,json
read=runpy.run_path(sys.argv[1])["release_receipt"]
plan={"releaseId":"test","production":{"containerName":"private"}}
req={"plan":plan,"revision":15,"eventsHead":"abc"}
no_action=lambda *args, **kw:None
def require(condition,code,message):
    if not condition: raise ValueError(code)
state={"revision":15,"phase":"recorded","inFlight":None,"eventsHeadSha256":"abc",
       "evidence":{"switch":{"verifiedAt":"now","successfulHealthchecks":3},
                   "backup":{"verificationSha256":"hash"},
                   "finalize":{"recordedAt":"now","rootReleaseSha256":"sha","rootChecksumsSha256":"sha","reportSha256":"sha"}}}
r=SimpleNamespace(_validate_frozen_plan=lambda p:p,_require_trusted_production_paths=no_action,
    _release_paths=lambda p:dict(lock="lock",globalLock="global",stageMarker="/nonexistent/marker"),
    _require_private_root_file=no_action,_file_lock=lambda *a,**kw:nullcontext(),
    _load_state=lambda *a,**kw:(state,plan),_require=require,_read_active_marker=no_action,
    _verify_recorded_artifacts=no_action,_backup_verification_path=lambda *a:dict(
        maintenanceStartedAt="now",targetStoppedAt="now",archiveSha256="sha",archiveSize=100,
        fileManifestSha256="sha",verifiedAt="now",serveCycles=[1,2]),
    _expected_pre_switch_database=lambda *a:dict(migrationLedgerSha256="sha",tables="private"),
    _verify_target_container=no_action,_require_switch_container_continuity=no_action,
    _docker_inspect_container=lambda name:dict(State=dict(StartedAt="now"),Id="private"))
receipt=read(r,req)
assert receipt["checks"]==3 and receipt["serveCycles"]==2 and "private" not in json.dumps(receipt)
for changes in [dict(phase="verified"),dict(revision=16),dict(eventsHeadSha256="new"),dict(inFlight={}),{}]:
    state=dict(state,**changes)
    if not changes: r._read_active_marker=lambda paths:{"pending":True}
    try: read(r,req)
    except ValueError: pass
    else: raise AssertionError(changes)
    state.update(phase="recorded",revision=15,eventsHeadSha256="abc",inFlight=None)
`, path], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
});
