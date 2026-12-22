"""Read-only evidence for a confirmed failed backup. No retries or marker changes."""
import hashlib
import os
import re
import types


def inspect(r, request):
    plan = r._validate_frozen_plan(request["plan"])
    r._require_trusted_production_paths(plan)
    paths = r._release_paths(plan)
    state, stored = r._load_state(paths, verify_bundle=True)
    job = state["inFlight"]
    failure = state["evidence"]["failure"]
    r._require(stored == plan and state["phase"] == "blocked" and state["lastSafePhase"] == "prepared"
               and state["revision"] == request["revision"] and state["eventsHeadSha256"] == request["eventsHead"]
               and job["operation"] == "backup" and job["outcome"] == "failed"
               and not state["trafficMayHaveResumed"] and failure["previousPhase"] == "prepared"
               and failure["resultUnknown"] is False and failure["operationId"] == job["operationId"]
               and re.fullmatch("[a-f0-9]{32}", job["operationId"]), "state_corrupt", "Unexpected backup state.")
    r._worker_marker_matches(paths, r._read_active_marker(paths), plan, "backup", job["operationId"])
    facts = r._current_facts(plan, require_running=False, full_database=True)
    db = facts["database"]
    report = {"failure": failure["code"], "detailsSha256": failure["detailsSha256"],
              "started": job["startedAt"], "failed": job["failedAt"], "revision": state["revision"],
              "running": facts["containerRunning"], "health": facts["containerHealth"],
              "database": db["summarySha256"], "ledger": db["migrationLedgerSha256"],
              "schema": db["schemaDigest"], "compose": facts["composeSha256"], "image": facts["imageId"]}
    container = r._docker_inspect_container(plan["production"]["containerName"])
    report["sourceRestarts"] = container["RestartCount"]
    report["sourceHealthChecks"] = len(r._trailing_successful_healthchecks(container))
    report["sourceStartedAt"] = container["State"]["StartedAt"]
    report["sourceFinishedAt"] = container["State"]["FinishedAt"]
    folder = os.path.join(plan["server"]["backupRoot"], plan["releaseId"] + "." + job["operationId"])
    r._require(os.path.realpath(folder) == folder, "unsafe_path", "Unexpected backup path.")
    replica = os.path.join(folder, "restore", "pb_data", plan["production"]["databaseRelativePath"])
    if request.get("replicaSummary"):
        name = r._job_container_name(plan, job["operationId"], "restore-migrate")
        restored = r._docker_inspect_container(name)
        mounts = restored["Mounts"]
        r._require(restored["State"]["Status"] == "exited" and restored["State"]["ExitCode"] == 0
                   and restored["Image"] == plan["artifact"]["targetImageConfigDigest"]
                   and restored["HostConfig"]["NetworkMode"] == "none" and len(mounts) == 1
                   and mounts[0]["Source"] == os.path.dirname(replica) and os.path.realpath(replica) == replica
                   and mounts[0]["Destination"] == plan["production"]["dataContainerPath"]
                   and not any(r._container_exists(r._job_container_name(plan, job["operationId"], operation))
                               for operation in ("restore-serve-1", "restore-serve-2")),
                   "state_corrupt", "Expected only an exited, isolated migration replica.")
        report["replicaSummary"] = r._sqlite_summary(replica)
    if not facts["containerRunning"]:
        r._assert_no_other_data_owner(plan)
        r._assert_no_host_database_owner(plan)
        manifest = os.path.join(folder, "backup-file-manifest.json")
        archive = os.path.join(folder, "pre-upgrade.tar.gz")
        if os.path.isfile(manifest) and not os.path.islink(manifest):
            recorded, _ = r._read_json_file(manifest)
            report["filesMatch"] = recorded["files"] == r._backup_source_manifest(plan)["files"]
            report["manifest"] = r._sha256_file(manifest)
            if os.path.isfile(archive) and not os.path.islink(archive):
                report["archive"] = r._sha256_file(archive)
                report["size"] = os.stat(archive).st_size
        if os.path.isfile(replica) and os.path.realpath(replica) == replica:
            restored = r._sqlite_summary(replica)
            def stats(summary):
                return {(x["table"], x["index"] or "") for x in summary["sqliteStat1"]}
            report["removedStatistics"] = [list(row) for row in sorted(stats(db) - stats(restored))]
            report["addedStatistics"] = [list(row) for row in sorted(stats(restored) - stats(db))]
            report["replicaLedgerCount"] = len(restored["migrationFiles"])
            report["replicaMatchesSource"] = db == restored
            if restored["migrationFiles"] != db["migrationFiles"]:
                delta, _ = r._read_json_file(paths["delta"])
                try:
                    r._validate_migration_delta(db, restored, r._validate_delta(delta, plan), plan["migration"]["newFiles"])
                    report["deltaValid"] = True
                except r.ReleaseError as exc:
                    report["deltaValid"] = False
                    report["deltaError"] = exc.message
                    report["deltaHashMatches"] = r._sha256_json(exc.details or {}) == failure["detailsSha256"]
                    for key in ("table", "index", "collection"):
                        if re.fullmatch("[a-zA-Z0-9_]+", (exc.details or {}).get(key, "")):
                            report[key] = exc.details[key]
    return report


if __name__ == "__main__":
    request = BOOTSTRAP_REQUEST
    source = request["frozenSource"]
    if (request["action"] != "inspect_blocked_backup" or
            hashlib.sha256(source.encode()).hexdigest() != request["plan"]["artifact"]["executorSha256"]):
        raise SystemExit(65)
    r = types.ModuleType("frozen_release")
    exec(compile(source, "<frozen_release>", "exec"), r.__dict__)
    response = {"protocol": r.PROTOCOL, "action": request["action"], "nonce": request["nonce"]}
    try:
        response.update(ok=True, result=inspect(r, request))
    except Exception as exc:
        response.update(ok=False, error=r._redacted_exception(exc))
    r._emit_rpc(response)
