import type { Assets, Sprite } from './assets';
import { C, roundRect, text } from './draw';
import { dropShadow } from './gfx';
import type { Rect } from './types';

/** Sprite helper: a plain PNG (non-packed) addressed as a 1x1 sheet. */
const one = (sheet: string, inset = 0): Sprite => ({ sheet, col: 0, row: 0, cols: 1, rows: 1, inset });

export const SUIT = ['red', 'blue', 'green', 'yellow'] as const;

/** Kenney ground sheets, one 832x1024 sport field each. */
export const FIELD_SHEETS = {
  grass: 'ground.grass',
  mown: 'ground.grass_mown',
  wide: 'ground.grass_wide',
  tarmac: 'ground.tarmac',
  gravel: 'ground.gravel',
  ice: 'ground.ice',
  iceRed: 'ground.ice_red',
  beige: 'ground.beige',
  beigeRed: 'ground.beige_red',
  road: 'ground.road',
  roadGrass: 'ground.road_grass',
  roadDirt: 'ground.road_dirt',
} as const;

export type FieldName = keyof typeof FIELD_SHEETS;

export const K = {
  /** Kenney boardgame disc for a player colour. */
  chip: (player: number): Sprite => one(`chip.${SUIT[player] ?? 'red'}`),
  /** Full-body party character in a player colour. */
  character: (player: number): Sprite => one(`character.${['red', 'blue', 'green', 'yellow'][player] ?? 'red'}`),
  /** Single UI Pack button (192x64) in a colour and row style. */
  button: (style: keyof typeof UI_COL = 'yellow', row: 'flat' | 'border' | 'gloss' = 'border'): Sprite =>
    one(`ui.${style}_${row}`, 16),
  prop: (name: string): Sprite => one(`prop.${name}`),
  field: (name: FieldName): Sprite => one(FIELD_SHEETS[name]),
  ui: (key: 'slide' | 'finger'): Sprite => one(`ui.${key}`),
};

/** UI Pack colour names. */
export const UI_COL = { blue: 0, green: 1, grey: 2, red: 3, yellow: 4 } as const;

/** Dark navy finish used behind every arena, like the reference menus. */
export const INK_DARK = '#241a4d';
export const INK_TEXT = '#3a2a63';

export interface FieldOptions {
  /** How much of the field sheet to crop: smaller = closer crop. */
  zoom?: number;
  offsetX?: number;
  offsetY?: number;
  radius?: number;
  /** Darken the turf so foreground props pop. */
  shade?: number;
  /** Tint colour mixed over the turf. */
  tint?: string;
  tintAlpha?: number;
  /** Draw the Kenney white pitch markings already baked in the sheet. */
  mirror?: boolean;
}

/**
 * Paint a Kenney sport field over a rectangle. The sheet is a full pitch, so
 * it is cropped (cover) instead of tiled: corners, centre circle and goal
 * boxes land exactly like the reference arenas.
 */
export function drawField(
  assets: Assets,
  g: CanvasRenderingContext2D,
  a: Rect,
  name: FieldName,
  opts: FieldOptions = {},
): boolean {
  const f = assets.frame(K.field(name));
  if (!f) return false;
  const radius = opts.radius ?? 0;
  const zoom = opts.zoom ?? 1;
  const aspect = a.w / a.h;
  // Cover fit, then crop.
  const sheetAspect = f.sw / f.sh;
  let cw = f.sw;
  let ch = f.sh;
  if (sheetAspect > aspect) cw = f.sh * aspect;
  else ch = f.sw / aspect;
  cw /= zoom;
  ch /= zoom;
  const cx = f.sx + (f.sw - cw) / 2 + (opts.offsetX ?? 0) * f.sw;
  const cy = f.sy + (f.sh - ch) / 2 + (opts.offsetY ?? 0) * f.sh;

  g.save();
  roundRect(g, a.x, a.y, a.w, a.h, radius);
  g.clip();
  if (opts.mirror) {
    g.translate(a.x * 2 + a.w, 0);
    g.scale(-1, 1);
  }
  if (cw > 0 && ch > 0 && a.w > 0 && a.h > 0) {
    g.drawImage(f.img, cx, cy, cw, ch, a.x, a.y, a.w, a.h);
  }
  if (opts.tint) {
    g.globalAlpha = opts.tintAlpha ?? 0.16;
    g.fillStyle = opts.tint;
    g.fillRect(a.x, a.y, a.w, a.h);
    g.globalAlpha = 1;
  }
  if (opts.shade) {
    g.fillStyle = `rgba(12,6,32,${opts.shade})`;
    g.fillRect(a.x, a.y, a.w, a.h);
  }
  g.restore();
  return true;
}

