// Print only the audit hashes, times and counts needed for the dated deployment record.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createReleaseTransport } from "./lib/release-transport.mjs";
import {
  loadReleaseContext, parseCliArguments, unwrapRpcResponse, verifyInventoryRunnerAtHead,
} from "./release-pocketbase.mjs";

const options = parseCliArguments(["status", ...process.argv.slice(2)]);
const { plan, runnerSource } = await loadReleaseContext(options);
const transport = createReleaseTransport({ socketPath: options.socket, ...plan.transport });
const status = unwrapRpcResponse(await transport.rpc({ runnerSource, action: "status", plan }));
if (status.phase !== "recorded" || status.running || status.blocked ||
    status.activeMarker !== null || status.inFlight !== null || status.nextOperation !== null) {
  throw new Error("A completed, unblocked recorded release is required.");
}
const path = fileURLToPath(new URL("./lib/release-receipt.py", import.meta.url));
const bytes = await readFile(path);
verifyInventoryRunnerAtHead(path, bytes);
const result = unwrapRpcResponse(await transport.rpc({
  runnerSource: new TextDecoder("utf-8", { fatal: true }).decode(bytes),
  action: "read_release_receipt", plan,
  fields: { frozenSource: runnerSource, eventsHead: status.eventsHeadSha256, revision: status.revision },
}));
console.log(JSON.stringify(result, null, 2));
