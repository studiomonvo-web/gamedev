import { drawArenaField } from './arena-surface';
import { drawPlayfulFloor } from './scenery';
import { arenaLight, arenaVignette } from './gfx';
import { C, GAME_FONT, chamferRect, roundRect, text, textOutline } from './draw';
import { dark, light } from './ui234';
import type { GameEnv, Rect } from './types';
import { isPortrait, designH, designW, hudTop, viewH, viewW } from './viewport';

/** Ranking of player indices, best first. Ties share a dense rank. */
export function rankIndices(scores: number[], higherIsBetter = true): number[] {
  const idx = scores.map((s, i) => ({ s, i }));
  idx.sort((a, b) => (higherIsBetter ? b.s - a.s : a.s - b.s) || a.i - b.i);
  return idx.map((e) => e.i);
}

/** Dense placement (0 = first) per player index, ties share the better place. */
export function placements(scores: number[], higherIsBetter = true): number[] {
  const n = scores.length;
  const order = scores.map((s, i) => ({ s, i }));
  order.sort((a, b) => (higherIsBetter ? b.s - a.s : a.s - b.s));
  const out = new Array<number>(n).fill(0);
  let place = 0;
  for (let k = 0; k < n; k++) {
    if (k > 0 && order[k]!.s !== order[k - 1]!.s) place = k;
    out[order[k]!.i] = place;
  }
  return out;
}

/**
 * Cup points are "players beaten": first place takes n-1, last place 0, and
 * tied players receive identical points. This matches the reference cup's
 * placement table (1..5 points in a six-player team cup).
 */
export function cupPoints(scores: number[], higherIsBetter = true): number[] {
  const n = scores.length;
  const place = placements(scores, higherIsBetter);
  return place.map((p) => n - 1 - p);
}

export function inRect(x: number, y: number, r: Rect, pad = 0): boolean {
  return x >= r.x + pad && x <= r.x + r.w - pad && y >= r.y + pad && y <= r.y + r.h - pad;
}

export function clampRect(x: number, y: number, r: Rect, pad = 0): { x: number; y: number } {
  return {
    x: Math.max(r.x + pad, Math.min(r.x + r.w - pad, x)),
    y: Math.max(r.y + pad, Math.min(r.y + r.h - pad, y)),
  };
}

/** Four spawn points around the arena centre, used by many arenas. */
export function spawnPoints(env: GameEnv, n: number, inset = 70): { x: number; y: number }[] {
  const a = env.arena;
  const cx = a.x + a.w / 2;
  const cy = a.y + a.h / 2;
  const rx = a.w / 2 - inset;
  // The top row of spawns keeps clear of the floating HUD bar, so nobody starts
  // hidden under the timer.
  const ry = Math.min(a.h / 2 - inset, a.h / 2 - (hudTop() + 40));
  if (n === 1) return [{ x: cx, y: cy }];
  if (n === 2) {
    return [
      { x: cx - rx, y: cy },
      { x: cx + rx, y: cy },
    ];
  }
  if (n === 3) {
    return [
      { x: cx, y: cy - ry },
      { x: cx - rx, y: cy + ry * 0.7 },
      { x: cx + rx, y: cy + ry * 0.7 },
    ];
  }
  return [
    { x: cx - rx, y: cy - ry },
    { x: cx + rx, y: cy - ry },
    { x: cx - rx, y: cy + ry },
    { x: cx + rx, y: cy + ry },
  ];
}

/**
 * Paints a game's own playfield artwork (a PNG shipped from /public) flush
 * across the arena. It is stretched rather than cropped so the border painted
 * into the picture stays visible at every aspect ratio. Returns false while the
 * bitmap is still decoding, letting the caller keep its drawn ground.
 *
 * The clip is a hard rectangle: background art always fills the full arena.
 */
export function drawArenaArt(
  env: GameEnv,
  g: CanvasRenderingContext2D,
  key: string,
  radius = 0,
): boolean {
  const img = env.assets.get(key);
  if (!img) return false;
  const a = env.arena;
  g.save();
  roundRect(g, a.x, a.y, a.w, a.h, radius);
  g.clip();
  g.drawImage(img, a.x, a.y, a.w, a.h);
  drawPlayfulFloor(g, a, key);
  g.restore();
  return true;
}

/**
 * Draws the arena surface. When called with a colour it falls back to the old
 * flat fill; the games now pass a Kenney field sheet name instead so every
 * arena shares the reference turf.
 */
