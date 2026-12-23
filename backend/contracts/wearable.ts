import type { AnnualRepeat } from "../../shared/recurrence";
import type { MilestonePlayers, MilestoneType } from "./milestones";
export type WearableIcon = "orbit" | "heart" | "moon" | "rings" | "compass" | "comet" | "planet" | "letter" | "gem" | "bloom";
export type WearableIconScene = "home" | "radar" | "waiting" | "ready" | "pending" | "pulse";
export type WearableIcons = Partial<Record<WearableIconScene, WearableIcon>>;
export type WearableTone = "idle" | "aurora" | "amethyst" | "gold";
export type WearableCaption = "rank" | "label" | "hidden";
export interface WearableEffects {
  autoSeconds: number;
  pulseMs: number;
  pulse: boolean;
  finale: boolean;
  vibration: boolean;
  icons?: WearableIcons;
}
export interface WearableRadar { tone: WearableTone; label: string; icon?: WearableIcon }
export interface WearableSnapshot {
  v: 1;
  player: string;
  enabled: boolean;
  refreshSeconds?: number;
  captionMode?: WearableCaption;
  effects?: WearableEffects;
  milestone?: { date: string; label: string; type?: MilestoneType; repeat?: AnnualRepeat };
  radar?: WearableRadar;
  awakening?: { key: string; letterId: string; assignmentId: string };
}
export interface WearableProfile {
  revision: number;
  status: "active" | "disabled";
  captionMode: WearableCaption;
  milestoneType: MilestoneType;
  milestoneRepeat?: AnnualRepeat;
  milestoneDate: string;
  milestoneLabel: string;
  radarLabel: string;
  radarTone: WearableTone;
  radarOverrides: (WearableRadar & { assignment: string })[];
  effects: WearableEffects;
}
export interface WearableActivity {
  id: string;
  homeLetter: string;
  assignment: string;
  startsAt: string;
  endsAt: string;
  status: "pending" | "triggered" | "presented" | "revoked";
  triggeredAt: string;
  presentedAt: string;
  revision: number;
}
export type WearablePlayers = MilestonePlayers;
export interface AdminWearable {
  sharedMilestone?: true;
  rank: string;
  tasks: { id: string; title: string }[];
  player: string;
  profile: WearableProfile;
  letters: { id: string; title: string; startsAt: string; endsAt: string; frequencyType: string }[];
  history: WearableActivity[];
}
