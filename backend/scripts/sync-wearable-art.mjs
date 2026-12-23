// Admin-only builds use the committed copy without a HarmonyOS toolchain.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const checkout = process.env.STARWARD_PROGRESS_NATIVE_CHECKOUT ??
  fileURLToPath(new URL("../../../starward_hm", import.meta.url));
for (const name of ["WearPalette", "WearEmblems", "WearArtwork"]) {
  const source = await readFile(join(checkout, "wearable/src/main/ets/ui/" + name + ".ets"), "utf8");
  const target = new URL("../../src/game/preview/" + (name === "WearArtwork" ? "wear-art" : name) + ".ts", import.meta.url);
  const output = "// Generated from " + name + ".ets by node backend/scripts/sync-wearable-art.mjs.\n" + source;
  if (process.argv.includes("--check")) {
    if (await readFile(target, "utf8") !== output) throw new Error(name + " is out of sync");
  } else {
    await writeFile(target, output);
  }
}
