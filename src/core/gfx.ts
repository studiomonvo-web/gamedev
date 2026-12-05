/**
 * gfx.ts — visual polish utilities that give the canvas game a "real engine" feel.
 *
 * Centralises: drop shadows, rim lights, glows, vignette, scanlines,
 * entity presence effects, and polished HUD rendering.
 *
 * Keep every function pure (takes g + params, returns nothing) so they can be
 * called freely from any game draw() without state.
 */

import { GAME_FONT, roundRect } from './draw';

// ── Shadows & glows ─────────────────────────────────────────────────────────

/**
 * Draw a soft radial glow under/behind an entity.
 * Call BEFORE drawing the entity itself.
 */
export function entityGlow(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  alpha = 0.45,
): void {
  g.save();
  const rad = Math.max(1, r * 2.2);
  const grad = g.createRadialGradient(x, y, 0, x, y, rad);
  grad.addColorStop(0, color.replace(')', `,${alpha})`).replace('rgb', 'rgba'));
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(x, y, rad, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/**
 * Draw a contact shadow (flat dark ellipse) at feet of an entity.
 */
export function dropShadow(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  alpha = 0.3,
): void {
  g.save();
  g.globalAlpha = alpha;
  const rad = Math.max(1, r * 1.1);
  const grad = g.createRadialGradient(x, y + r * 0.6, 0, x, y + r * 0.6, rad);
  grad.addColorStop(0, 'rgba(0,0,0,0.65)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.beginPath();
  g.ellipse(x, y + r * 0.55, r * 0.9, r * 0.38, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/**
 * Draw a glossy "rim light" highlight on top-left of a circle entity.
 * Call AFTER drawing the entity body.
 */
export function rimLight(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  alpha = 0.55,
): void {
  g.save();
  const rad = Math.max(1, r);
  const grad = g.createRadialGradient(x - r * 0.3, y - r * 0.35, 0, x, y, rad);
  grad.addColorStop(0, `rgba(255,255,255,${alpha})`);
  grad.addColorStop(0.45, 'rgba(255,255,255,0.04)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(x, y, rad, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

// ── Arena atmosphere ─────────────────────────────────────────────────────────

/**
 * Vignette overlay for the arena — dark feathered edges push focus inward,
 * exactly like Godot/Unity camera vignette post-process.
 */
export function arenaVignette(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  strength = 0.55,
): void {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  const cx = x + w / 2;
  const cy = y + h / 2;
  const r = Math.max(w, h) * 0.82;
  const grad = g.createRadialGradient(cx, cy, r * 0.28, cx, cy, r);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, `rgba(0,0,0,${strength})`);
  g.fillStyle = grad;
  g.fillRect(x, y, w, h);
  g.restore();
}

/**
 * Top-down directional "sun" light streak — gives the arena a 3D top-down
 * feel like most Unity 2D action games.
 */
export function arenaLight(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  alpha = 0.12,
): void {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  const grad = g.createLinearGradient(x, y, x + w * 0.7, y + h * 0.7);
  grad.addColorStop(0, `rgba(255,255,255,${alpha})`);
  grad.addColorStop(0.5, 'rgba(255,255,255,0)');
  grad.addColorStop(1, `rgba(0,0,0,${alpha * 0.8})`);
  g.fillStyle = grad;
  g.fillRect(x, y, w, h);
  g.restore();
}

/**
 * Arena border glow — coloured inner rim that pulses with the game accent.
 * Replaces the plain white strokeRect used in several games.
 */
export function arenaBorder(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  width = 3,
  alpha = 0.6,
): void {
  g.save();
  g.strokeStyle = color;
  g.lineWidth = width;
  g.globalAlpha = alpha;
  g.shadowColor = color;
  g.shadowBlur = 12;
    g.strokeRect(x, y, w, h);
  g.restore();
}

// ── HUD polish ───────────────────────────────────────────────────────────────

/**
 * Draw a polished game-feel score badge — beveled background, inner shadow,
 * bold number with a sub-label. Looks like a real HUD element.
 */
export function hudBadge(
  g: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  value: string,
  subLabel: string,
  color: string,
  size = 36,
): void {
  const w = Math.max(90, size * 2.4);
  const h = size * 1.6;
  const x = cx - w / 2;
  const y = cy - h / 2;
  g.save();

  // Drop shadow
  g.fillStyle = 'rgba(0,0,0,0.42)';
  g.fillRect(x + 4, y + 6, w, h);

  // Background bevel (outer dark rim)
  g.fillStyle = 'rgba(0,0,0,0.6)';
  g.fillRect(x - 4, y - 4, w + 8, h + 8);

  // Background fill
  const bg = g.createLinearGradient(x, y, x, y + h);
  bg.addColorStop(0, hexWithAlpha(color, 0.34));
  bg.addColorStop(1, hexWithAlpha(color, 0.14));
  g.fillStyle = bg;
  g.fillRect(x, y, w, h);

  // Top gloss
  g.fillStyle = 'rgba(255,255,255,0.12)';
  g.fillRect(x + 3, y + 3, w - 6, h * 0.36);

  // Border
  g.strokeStyle = hexWithAlpha(color, 0.75);
  g.lineWidth = 3;
  g.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);

  // Value text
  g.font = `800 ${size}px ${GAME_FONT}`;
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(value, cx, cy - (subLabel ? size * 0.2 : 0));

  // Sub-label
  if (subLabel) {
    g.font = `700 ${size * 0.38}px ${GAME_FONT}`;
    g.fillStyle = hexWithAlpha(color, 0.9);
    g.fillText(subLabel, cx, cy + size * 0.58);
  }

  g.restore();
}

/**
 * Draw a game-feel "damage number" — big, slanted, drop-shadowed score text
 * used when points are earned (not the floating FX version).
 */
export function damageText(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  color: string,
  size = 32,
  angle = -0.18,
): void {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.font = `900 ${size}px ${GAME_FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // Shadow
  g.fillStyle = 'rgba(0,0,0,0.5)';
  g.fillText(label, 2, 3);
  // Main
  g.fillStyle = color;
  g.fillText(label, 0, 0);
  // Gloss
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.fillText(label, -1, -2);
  g.restore();
}

// ── Entity helpers ───────────────────────────────────────────────────────────

/**
 * Pulse ring that appears around an entity when it scores / takes damage.
 * `t` goes 0→1. Draw before entity body.
 */
export function pulseRing(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  t: number, // 0 = start, 1 = end
): void {
  if (t <= 0 || t >= 1) return;
  g.save();
  g.globalAlpha = (1 - t) * 0.8;
  g.strokeStyle = color;
  g.lineWidth = 3 * (1 - t);
  g.shadowColor = color;
  g.shadowBlur = 10;
  g.beginPath();
  g.arc(x, y, r * (1 + t * 1.2), 0, Math.PI * 2);
  g.stroke();
  g.restore();
}

/**
 * Draw a speed streak behind a moving entity — Godot-style motion blur.
 */
export function speedStreak(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  vx: number,
  vy: number,
  r: number,
  color: string,
): void {
  const speed = Math.hypot(vx, vy);
  if (speed < 80) return;
  const len = Math.min(speed * 0.08, r * 3.5);
  const nx = vx / speed;
  const ny = vy / speed;
  g.save();
  g.globalAlpha = Math.min(0.35, speed / 800);
  const grad = g.createLinearGradient(x, y, x - nx * len, y - ny * len);
  grad.addColorStop(0, color);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.strokeStyle = grad;
  g.lineWidth = r * 1.4;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x - nx * len, y - ny * len);
  g.stroke();
  g.restore();
}

/**
 * Draw a polished "health bar" — segmented pips with bevel, glow on last segment.
 */
export function healthBar(
  g: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  hp: number,
  maxHp: number,
  color: string,
  width = 44,
  height = 7,
): void {
  const x = cx - width / 2;
  g.save();

  // Background
  g.fillStyle = 'rgba(0,0,0,0.55)';
  roundRect(g, x - 1, cy - 1, width + 2, height + 2, 4);
  g.fill();

  if (maxHp <= 0 || width <= 0) {
    g.restore();
    return;
  }
  const segW = (width - (maxHp - 1) * 2) / maxHp;
  for (let i = 0; i < maxHp; i++) {
    const sx = x + i * (segW + 2);
    const filled = i < hp;
    if (filled) {
      g.fillStyle = hp === 1 ? '#ff4444' : color;
      g.shadowColor = hp === 1 ? '#ff4444' : color;
      g.shadowBlur = 6;
    } else {
      g.fillStyle = 'rgba(255,255,255,0.1)';
      g.shadowBlur = 0;
    }
    roundRect(g, sx, cy, segW, height, 3);
    g.fill();
    g.shadowBlur = 0;

    if (filled) {
      g.fillStyle = 'rgba(255,255,255,0.3)';
      g.fillRect(sx + 2, cy + 1, segW - 4, height * 0.35);
    }
  }
  g.restore();
}

/**
 * Arena floor tile pattern — subtle grid that makes it feel like actual tiles,
 * not a flat div. Replaces the plain grid in drawArena fallback.
 */
export function tileFloor(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color1: string,
  color2: string,
  size = 56,
): void {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  const cols = Math.ceil(w / size) + 1;
  const rows = Math.ceil(h / size) + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      g.fillStyle = (r + c) % 2 === 0 ? color1 : color2;
      g.fillRect(x + c * size, y + r * size, size, size);
    }
  }
  // Subtle inner shadow on tiles
  g.strokeStyle = 'rgba(0,0,0,0.12)';
  g.lineWidth = 1;
  for (let r = 0; r <= rows; r++) {
    g.beginPath();
    g.moveTo(x, y + r * size);
    g.lineTo(x + w, y + r * size);
    g.stroke();
  }
  for (let c = 0; c <= cols; c++) {
    g.beginPath();
    g.moveTo(x + c * size, y);
    g.lineTo(x + c * size, y + h);
    g.stroke();
  }
  g.restore();
}

/**
 * A game-feel "zone divider" — thick dashed line with glow that separates
 * player areas, instead of plain strokeRect.
 */
export function zoneDivider(
  g: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  alpha = 0.35,
): void {
  g.save();
  g.globalAlpha = alpha;
  g.strokeStyle = color;
  g.lineWidth = 2;
  g.shadowColor = color;
  g.shadowBlur = 8;
  g.setLineDash([12, 10]);
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.stroke();
  g.setLineDash([]);
  g.restore();
}

// ── Screen-level polish ──────────────────────────────────────────────────────

/**
 * Draw a cinematic letterbox — thin black bars top/bottom, like a widescreen
 * game cutscene moment. `t` = 0..1, 0=hidden, 1=full.
 */
export function letterbox(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  barHeight = 48,
): void {
  if (t <= 0) return;
  g.save();
  g.globalAlpha = t;
  g.fillStyle = '#000000';
  g.fillRect(0, 0, w, barHeight * t);
  g.fillRect(0, h - barHeight * t, w, barHeight * t);
  g.restore();
}

// ── Internal helpers ─────────────────────────────────────────────────────────

function hexWithAlpha(hex: string, alpha: number): string {
  // Handle both #rrggbb and rgba/rgb
  if (hex.startsWith('rgba') || hex.startsWith('rgb')) return hex;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

/**
 * Pre-built arena styles for common game types.
 * Each returns { bg1, bg2, accent } to use with tileFloor + arenaBorder.
 */
export const ARENA_STYLES = {
  combat:   { bg1: '#1e1a2e', bg2: '#231f35', accent: '#ff6644' },
  grass:    { bg1: '#2a4a22', bg2: '#2f5228', accent: '#66ff44' },
  space:    { bg1: '#0a0e1c', bg2: '#0e1226', accent: '#44aaff' },
  ice:      { bg1: '#b8d8e8', bg2: '#c4e0f0', accent: '#88ccff' },
  road:     { bg1: '#2c3038', bg2: '#343840', accent: '#ffdd44' },
  sand:     { bg1: '#d4b878', bg2: '#c8ac6c', accent: '#ffaa22' },
  water:    { bg1: '#1a4a6e', bg2: '#1e5278', accent: '#44ccff' },
  puzzle:   { bg1: '#2a2040', bg2: '#302848', accent: '#cc88ff' },
  paint:    { bg1: '#f0e8d0', bg2: '#e8dfc4', accent: '#ff88aa' },
} as const;

export type ArenaStyle = keyof typeof ARENA_STYLES;
