import overviewRaw from "../../../docs/api/01-overview-and-auth.md?raw";
import playerAccountRaw from "../../../docs/api/02-player-account-and-home.md?raw";
import playerGameplayRaw from "../../../docs/api/03-player-gameplay.md?raw";
import pushWatchRaw from "../../../docs/api/04-push-and-progress-watch.md?raw";
import adminAccountsRaw from "../../../docs/api/05-admin-accounts-and-audit.md?raw";
import adminContentRaw from "../../../docs/api/06-admin-content-and-minigames.md?raw";
import adminOpsRaw from "../../../docs/api/07-admin-operations-and-rewards.md?raw";
import adminExtrasRaw from "../../../docs/api/08-admin-extra-config-and-titles.md?raw";
import { apiDocMetas } from "./meta";
import { parseApiDoc, type ParsedApiDoc } from "./parser";

const rawById: Record<string, string> = {
  "overview-and-auth": overviewRaw,
  "player-account-and-home": playerAccountRaw,
  "player-gameplay": playerGameplayRaw,
  "push-and-progress-watch": pushWatchRaw,
  "admin-accounts-and-audit": adminAccountsRaw,
  "admin-content-and-minigames": adminContentRaw,
  "admin-operations-and-rewards": adminOpsRaw,
  "admin-extra-config-and-titles": adminExtrasRaw,
};

export const apiDocCategories: ParsedApiDoc[] = apiDocMetas.map((meta) =>
  parseApiDoc(meta, rawById[meta.id] ?? ""),
);

export const totalApiEndpointCount = apiDocCategories.reduce(
  (sum, doc) => sum + doc.endpoints.length,
  0,
);
