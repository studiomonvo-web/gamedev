/**
 * Palette lifted from the reference menus: deep indigo backdrop, cream paper
 * cards, coral accents and the four Kenney player suits.
 */
export const C = {
  bg: '#2b8ee6',
  bgDeep: '#3f5971',
  floor: '#e9f2e8',
  floorAlt: '#d7e8df',
  ink: '#fffdf7',
  muted: '#6f8492',
  gold: '#ffd56f',
  line: 'rgba(63,89,113,0.18)',
  shadow: 'rgba(63,89,113,0.22)',
  paper: '#fffaf0',
  paperAlt: '#ffe9c7',
  inkText: '#241a4d',
  p: ['#e8453c', '#2f7de1', '#35b95a', '#ffc229'],
  pDeep: ['#bd514e', '#4f79bd', '#4e9a67', '#c1963d'],
  pLight: ['#ffb0a4', '#afd0ff', '#b4e4bb', '#ffe8a0'],
};

/** The bundled game face. Every canvas label uses it, never a browser UI font. */
export const GAME_FONT = "'Baloo 2', 'Trebuchet MS', system-ui, sans-serif";

/** Arcade-cabinet display face: titles, countdowns, winner banners only. */
export const DISPLAY_FONT = "'Bungee', 'Baloo 2', system-ui, sans-serif";

/**
 * Engine-style plate: hard edges, solid fill, chunky border, hard offset
 * shadow. Replaces rounded translucent web cards everywhere in the UI.
 */
export function plate(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  border = '#241a4d',
  borderWidth = 4,
  shadow = true,
): void {
  if (shadow) {
    g.fillStyle = 'rgba(8,3,22,0.55)';
    g.fillRect(x + 6, y + 7, w, h);
  }
  g.fillStyle = fill;
  g.fillRect(x, y, w, h);
  if (borderWidth > 0) {
    g.strokeStyle = border;
    g.lineWidth = borderWidth;
    g.strokeRect(x + borderWidth / 2, y + borderWidth / 2, w - borderWidth, h - borderWidth);
  }
}

export function roundRect(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  g.beginPath();
  g.moveTo(x + rr, y);
  g.lineTo(x + w - rr, y);
  g.quadraticCurveTo(x + w, y, x + w, y + rr);
  g.lineTo(x + w, y + h - rr);
  g.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  g.lineTo(x + rr, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - rr);
  g.lineTo(x, y + rr);
  g.quadraticCurveTo(x, y, x + rr, y);
  g.closePath();
}

/**
 * Angular HUD plate: all four corners clipped at 45°. Games built in an engine
 * read as hard-surface panels, not browser cards, and the cut also gives every
 * menu a shared silhouette. `cut` is clamped so tiny chips keep their shape.
 */
export function chamferRect(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  cut = 10,
): void {
  const c = Math.max(0, Math.min(cut, Math.min(w, h) * 0.32));
  g.beginPath();
  g.moveTo(x + c, y);
  g.lineTo(x + w - c, y);
  g.lineTo(x + w, y + c);
  g.lineTo(x + w, y + h - c);
  g.lineTo(x + w - c, y + h);
  g.lineTo(x + c, y + h);
  g.lineTo(x, y + h - c);
  g.lineTo(x, y + c);
  g.closePath();
}

/** Fill + optional rim in one call, for the angular panels. */
export function fillChamfer(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  cut: number,
  fill: string,
): void {
  g.fillStyle = fill;
  chamferRect(g, x, y, w, h, cut);
  g.fill();
}

export function fillRound(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  color: string,
): void {
  g.fillStyle = color;
  roundRect(g, x, y, w, h, r);
  g.fill();
}

export function strokeRound(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  color: string,
  width = 2,
): void {
  g.strokeStyle = color;
  g.lineWidth = width;
  roundRect(g, x, y, w, h, r);
  g.stroke();
}

export function text(
  g: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  size: number,
  color = C.ink,
  align: CanvasTextAlign = 'center',
  weight = '700',
  family = GAME_FONT,
): void {
  g.save();
  g.font = `${weight} ${size}px ${family}`;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillText(value, x, y);
  g.restore();
}

export function textOutline(
  g: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  size: number,
  color: string,
  outline: string,
  width = 4,
  align: CanvasTextAlign = 'center',
  family = GAME_FONT,
): void {
  g.save();
  g.font = `800 ${size}px ${family}`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.lineWidth = width;
  g.strokeStyle = outline;
  g.lineJoin = 'round';
  g.strokeText(value, x, y);
  g.fillStyle = color;
  g.fillText(value, x, y);
  g.restore();
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

export function star(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  points = 5,
  inner = 0.45,
  rot = -Math.PI / 2,
): void {
  g.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const rad = i % 2 === 0 ? r : r * inner;
    const a = rot + (i * Math.PI) / points;
    const px = x + Math.cos(a) * rad;
    const py = y + Math.sin(a) * rad;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
}
