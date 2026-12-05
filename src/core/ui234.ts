/**
 * The house style for every menu, popup and HUD plate.
 *
 * Flat chunky "234 games" language: solid fills, thick ink outlines, hard
 * offset shadows, one darker bottom band. No gradients, gloss or blur.
 */
import type { Assets } from './assets';
import { drawScenery } from './scenery';
import { DISPLAY_FONT, GAME_FONT, chamferRect, roundRect } from './draw';

export const P = {
  /** Playful ground: bright ocean blue with stripes, like sunlit water. */
  bg: '#1e86c9',
  bgDeep: '#0f5d97',
  /** Dark navy plates, outlines and stripes. */
  ink: '#0c2740',
  /** Dark text that sits on bright surfaces. */
  text: '#0c2740',
  inkSoft: '#d6ecfb',
  /** Bright surfaces: white plates, pale sky type. */
  paper: '#ffffff',
  cream: '#e9f5ff',
  /** Deep ocean plates: chips, tabs, divider bands, HUD. */
  night: '#10548a',
  nightDeep: '#0a3557',
  nightLite: '#1c74b4',
  line: 'rgba(255,255,255,0.2)',
  yellow: '#ffd23f',
  yellowDeep: '#faa51d',
  orange: '#ff8a3d',
  orangeDeep: '#f2691d',
  // Player suits and gameplay accents, loud enough to match the bright shell.
  sky: '#1e86c9',
  skyDeep: '#0f5d97',
  grape: '#ff8a3d',
  grapeDeep: '#f2691d',
  red: '#ff5757',
  redDeep: '#d63d3d',
  green: '#3ecf5f',
  greenDeep: '#2aa349',
  blue: '#3aa4ff',
  blueDeep: '#2b6fd0',
  cyan: '#35d6d0',
  pink: '#ff5fa8',
  white: '#ffffff',
} as const;

/** Loud tile fills: every game gets its own bright card colour. */
export const TILE = [
  '#3ecf5f',
  '#35d6d0',
  '#ffcf3f',
  '#ff8a3d',
  '#ff5757',
  '#3aa4ff',
  '#ff5fa8',
  '#9b5cff',
  '#2fb3ff',
  '#7ed63e',
  '#ff9ad5',
  '#ffd23f',
  '#43c58c',
  '#c95cff',
] as const;

/** Stable bright colour for a game id, so a tile never changes its coat. */
export function tileColor(id: string): string {
  let s = 7;
  for (let i = 0; i < id.length; i++) s = (s * 31 + id.charCodeAt(i)) >>> 0;
  return TILE[s % TILE.length]!;
}

export const PLAYER = ['#e8453c', '#2f7de1', '#35b95a', '#ffc229'] as const;
export const PLAYER_DEEP = ['#a92b26', '#1d55a6', '#1f8a3e', '#d98f0b'] as const;

/** Clear, human names for the catalog tags. */
export const TYPE_OF: Record<string, string> = {
  RACE: 'RACE',
  ARENA: 'BATTLE',
  ARCADE: 'PARTY',
  REFLEX: 'REFLEX',
  PRECISION: 'AIM',
  BRAIN: 'PUZZLE',
};

/** Type accents stay inside the palette: orange, deep orange and gold only. */
export const TYPE_COLOR: Record<string, string> = {
  RACE: P.orange,
  ARENA: P.orangeDeep,
  ARCADE: P.yellow,
  REFLEX: P.orange,
  PRECISION: P.yellowDeep,
  BRAIN: P.orangeDeep,
};

/** Filters shown in the library, in reading order. */
export const FILTERS = [
  { id: 'ALL', label: 'ALL', tag: null as string | null },
  { id: 'RACE', label: 'RACE', tag: 'RACE' },
  { id: 'BATTLE', label: 'BATTLE', tag: 'ARENA' },
  { id: 'PARTY', label: 'PARTY', tag: 'ARCADE' },
  { id: 'REFLEX', label: 'REFLEX', tag: 'REFLEX' },
  { id: 'AIM', label: 'AIM', tag: 'PRECISION' },
  { id: 'PUZZLE', label: 'PUZZLE', tag: 'BRAIN' },
] as const;

export type FilterId = (typeof FILTERS)[number]['id'];

