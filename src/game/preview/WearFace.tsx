import { milestonePrefix } from "./milestone";
import { useEffect, useRef, type CSSProperties } from "react";
import type { WearableIcon, WearableTone } from "../../../backend/contracts/wearable";
import {
  DAY_MARK_VP, FACE_VP, FINALE_MARK_VP, IDLE_MARK_VP, PULSE_MARK_VP, RADAR_BRIGHTNESS, RADAR_MARK_VP, RADAR_PERIOD, WAITING_PERIOD,
  WATCH_GOLD, WATCH_INK, WATCH_MUTED, WATCH_SPACE, finaleHaloColor, paintWearMark,
} from "./wear-art";

export function WearMark({ icon = "orbit", tone, waiting = false, awake = false, size, viewport = FACE_VP }: {
  icon?: WearableIcon; tone?: WearableTone; waiting?: boolean; awake?: boolean; size: number; viewport?: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const draw = (phase: number) => paintWearMark(ctx, el.width, icon, tone ?? "", phase, awake);
    draw(0);
    if (!tone && !waiting) return;
    const period = waiting ? WAITING_PERIOD : RADAR_PERIOD;

    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    let frame = 0;
    let started = 0;
    let last = 0;
    function animate(now: number) {
      if (now - last >= (waiting ? 65 : 32)) {
        draw(((now - started) % period) / period);
        last = now;
      }
      frame = requestAnimationFrame(animate);
    }
    function reconcile() {
      cancelAnimationFrame(frame);
      if (reduced.matches || !visible || document.hidden) {
        draw(0);
      } else {
        started = performance.now();
        frame = requestAnimationFrame(animate);
      }
    }
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; reconcile(); });
    observer.observe(el);
    reduced.addEventListener("change", reconcile);
    document.addEventListener("visibilitychange", reconcile);
    return () => {
      observer.disconnect();
      reduced.removeEventListener("change", reconcile);
      document.removeEventListener("visibilitychange", reconcile);
      cancelAnimationFrame(frame);
    };
  }, [icon, tone, waiting, awake, size]);
  return <canvas ref={canvas} data-mark={icon} aria-hidden="true" width={size * 2} height={size * 2}
    style={{ width: size * 100 / viewport + "%", opacity: tone ? RADAR_BRIGHTNESS : 1 }} />;
}

export type FeedbackScene = "waiting" | "ready" | "pending" | "pulse";
type Face = ({ scene: "home"; caption: string; days: number; countdown?: boolean }
  | { scene: "radar"; label: string; tone: WearableTone }
  | { scene: FeedbackScene }
  | { scene: "finale"; line: string; haloColor?: string }) & { icon?: WearableIcon };

const faceStyle = {
  "--watch-ink": WATCH_INK, "--watch-gold": WATCH_GOLD, "--watch-muted": WATCH_MUTED, "--watch-space": WATCH_SPACE,
} as CSSProperties;

export function WearFace(props: Face) {
  const icon = props.icon || undefined;
  const days = props.scene === "home" && (props.days || props.countdown) ? String(Math.abs(props.days)) : "";
  const prefix = props.scene === "home" && (props.days < 0 || props.countdown) ?
    milestonePrefix(props.days, props.countdown ? "countdown" : "anniversary") : "";
  const numeralSize = Math.min(52, Math.floor((prefix ? 158 : 210) / Math.max(1, days.length)));
  const style = props.scene === "finale"
    ? { ...faceStyle, "--watch-halo": finaleHaloColor(props.icon ?? "", props.haloColor) } : faceStyle;
  return <div data-scene={props.scene} className="admin-watch-face" style={style}>
    {props.scene === "home" && <>
      {days && icon && <WearMark size={DAY_MARK_VP} icon={icon} />}
      {days ? <div className="admin-watch-days">
        {days === "0" ? <span style={{ fontSize: 29 * 100 / FACE_VP + "cqw" }}>就是今天</span> :
          <>{prefix && prefix + " "}<span style={{ fontSize: numeralSize * 100 / FACE_VP + "cqw" }}>{days}</span> 天</>}
      </div> : <WearMark size={IDLE_MARK_VP} icon={icon} />}
      {props.caption && <span className="admin-watch-caption">{props.caption}</span>}
    </>}
    {props.scene === "radar" && <>
      <WearMark size={RADAR_MARK_VP} icon={icon} tone={props.tone} />
      <span className="admin-watch-caption">{props.label}</span>
    </>}
    {props.scene === "waiting" && <>
      <WearMark size={RADAR_MARK_VP} icon={icon} waiting />
      <span className="admin-watch-caption">戴于腕间</span>
    </>}
    {(props.scene === "ready" || props.scene === "pending") && <>
      <WearMark size={RADAR_MARK_VP} icon={icon} awake />
      <svg viewBox="0 0 233 233" aria-hidden="true" className="admin-watch-arc">
        <path fill="#8DB4FF" d="M40 185 Q116.5 166 193 185 Q199 187 195 193 A111 111 0 0 1 38 193 Q34 187 40 185Z"/>
      </svg>
      <span className="admin-watch-action">{props.scene === "ready" ? "同步" : "回到手机"}</span>
    </>}
    {props.scene === "pulse" && <>
      <svg viewBox="0 0 233 233" aria-hidden="true" className="admin-watch-arc">
        {Array.from({ length: 12 }, (_, i) => <path key={i} transform={`rotate(${i * 30} 116.5 116.5)`}
          d={`M116.5 27v${i % 3 ? 9 : 19}`} stroke={i % 3 ? "#7CD4C0" : WATCH_GOLD} />)}
      </svg>
      {icon && <WearMark size={PULSE_MARK_VP} icon={icon} />}
      <span className="admin-watch-xp">+150</span>
    </>}
    {props.scene === "finale" && <>
      {props.icon && <WearMark size={FINALE_MARK_VP} icon={props.icon} />}
      <span className="admin-watch-line">{props.line}</span>
    </>}
  </div>;
}
