import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { checkFailedBackup } from "../scripts/lib/blocked-backup.mjs";

test("备份故障诊断拒绝未知结果、操作不匹配和已恢复流量的状态", () => {
  const status = {
    phase: "blocked", blocked: true, lastSafePhase: "prepared",
    inFlight: { operation: "backup", operationId: "test", outcome: "failed" },
    activeMarker: { operation: "backup", operationId: "test" },
    trafficMayHaveResumed: false, nextOperation: null,
  };
  checkFailedBackup(status);
  for (const override of [
    { phase: "prepared" }, { lastSafePhase: "backup-verified" }, { blocked: false },
    { inFlight: { ...status.inFlight, outcome: "unknown" } }, { inFlight: null },
    { inFlight: { ...status.inFlight, operation: "migrate" } }, { activeMarker: null },
    { activeMarker: { ...status.activeMarker, operationId: "other" } },
    { trafficMayHaveResumed: true }, { nextOperation: "migrate" },
  ]) {
    assert.throws(() => checkFailedBackup({ ...status, ...override }));
  }
});

test("独立故障恢复只允许已确认的备份失败回到原容器，不改数据库、锁或迁移状态", () => {
  const script = fileURLToPath(new URL("../scripts/lib/recover-backup-source.py", import.meta.url));
  const result = spawnSync("python3", ["-B", "-c", `
import ast,contextlib,runpy,sys,types,os,tempfile,copy
from unittest.mock import patch
ast.parse(open(sys.argv[1]).read(),feature_version=(3,6))
resume=runpy.run_path(sys.argv[1])["resume"]
plan={"production":{"containerName":"questions-game-v1"},"source":{"imageId":"old","composeSha256":"compose","migrationLedgerSha256":"ledger"},"verification":{"healthUrl":"example"}}
evidence={"filesMatch":True,"running":False,"failure":"delta_mismatch","database":"db","image":"old","compose":"compose","ledger":"ledger","schema":"schema","deltaHashMatches":True}
evidence.update({"started":"2026-12-22T04:05:52Z","failed":"2026-12-22T04:06:00Z","sourceFinishedAt":"2026-12-22T04:05:54.000Z",
    "sourceStartedAt":"2026-12-15T05:00:00Z","removedStatistics":[["table","index"]]})
request={"plan":plan,"evidence":evidence,"beforeSummary":"db"}
class Refused(Exception): pass
def require(ok,code,message):
    if not ok: raise Refused(code)
def run(cmd,**opts):
    if cmd[:2]==["systemctl","is-active"]: return (b"failed",b"",3)
    starts.append(cmd)
    return (b"",b"",0)
with tempfile.TemporaryDirectory() as d,patch("os.geteuid",return_value=0):
    paths={"lock":sys.argv[1],"globalLock":sys.argv[1],"stageMarker":os.path.join(d,"missing")}
    original={"State":{"Status":"exited"},"Image":"old","Id":"0"*64}
    r=types.SimpleNamespace(_validate_frozen_plan=lambda p:p,_require_trusted_production_paths=lambda p:None,
        _release_paths=lambda p:paths,_require=require,_file_lock=lambda p:contextlib.nullcontext(),
        _load_state=lambda p,**kw:({"inFlight":{"unit":"questions-release-test-backup-01234567"}},plan),
        _run=run,_docker_inspect_container=lambda name:original,_assert_no_other_data_owner=lambda p:None,
        _assert_no_host_database_owner=lambda p:None,_wait_target_healthy=lambda *a:{"State":{"StartedAt":"now"}},
        _trailing_successful_healthchecks=lambda c:[1,2,3],_utc_now=lambda:"now",_https_status=lambda *a:(200,None),
        _current_facts=lambda *a,**kw:{"containerRunning":True,"containerHealth":"healthy","containerRestartCount":0,
        "imageId":"old","database":{"schemaDigest":"schema","migrationFiles":[]}})
    for key in list(evidence)+[None]:
        starts=[]
        observed=copy.deepcopy(evidence)
        inspector=types.SimpleNamespace(inspect=lambda r,q:observed)
        if key is not None: observed[key]=None
        try: result=resume(r,inspector,request)
        except Refused:
            assert key is not None and not starts,key
        else:
            assert key is None and starts==[["docker","start","0"*64]] and result["originalImage"]
    starts=[]
    observed=copy.deepcopy(evidence)
    observed["sourceFinishedAt"]="2026-12-23T04:05:54Z"
    request["evidence"]=observed
    try: resume(r,inspector,request)
    except Refused: assert not starts
    else: raise AssertionError("refuse a later unrelated stop")
`, script], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
});
