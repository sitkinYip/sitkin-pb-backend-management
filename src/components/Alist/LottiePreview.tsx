import { useEffect, useRef, useState } from "react";
import { Button } from "antd";
import type { AnimationItem } from "lottie-web";
import { maxLottieBytes, parseLottieJson } from "../../services/lottie";

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function prepareData(text: string, source: string) {
  const data = parseLottieJson(text);
  // 预览使用本地字体或动画内置字形，避免远程动效加载管理台样式。
  if (isObject(data.fonts) && Array.isArray(data.fonts.list))
    for (const font of data.fonts.list)
      if (isObject(font)) delete font.fPath;
  if (Array.isArray(data.assets)) {
    for (const asset of data.assets) {
      if (!isObject(asset) || typeof asset.p !== "string") continue;
      const prefix = typeof asset.u === "string" && !asset.e ? asset.u : "";
      const address = new URL(prefix + asset.p, source);
      if (!["https:", "http:"].includes(address.protocol) && !address.href.startsWith("data:image/"))
        throw new Error("Lottie 动效引用了不支持的资源地址。");
      asset.p = address.href;
      asset.u = "";
    }
  }
  return data;
}

export function LottiePreview({ url }: { url: string }) {
  const view = useRef<HTMLDivElement>(null);
  const player = useRef<AnimationItem | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const container = view.current;
    if (!container) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function fail() {
      if (signal.aborted) return;
      clearTimeout(timer);
      player.current?.pause();
      setStatus("error");
    }
    async function load(container: HTMLDivElement) {
      const source = new URL(url);
      if (!["https:", "http:"].includes(source.protocol) || source.username || source.password)
        throw new Error("Lottie 预览须使用 HTTP(S) 链接。");
      // 轻量播放器按需加载，远程动画数据无法执行表达式。
      const [{ default: lottie }, response] = await Promise.all([
        import("lottie-web/build/player/lottie_light"),
        fetch(source, {
          credentials: "omit",
          signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
        }),
      ]);
      if (!response.ok) throw new Error("无法读取 Lottie 文件。");
      if (Number(response.headers.get("content-length")) > maxLottieBytes) throw new Error("文件超过 10 MiB");
      const blob = await response.blob();
      if (blob.size > maxLottieBytes) throw new Error("文件超过 10 MiB");
      const data = prepareData(await blob.text(), response.url || source.href);
      if (signal.aborted) return;
      const settings = {
        container,
        animationData: data,
        renderer: "svg" as const,
        autoplay: !(typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches),
        loop: false,
        autoloadSegments: false,
      };
      const instance = lottie.loadAnimation(settings);
      player.current = instance;
      timer = setTimeout(fail, 20_000);
      instance.addEventListener("data_failed", fail);
      instance.addEventListener("error", fail);
      instance.addEventListener("DOMLoaded", () => {
        clearTimeout(timer);
        if (!signal.aborted) setStatus("ready");
      });
    }
    setStatus("loading");
    void load(container).catch(fail);
    return () => {
      controller.abort();
      clearTimeout(timer);
      player.current?.destroy();
      player.current = null;
    };
  }, [url]);

  return (
    <div className="admin-lottie-preview">
      <div
        ref={view}
        className="admin-lottie-preview-canvas"
        role="img"
        aria-label="Lottie 动效预览"
        hidden={status !== "ready"}
      />
      {status === "loading" && <div role="status">正在加载 Lottie 动效…</div>}
      {status === "error" && (
        <div className="admin-media-preview-error" role="alert">
          Lottie 动效加载失败，请确认文件不超过 10 MiB、格式正确、链接可访问，且 CDN 允许后台跨域读取。
        </div>
      )}
      {status === "ready" && (
        <Button size="small" disabled={false} onClick={() => player.current?.goToAndPlay(0, true)}>播放动效</Button>
      )}
    </div>
  );
}
