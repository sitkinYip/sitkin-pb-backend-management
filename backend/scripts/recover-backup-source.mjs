// Separate incident procedure. Does not resume a blocked release or restore a snapshot.
import { readFile } from "node:fs/promises";
import { backupIncident, incidentProgram } from "./lib/blocked-backup.mjs";
import { unwrapRpcResponse, requireInteractivePhrase } from "./release-pocketbase.mjs";
import { parseStrictJson } from "./lib/strict-json.mjs";
import { canonicalJson, digestBytes } from "./lib/release-plan.mjs";

const [beforePath, evidencePath, ...args] = process.argv.slice(2);
const { plan, status, transport, inspector, fields } = await backupIncident(args);
const before = parseStrictJson(await readFile(beforePath, "utf8")).result;
const evidence = parseStrictJson(await readFile(evidencePath, "utf8"));
if (before.phase !== "prepared" || before.ready !== true || before.blocked !== false ||
    before.planSha256 !== digestBytes(canonicalJson(plan)) || before.releaseId !== plan.releaseId ||
    before.sourceFacts.imageId !== plan.source.imageId || before.sourceFacts.composeSha256 !== plan.source.composeSha256 ||
    before.sourceFacts.database.migrationLedgerSha256 !== plan.source.migrationLedgerSha256 ||
    evidence.database !== before.sourceFacts.database.summarySha256 || evidence.revision !== status.revision ||
    !evidence.filesMatch || evidence.running !== false || evidence.failure !== "delta_mismatch") {
  throw new Error("Source recovery requires matching prepared preflight and confirmed backup failure evidence.");
}
const source = await incidentProgram("./recover-backup-source.py");
await requireInteractivePhrase(`RESUME ORIGINAL ${plan.production.containerName} AFTER FAILED BACKUP ${plan.releaseId}`);
const report = unwrapRpcResponse(await transport.rpc({
  runnerSource: source, action: "resume_original_after_backup", plan, timeoutMs: 600_000,
  fields: { ...fields, inspector,
    evidence, beforeSummary: before.sourceFacts.database.summarySha256 },
}));
console.log(JSON.stringify(report, null, 2));