function drawArenaBase(
  g: CanvasRenderingContext2D,
  env: GameEnv,
  field: string = C.floor,
  accent = 'rgba(255,255,255,0.05)',
): void {
  if (isPortrait()) {
    // Bleed the turf behind the whole glass so portrait has no dead bands,
    // then dim it outside the play field to focus the eye.
    const w = viewW();
    const h = viewH();
    const a = env.arena;
    if (!drawArenaField({ ...env, arena: { x: 0, y: 0, w, h } }, g, field)) {
      g.fillStyle = field;
      g.fillRect(0, 0, w, h);
    }
    g.save();
    g.fillStyle = 'rgba(10,4,26,0.62)';
    g.fillRect(0, 0, w, a.y);
    g.fillRect(0, a.y + a.h, w, h - a.y - a.h);
    g.restore();
  }
  const surface = drawArenaField(env, g, field);
  const a = env.arena;
  if (!surface) {
    g.save();
    g.fillStyle = field;
    g.fillRect(a.x, a.y, a.w, a.h);
    g.save();
    g.beginPath();
    g.rect(a.x, a.y, a.w, a.h);
    g.clip();
    g.strokeStyle = accent;
    g.lineWidth = 1;
    const step = 48;
    for (let x = a.x + step; x < a.x + a.w; x += step) {
      g.beginPath(); g.moveTo(x, a.y); g.lineTo(x, a.y + a.h); g.stroke();
    }
    for (let y = a.y + step; y < a.y + a.h; y += step) {
      g.beginPath(); g.moveTo(a.x, y); g.lineTo(a.x + a.w, y); g.stroke();
    }
    g.restore();
  }
  // Always apply directional light + vignette for depth
  arenaLight(g, a.x, a.y, a.w, a.h, 0.10);
  arenaVignette(g, a.x, a.y, a.w, a.h, 0.42);
  // Hard frame: solid ink border with a bright inner edge. Engine look, no glow.
  // A full-bleed field owns the screen edge, so the frame is skipped there —
  // otherwise a line would be left running along the border of the display.
  const flush = a.x <= 0.5 && a.y <= 0.5 && a.w >= designW() - 1 && a.h >= designH() - 1;
  if (flush) return;
  g.save();
  g.strokeStyle = '#0b0620';
  g.lineWidth = 10;
  g.strokeRect(a.x - 5, a.y - 5, a.w + 10, a.h + 10);
  g.strokeStyle = 'rgba(255,255,255,0.28)';
  g.lineWidth = 3;
  g.strokeRect(a.x + 1.5, a.y + 1.5, a.w - 3, a.h - 3);
  if (isPortrait()) {
    // Light up the two edge rails so the play field reads as "the board".
    g.strokeStyle = 'rgba(255,212,74,0.5)';
    g.lineWidth = 3;
    g.strokeRect(a.x - 8, a.y - 8, a.w + 16, a.h + 16);
  }
  g.restore();
}

export function drawArena(
  g: CanvasRenderingContext2D,
  env: GameEnv,
  field: string = C.floor,
  accent = 'rgba(255,255,255,0.05)',
): void {
  drawArenaBase(g, env, field, accent);
  drawPlayfulFloor(g, env.arena, field);
}

/** In-arena label chip: chamfered plate, lit body, ink rim, hard cast shadow. */
export function chip(
  g: CanvasRenderingContext2D,
  label: string,
  x: number,
  y: number,
  color = C.ink,
  bg = '#3b2f7a',
  size = 18,
): void {
  g.save();
  g.font = `800 ${size}px ${GAME_FONT}`;
  const tw = g.measureText(label).width;
  g.restore();
  const w = tw + 30;
  const h = size + 18;
  const cut = Math.max(3, Math.min(9, h * 0.34));
  const x0 = x - w / 2;
  const y0 = y - h / 2;
  g.save();
  g.fillStyle = 'rgba(4,2,12,0.5)';
  chamferRect(g, x0 + 3, y0 + 5, w, h, cut);
  g.fill();
  g.fillStyle = '#0b0620';
  chamferRect(g, x0 - 4, y0 - 4, w + 8, h + 8, cut + 2);
  g.fill();
  let body: string | CanvasGradient = bg;
  try {
    const grd = g.createLinearGradient(0, y0, 0, y0 + h);
    grd.addColorStop(0, light(bg, 0.26));
    grd.addColorStop(0.55, bg);
    grd.addColorStop(1, dark(bg, 0.34));
    body = grd;
  } catch {
    /* stub canvas without gradients keeps the flat fill */
  }
  g.fillStyle = body;
  chamferRect(g, x0, y0, w, h, cut);
  g.fill();
  g.save();
  chamferRect(g, x0, y0, w, h, cut);
  g.clip();
  g.fillStyle = 'rgba(255,255,255,0.15)';
  g.fillRect(x0, y0, w, h * 0.5);
  g.restore();
  text(g, label, x, y + 1, size, color, 'center', '800');
  g.restore();
}

/** Big in-arena callout, e.g. "ROUND 2" or "GO!". */
export function callout(g: CanvasRenderingContext2D, label: string, x: number, y: number, size = 72, color = C.gold): void {
  const t = performance.now() / 1000;
  const pulse = 1 + Math.sin(t * 4) * 0.02;
  const squash = 1 + Math.sin(t * 8) * 0.015;
  g.save();
  g.translate(x, y);
  g.scale(pulse * squash, pulse / squash);
  textOutline(g, label, 0, 0, size, color, 'rgba(24,10,52,0.9)', 11);
  g.restore();
}
