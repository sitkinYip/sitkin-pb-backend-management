import { Select } from "antd";
import type { WearableIcon } from "../../../backend/contracts/wearable";
import { WearMark } from "../preview/WearFace";
import { wearIcons } from "../preview/wear-icons";

const options = wearIcons.map(({ value, label }) => ({
  value,
  label: <span className="admin-watch-option">
    <span className="admin-watch-swatch"><WearMark size={25} viewport={28} icon={value} /></span>
    {label}
  </span>,
}));

export function WearIconSelect({ fallback, value, ...props }: {
  fallback: string; id?: string; value?: WearableIcon | ""; onChange?: (value: WearableIcon | "") => void;
}) {
  return <Select {...props} value={value ?? ""} virtual={false} className="admin-watch-icon-select"
    popupMatchSelectWidth={false} options={[{ value: "", label: fallback }, ...options]} />;
}
