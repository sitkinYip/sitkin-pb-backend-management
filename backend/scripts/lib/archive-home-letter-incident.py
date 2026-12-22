"""Archive the exact R1 marker after verified original-service recovery. No other release can match."""
import hashlib
import os
import types

RELEASE = "nfc-home-letter-delivery-20261222"
EVENTS = "1e735ad24f5ff2bef4ffdd6361addeaefe7a7cfd89af2d79c826fc9f97b5857d"
EXECUTOR = "73fa974b12b37e8c7905fbd3eaa4e0a2508ad6d24cec78938a84966671931012"
SCHEMA = "29eca8f2c48d25e511da480145cd1b19d1bb04c0e8c11d8278aa8c68d9ac3707"
REPLICA = "467e14942577f98bd378bb7ab68884bdd3ef523f98d9374aa72d9ef7340c5b75"
BACKUP = "cee10f4e6ab5f1804849047bdf6517917b62bd1fb92498e76e0a87faf757e158"
MANIFEST = "2c43f4023dc2d6479e2632f6dbca17c7d3812ccb897b783201724ef1a86ae1b9"


def check_recovery(r, state, marker, report, unit_state):
    job = state["inFlight"]
    expected_unit = "questions-release-%s-backup-%s" % (RELEASE, job["operationId"][:8])
    r._require(state["releaseId"] == RELEASE and state["revision"] == 4 and state["eventsHeadSha256"] == EVENTS
               and state["phase"] == "blocked" and state["lastSafePhase"] == "prepared"
               and job["operation"] == "backup" and job["outcome"] == "failed" and report["failure"] == "delta_mismatch"
               and marker["operationId"] == job["operationId"] and marker["startedAt"] == job["startedAt"]
               and expected_unit == marker["unit"] == job["unit"] and unit_state in (b"inactive", b"failed"),
               "state_corrupt", "Unresolved worker or unexpected incident.")
    r._require(report["running"] is True and report["health"] == "healthy" and report["sourceRestarts"] == 0
               and report["sourceHealthChecks"] >= 3 and report["sourceStartedAt"] == "2026-12-22T04:11:16.398979654Z"
               and report["schema"] == SCHEMA and report["replicaSummary"]["summarySha256"] == REPLICA,
               "source_drift", "The recovered service or isolated replica differs from the incident record.")


def preserve_marker(r, paths, marker, decision):
    active = paths["activeMarker"]
    destination = active + "." + RELEASE + ".archived"
    r._require(not os.path.lexists(destination), "already_exists", "Incident archive already exists.")
    data = r._canonical_bytes(marker) + b"\n"
    r._require_private_root_file(active, "Active backup marker", r._sha256_bytes(data))
    evidence = {"marker": marker, "decision": decision, "archivedAt": r._utc_now()}
    encoded = r._canonical_bytes(evidence) + b"\n"
    digest = r._sha256_bytes(encoded)
    r._atomic_write_bytes(destination, encoded, 0o600, require_absent=True)
    r._require_private_root_file(destination, "Incident archive", digest)
    r._require(r._read_active_marker(paths) == marker, "state_corrupt", "Active marker changed.")
    r._safe_unlink(active)
    return {"archivedAt": evidence["archivedAt"], "archiveSha256": digest, "phase": "blocked"}


def run(r, inspector, request):
    plan = r._validate_frozen_plan(request["plan"])
    r._require(os.geteuid() == 0 and plan["releaseId"] == RELEASE and plan["artifact"]["executorSha256"] == EXECUTOR
               and plan["production"]["containerName"] == "questions-game-v1", "invalid_request", "Wrong release.")
    r._require_trusted_production_paths(plan)
    paths = r._release_paths(plan)
    for key in ("globalLock", "lock"):
        r._require_private_root_file(paths[key], key)
    write = request["action"] == "archive_recovered_incident"
    with r._file_lock(paths["globalLock"], exclusive=write), r._file_lock(paths["lock"], exclusive=write):
        state, stored = r._load_state(paths, verify_bundle=True)
        marker = r._read_active_marker(paths)
        r._require(plan == stored and state["eventsHeadSha256"] == EVENTS and marker is not None
                   and not os.path.lexists(paths["stageMarker"]), "state_corrupt", "Unexpected release state.")
        report = inspector.inspect(r, dict(request, replicaSummary=True))
        job = state["inFlight"]
        unit = "questions-release-%s-backup-%s" % (RELEASE, job["operationId"][:8])
        output, _, _ = r._run(["systemctl", "is-active", unit], ok_codes=(3, 4), timeout=10)
        check_recovery(r, state, marker, report, output.strip())
        folder = os.path.join(plan["server"]["backupRoot"], RELEASE + "." + job["operationId"])
        r._require_private_root_file(os.path.join(folder, "pre-upgrade.tar.gz"), "Original archive", BACKUP)
        r._require_private_root_file(os.path.join(folder, "backup-file-manifest.json"), "Original manifest", MANIFEST)
        status, _ = r._https_status(plan["verification"]["healthUrl"], 15)
        r._require(status == 200, "probe_failed", "Source HTTPS health failed.")
        decision = {"releaseId": RELEASE, "revision": 4, "phase": "blocked", "eventsHead": EVENTS,
                    "markerDigest": r._sha256_json(marker), "worker": output.strip().decode("ascii"),
                    "health": report["health"], "https": status, "ledger": report["ledger"],
                    "replica": REPLICA, "backup": BACKUP, "manifest": MANIFEST, "schema": SCHEMA,
                    "sourceStartedAt": report["sourceStartedAt"]}
        if not write:
            return decision
        r._require(request["expected"] == decision, "state_corrupt", "Incident changed after confirmation.")
        return preserve_marker(r, paths, marker, decision)


if __name__ == "__main__":
    request = BOOTSTRAP_REQUEST
    source = request["frozenSource"]
    if (request["action"] not in ("inspect_recovered_incident", "archive_recovered_incident")
            or hashlib.sha256(source.encode()).hexdigest() != EXECUTOR):
        raise SystemExit(65)
    r = types.ModuleType("frozen_release")
    exec(compile(source, "<frozen_release>", "exec"), r.__dict__)
    inspector = types.ModuleType("backup_inspector")
    exec(compile(request["inspector"], "<backup_inspector>", "exec"), inspector.__dict__)
    response = {"protocol": r.PROTOCOL, "action": request["action"], "nonce": request["nonce"]}
    try:
        response.update(ok=True, result=run(r, inspector, request))
    except Exception as exc:
        response.update(ok=False, error=r._redacted_exception(exc))
    r._emit_rpc(response)
