"""Read only terminal, verified release evidence. Do not return host or business data."""
import hashlib
import os
import types


def release_receipt(r, request):
    plan = r._validate_frozen_plan(request["plan"])
    r._require_trusted_production_paths(plan)
    paths = r._release_paths(plan)
    for key in ("globalLock", "lock"):
        r._require_private_root_file(paths[key], key)
    with r._file_lock(paths["globalLock"], exclusive=False), r._file_lock(paths["lock"], exclusive=False):
        state, stored = r._load_state(paths, verify_bundle=True)
        r._require(state["phase"] == "recorded" and stored == plan and state["inFlight"] is None
                   and state["revision"] == request["revision"] and state["eventsHeadSha256"] == request["eventsHead"]
                   and r._read_active_marker(paths) is None and not os.path.lexists(paths["stageMarker"]),
                   "state_corrupt", "Expected a recorded release without pending operations.")
        r._verify_recorded_artifacts(plan, paths, state)
        backup = r._backup_verification_path(plan, state)
        database = r._expected_pre_switch_database(plan, state)
        evidence = state["evidence"]
        switch = evidence["switch"]
        final = evidence["finalize"]
        container = r._docker_inspect_container(plan["production"]["containerName"])
        r._verify_target_container(plan, container)
        r._require_switch_container_continuity(plan, container, switch)
        return {
            "releaseId": plan["releaseId"], "eventsHead": state["eventsHeadSha256"],
            "maintenanceStartedAt": backup["maintenanceStartedAt"], "stoppedAt": backup["targetStoppedAt"],
            "archiveSha256": backup["archiveSha256"], "archiveSize": backup["archiveSize"],
            "manifestSha256": backup["fileManifestSha256"], "backupSha256": evidence["backup"]["verificationSha256"],
            "backupVerifiedAt": backup["verifiedAt"], "serveCycles": len(backup["serveCycles"]),
            "ledger": database["migrationLedgerSha256"], "migrationSha256": evidence.get("migration", {}).get("verificationSha256"),
            "startedAt": container["State"]["StartedAt"], "checks": switch["successfulHealthchecks"],
            "verifiedAt": switch["verifiedAt"], "recordedAt": final["recordedAt"],
            "rootReleaseSha256": final["rootReleaseSha256"], "rootChecksumsSha256": final["rootChecksumsSha256"],
            "reportSha256": final["reportSha256"],
        }


if __name__ == "__main__":
    request = BOOTSTRAP_REQUEST
    source = request["frozenSource"]
    if (request["action"] != "read_release_receipt" or
            hashlib.sha256(source.encode()).hexdigest() != request["plan"]["artifact"]["executorSha256"]):
        raise SystemExit(65)
    r = types.ModuleType("frozen_release")
    exec(compile(source, "<frozen_release>", "exec"), r.__dict__)
    response = {"protocol": r.PROTOCOL, "action": request["action"], "nonce": request["nonce"]}
    try:
        response.update(ok=True, result=release_receipt(r, request))
    except Exception as exc:
        response.update(ok=False, error=r._redacted_exception(exc))
    r._emit_rpc(response)
