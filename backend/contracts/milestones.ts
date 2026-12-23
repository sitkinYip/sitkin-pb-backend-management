import type { AnnualRepeat } from "../../shared/recurrence";

export type MilestoneType = "anniversary" | "countdown";
export interface Milestone {
  id: string;
  date: string;
  label: string;
  type: MilestoneType;
  repeat?: AnnualRepeat;
}
export interface MilestoneSnapshot {
  v: 1;
  player: string;
  items: Milestone[];
  defaultId: string;
}
export interface AdminMilestones {
  player: string;
  revision: number;
  items: (Milestone & { enabled: boolean })[];
  defaultId: string;
  legacyCaption: string;
}
export interface SaveMilestones {
  requestId: string;
  expectedRevision: number;
  items: (Omit<Milestone, "id" | "repeat"> & { id?: string; enabled: boolean; repeat?: AnnualRepeat | "" })[];
  removedIds: string[];
}
export interface MilestonePlayers {
  items: { id: string; account: string; displayName: string; status: "active" | "disabled" }[];
}
