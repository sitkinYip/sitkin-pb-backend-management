import type { MilestoneType } from "../../../backend/contracts/milestones";

// Calendar days in UTC+8. A countdown reaches zero, an anniversary begins at one.
export function milestoneDays(date: string, type: MilestoneType, now = Date.now()) {
  if (!date) return null;
  const offset = Math.floor((now + 28800000) / 86400000) - Date.parse(date + "T00:00:00Z") / 86400000;
  if (!Number.isFinite(offset)) return null;
  return offset < 0 || type === "countdown" ? offset : offset + 1;
}

export function milestonePrefix(days: number, type: MilestoneType) {
  return days < 0 ? "还有" : type === "countdown" ? "已过" : "第";
}
