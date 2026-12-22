// Standalone companion contract. The game and web player DTOs are unchanged.
export type WearableTone = "idle" | "aurora" | "amethyst" | "gold";
export type WearableCaption = "rank" | "label" | "hidden";
export interface WearableEffects {
  autoSeconds: number;
  pulseMs: number;
  pulse: boolean;
  finale: boolean;
  vibration: boolean;
}
export interface WearableRadar { tone: WearableTone; label: string }
export interface WearableSnapshot {
  v: 1;
  player: string;
  enabled: boolean;
  refreshSeconds?: number;
  captionMode?: WearableCaption;
  effects?: WearableEffects;
  milestone?: { date: string; label: string };
  radar?: WearableRadar;
  awakening?: { key: string; letterId: string; assignmentId: string };
}
export interface WearableProfile {
  revision: number;
  status: "active" | "disabled";
  captionMode: WearableCaption;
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
export interface WearablePlayers {
  items: { id: string; account: string; displayName: string; status: "active" | "disabled" }[];
}
export interface AdminWearable {
  rank: string;
  tasks: { id: string; title: string }[];
  player: string;
  profile: WearableProfile;
  letters: { id: string; title: string; startsAt: string; endsAt: string; frequencyType: string }[];
  history: WearableActivity[];
}
