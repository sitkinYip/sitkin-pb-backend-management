import type { AdminMinigameEntry, AdminMinigameRelease } from "./contracts";
import { GameRequestError } from "./api";
import { gameConfigToFormText, type MinigameSettingsForm } from "./minigame-form";

export const minigameLibraryPath = "/admin/minigames";
export const minigameLibraryUnavailable = "当前后端尚未迁移小游戏库集合，暂不可登记或管理版本。题库仍可手动填写小游戏入口 URL。";

export function isMinigameLibraryUnavailable(error: unknown): boolean {
  return error instanceof GameRequestError && error.status === 409 && error.code === "BACKEND_NOT_READY";
}

export const minigameStatusLabels = { active: "启用中", archived: "已归档" };
export type MinigameStatusFilter = "all" | AdminMinigameEntry["status"];
export const minigameStatusOptions = [
  { value: "active", label: minigameStatusLabels.active },
  { value: "archived", label: minigameStatusLabels.archived },
];

export function filterMinigameLibrary(items: AdminMinigameEntry[], search: string, status: MinigameStatusFilter) {
  const keyword = search.trim().toLowerCase();
  return items.filter((game) => {
    if (status !== "all" && game.status !== status) return false;
    return !keyword || game.name.toLowerCase().includes(keyword) || game.slug.includes(keyword) ||
      game.releases.some(({ versionHash, entryUrl }) => versionHash.includes(keyword) || entryUrl.includes(keyword));
  });
}

export function recommendedRelease(game: AdminMinigameEntry): AdminMinigameRelease | undefined {
  return game.releases.find(({ status, versionHash }) => status === "active" && versionHash === game.latestVersionHash);
}

export function releasesByPublishTime(game: AdminMinigameEntry) {
  const time = (value: string) => Date.parse(value) || 0;
  return [...game.releases].sort((a, b) =>
    time(b.publishedAt) - time(a.publishedAt) || time(b.created) - time(a.created) || b.id.localeCompare(a.id),
  );
}

export function libraryDefaultSettings(game: AdminMinigameEntry): MinigameSettingsForm {
  return {
    judgeMode: game.defaultJudgeMode,
    minScore: game.defaultMinScore,
    minDurationSec: game.defaultMinDurationMs / 1000,
    bgmPolicy: game.defaultBgmPolicy,
    orientation: game.defaultOrientation,
    allowReplay: game.defaultAllowReplay,
    actionLabel: game.defaultActionLabel,
    gameConfigText: gameConfigToFormText(game.defaultGameConfig),
  };
}
