// Generated from WearPalette.ets by node backend/scripts/sync-wearable-art.mjs.
// Canvas helpers use only operations shared by ArkUI and the browser preview.
export const WATCH_SPACE = '#070A12';
export const WATCH_INK = '#EEF3FF';
export const WATCH_GOLD = '#E3C27A';
export const WATCH_MUTED = '#8A94AD';
export class Light {
  edge: string;
  middle: string;
  highlight: string;
  shade: string;

  constructor(edge: string, middle: string, highlight: string, shade: string) {
    this.edge = edge;
    this.middle = middle;
    this.highlight = highlight;
    this.shade = shade;
  }
}

export const ice = new Light('#468BFF', '#90C7FF', '#E8F6FF', '#2553A1');
export const mint = new Light('#19B9AB', '#6DF4D2', '#DCFFF6', '#117470');
export const amethyst = new Light('#865AFC', '#BC9AFF', '#F1EAFF', '#5839A8');
export const gold = new Light('#EBA544', '#FFD68B', '#FFF5D9', '#9C5B20');
export const rose = new Light('#EE6D87', '#FFB1B2', '#FFEFE6', '#AB4262');

export function palette(tone: string): Light {
  if (tone === 'aurora') { return mint; }
  if (tone === 'amethyst') { return amethyst; }
  if (tone === 'gold') { return gold; }
  return ice;
}

export function gleam(c: CanvasRenderingContext2D, x: number, y: number, r: number, tint: string): void {
  c.save();
  c.translate(x, y);
  c.scale(r, r);
  c.fillStyle = tint;
  c.beginPath();
  c.moveTo(0, -1);
  c.bezierCurveTo(0.14, -0.22, 0.22, -0.14, 0.86, 0);
  c.bezierCurveTo(0.22, 0.14, 0.14, 0.22, 0, 1);
  c.bezierCurveTo(-0.14, 0.22, -0.22, 0.14, -0.86, 0);
  c.bezierCurveTo(-0.22, -0.14, -0.14, -0.22, 0, -1);
  c.fill();
  c.restore();
}

export function bloom(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number): void {
  c.save();
  c.globalAlpha = alpha;
  const light = c.createRadialGradient(x, y, 0, x, y, r);
  light.addColorStop(0, color);
  light.addColorStop(1, 'transparent');
  c.fillStyle = light;
  c.fillRect(x - r, y - r, r * 2, r * 2);
  c.restore();
}
