import { Button, ColorPicker, Form, Input, Radio } from "antd";
import type { FormInstance } from "antd";
import type { WearableIcon } from "../../../backend/contracts/wearable";
import { Field } from "../ui";
import { WearFace, WearMark } from "../preview/WearFace";
import { finaleHaloColor } from "../preview/wear-art";

import { wearIcons } from "../preview/wear-icons";

const haloTints = [
  ["冰蓝", finaleHaloColor("orbit")], ["柔粉", finaleHaloColor("heart")], ["淡紫", finaleHaloColor("moon")],
  ["香槟", finaleHaloColor("rings")], ["薄荷", "#68DEC7"], ["月白", "#DDE5F4"],
];

function HaloControl({ id, icon, value, onChange, inactive }: {
  id?: string; icon?: WearableIcon; value?: string; onChange?: (color: string) => void; inactive: boolean;
}) {
  const color = finaleHaloColor(icon ?? "", value);
  const disabled = inactive ? true : undefined;
  return <div className="admin-watch-halo" role="group" aria-label="腕上外环颜色">
    <Button disabled={disabled} aria-pressed={!value} onClick={() => onChange?.("")}>自动配色</Button>
    <div className="admin-watch-tints">
      {haloTints.map(([name, hex]) =>
        <Button key={name} type="text" shape="circle" title={name} aria-label={name} disabled={disabled}
          aria-pressed={value === hex} onClick={() => onChange?.(hex)}>
          <span style={{ backgroundColor: hex }} />
        </Button>)}
    </div>
    <ColorPicker value={color} format="hex" disabledFormat disabledAlpha disabled={disabled}
      onChange={next => onChange?.(next.toHexString().toUpperCase())}>
      <Button id={id} disabled={disabled} aria-label="自定义外环颜色" title="自定义外环颜色" aria-pressed={!!value}>
        <span className="admin-watch-chip" style={{ backgroundColor: color }} />
        {color}
      </Button>
    </ColorPicker>
  </div>;
}

export function WearStoryFields({ form }: { form: FormInstance }) {
  const line = Form.useWatch(["payload", "wearableLine"], form)?.trim() ?? "";
  const selected = Form.useWatch(["payload", "wearableIcon"], form);
  const icon = wearIcons.find(item => item.value === selected)?.value;
  const haloColor = Form.useWatch(["payload", "wearableHaloColor"], form);
  return <div className="admin-watch-story">
    <div>
      <Field name={["payload", "wearableLine"]} label="腕上共振短句"
        extra="进入已解锁的剧情时同步到手表。清空并保存会同时移除图标和外环配色。">
        <Input maxLength={16} showCount allowClear />
      </Field>
      <Field name={["payload", "wearableIcon"]} label="腕上共振图标" initialValue="">
        <Radio.Group className="admin-watch-choices" aria-label="腕上共振图标" disabled={line ? undefined : true}>
          <Radio.Button value=""><span>无图标</span></Radio.Button>
          {wearIcons.map(({ value, label }) => <Radio.Button key={value} value={value}>
            <span className="admin-watch-swatch"><WearMark size={32} viewport={38} icon={value} /></span>
            {label}
          </Radio.Button>)}
        </Radio.Group>
      </Field>
      <Field name={["payload", "wearableHaloColor"]} label="腕上外环颜色" initialValue=""
        extra="自动配色跟随图标。点色值可自定义，换图标时保留所选颜色。">
        <HaloControl icon={icon} inactive={!line} />
      </Field>
    </div>
    {line && <WearFace scene="finale" line={line} icon={icon} haloColor={haloColor} />}
  </div>;
}
