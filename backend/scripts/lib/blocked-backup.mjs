import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createReleaseTransport } from "./release-transport.mjs";
import {
  loadReleaseContext, parseCliArguments, unwrapRpcResponse, verifyInventoryRunnerAtHead,
} from "../release-pocketbase.mjs";

// Incident tools never replace the staged bundle or use an unreviewed worker.
export async function incidentProgram(filename) {
  const path = fileURLToPath(new URL(filename, import.meta.url));
  const bytes = await readFile(path);
  verifyInventoryRunnerAtHead(path, bytes);
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

export function checkFailedBackup(status) {
  if (status.phase !== "blocked" || status.blocked !== true || status.lastSafePhase !== "prepared" ||
      status.inFlight?.operation !== "backup" || status.inFlight.outcome !== "failed" ||
      status.activeMarker?.operation !== "backup" || status.activeMarker.operationId !== status.inFlight.operationId ||
      status.trafficMayHaveResumed !== false || status.nextOperation !== null) {
    throw new Error("Expected a confirmed blocked backup before production migration.");
  }
}

export async function backupIncident(args) {
  const options = parseCliArguments(["status", ...args]);
  const { plan, runnerSource } = await loadReleaseContext(options);
  const transport = createReleaseTransport({ socketPath: options.socket, ...plan.transport });
  const status = unwrapRpcResponse(await transport.rpc({ runnerSource, action: "status", plan }));
  checkFailedBackup(status);
  const inspector = await incidentProgram("./blocked-backup.py");
  const fields = { frozenSource: runnerSource, revision: status.revision, eventsHead: status.eventsHeadSha256 };
  return { plan, transport, status, inspector, fields };
}
