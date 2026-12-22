"""Only start the existing original container, leaving the failed attempt locked."""
import hashlib
import os
import re
import types


def resume(r, inspector, request):
    plan = r._validate_frozen_plan(request["plan"])
    r._require_trusted_production_paths(plan)
    paths = r._release_paths(plan)
    name = plan["production"]["containerName"]
    r._require(os.geteuid() == 0 and name == "questions-game-v1" and not os.path.lexists(paths["stageMarker"])
               and all(os.path.isfile(paths[k]) for k in ("lock", "globalLock")), "unsafe_path", "Release lock mismatch.")
    with r._file_lock(paths["globalLock"]), r._file_lock(paths["lock"]):
        state, stored = r._load_state(paths, verify_bundle=True)
        unit = state["inFlight"]["unit"]
        r._require(plan == stored and re.fullmatch(r"questions-release-[a-z0-9_-]+-backup-[0-9a-f]{8}", unit),
                   "state_corrupt", "Invalid backup unit.")
        output, _, _ = r._run(["systemctl", "is-active", unit], ok_codes=(3, 4), timeout=10)
        r._require(output.strip() in (b"failed", b"inactive", b"unknown"), "state_corrupt", "Backup worker not stopped.")
        container = r._docker_inspect_container(name)
        identity = container["Id"]
        report = inspector.inspect(r, request)
        r._require(report == request["evidence"] and report["filesMatch"] is True and report["running"] is False
                   and report["failure"] == "delta_mismatch" and report["database"] == request["beforeSummary"]
                   and report["image"] == plan["source"]["imageId"] and report["compose"] == plan["source"]["composeSha256"]
                   and report["ledger"] == plan["source"]["migrationLedgerSha256"] and report["deltaHashMatches"]
                   and re.fullmatch("[a-f0-9]{64}", identity) and container["State"]["Status"] == "exited"
                   and container["Image"] == report["image"] and r._docker_inspect_container(name)["Id"] == identity
                   and report["started"][:19] <= report["sourceFinishedAt"][:19] <= report["failed"][:19]
                   and report["sourceStartedAt"][:19] < report["started"][:19],
                   "source_drift", "No matching stopped original container and unchanged source.")
        r._assert_no_other_data_owner(plan)
        r._assert_no_host_database_owner(plan)
        r._run(["docker", "start", identity], timeout=60, unknown_on_timeout=True)
        healthy = r._wait_target_healthy(plan, identity, 0)
        facts = r._current_facts(plan, require_running=True, full_database=True)
        r._require(facts["database"]["schemaDigest"] == report["schema"], "source_drift", "Unexpected schema.")
        status, _ = r._https_status(plan["verification"]["healthUrl"], 15)
        r._require(status == 200, "probe_failed", "Source HTTPS health probe failed after restart.")
        return {"started": healthy["State"]["StartedAt"], "running": facts["containerRunning"],
                "health": facts["containerHealth"], "successfulChecks": len(r._trailing_successful_healthchecks(healthy)),
                "restarts": facts["containerRestartCount"], "https": status, "originalImage": facts["imageId"] == report["image"],
                "ledgerCount": len(facts["database"]["migrationFiles"]), "checkedAt": r._utc_now()}


if __name__ == "__main__":
    request = BOOTSTRAP_REQUEST
    source = request["frozenSource"]
    if (request["action"] != "resume_original_after_backup" or
            hashlib.sha256(source.encode()).hexdigest() != request["plan"]["artifact"]["executorSha256"]):
        raise SystemExit(65)
    r = types.ModuleType("frozen_release")
    exec(compile(source, "<frozen_release>", "exec"), r.__dict__)
    inspector = types.ModuleType("backup_inspector")
    exec(compile(request["inspector"], "<backup_inspector>", "exec"), inspector.__dict__)
    response = {"protocol": r.PROTOCOL, "action": request["action"], "nonce": request["nonce"]}
    try:
        response.update(ok=True, result=resume(r, inspector, request))
    except Exception as exc:
        response.update(ok=False, error=r._redacted_exception(exc))
    r._emit_rpc(response)