/** Kenney boardgame disc, used as the shared player pawn. */
export function drawDisc(
  assets: Assets,
  g: CanvasRenderingContext2D,
  player: number,
  x: number,
  y: number,
  r: number,
  angle = 0,
  label?: string,
): void {
  // Drop shadow beneath the disc
  dropShadow(g, x, y, r, 0.35);

  g.save();
  g.fillStyle = 'rgba(0,0,0,0.26)';
  g.beginPath();
  g.ellipse(x, y + r * 0.62, r * 0.92, r * 0.4, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();

  const chipDrawn = assets.drawSprite(g, K.chip(player), x, y, r * 2.34, angle);
  if (!chipDrawn) assets.draw(g, `token.${SUIT[player] ?? 'red'}`, x, y, r * 2.2, angle);
  if (label) text(g, label, x, y + 1, r * 0.62, C.pDeep[player] ?? '#2a1850', 'center', '800');
}

/**
 * Kenney UI Pack button, nine-sliced so the cartoon frame keeps its corners at
 * any size. `style` picks the colour, `row` the finish.
 */
export function drawButton(
  assets: Assets,
  g: CanvasRenderingContext2D,
  r: Rect,
  label: string,
  opts: {
    style?: keyof typeof UI_COL;
    row?: 'flat' | 'border' | 'gloss';
    labelColor?: string;
    size?: number;
    icon?: Sprite;
    pressed?: boolean;
  } = {},
): void {
  const style = opts.style ?? 'yellow';
  const row = opts.row ?? 'border';
  const dy = opts.pressed ? 4 : 0;
  const sprite = K.button(style, row);
  // The 192x64 sheet keeps a 16px frame on the short side.
  const ok = assets.drawNine(g, sprite, r.x, r.y + dy, r.w, r.h, sprite.inset ?? 16);
  if (!ok) {
    g.fillStyle = style === 'grey' ? '#5b6580' : '#ffd52e';
    roundRect(g, r.x, r.y + dy, r.w, r.h, 16);
    g.fill();
  }
  const flat = style === 'yellow' ? '#6b4a00' : style === 'grey' ? '#ffffff' : '#ffffff';
  const color = opts.labelColor ?? flat;
  const size = opts.size ?? Math.min(30, r.h * 0.46);
  const cy = r.y + r.h / 2 + dy;
  if (opts.icon) {
    const iconSize = Math.min(r.h * 0.62, 46);
    assets.drawSprite(g, opts.icon, r.x + 16 + iconSize / 2, cy, iconSize);
    text(g, label, r.x + 24 + iconSize + (r.w - 32 - iconSize) / 2, cy + 2, size, color, 'center', '800');
  } else {
    text(g, label, r.x + r.w / 2, cy + 2, size, color);
  }
}

/** Cream paper card with a navy rim, used for dialogs and result sheets. */
export function drawCard(
  assets: Assets,
  g: CanvasRenderingContext2D,
  r: Rect,
  opts: { fill?: string; rim?: string; rimWidth?: number; radius?: number; shadow?: boolean } = {},
): void {
  const radius = opts.radius ?? 0;
  if (opts.shadow !== false) {
    g.save();
    g.fillStyle = 'rgba(10,4,28,0.55)';
    g.fillRect(r.x + 7, r.y + 8, r.w, r.h);
    g.restore();
  }
  void assets;
  void radius;
  g.fillStyle = opts.rim ?? INK_DARK;
  g.fillRect(r.x - 7, r.y - 7, r.w + 14, r.h + 14);
  g.fillStyle = opts.fill ?? C.paper;
  g.fillRect(r.x, r.y, r.w, r.h);
}

/** Engine-style HUD plate used for scores, timers and hints. Hard edges, no blur. */
export function pill(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  label?: string,
  color = '#ffffff',
  size = 14,
): void {
  g.fillStyle = 'rgba(8,3,22,0.55)';
  g.fillRect(x + 4, y + 5, w, h);
  g.fillStyle = '#150c30';
  g.fillRect(x - 4, y - 4, w + 8, h + 8);
  g.fillStyle = fill;
  g.fillRect(x, y, w, h);
  if (label) text(g, label, x + w / 2, y + h / 2 + 1, size, color, 'center', '800');
}

/** Row of player discs, used on menus and the CUP screen. */
export function drawRoster(
  assets: Assets,
  g: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  n: number,
  r = 22,
  gap = 54,
): void {
  for (let i = 0; i < n; i++) {
    drawDisc(assets, g, i, cx + (i - (n - 1) / 2) * gap, cy, r, 0, '');
  }
}
