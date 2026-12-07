import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { Alert, Button, Modal, Select, Switch, Tag, Typography } from "antd";
import { ReloadOutlined } from "@ant-design/icons";
import { minigameRejectionLabels } from "../display-labels";
import {
  evaluatePreviewSubmit,
  JSAPI_UI_REQUEST_EXIT,
  JSAPI_VERSION,
  MINIGAME_CONNECT_TYPE,
  MINIGAME_PROTOCOL_VERSION,
  parseMinigameBootMessage,
  parseMinigameEntryUrl,
  parseMinigameGameMessage,
  type PreviewCapabilities,
  type PreviewHostState,
  type PreviewPenalty,
  type PreviewSubmitAck,
  type PreviewSubmitPayload,
} from "../minigame-form";
import type { GameMinigameConfig } from "../contracts";
import { createRequestId } from "../request-id";

export type SandboxConfig = Pick<GameMinigameConfig, "entryUrl" | "judgeMode" | "minScore" | "gameConfig"> & {
  acceptedAnswers: string[];
  fuzzyMatch: boolean;
  minDurationMs: number;
};

type GameTheme = "light" | "dark";
type ContextUpdate = { theme: GameTheme; muted: boolean; reducedMotion: boolean };
type Departure = { kind: "cooldown" | "completed" | "exit"; message?: string };
const jsapiErrors = {
  NOT_READY: "小游戏尚未就绪",
  METHOD_NOT_FOUND: "宿主未提供此接口",
  INVALID_PARAMS: "退出请求不接受参数",
};
type JsapiError = keyof typeof jsapiErrors;
type HostMessage =
  | { type: "host:init"; payload: ContextUpdate & {
      protocolVersion: 1;
      sessionId: string;
      mode: "preview";
      safeArea: { top: number; right: number; bottom: number; left: number };
      config: Record<string, unknown>;
      rules: { hasPenalty: boolean; judgeMode: SandboxConfig["judgeMode"]; minScore?: number };
      state: PreviewHostState;
      jsapi: { version: typeof JSAPI_VERSION; methods: string[] };
    } }
  | { type: "host:contextUpdate"; payload: ContextUpdate }
  | { type: "host:stateUpdate"; payload: PreviewHostState }
  | { type: "host:response"; requestId: string; ok: true; data: PreviewSubmitAck }
  | { type: "host:jsapiResponse"; requestId: string } & (
      | { ok: true; data: { outcome: "closed" } }
      | { ok: false; error: { code: JsapiError; message: string } }
    );

function initialState(): PreviewHostState {
  return { wrongCount: 0, cooldownUntil: null, locked: false, serverTime: new Date().toISOString() };
}

function liveState(previous: PreviewHostState, now = Date.now()): PreviewHostState {
  const { wrongCount, locked, cooldownUntil } = previous;
  return {
    wrongCount, locked,
    cooldownUntil: cooldownUntil && Date.parse(cooldownUntil) > now ? cooldownUntil : null,
    serverTime: new Date(now).toISOString(),
  };
}

export function MinigameSandboxModal({ config, onClose }: { config: SandboxConfig; onClose: () => void }) {
  const [open, setOpen] = useState(true);
  const entry = parseMinigameEntryUrl(config.entryUrl);
  const origin = entry ? new URL(entry.entryUrl).origin : null;
  useEffect(() => {
    if (!open) return;
    // 舞台卸载后，焦点可能暂时回到页面。弹窗仍接收关闭键。
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented) setOpen(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open]);
  return (
    <Modal
      title="沙箱试玩验收"
      open={open}
      onCancel={() => setOpen(false)}
      afterClose={onClose}
      width="min(1120px, calc(100vw - 24px))"
      rootClassName="admin-minigame-modal"
      footer={null}
      maskClosable={false}
      focusTriggerAfterClose={false}
      destroyOnHidden
    >
      {open && (
        origin && origin !== window.location.origin
          ? <SandboxStage config={config} origin={origin} />
          : <Alert type="error" showIcon message="请使用有效的小游戏发布地址，且游戏与管理端须使用不同源站。" />
      )}
    </Modal>
  );
}

