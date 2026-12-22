// Operator-approved disposition of one known failed backup. Never resumes that release.
import { backupIncident, incidentProgram } from "./lib/blocked-backup.mjs";
import { requireInteractivePhrase, unwrapRpcResponse } from "./release-pocketbase.mjs";

const { plan, transport, status, inspector, fields } = await backupIncident(process.argv.slice(2));
if (plan.releaseId !== "nfc-home-letter-delivery-20261222" || status.revision !== 4 ||
    status.eventsHeadSha256 !== "1e735ad24f5ff2bef4ffdd6361addeaefe7a7cfd89af2d79c826fc9f97b5857d") {
  throw new Error("This incident does not match the approved failed backup.");
}
const runnerSource = await incidentProgram("./archive-home-letter-incident.py");
const read = async () => unwrapRpcResponse(await transport.rpc({
  runnerSource, action: "inspect_recovered_incident", plan, fields: { ...fields, inspector },
}));
const checked = await read();
console.log(JSON.stringify(checked));
await requireInteractivePhrase(`ARCHIVE FAILED BACKUP MARKER ${plan.releaseId} REVISION ${status.revision}`);
const result = unwrapRpcResponse(await transport.rpc({
  runnerSource, action: "archive_recovered_incident", plan,
  fields: { ...fields, inspector, expected: checked },
}));
const after = unwrapRpcResponse(await transport.rpc({ runnerSource: fields.frozenSource, action: "status", plan }));
if (after.phase !== "blocked" || after.activeMarker !== null || after.nextOperation !== null ||
    after.eventsHeadSha256 !== status.eventsHeadSha256 || after.revision !== status.revision ||
    after.inFlight?.operationId !== status.inFlight.operationId) {
  throw new Error("Archive outcome unknown. Check status. Do not retry.");
}
console.log(JSON.stringify(result));
