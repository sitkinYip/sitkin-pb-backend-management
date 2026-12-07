import type { MinigameManifest } from "../minigame-form";
import { displayTime } from "../ui";

export function MinigameManifestSummary({ manifest }: { manifest: MinigameManifest }) {
  return (
    <dl className="admin-minigame-manifest">
      <div><dt>游戏标识</dt><dd><code>{manifest.slug}</code></dd></div>
      <div><dt>版本哈希</dt><dd><code>{manifest.versionHash}</code></dd></div>
      <div><dt>文件数</dt><dd>{manifest.fileCount.toLocaleString("zh-CN")}</dd></div>
      <div><dt>体积</dt><dd>{manifest.totalBytes.toLocaleString("zh-CN")} 字节</dd></div>
      <div><dt>发布时间</dt><dd>{displayTime(manifest.createdAt)}</dd></div>
    </dl>
  );
}
