import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

test("仅归档已恢复的首版故障，写入失败、并发更改或目标已存在时保留活动标记", () => {
  const program = fileURLToPath(new URL("../scripts/lib/archive-home-letter-incident.py", import.meta.url));
  const runner = fileURLToPath(new URL("../deploy/1panel/release-runner.py", import.meta.url));
  const result = spawnSync("python3", ["-B", "-c", `
import ast, json, os, pathlib, runpy, sys, tempfile, types
from unittest.mock import patch
ast.parse(pathlib.Path(sys.argv[1]).read_text(), feature_version=(3,6))
a = runpy.run_path(sys.argv[1])
r = types.SimpleNamespace(**runpy.run_path(sys.argv[2]))
job = dict(operation="backup", outcome="failed", operationId="f"*32, startedAt="test",
           unit="questions-release-"+a["RELEASE"]+"-backup-ffffffff")
state = dict(phase="blocked", lastSafePhase="prepared", inFlight=job, revision=4,
             eventsHeadSha256=a["EVENTS"], releaseId=a["RELEASE"])
report = dict(failure="delta_mismatch",running=True,health="healthy",sourceRestarts=0,sourceHealthChecks=3,
              sourceStartedAt="2026-12-22T04:11:16.398979654Z",schema=a["SCHEMA"],
              replicaSummary=dict(summarySha256=a["REPLICA"]))
check = a["check_recovery"]
check(r, state, job, report, b"failed")
def refuse(fn):
    try: fn()
    except (r.ReleaseError,OSError): return
    raise AssertionError("Unsafe disposition")
for bad in [dict(state,revision=5),dict(state,eventsHeadSha256="other"),dict(state,phase="prepared"),
            dict(state,inFlight=dict(job,operation="migrate")),dict(state,inFlight=dict(job,outcome="unknown"))]:
    refuse(lambda:check(r, bad, job, report, b"failed"))
refuse(lambda:check(r,state,job,report,b"active"))
refuse(lambda:check(r,state,dict(job,operationId="other"),report,b"failed"))
for key in report:
    wrong = dict(report)
    wrong[key] = {} if key=="replicaSummary" else None
    if key=="sourceHealthChecks":wrong[key]=2
    if key=="replicaSummary":wrong[key]={"summarySha256":"changed"}
    refuse(lambda:check(r,state,job,wrong,b"failed"))
with tempfile.TemporaryDirectory() as directory:
    active = pathlib.Path(directory)/"active.json"
    paths = {"activeMarker":str(active)}
    store = lambda:a["preserve_marker"](r,paths,job,{"revision":4})
    def verify(name,label,digest):
        if pathlib.Path(name).is_symlink() or r._sha256_file(name)!=digest:
            raise r.ReleaseError("drift","drift")
    r._require_private_root_file=verify
    r._read_active_marker=lambda p:json.loads(active.read_text())
    r._atomic_write_json(str(active),job,require_absent=True)
    with patch.object(r,"_atomic_write_bytes",side_effect=OSError("storage full")):
        refuse(store)
    assert active.exists()
    with patch.object(r,"_read_active_marker",return_value={"other":True}):
        refuse(store)
    assert active.exists()
    refuse(store)
    assert active.exists()
    archived = pathlib.Path(str(active)+"."+a["RELEASE"]+".archived")
    archived.unlink()
    proof = store()
    assert not active.exists() and proof["phase"]=="blocked" and proof["archiveSha256"]==r._sha256_file(str(archived))
    assert json.loads(archived.read_text())["marker"]==job
`, program, runner], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
});