/** What the player actually does with a thumb, said plainly. */
export const CONTROL_LABEL: Record<string, string> = {
  stick: 'MOVE',
  tap: 'ACTION',
  hold: 'BOOST',
  drag: 'AIM',
  aim: 'AIM',
  swipe: 'DIRECTION',
};

// ---------------------------------------------------------------- colour utils

function mix(a: string, b: string, t: number): string {
  const pa = hex(a);
  const pb = hex(b);
  if (!pa || !pb) return a;
  const c = pa.map((v, i) => Math.round(v + (pb[i]! - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

function hex(c: string): [number, number, number] | null {
  if (!c.startsWith('#')) return null;
  const s = c.length === 4 ? c.slice(1).split('').map((x) => x + x).join('') : c.slice(1);
  if (s.length !== 6) return null;
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}

export function dark(c: string, amount = 0.22): string {
  return mix(c, '#160a33', amount);
}

export function light(c: string, amount = 0.22): string {
  return mix(c, '#ffffff', amount);
}

/** Same colour with an alpha channel, for gradient stops and glows. */
export function alpha(c: string, a: number): string {
  const p = hex(c);
  if (!p) return c;
  return `rgba(${p[0]},${p[1]},${p[2]},${a})`;
}

type Stop = readonly [number, string];


function radial(
  _g: CanvasRenderingContext2D,
  _cx: number,
  _cy: number,
  _r0: number,
  _r1: number,
  stops: readonly Stop[],
): string {
  return stops[Math.floor((stops.length - 1) / 2)]?.[1] ?? '#000000';
}

/**
 * Ground shadow without shadowBlur: three stacked silhouettes. Canvas blur is
 * the first thing to drop frames on a phone, and this reads just as soft.
 */
function castShadow(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  cut: number,
  depth: number,
): void {
  // Flat 234-style: a hard ink block offset straight down, no blur stack.
  g.save();
  g.fillStyle = P.ink;
  chamferRect(g, x, y + Math.max(3, depth), w, h, cut);
  g.fill();
  g.restore();
}

/**
 * Lit surface: vertical gradient body, top gloss band, bottom shade and one
 * diagonal specular streak, all clipped to the chamfer. Caller owns save/clip.
 */
function bodyFill(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  cut: number,
  fill: string,
): void {
  // Solid colour plus one flat darker band at the bottom. No gradients, no gloss.
  chamferRect(g, x, y, w, h, cut);
  g.clip();
  g.fillStyle = fill;
  g.fillRect(x, y, w, h);
  g.fillStyle = dark(fill, 0.16);
  g.fillRect(x, y + h * 0.78, w, h * 0.22);
}

/** Four corner screws: the cheapest way to read as a built panel, not a card. */
export function screws(
  _g: CanvasRenderingContext2D,
  _x: number,
  _y: number,
  _w: number,
  _h: number,
  _cut: number,
  _rimW: number,
  _fill: string,
): void {
  // Intentionally empty: flat chunky panels carry no hardware details.
}

/** Soft radial light pool. Used behind logos, art wells and hovered cards. */
export function glow(
  g: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string,
  amount = 0.35,
): void {
  if (r <= 0) return;
  g.save();
  g.fillStyle = radial(g, cx, cy, 0, r, [
    [0, alpha(color, amount)],
    [0.5, alpha(color, amount * 0.35)],
    [1, alpha(color, 0)],
  ]);
  g.fillRect(cx - r, cy - r, r * 2, r * 2);
  g.restore();
}

/** Shaded sphere for pawn dots, step counters and any small round token. */
export function orb(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, fill: string): void {
  g.save();
  g.fillStyle = 'rgba(0,0,0,0.42)';
  g.beginPath();
  g.arc(cx, cy + r * 0.2, r * 1.02, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = radial(g, cx - r * 0.34, cy - r * 0.4, r * 0.08, r * 1.12, [
    [0, light(fill, 0.55)],
    [0.48, fill],
    [1, dark(fill, 0.36)],
  ]);
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = P.ink;
  g.lineWidth = Math.max(1.5, r * 0.16);
  g.beginPath();
  g.arc(cx, cy, r - g.lineWidth / 2, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.55)';
  g.beginPath();
  g.ellipse(cx - r * 0.32, cy - r * 0.42, r * 0.28, r * 0.15, -0.6, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

// ------------------------------------------------------------------ typography

export function label(g: CanvasRenderingContext2D, value: string, x: number, y: number, size: number, color: string = P.paper, align: CanvasTextAlign = 'center', outline = 0, outlineColor: string = P.ink, family: string = GAME_FONT): void {
  g.save(); g.font = `800 ${size}px ${family}`; g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round';
  if (outline > 0) { g.lineWidth = outline; g.strokeStyle = outlineColor; g.strokeText(value, x, y); }
  g.fillStyle = color; g.fillText(value, x, y); g.restore();
}

export function textWidth(g: CanvasRenderingContext2D, value: string, size: number): number {
  g.save();
  g.font = `800 ${size}px ${GAME_FONT}`;
  const w = g.measureText(value).width;
  g.restore();
  return w;
}

/** Display-face heading: extruded cabinet lettering with a lit gradient face. */
export function title(g: CanvasRenderingContext2D, value: string, x: number, y: number, size: number, color: string = P.paper, align: CanvasTextAlign = 'center', outline = 0, outlineColor: string = P.ink): void {
  g.save(); g.font = `400 ${size}px ${DISPLAY_FONT}`; g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round';
  if (outline > 0) { g.lineWidth = outline; g.strokeStyle = outlineColor; g.strokeText(value, x, y); }
  g.fillStyle = color; g.fillText(value, x, y); g.restore();
}

export function fitSize(
  g: CanvasRenderingContext2D,
  value: string,
  size: number,
  maxWidth: number,
): number {
  const w = textWidth(g, value, size);
  return w > maxWidth ? Math.max(9, (size * maxWidth) / Math.max(1, w)) : size;
}

// ---------------------------------------------------------------------- panels

export interface PanelOpts {
  fill?: string;
  rim?: string;
  rimWidth?: number;
  radius?: number;
  shadow?: number;
  gloss?: boolean;
  /** Pressed panels sink into their shadow. */
  pressed?: boolean;
}

/**
 * Unity-style window: a thick shadowed card with a rounded frame, a bottom
 * lip, a lit gradient face and a soft gloss band. Every popup in the game is
 * built on this, so the whole UI reads as one engine skin rather than web CSS.
 */
export function panel(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, opts: PanelOpts = {}): void {
  if (w <= 0 || h <= 0) return;
  const fill = opts.fill ?? P.paper;
  const r = Math.max(6, Math.min(opts.radius ?? 18, Math.min(w, h) * 0.28));
  const depth = opts.pressed ? 2 : Math.max(3, Math.min(8, Math.round(h * 0.035) + 2));
  const faceY = y + (opts.pressed ? 2 : 0);
  g.save();
  // No outline: a soft offset shadow and a slightly lighter top lip carry the shape.
  if ((opts.shadow ?? 5) > 0) {
    g.fillStyle = 'rgba(20,8,44,0.32)';
    roundRect(g, x, faceY + depth, w, h, r);
    g.fill();
  }
  g.fillStyle = fill;
  roundRect(g, x, faceY, w, h, r);
  g.fill();
  if (opts.gloss !== false && h > 40) {
    g.save();
    roundRect(g, x, faceY, w, h, r);
    g.clip();
    g.fillStyle = light(fill, 0.14);
    g.fillRect(x, faceY, w, Math.min(8, h * 0.06));
    g.restore();
  }
  g.restore();
}

export interface ButtonOpts {
  fill?: string;
  textColor?: string;
  size?: number;
  pressed?: boolean;
  icon?: IconKind;
  iconColor?: string;
  radius?: number;
  rim?: string;
  /** Small second line, e.g. "50 GAMES". */
  sub?: string;
  disabled?: boolean;
  sweep?: number;
}

/**
 * Moulded Unity button: rounded lit face, bottom side wall, gloss cap and a
 * drop shadow. Pressing sinks the face onto the wall, so a tap has weight.
 */
export function button(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, text: string, opts: ButtonOpts = {}): void {
  if (w <= 0 || h <= 0) return;
  const fill = opts.disabled ? '#b9b3c9' : opts.fill ?? P.yellow;
  const faceH = Math.max(4, h - 8);
  const faceY = y + (opts.pressed ? 6 : 0);
  const r = Math.max(6, Math.min(opts.radius ?? 16, faceH * 0.4));
  g.save();
  // Hard ink block under the face; pressing sinks the face onto it.
  g.fillStyle = 'rgba(20,8,44,0.34)';
  roundRect(g, x, y + 8, w, faceH, r);
  g.fill();
  // Flat face with one darker band along the bottom.
  g.save();
  roundRect(g, x, faceY, w, faceH, r);
  g.clip();
  g.fillStyle = fill;
  g.fillRect(x, faceY, w, faceH);
  g.fillStyle = dark(fill, 0.17);
  g.fillRect(x, faceY + faceH * 0.74, w, faceH * 0.26);
  g.restore();
  const cy = faceY + faceH * 0.46, iconSize = Math.min(faceH * 0.46, 40);
  const lightFace = isLight(fill);
  const color = opts.textColor ?? (lightFace ? P.text : P.paper);
  const size = opts.size ?? Math.max(11, Math.min(faceH * 0.4, 34));
  g.font = `800 ${size}px ${GAME_FONT}`;
  const textW = text ? g.measureText(text).width : 0;
  const gap = text ? 10 : 0;
  const groupW = textW + (opts.icon ? iconSize + gap : 0), groupX = x + (w - groupW) / 2;
  // White lettering gets the sticker outline; dark lettering stays clean.
  const outline = 0;
  if (text) {
    const tx = groupX + (opts.icon ? iconSize + gap : 0) + textW / 2;
    label(g, text, tx, opts.sub ? cy - size * 0.3 : cy, size, color, 'center', outline);
    if (opts.sub) label(g, opts.sub, tx, cy + size * 0.62, size * 0.46, color, 'center', outline ? 2 : 0);
  }
  if (opts.icon) drawIcon(g, opts.icon, groupX + iconSize / 2, cy + iconSize * 0.04, iconSize, opts.iconColor ?? color, 2);
  g.restore();
}

function isLight(c: string): boolean {
  const v = hex(c);
  if (!v) return true;
  return v[0] * 0.299 + v[1] * 0.587 + v[2] * 0.114 > 150;
}

/** Round arcade button: shaded plastic dome with a bevel and a gloss cap. */
export function roundButton(
  g: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  d: number,
  kind: IconKind,
  opts: { fill?: string; iconColor?: string; pressed?: boolean; rim?: string } = {},
): void {
  const r = d / 2;
  const fill = opts.fill ?? P.paper;
  const sink = opts.pressed ? Math.max(2.5, d * 0.06) : 0;
  g.save();
  // The dome flattens as it goes down, the way a real arcade button does.
  if (opts.pressed) {
    g.translate(cx, cy);
    g.scale(1.05, 0.9);
    g.translate(-cx, -cy);
  }
  g.fillStyle = 'rgba(20,8,44,0.34)';
  g.beginPath();
  g.arc(cx, cy + d * 0.07, r, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = fill;
  g.beginPath();
  g.arc(cx, cy + sink, r, 0, Math.PI * 2);
  g.fill();

  drawIcon(g, kind, cx, cy + sink + 1, d * 0.44, opts.iconColor ?? P.text, Math.max(2.5, d * 0.055));
  g.restore();
}

/** Sticker-like icon badge: lit plate, navy rim, screws, cast shadow. */
export function mascot(
  assets: Assets | null,
  g: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  d: number,
  iconKey: string | undefined,
  opts: { fill?: string; angle?: number; rim?: string } = {},
): void {
  const fill = opts.fill ?? P.paper;
  g.save();
  g.translate(cx, cy);
  g.rotate(opts.angle ?? 0);
  const r = d / 2;
  const cut = Math.max(3, d * 0.18);
  const rimW = Math.max(2, d * 0.04);
  castShadow(g, -r, -r, d, d, cut, Math.max(3, d * 0.05));
  g.save();
  bodyFill(g, -r, -r, d, d, cut, fill);
  g.restore();
  screws(g, -r, -r, d, d, cut, rimW, fill);
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.55)';
  g.shadowBlur = d * 0.12;
  g.shadowOffsetY = d * 0.04;
  const ok = iconKey && assets ? assets.draw(g, iconKey, 0, 0, d * 0.68) : false;
  g.restore();
  if (!ok) {
    // A missing icon gets a deliberate arcade medallion — a lit orb plus a
    // crisp star — instead of the old two-dot placeholder circle.
    g.save();
    g.fillStyle = radial(g, -d * 0.06, -d * 0.08, d * 0.02, d * 0.34, [
      [0, light(P.orange, 0.5)],
      [0.55, P.orange],
      [1, dark(P.orange, 0.35)],
    ]);
    g.beginPath();
    g.arc(0, 0, d * 0.26, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = P.ink;
    g.lineWidth = Math.max(2, d * 0.03);
    g.stroke();
    drawIcon(g, 'star', 0, d * 0.005, d * 0.34, 'rgba(4,2,10,0.5)', Math.max(2, d * 0.02));
    drawIcon(g, 'star', 0, -d * 0.01, d * 0.34, P.paper, Math.max(2, d * 0.02));
    g.restore();
  }
  g.restore();
}

/** Compact category chip: glossy moulded tab, navy rim, soft cast shadow. */
export function typeBadge(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  color: string,
  size = 13,
): void {
  g.save();
  g.font = `800 ${size}px ${GAME_FONT}`;
  const w = g.measureText(text).width + size * 1.2;
  g.restore();
  const h = size * 1.7;
  const cut = Math.min(4, h * 0.26);
  castShadow(g, x, y, w, h, cut, 3);
  g.save();
  bodyFill(g, x, y, w, h, cut, color);
  g.restore();
  g.strokeStyle = P.ink;
  g.lineWidth = 2;
  chamferRect(g, x + 1, y + 1, w - 2, h - 2, Math.max(1, cut - 1));
  g.stroke();
  label(g, text, x + w / 2, y + h / 2 + 1, size, isLight(color) ? P.text : P.paper);
}

// ----------------------------------------------------------------------- icons

export type IconKind =
  | 'play'
  | 'grid'
  | 'trophy'
  | 'book'
  | 'gear'
  | 'sound'
  | 'mute'
  | 'back'
  | 'pause'
  | 'tap'
  | 'home'
  | 'star'
  | 'clock'
  | 'check'
  | 'left'
  | 'right'
  | 'close'
  | 'hand';

export function drawIcon(
  g: CanvasRenderingContext2D,
  kind: IconKind,
  cx: number,
  cy: number,
  size: number,
  color: string = P.ink,
  line = Math.max(2, size * 0.12),
): void {
  const s = size / 2;
  g.save();
  g.translate(cx, cy);
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineWidth = line;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  switch (kind) {
    case 'play':
      g.beginPath();
      g.moveTo(-s * 0.5, -s * 0.78);
      g.lineTo(s * 0.82, 0);
      g.lineTo(-s * 0.5, s * 0.78);
      g.closePath();
      g.fill();
      break;
    case 'grid':
      for (let i = 0; i < 4; i++) {
        const x = (i % 2 === 0 ? -1 : 0.08) * s;
        const y = (i < 2 ? -1 : 0.08) * s;
        roundRect(g, x, y, s * 0.92, s * 0.92, s * 0.2);
        g.fill();
      }
      break;
    case 'trophy':
      g.beginPath();
      g.moveTo(-s * 0.6, -s * 0.75);
      g.lineTo(s * 0.6, -s * 0.75);
      g.lineTo(s * 0.44, s * 0.1);
      g.quadraticCurveTo(0, s * 0.55, -s * 0.44, s * 0.1);
      g.closePath();
      g.fill();
      g.fillRect(-s * 0.12, s * 0.35, s * 0.24, s * 0.35);
      g.fillRect(-s * 0.42, s * 0.68, s * 0.84, s * 0.22);
      g.lineWidth = line * 0.8;
      g.beginPath();
      g.arc(-s * 0.66, -s * 0.35, s * 0.24, Math.PI * 0.5, Math.PI * 1.5);
      g.stroke();
      g.beginPath();
      g.arc(s * 0.66, -s * 0.35, s * 0.24, Math.PI * 1.5, Math.PI * 0.5);
      g.stroke();
      break;
    case 'book':
      g.beginPath();
      g.moveTo(-s * 0.85, -s * 0.62);
      g.quadraticCurveTo(-s * 0.35, -s * 0.82, 0, -s * 0.5);
      g.quadraticCurveTo(s * 0.35, -s * 0.82, s * 0.85, -s * 0.62);
      g.lineTo(s * 0.85, s * 0.62);
      g.quadraticCurveTo(s * 0.35, s * 0.42, 0, s * 0.74);
      g.quadraticCurveTo(-s * 0.35, s * 0.42, -s * 0.85, s * 0.62);
      g.closePath();
      g.fill();
      g.strokeStyle = P.ink;
      g.lineWidth = line * 0.7;
      g.beginPath();
      g.moveTo(0, -s * 0.45);
      g.lineTo(0, s * 0.7);
      g.stroke();
      break;
    case 'gear':
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        g.beginPath();
        g.arc(Math.cos(a) * s * 0.68, Math.sin(a) * s * 0.68, s * 0.2, 0, Math.PI * 2);
        g.fill();
      }
      g.beginPath();
      g.arc(0, 0, s * 0.58, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = P.paper;
      g.beginPath();
      g.arc(0, 0, s * 0.24, 0, Math.PI * 2);
      g.fill();
      break;
    case 'sound':
      g.beginPath();
      g.moveTo(-s * 0.85, -s * 0.25);
      g.lineTo(-s * 0.5, -s * 0.25);
      g.lineTo(-s * 0.05, -s * 0.7);
      g.lineTo(-s * 0.05, s * 0.7);
      g.lineTo(-s * 0.5, s * 0.25);
      g.lineTo(-s * 0.85, s * 0.25);
      g.closePath();
      g.fill();
      g.lineWidth = line * 0.85;
      g.beginPath();
      g.arc(0, 0, s * 0.4, -0.7, 0.7);
      g.stroke();
      g.beginPath();
      g.arc(0, 0, s * 0.72, -0.7, 0.7);
      g.stroke();
      break;
    case 'mute':
      g.beginPath();
      g.moveTo(-s * 0.85, -s * 0.25);
      g.lineTo(-s * 0.5, -s * 0.25);
      g.lineTo(-s * 0.05, -s * 0.7);
      g.lineTo(-s * 0.05, s * 0.7);
      g.lineTo(-s * 0.5, s * 0.25);
      g.lineTo(-s * 0.85, s * 0.25);
      g.closePath();
      g.fill();
      g.lineWidth = line;
      g.beginPath();
      g.moveTo(s * 0.2, -s * 0.45);
      g.lineTo(s * 0.75, s * 0.45);
      g.moveTo(s * 0.75, -s * 0.45);
      g.lineTo(s * 0.2, s * 0.45);
      g.stroke();
      break;
    case 'back':
    case 'left':
      g.beginPath();
      g.moveTo(s * 0.35, -s * 0.7);
      g.lineTo(-s * 0.4, 0);
      g.lineTo(s * 0.35, s * 0.7);
      g.stroke();
      break;
    case 'right':
      g.beginPath();
      g.moveTo(-s * 0.35, -s * 0.7);
      g.lineTo(s * 0.4, 0);
      g.lineTo(-s * 0.35, s * 0.7);
      g.stroke();
      break;
    case 'pause':
      roundRect(g, -s * 0.55, -s * 0.72, s * 0.38, s * 1.44, s * 0.12);
      g.fill();
      roundRect(g, s * 0.17, -s * 0.72, s * 0.38, s * 1.44, s * 0.12);
      g.fill();
      break;
    case 'tap':
    case 'hand':
      // Two ripple arcs over a fingertip: "tap here".
      g.lineWidth = line * 0.8;
      g.beginPath();
      g.arc(0, s * 0.2, s * 0.55, Math.PI * 1.12, Math.PI * 1.88);
      g.stroke();
      g.beginPath();
      g.arc(0, s * 0.2, s * 0.84, Math.PI * 1.18, Math.PI * 1.82);
      g.stroke();
      g.beginPath();
      g.arc(0, s * 0.16, s * 0.3, 0, Math.PI * 2);
      g.fill();
      break;
    case 'home':
      g.beginPath();
      g.moveTo(-s * 0.82, -s * 0.02);
      g.lineTo(0, -s * 0.78);
      g.lineTo(s * 0.82, -s * 0.02);
      g.closePath();
      g.fill();
      roundRect(g, -s * 0.56, -s * 0.05, s * 1.12, s * 0.8, s * 0.1);
      g.fill();
      break;
    case 'star':
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const rr = i % 2 === 0 ? s * 0.9 : s * 0.42;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const px = Math.cos(a) * rr;
        const py = Math.sin(a) * rr;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
      g.fill();
      break;
    case 'clock':
      g.lineWidth = line;
      g.beginPath();
      g.arc(0, 0, s * 0.82, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.moveTo(0, -s * 0.5);
      g.lineTo(0, 0);
      g.lineTo(s * 0.36, s * 0.2);
      g.stroke();
      break;
    case 'check':
      g.lineWidth = line * 1.15;
      g.beginPath();
      g.moveTo(-s * 0.7, 0);
      g.lineTo(-s * 0.16, s * 0.56);
      g.lineTo(s * 0.74, -s * 0.56);
      g.stroke();
      break;
    case 'close':
      g.lineWidth = line;
      g.beginPath();
      g.moveTo(-s * 0.62, -s * 0.62);
      g.lineTo(s * 0.62, s * 0.62);
      g.moveTo(s * 0.62, -s * 0.62);
      g.lineTo(-s * 0.62, s * 0.62);
      g.stroke();
      break;
  }
  g.restore();
}

// ------------------------------------------------------------------ background

/** Lobby wallpaper shipped from /public; decoded once for the whole session. */
const wallpaper: HTMLImageElement | null = typeof Image === 'undefined' ? null : new Image();
if (wallpaper) wallpaper.src = `${import.meta.env.BASE_URL}background.jpg`;

/**
 * The lobby scene: bright violet carpet with wide diagonal stripes, a soft
 * light band behind the content and gentle edge shading. Flat dark blocks were
 * what made the shell read as a web page — this is the arcade carpet instead.
 */
export function backdrop(g: CanvasRenderingContext2D, w: number, h: number, t = 0, _variant?: 'blue' | 'grape'): void {
  g.save();
  // Flat violet ground with wide diagonal stripes drifting slowly: the 234 shell.
  g.fillStyle = P.bg;
  g.fillRect(0, 0, w, h);
  const iw = wallpaper?.naturalWidth ?? 0, ih = wallpaper?.naturalHeight ?? 0;
  if (wallpaper && iw > 0 && ih > 0) {
    const sc = Math.max(w / iw, h / ih), dw = iw * sc, dh = ih * sc;
    g.globalAlpha = 0.18;
    g.drawImage(wallpaper, (w - dw) / 2, (h - dh) / 2, dw, dh);
    g.globalAlpha = 1;
  }
  const band = 120, slant = h;
  const off = (t * 14) % (band * 2);
  g.fillStyle = 'rgba(15,93,151,0.38)';
  for (let x = -slant - band * 2 + off; x < w + band; x += band * 2) {
    g.beginPath();
    g.moveTo(x, h);
    g.lineTo(x + band, h);
    g.lineTo(x + band + slant, 0);
    g.lineTo(x + slant, 0);
    g.closePath();
    g.fill();
  }
  drawScenery(g, w, h, t, 11, 28);
  g.restore();
}

/** Screen-edge shading drawn over the finished UI, like glass over a panel. */
export function screenShade(g: CanvasRenderingContext2D, _w: number, _h: number): void {
  // Flat style: no vignette over the finished UI.
  g.save();
  g.restore();
}

/**
 * Modal scrim: a focus-darkener behind a popup. Centre stays a touch clearer
 * so the eye is pulled to the card, the edges fall off hard — the way a real
 * game dims the world behind a menu instead of a flat CSS overlay.
 */
export function scrim(g: CanvasRenderingContext2D, w: number, h: number, k = 1): void {
  if (k <= 0) return;
  g.save();
  g.globalAlpha = Math.min(1, k);
  g.fillStyle = 'rgba(8,34,54,0.72)';
  g.fillRect(0, 0, w, h);
  g.restore();
}
