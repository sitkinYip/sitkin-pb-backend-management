// Read-only incident inspection, independent of the release state machine.
// Only the checksummed version of the worker from this release is imported.
import { writeFile } from "node:fs/promises";
import { backupIncident } from "./lib/blocked-backup.mjs";
import { unwrapRpcResponse } from "./release-pocketbase.mjs";

const args = process.argv.slice(2);
const summaryFile = args[0] === "--replica-summary" ? args.splice(0, 2)[1] : null;
const { plan, transport, inspector, fields } = await backupIncident(args);
const report = unwrapRpcResponse(await transport.rpc({
  runnerSource: inspector, action: "inspect_blocked_backup", plan,
  fields: { ...fields, replicaSummary: !!summaryFile },
}));
const { replicaSummary, ...publicEvidence } = report;
if (summaryFile) {
  if (!replicaSummary) throw new Error("A completed isolated migration is required.");
  await writeFile(summaryFile, JSON.stringify(replicaSummary), { flag: "wx", mode: 0o600 });
}
console.log(JSON.stringify(publicEvidence, null, 2));