function SandboxStage({ config, origin }: { config: SandboxConfig; origin: string }) {
  const stage = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const broadcast = useRef<(message: HostMessage) => void>(() => {});
  const [state, setState] = useState(initialState);
  const currentState = useRef(state);
  const completed = useRef(false);
  const startedAtMs = useRef(Date.now());
  const [now, setNow] = useState(Date.now);
  const [viewport, setViewport] = useState<"phone" | "desktop">("phone");
  const [theme, setTheme] = useState<GameTheme>(() => document.documentElement.dataset.colorMode === "dark" ? "dark" : "light");
  const [muted, setMuted] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [penalty, setPenalty] = useState<PreviewPenalty>("none");
  const [frameVersion, setFrameVersion] = useState(0);
  const [departure, setDeparture] = useState<Departure | null>(null);
  const [connection, setConnection] = useState<"waiting" | "connected" | "timeout">("waiting");
  const [capabilities, setCapabilities] = useState<PreviewCapabilities | null>(null);
  const nextLogId = useRef(0);
  const [logs, setLogs] = useState<{ id: number; text: string }[]>([]);
  const [lastAck, setLastAck] = useState<PreviewSubmitAck | null>(null);
  const seconds = state.cooldownUntil ? Math.max(0, Math.ceil((Date.parse(state.cooldownUntil) - now) / 1000)) : 0;

  useLayoutEffect(() => stage.current?.focus({ preventScroll: true }), []);

  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const update = (event: MediaQueryListEvent) => setReducedMotion(event.matches);
    motion.addEventListener("change", update);
    return () => motion.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!state.cooldownUntil) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setNow(now);
      if (!currentState.current.cooldownUntil) return;
      const next = liveState(currentState.current, now);
      if (next.cooldownUntil) return;
      currentState.current = next;
      setState(next);
      broadcast.current({ type: "host:stateUpdate", payload: next });
    }, 200);
    return () => window.clearInterval(timer);
  }, [state.cooldownUntil]);

  useEffect(() => {
    broadcast.current({ type: "host:contextUpdate", payload: { theme, muted, reducedMotion } });
  }, [theme, muted, reducedMotion]);

  const makeInit = useEffectEvent((sessionId: string): HostMessage => ({
    type: "host:init",
    payload: {
      protocolVersion: MINIGAME_PROTOCOL_VERSION,
      sessionId, mode: "preview", theme, muted, reducedMotion,
      safeArea: { top: 0, right: 0, bottom: 0, left: 0 },
      config: config.gameConfig,
      rules: {
        hasPenalty: penalty !== "none",
        judgeMode: config.judgeMode,
        ...(config.judgeMode === "score" && config.minScore !== null ? { minScore: config.minScore } : {}),
      },
      state: liveState(currentState.current),
      jsapi: { version: JSAPI_VERSION, methods: [JSAPI_UI_REQUEST_EXIT] },
    },
  }));

  const judge = useEffectEvent((payload: PreviewSubmitPayload, capabilities: PreviewCapabilities | null) => {
    const nowMs = Date.now();
    const ack = evaluatePreviewSubmit(payload, {
      judgeMode: config.judgeMode, minScore: config.minScore,
      minDurationMs: config.minDurationMs, startedAtMs: startedAtMs.current,
      acceptedAnswers: config.acceptedAnswers, fuzzyMatch: config.fuzzyMatch,
      penalty, nowMs, state: currentState.current, completed: completed.current,
      capabilities: capabilities ?? undefined,
    });
    if (ack.result === "correct") completed.current = true;
    if (ack.result === "incorrect") startedAtMs.current = ack.cooldownUntil ? Date.parse(ack.cooldownUntil) : nowMs;
    const next = liveState(ack, nowMs);
    currentState.current = next;
    setState(next);
    setNow(nowMs);
    setLastAck(ack);
    return { ack, next };
  });

  function record(direction: string, message: unknown) {
    let json: string;
    try {
      json = JSON.stringify(message).slice(0, 2000);
    } catch {
      json = "消息无法显示为 JSON";
    }
    const line = { id: ++nextLogId.current, text: `${new Date().toLocaleTimeString("zh-CN")} ${direction}\n${json}` };
    setLogs((previous) => [line, ...previous.slice(0, 79)]);
  }

  useLayoutEffect(() => {
    const iframe = frame.current;
    if (!iframe) return;
    const ports = new Set<MessagePort>();
    const replies = new Map<string, PreviewSubmitAck>();
    let winner: MessagePort | undefined;
    let sessionId = createRequestId();
    let declared: PreviewCapabilities | null = null;
    let loaded = false;
    let closing = false;
    let timeout: number;
    let departureTimer: number | undefined;

    function waitForHandshake() {
      setConnection("waiting");
      setCapabilities(null);
      window.clearTimeout(timeout);
      timeout = window.setTimeout(() => setConnection("timeout"), 12_000);
      startedAtMs.current = Math.max(Date.now(), Date.parse(currentState.current.cooldownUntil ?? "") || 0);
    }

    function closePorts() {
      for (const port of ports) port.close();
      ports.clear();
      replies.clear();
      winner = undefined;
    }

    function send(port: MessagePort, message: HostMessage) {
      port.postMessage(message);
      record("宿主 → 游戏", message);
    }

    broadcast.current = (message) => {
      for (const port of ports) send(port, message);
    };

    function connect() {
      const target = iframe?.contentWindow;
      if (!target || winner || closing || ports.size >= 2) return;
      const { port1, port2 } = new MessageChannel();
      ports.add(port1);
      port1.onmessage = (event: MessageEvent<unknown>) => {
        if (!ports.has(port1) || closing) return;
        const message = parseMinigameGameMessage(event.data);
        if (!message) return;
        if (message.type === "game:jsapi" && !declared) {
          record("游戏 → 宿主", message);
          send(port1, { type: "host:jsapiResponse", requestId: message.requestId, ok: false,
            error: { code: "NOT_READY", message: jsapiErrors.NOT_READY } });
          return;
        }
        // 接受第一个有效消息所在的端口，关闭 load 和 boot 的其余候选端口。
        if (!winner) {
          winner = port1;
          for (const candidate of ports) {
            if (candidate === winner) continue;
            candidate.close();
            ports.delete(candidate);
          }
          window.clearTimeout(timeout);
          setConnection("connected");
        }
        record("游戏 → 宿主", message);
        if (message.type === "game:ready" && !declared) {
          declared = message.payload.capabilities;
          setCapabilities(declared);
        }
        if (message.type === "game:exit") {
          closing = true;
          setDeparture({ kind: "exit", message: message.payload.message?.slice(0, 500) });
        }
        if (message.type === "game:event" && message.payload.name === "exit_requested") {
          closing = true;
          setDeparture({ kind: "exit", message: "游戏通过 exit_requested 事件请求退出" });
        }
        if (message.type === "game:jsapi") {
          const { requestId, payload: { method, params } } = message;
          const response = { type: "host:jsapiResponse", requestId } as const;
          const code = method !== JSAPI_UI_REQUEST_EXIT ? "METHOD_NOT_FOUND"
            : params && Reflect.ownKeys(params).length ? "INVALID_PARAMS" : null;
          if (code) {
            send(port1, { ...response, ok: false, error: { code, message: jsapiErrors[code] } });
            return;
          }
          send(port1, { ...response, ok: true, data: { outcome: "closed" } });
          closing = true;
          departureTimer = window.setTimeout(() => {
            setDeparture({ kind: "exit", message: "游戏通过 JSAPI 请求退出" });
          }, 120);
        }
        if (message.type === "game:submit") {
          const { requestId, payload } = message;
          const previous = replies.get(requestId);
          if (previous) {
            send(port1, { type: "host:response", requestId, ok: true, data: previous });
            send(port1, { type: "host:stateUpdate", payload: liveState(currentState.current) });
            return;
          }
          const { ack, next } = judge(payload, declared);
          replies.set(requestId, ack);
          send(port1, { type: "host:response", requestId, ok: true, data: ack });
          send(port1, { type: "host:stateUpdate", payload: next });
          if (ack.hostWillClose) {
            closing = true;
            // 留出回包时间，再卸载 iframe 并显示宿主状态。
            departureTimer = window.setTimeout(() => setDeparture({ kind: ack.cooldownUntil ? "cooldown" : "completed" }), 120);
          }
        }
      };
      const connectMessage = { type: MINIGAME_CONNECT_TYPE, protocolVersion: MINIGAME_PROTOCOL_VERSION, sessionId };
      target.postMessage(connectMessage, origin, [port2]);
      record("宿主 → 游戏", connectMessage);
      send(port1, makeInit(sessionId));
    }

    function receiveBoot(event: MessageEvent<unknown>) {
      if (event.origin !== origin || event.source !== iframe?.contentWindow || closing) return;
      const boot = parseMinigameBootMessage(event.data);
      if (!boot) return;
      record("游戏 → 宿主", boot);
      connect();
    }

    function onLoad() {
      if (closing) return;
      if (loaded) {
        closePorts();
        sessionId = createRequestId();
        declared = null;
        waitForHandshake();
      }
      loaded = true;
      connect();
    }

    waitForHandshake();
    window.addEventListener("message", receiveBoot);
    iframe.addEventListener("load", onLoad);
    return () => {
      window.removeEventListener("message", receiveBoot);
      iframe.removeEventListener("load", onLoad);
      window.clearTimeout(timeout);
      window.clearTimeout(departureTimer);
      closePorts();
      broadcast.current = () => {};
    };
  }, [config.entryUrl, departure, frameVersion, origin]);

  function reload() {
    setDeparture(null);
    setFrameVersion((version) => version + 1);
  }

  function reset() {
    const next = initialState();
    currentState.current = next;
    completed.current = false;
    startedAtMs.current = Date.parse(next.serverTime);
    setState(next);
    setLastAck(null);
    broadcast.current({ type: "host:stateUpdate", payload: next });
  }

  const stateLabel = state.locked ? "已锁定" : seconds ? `冷却 ${seconds} 秒` : completed.current ? "已通关" : "可游玩";
  const departureLabel = departure?.kind === "cooldown"
    ? (seconds ? `宿主冷却中，${seconds} 秒后可返回游戏` : "宿主冷却结束")
    : departure?.kind === "completed" ? "模拟通关已确认" : "游戏已退出";
  const hostCoolingDown = departure?.kind === "cooldown" && seconds > 0;
  return (
    <div className="admin-minigame-sandbox" ref={stage} tabIndex={-1}>
      <Alert type="info" showIcon message="协议试玩沙箱（preview 模式）· 仅模拟判题与冷却，不写入业务数据、不传管理员凭据。" />
      {config.judgeMode === "answer" && config.acceptedAnswers.length === 0 && (
        <Alert type="info" showIcon message="当前试玩未配置机关答案。请在题库配置答案后验收机关判题。" />
      )}
      <div className="admin-minigame-columns">
        <section className="admin-minigame-stage" aria-label="游戏舞台">
          <div className="admin-minigame-toolbar">
            <Select aria-label="游戏视口" value={viewport} onChange={setViewport} options={[
              { value: "phone", label: "手机 390px" }, { value: "desktop", label: "桌面自适应" },
            ]} />
            <Select aria-label="游戏主题" value={theme} onChange={setTheme} options={[
              { value: "light", label: "浅色" }, { value: "dark", label: "深色" },
            ]} />
            <label><Switch size="small" checked={muted} onChange={setMuted} /> 静音</label>
            <label><Switch size="small" checked={reducedMotion} onChange={setReducedMotion} /> 减少动画</label>
            <Select aria-label="模拟惩罚" value={penalty} onChange={(value) => {
              setPenalty(value);
              if (!departure) reload();
            }} options={[
              { value: "none", label: "无惩罚" }, { value: "cooldown", label: "失败冷却 10 秒" }, { value: "lock", label: "错 2 次锁定" },
            ]} />
            <Button icon={<ReloadOutlined />} disabled={hostCoolingDown} onClick={reload}>重新载入</Button>
            <Button onClick={reset}>重置模拟状态</Button>
          </div>
          <div className="admin-minigame-viewport" data-viewport={viewport} data-game-theme={theme}>
            {departure ? (
              <div className="admin-minigame-overlay">
                <Typography.Text strong>{departureLabel}</Typography.Text>
                {departure.message && <Typography.Text type="secondary">{departure.message}</Typography.Text>}
                <Button disabled={hostCoolingDown} onClick={reload}>返回游戏</Button>
              </div>
            ) : (
              <iframe
                key={frameVersion}
                ref={frame}
                title="H5 小游戏试玩"
                sandbox="allow-scripts allow-same-origin allow-pointer-lock"
                referrerPolicy="strict-origin-when-cross-origin"
                src={config.entryUrl}
              />
            )}
          </div>
          {!departure && connection === "timeout" && (
            <Alert type="warning" showIcon message="未收到协议握手" description="请检查小游戏地址、资源站的嵌入权限和游戏是否接入协议 v1，再重新载入。" />
          )}
        </section>
        <section className="admin-minigame-observer" aria-label="协议观测">
          <Typography.Title level={5}>协议观测</Typography.Title>
          <div className="admin-minigame-status" role="status">
            <span>{departure ? "游戏已退场" : connection === "connected" ? "已连接" : connection === "timeout" ? "连接超时" : "等待游戏握手"}</span>
            <span>答错 {state.wrongCount} 次 · {stateLabel}</span>
            {lastAck && (
              <span>最近裁决：{{ correct: "通过", already_completed: "已通关", incorrect: "未通过", rejected: "拒绝提交" }[lastAck.result]}
                {lastAck.reason ? ` · ${minigameRejectionLabels[lastAck.reason]}` : ""}
              </span>
            )}
          </div>
          <div className="admin-minigame-capabilities">
            {capabilities ? (
              <>
                <Tag color={capabilities.inGameCooldown ? "blue" : "default"}>inGameCooldown · {capabilities.inGameCooldown ? "游戏内冷却" : "宿主倒计时"}</Tag>
                <Tag color={capabilities.inGameRetry ? "blue" : "default"}>inGameRetry · {capabilities.inGameRetry ? "支持游戏内重试" : "未声明游戏内重试"}</Tag>
                <Tag color={capabilities.customExit ? "blue" : "default"}>customExit · {capabilities.customExit ? "游戏自绘退出" : "宿主退出"}</Tag>
              </>
            ) : <Typography.Text type="secondary">等待游戏声明能力</Typography.Text>}
          </div>
          <Typography.Text strong>消息日志（最新在上）</Typography.Text>
          {logs.length ? (
            <ol className="admin-minigame-log" tabIndex={0} aria-label="双向协议消息">
              {logs.map((line) => <li key={line.id}>{line.text}</li>)}
            </ol>
          ) : <Typography.Text type="secondary">暂无协议消息</Typography.Text>}
        </section>
      </div>
    </div>
  );
}
