import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { annualLabel, annualTarget } from "../../shared/recurrence.ts";
import hook from "../pb_hooks/lib/recurrence.js";

test("年度倒数按北京时间滚动，平年与农历小月不修改参照日期", () => {
  execFileSync(process.execPath, [fileURLToPath(new URL("../scripts/generate-recurrence.mjs", import.meta.url)), "--check"]);
  const native = process.env.STARWARD_PROGRESS_NATIVE_CHECKOUT;
  if (native) {
    assert.equal(readFileSync(join(native, "wear_common/src/main/ets/business/Recurrence.ets"), "utf8"),
      readFileSync(new URL("../../shared/recurrence.ts", import.meta.url), "utf8"));
  }
  for (const next of [annualTarget, hook.annualTarget]) {
    const day = (at, date = "2024-02-10", repeat = "lunar") => next(date, repeat, Date.parse(at + "+08:00"));
    assert.equal(day("2027-02-06T23:59:59"), "2027-02-06");
    assert.equal(day("2027-02-07T00:00:00"), "2028-01-26");
    assert.equal(day("2026-01-01T09:00:00", "2024-02-29", "solar"), "2026-02-28");
    assert.equal(day("2027-03-01T09:00:00", "2024-02-29", "solar"), "2028-02-29");
    assert.equal(day("2025-01-01T00:00:00", "2025-07-25"), "2025-07-25");
    assert.equal(day("2026-01-01T00:00:00", "2025-07-25"), "2026-07-14");
    assert.equal(day("2026-01-01T00:00:00", "2024-02-09"), "2026-02-16");
    assert.equal(day("2027-01-01T00:00:00", "2024-02-09"), "2027-02-05");
  }
  assert.equal(annualLabel("2025-07-25", "lunar"), "每年农历闰六月初一");
  assert.equal(annualLabel("2024-02-10", "lunar"), "每年农历正月初一");
  assert.equal(annualLabel("2024-02-29", "solar"), "每年公历2月29日");
});
