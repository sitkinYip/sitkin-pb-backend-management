// Generated from WearEmblems.ets by node backend/scripts/sync-wearable-art.mjs.
import { Light, gold, bloom, gleam, WATCH_SPACE } from './WearPalette';

function disc(c: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
}

function facet(c: CanvasRenderingContext2D, points: number[], color: string): void {
  c.beginPath();
  c.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) { c.lineTo(points[i], points[i + 1]); }
  c.closePath();
  c.fillStyle = color;
  c.fill();
}

function compass(c: CanvasRenderingContext2D, p: Light, glint: number, phase: number): void {
  c.translate(256, 256);
  const rim = c.createLinearGradient(-148, -145, 141, 148);
  rim.addColorStop(0, p.highlight);
  rim.addColorStop(0.54, p.middle);
  rim.addColorStop(1, p.edge);
  disc(c, 0, 0, 165);
  c.strokeStyle = rim;
  c.lineWidth = 16;
  c.stroke();
  for (let i = 0; i < 4; i++) {
    facet(c, [-18, -163, 0, -215, 18, -163, 0, -123], i === 0 ? gold.middle : p.middle);
    c.rotate(Math.PI / 2);
  }
  c.rotate(0.72 + 0.16 * Math.sin(phase * 2 * Math.PI));
  facet(c, [0, -155, -55, 0, 0, 155, 55, 0], WATCH_SPACE);
  facet(c, [0, -150, -48, 0, 0, 0], gold.highlight);
  facet(c, [0, -150, 48, 0, 0, 0], gold.middle);
  facet(c, [-48, 0, 0, 150, 0, 0], p.edge);
  facet(c, [48, 0, 0, 150, 0, 0], p.middle);
  disc(c, 0, 0, 24);
  c.fillStyle = WATCH_SPACE;
  c.fill();
  gleam(c, 0, 0, 19 * glint, p.highlight);
}

function comet(c: CanvasRenderingContext2D, p: Light, glint: number): void {
  const trail = c.createLinearGradient(65, 412, 364, 146);
  trail.addColorStop(0, p.shade);
  trail.addColorStop(0.46, p.edge);
  trail.addColorStop(0.92, p.highlight);
  c.fillStyle = trail;
  c.beginPath();
  c.moveTo(49, 414);
  c.bezierCurveTo(121, 285, 225, 196, 313, 172);
  c.bezierCurveTo(274, 194, 277, 223, 288, 238);
  c.quadraticCurveTo(144, 294, 49, 414);
  c.fill();
  c.beginPath();
  c.moveTo(107, 449);
  c.bezierCurveTo(190, 326, 282, 284, 335, 261);
  c.lineTo(311, 306);
  c.quadraticCurveTo(184, 364, 107, 449);
  c.fill();
  bloom(c, 354, 162, 144, p.middle, 0.42);
  gleam(c, 354, 162, 115 * glint, p.highlight);
  gleam(c, 354, 162, 62 * glint, '#FFFFFF');
  gleam(c, 158, 171, 33, gold.middle);
  gleam(c, 377, 358, 46, p.middle);
}

function planet(c: CanvasRenderingContext2D, p: Light, glint: number): void {
  c.translate(256, 259);
  c.rotate(-0.46);
  const band = c.createLinearGradient(-224, 0, 224, 0);
  band.addColorStop(0, p.middle);
  band.addColorStop(0.5, gold.highlight);
  band.addColorStop(1, p.edge);
  c.strokeStyle = band;
  c.lineWidth = 21;
  c.beginPath();
  c.moveTo(-222, 0);
  c.bezierCurveTo(-222, -82, 222, -82, 222, 0);
  c.stroke();
  c.save();
  disc(c, 0, 0, 151);
  c.clip();
  const body = c.createRadialGradient(-58, -99, 0, -24, -23, 189);
  body.addColorStop(0, p.highlight);
  body.addColorStop(0.34, p.middle);
  body.addColorStop(0.74, p.edge);
  body.addColorStop(1, p.shade);
  c.fillStyle = body;
  c.fillRect(-156, -156, 312, 312);
  c.globalAlpha = 0.3;
  c.strokeStyle = p.highlight;
  for (let i = 0; i < 3; i++) {
    const y = i === 2 ? 65 : -92 + i * 39;
    c.lineWidth = i === 0 ? 26 : 12;
    c.beginPath();
    c.moveTo(-170, y);
    c.quadraticCurveTo(0, y + 75, 170, y);
    c.stroke();
  }
  c.restore();
  c.beginPath();
  c.moveTo(-222, 0);
  c.bezierCurveTo(-222, 82, 222, 82, 222, 0);
  c.strokeStyle = p.shade;
  c.lineWidth = 31;
  c.stroke();
  c.strokeStyle = band;
  c.lineWidth = 22;
  c.stroke();
  gleam(c, -144, -128, 39 * glint, p.highlight);
  gleam(c, 150, 119, 22, gold.middle);
}

