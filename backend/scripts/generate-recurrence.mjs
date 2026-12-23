// Run with Node 24. Optional first argument is the unpacked lunar-javascript@1.7.9
// package directory (npm pack --ignore-scripts). The app never imports this package.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire, stripTypeScriptTypes } from "node:module";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
const source = new URL("../../shared/recurrence.ts", import.meta.url);
const hook = new URL("../pb_hooks/lib/recurrence.js", import.meta.url);
let code = readFileSync(source, "utf8");
const dir = process.argv[2];
if (dir && dir !== "--check") {
  const pkg = require(resolve(dir, "package.json"));
  assert.equal(pkg.name + "@" + pkg.version, "lunar-javascript@1.7.9");
  const { LunarYear, Lunar } = require(resolve(dir, "lunar.js"));
  const lines = [];
  for (let year = 1899; year <= 2201; year++) {
    const first = Date.parse(Lunar.fromYmd(year, 1, 1).getSolar().toYmd() + "T00:00:00Z");
    const offset = (first - Date.UTC(year, 0, 1)) / 86400000;
    let bits = offset << 17;
    const months = LunarYear.fromYear(year).getMonthsInYear();
    months.forEach((month, index) => {
      if (month.getMonth() < 0) bits |= -month.getMonth() << 13;
      bits |= (month.getDayCount() - 29) << index;
    });
    if ((year - 1899) % 10 === 0) lines.push([]);
    lines.at(-1).push("0x" + bits.toString(16));
  }
  code = code.replace(/(const LUNAR_YEARS: number\[\] = \[\n)[^\]]*/, "$1" + lines.map(line => "  " + line.join(", ") + ",\n").join(""));
  writeFileSync(source, code);
}
const compiled = stripTypeScriptTypes(code.split("export function annualLabel")[0])
  .replaceAll("export function ", "function ").replace(/ +$/gm, "").replace(/ {2,}(?=[,)=;{])/g, "").trimEnd();
const output = "// Generated from shared/recurrence.ts. Do not edit.\n" + compiled +
  "\n\nmodule.exports = { validRepeat, annualTarget };\n";
if (dir === "--check") assert.equal(readFileSync(hook, "utf8"), output);
else writeFileSync(hook, output);
