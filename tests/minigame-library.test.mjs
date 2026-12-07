import { after } from "node:test";
import { fileURLToPath } from "node:url";
import { Window } from "happy-dom";
import { createServer } from "vite";

const window = new Window({
  url: "http://127.0.0.1:9184/minigames",
  console: { ...console, error() {} },
  settings: { disableCSSFileLoading: true, disableJavaScriptFileLoading: true, disableIframePageLoading: true },
});
for (const name of [
  "window", "document", "navigator", "localStorage", "HTMLElement", "HTMLInputElement", "HTMLBodyElement", "HTMLHtmlElement", "SVGElement",
  "ShadowRoot", "Element", "Node", "MutationObserver", "ResizeObserver", "getComputedStyle", "matchMedia",
  "requestAnimationFrame", "cancelAnimationFrame", "innerWidth", "innerHeight", "scrollX", "scrollY",
]) {
  Object.defineProperty(globalThis, name, { configurable: true, value: window[name] });
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const vite = await createServer({
  configFile: false, envFile: false,
  define: { "import.meta.env.VITE_POCKET_BASE_HOST": JSON.stringify(window.location.origin) },
  esbuild: { jsx: "automatic" },
  resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } },
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});
after(async () => {
  await vite.close();
  await window.happyDOM.close();
});
await vite.ssrLoadModule("/tests/minigame-library.test.tsx");
