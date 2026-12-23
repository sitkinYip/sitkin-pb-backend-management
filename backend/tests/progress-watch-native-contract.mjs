import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { compileFunction } from "node:vm";

// The production decoder and its model imports contain no platform APIs.
// Run those sources against PocketBase responses without an app or a device.
async function nativeModules(checkout) {
  const { default: ts } = await import("typescript");
  const sourceRoot = pathToFileURL(`${checkout}/entry/src/main/ets/`);
  const loaded = new Map();
  function load(file) {
    if (loaded.has(file.href)) return loaded.get(file.href);
    const exports = {};
    const source = readFileSync(file, "utf8");
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    const compile = compileFunction(outputText, ["exports", "require"], { filename: file.pathname });
    loaded.set(file.href, exports);
    compile(exports, (name) => {
      if (name === "wear_common") return load(pathToFileURL(checkout + "/wear_common/Index.ets"));
      if (!name.startsWith(".")) throw new Error("Platform dependency in a pure decoder: " + name);
      return load(new URL(name + ".ets", file));
    });
    return exports;
  }
  return (path) => load(new URL(path, sourceRoot));
}

export async function loadNativeProgressWatchContract(checkout) {
  const load = await nativeModules(checkout);
  return {
    ...load("data/DtoDecoder.ets"),
    ProgressWatchCommand: load("business/ProgressWatch.ets").ProgressWatchCommand,
  };
}

export async function loadNativeWearableContract(checkout) {
  const load = await nativeModules(checkout);
  return {
    ...load("data/WearConfigDecoder.ets"),
    ...load("data/MilestoneDecoder.ets"),
    ...load("data/HomeLetterDecoder.ets"),
    ...load("data/NarrativeDecoder.ets"),
  };
}
