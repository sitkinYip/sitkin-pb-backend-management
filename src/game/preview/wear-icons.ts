import type { WearableIcon } from "../../../backend/contracts/wearable";

const names = {
  orbit: "星环", heart: "心意", moon: "星月", rings: "双环", bloom: "花信",
  compass: "星罗盘", comet: "流星", planet: "行星", letter: "星笺", gem: "晶石",
} satisfies Record<WearableIcon, string>;

export const wearIcons = (Object.keys(names) as WearableIcon[]).map(value => ({ value, label: names[value] }));
