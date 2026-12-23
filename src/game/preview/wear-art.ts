// Generated from WearArtwork.ets by node backend/scripts/sync-wearable-art.mjs.
// Keep the same 512-unit geometry on the watch and in the admin preview.
import { Light, ice, mint, rose, amethyst, gold, palette, gleam, bloom, WATCH_GOLD, WATCH_SPACE } from './WearPalette';
import { paintEmblem } from './WearEmblems';
export { WATCH_GOLD, WATCH_INK, WATCH_MUTED, WATCH_SPACE } from './WearPalette';

export const DAY_MARK_VP = 40;
export const PULSE_MARK_VP = 44;
export const RADAR_PERIOD = 6000;
export const WAITING_PERIOD = 24000;
export const FACE_VP = 233;
export const IDLE_MARK_VP = 64;
export const RADAR_MARK_VP = 96;
export const FINALE_MARK_VP = 56;
export const RADAR_BRIGHTNESS = 0.86;

// Store only overrides. Both clients resolve the automatic tint from the current icon.
export function finaleHaloColor(icon: string, custom: string = ''): string {
  if (/^#[0-9A-Fa-f]{6}$/.test(custom)) { return custom.toUpperCase(); }
  if (icon === 'orbit') { return ice.middle; }
  if (icon === 'heart') { return '#FFA4B8'; }
  if (icon === 'moon') { return amethyst.middle; }
  if (icon === 'rings') { return '#FCE0B5'; }
  if (icon === 'compass') { return '#8EDCEB'; }
  if (icon === 'comet') { return '#8BB1FD'; }
  if (icon === 'planet') { return '#B09FF6'; }
  if (icon === 'letter') { return '#FFC7A2'; }
  if (icon === 'gem') { return mint.middle; }
  if (icon === 'bloom') { return '#F9B6D9'; }
  return WATCH_GOLD;
}

function northStar(c: CanvasRenderingContext2D, tint: Light): void {
  const core = c.createRadialGradient(253, 243, 3, 256, 250, 210);
  core.addColorStop(0, '#FFFFFF');
  core.addColorStop(0.34, tint.highlight);
  core.addColorStop(0.76, tint.middle);
  core.addColorStop(1, tint.edge);
  c.fillStyle = core;
  c.beginPath();
  c.moveTo(256, 39);
  c.bezierCurveTo(229, 195, 216, 217, 102, 244);
  c.bezierCurveTo(215, 267, 230, 288, 256, 458);
  c.bezierCurveTo(281, 288, 297, 267, 410, 244);
  c.bezierCurveTo(296, 217, 283, 195, 256, 39);
  c.fill();
}

// A light travels in the orbital plane. Its depth controls occlusion and apparent size.
function orbitHalf(c: CanvasRenderingContext2D, tint: Light, angle: number, front: boolean): void {
  c.save();
  c.translate(256, 270);
  c.rotate(-0.18);
  const sign = front ? 1 : -1;
  const band = c.createLinearGradient(-204, 0, 204, 0);
  band.addColorStop(0, tint.shade);
  band.addColorStop(0.19, front ? tint.middle : tint.edge);
  band.addColorStop(0.52, front ? tint.highlight : tint.shade);
  band.addColorStop(0.81, front ? tint.middle : tint.edge);
  band.addColorStop(1, tint.edge);
  if (front) {
    // Leave a narrow gap over the star, without seams where the two halves meet.
    c.strokeStyle = WATCH_SPACE;
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(-70, 18);
    c.quadraticCurveTo(0, 23, 70, 18);
    c.stroke();
  }
  c.beginPath();
  c.moveTo(-204, 0);
  c.bezierCurveTo(-204, 59 * sign, 204, 59 * sign, 204, 0);
  c.lineTo(166, 0);
  const inner = front ? 30 : 47;
  c.bezierCurveTo(166, inner * sign, -166, inner * sign, -166, 0);
  c.closePath();
  c.fillStyle = band;
  c.fill();
  const depth = Math.sin(angle);
  if (front === (depth >= 0)) {
    const x = 185 * Math.cos(angle);
    const y = (front ? 33 : 40) * depth;
    const r = 8 + 3 * depth;
    bloom(c, x, y, 46, tint.middle, 0.62);
    bloom(c, x, y, 23, tint.highlight, 0.95);
    c.fillStyle = '#FFFFFF';
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

function orbit(c: CanvasRenderingContext2D, tint: Light, phase: number, awake: boolean): void {
  const angle = Math.PI * (0.91 + 2 * phase);
  bloom(c, 252, 251, 232, tint.edge, 0.12);
  orbitHalf(c, tint, angle, false);
  northStar(c, awake ? gold : tint);
  orbitHalf(c, tint, angle, true);
}

function heart(c: CanvasRenderingContext2D, tint: Light, glint: number): void {
  bloom(c, 256, 250, 236, tint.edge, 0.21);
  const fill = c.createLinearGradient(176, 95, 339, 434);
  fill.addColorStop(0, tint.highlight);
  fill.addColorStop(0.38, tint.middle);
  fill.addColorStop(0.79, tint.edge);
  fill.addColorStop(1, tint.shade);
  c.fillStyle = fill;
  c.beginPath();
  c.moveTo(256, 433);
  c.bezierCurveTo(196, 380, 59, 284, 59, 192);
  c.bezierCurveTo(59, 76, 191, 48, 256, 150);
  c.bezierCurveTo(321, 48, 453, 76, 453, 192);
  c.bezierCurveTo(453, 284, 316, 380, 256, 433);
  c.fill();
  c.beginPath();
  c.moveTo(104, 197);
  c.bezierCurveTo(103, 154, 131, 127, 164, 125);
  c.lineWidth = 15;
  c.lineCap = 'round';
  c.strokeStyle = '#FFF9F3';
  c.stroke();
  gleam(c, 356, 203, 62 * glint, '#FFF8ED');
}

function moon(c: CanvasRenderingContext2D, tint: Light, glint: number): void {
  bloom(c, 255, 254, 240, tint.edge, 0.2);
  const fill = c.createLinearGradient(100, 390, 355, 132);
  fill.addColorStop(0, tint.edge);
  fill.addColorStop(0.48, tint.middle);
  fill.addColorStop(1, ice.highlight);
  c.fillStyle = fill;
  c.beginPath();
  c.moveTo(267, 55);
  c.bezierCurveTo(56, 42, -14, 337, 182, 432);
  c.bezierCurveTo(302, 490, 448, 410, 455, 283);
  c.bezierCurveTo(297, 397, 124, 196, 267, 55);
  c.fill();
  gleam(c, 337, 174, 92 * glint, gold.highlight);
  gleam(c, 431, 93, 27, gold.middle);
}

function rings(c: CanvasRenderingContext2D, tint: Light, glint: number): void {
  c.save();
  c.translate(256, 274);
  c.rotate(-0.28);
  const band = c.createLinearGradient(-163, -124, 164, 141);
  band.addColorStop(0, tint.edge);
  band.addColorStop(0.19, tint.highlight);
  band.addColorStop(0.49, tint.edge);
  band.addColorStop(0.76, tint.highlight);
  band.addColorStop(1, tint.middle);
  for (let i = 0; i < 3; i++) {
    // Redraw the lower crossing on top, keeping each band continuous.
    if (i === 2) {
      c.beginPath();
      c.rect(-49, 25, 98, 130);
      c.clip();
    }
    c.beginPath();
    c.arc(i === 1 ? 85 : -85, 0, 126, 0, Math.PI * 2);
    c.strokeStyle = WATCH_SPACE;
    c.lineWidth = 46;
    if (i === 1) { c.stroke(); }
    c.strokeStyle = band;
    c.lineWidth = 30;
    c.stroke();
  }
  c.restore();
  gleam(c, 156, 135, 56 * glint, tint.highlight);
  gleam(c, 92, 107, 18, tint.middle);
}

function iconTint(icon: string): Light {
  if (icon === 'heart' || icon === 'bloom') { return rose; }
  if (icon === 'moon' || icon === 'planet') { return amethyst; }
  if (icon === 'rings' || icon === 'letter') { return gold; }
  if (icon === 'gem') { return mint; }
  return ice;
}

export function paintWearMark(c: CanvasRenderingContext2D, size: number, icon: string, tone: string,
  phase: number = 0, awake: boolean = false): void {
  c.clearRect(0, 0, size, size);
  c.save();
  c.scale(size / 512, size / 512);
  const tint = tone ? palette(tone) : iconTint(icon);
  const glint = 1 + 0.22 * Math.sin(phase * Math.PI * 4);
  if (icon === 'orbit') { orbit(c, tint, phase, awake); }
  else if (icon === 'heart') { heart(c, tint, glint); }
  else if (icon === 'moon') { moon(c, tint, glint); }
  else if (icon === 'rings') { rings(c, tint, glint); }
  else { paintEmblem(c, icon, tint, glint, phase); }
  c.restore();
}
