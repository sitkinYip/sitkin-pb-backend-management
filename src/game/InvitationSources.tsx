import { Select } from "antd";
import type { InvitationField, InvitationSource, InvitationSources as Sources } from "./contracts";
import { fieldLabels, fields, sourceLabels } from "./invitation-config";

export function InvitationSources({
  isCustom,
  busy,
  bound,
  sources,
  changeSource,
}: {
  isCustom: boolean;
  busy: boolean;
  bound: boolean;
  sources: Sources;
  changeSource: (key: InvitationField, value: InvitationSource) => void;
}) {
  return (
    <details className="admin-invite-sources">
      <summary>高级设置 · 逐项选择参数来源</summary>
      <p>关闭会清空对应配置。更改写入链接的值，需重新写卡或分享。</p>
      {fields
        .filter((key) => isCustom || ["account", "assignmentId", "letterId"].includes(key))
        .map((key) => (
          <div key={key}>
            {fieldLabels[key]}
            <Select
              aria-label={fieldLabels[key] + "来源"}
              value={sources[key]}
              disabled={busy || (key === "account" && !bound)}
              onChange={(value) => changeSource(key, value)}
              options={Object.entries(sourceLabels).map(([value, label]) => ({ value, label }))}
            />
          </div>
        ))}
    </details>
  );
}