function letter(c: CanvasRenderingContext2D, p: Light, glint: number): void {
  c.translate(256, 254);
  c.rotate(-0.11);
  facet(c, [-183, -35, 0, -168, 183, -35, 0, 112], p.shade);
  const paper = c.createLinearGradient(0, -131, 0, 92);
  paper.addColorStop(0, '#FFFFFF');
  paper.addColorStop(1, p.middle);
  c.fillStyle = paper;
  c.fillRect(-132, -116, 264, 203);
  gleam(c, 0, -38, 60 * glint, p.edge);
  facet(c, [-184, -41, 0, 87, -184, 159], p.middle);
  facet(c, [184, -41, 184, 159, 0, 87], p.edge);
  facet(c, [-184, 159, 0, 27, 184, 159], p.shade);
  const fold = c.createLinearGradient(-105, 41, 72, 189);
  fold.addColorStop(0, p.highlight);
  fold.addColorStop(1, p.middle);
  c.fillStyle = fold;
  c.beginPath();
  c.moveTo(-184, 162);
  c.lineTo(0, 45);
  c.lineTo(184, 162);
  c.fill();
  gleam(c, 165, -133, 45 * glint, p.highlight);
  gleam(c, 110, -179, 18, p.middle);
}

function gem(c: CanvasRenderingContext2D, p: Light, glint: number): void {
  facet(c, [44, 202, 137, 82, 375, 82, 468, 202, 256, 439], p.edge);
  facet(c, [44, 202, 137, 82, 169, 202], p.middle);
  facet(c, [137, 82, 256, 82, 169, 202], p.highlight);
  facet(c, [169, 202, 256, 82, 343, 202], p.middle);
  facet(c, [343, 202, 375, 82, 468, 202], p.highlight);
  facet(c, [44, 202, 169, 202, 256, 439], p.shade);
  facet(c, [169, 202, 343, 202, 256, 439], p.highlight);
  facet(c, [256, 439, 256, 202, 343, 202], p.middle);
  bloom(c, 378, 99, 74, p.highlight, 0.55);
  gleam(c, 378, 99, 54 * glint, '#FFFFFF');
}

function blossom(c: CanvasRenderingContext2D, p: Light, glint: number): void {
  c.translate(256, 265);
  const petal = c.createRadialGradient(0, 0, 27, 0, 0, 204);
  petal.addColorStop(0, p.shade);
  petal.addColorStop(0.4, p.edge);
  petal.addColorStop(0.84, p.middle);
  petal.addColorStop(1, p.highlight);
  for (let i = 0; i < 5; i++) {
    c.fillStyle = petal;
    c.beginPath();
    c.moveTo(0, -16);
    c.bezierCurveTo(-108, -90, -113, -195, -18, -210);
    c.lineTo(0, -179);
    c.lineTo(18, -210);
    c.bezierCurveTo(113, -195, 108, -90, 0, -16);
    c.fill();
    c.beginPath();
    c.moveTo(-20, -44);
    c.quadraticCurveTo(-99, -155, -27, -189);
    c.quadraticCurveTo(-70, -131, -20, -44);
    c.fillStyle = p.highlight;
    c.globalAlpha = 0.4;
    c.fill();
    c.globalAlpha = 1;
    c.rotate(Math.PI * 2 / 5);
  }
  bloom(c, 0, 0, 82, gold.middle, 0.8);
  gleam(c, 0, 0, 70 * glint, gold.highlight);
}

export function paintEmblem(c: CanvasRenderingContext2D, icon: string, p: Light, glint: number, phase: number): void {
  bloom(c, 256, 256, 244, p.edge, 0.15);
  if (icon === 'compass') { compass(c, p, glint, phase); }
  else if (icon === 'comet') { comet(c, p, glint); }
  else if (icon === 'planet') { planet(c, p, glint); }
  else if (icon === 'letter') { letter(c, p, glint); }
  else if (icon === 'gem') { gem(c, p, glint); }
  else if (icon === 'bloom') { blossom(c, p, glint); }
}
