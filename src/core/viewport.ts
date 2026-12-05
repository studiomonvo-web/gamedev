import type { Rect } from './types';

/**
 * The whole game is authored on a 1280 x 720 design grid, but it is *not*
 * letterboxed: the live viewport is derived from the device aspect ratio so a
 * phone in portrait gets a tall canvas instead of two black bars.
 *
 * Coordinates written by game code (VIEW_W / VIEW_H) always land inside the
 * arena, which keeps the 50 minigames independent of the device shape.
 */
export const DESIGN_W = 1280;
export const DESIGN_H = 720;
/** Kept for game code that still imports the authored size. */
export const VIEW_W = DESIGN_W;
export const VIEW_H = DESIGN_H;

export type Orientation = 'portrait' | 'landscape';

export interface SafeInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface ViewState {
  w: number;
  h: number;
  scale: number;
  orientation: Orientation;
  safe: SafeInsets;
  /** Map a design coordinate to CSS pixels. */
  map(px: number, py: number): { x: number; y: number };
}

const state: ViewState = {
  w: DESIGN_W,
  h: DESIGN_H,
  scale: 1,
  orientation: 'landscape',
  safe: { top: 0, right: 0, bottom: 0, left: 0 },
  map: (px, py) => ({ x: px, y: py }),
};

/** Updates the live viewport. Called once per frame by App. */
export function setView(
  cssW: number,
  cssH: number,
  safe: SafeInsets = { top: 0, right: 0, bottom: 0, left: 0 },
): ViewState {
  const w = Math.max(240, cssW);
  const h = Math.max(240, cssH);
  state.w = w;
  state.h = h;
  state.orientation = h >= w ? 'portrait' : 'landscape';
  state.safe = safe;
  // Contain the authored 1280x720 grid. The design viewport then grows in the
  // spare direction, so wide phones get extra playfield instead of pillarboxing.
  const scale = Math.min(w / DESIGN_W, h / DESIGN_H);
  state.scale = scale;
  state.map = (px, py) => ({ x: px * scale, y: py * scale });
  return state;
}

export function view(): ViewState {
  return state;
}

export function viewW(): number {
  return state.w;
}

export function viewH(): number {
  return state.h;
}

/** Live viewport size in design units (what scene drawing coordinates use). */
export function designW(): number {
  return state.w / state.scale;
}

export function designH(): number {
  return state.h / state.scale;
}

export function isPortrait(): boolean {
  return state.orientation === 'portrait';
}

export function safe(): SafeInsets {
  return state.safe;
}

/**
 * Height of the floating HUD row in design units. The playfield is full-bleed,
 * so anything that hugs the top edge — paddles, pockets, goals — insets by this
 * much to stay clear of the bar.
 */
export function hudTop(): number {
  return Math.max(70, Math.min(94, designH() * 0.105));
}

/**
 * Terrain rectangle in design units. Landscape plays full-bleed: the field runs
 * to every screen edge and the HUD floats over it, so there is no dead band
 * behind the timer or the score chips. Portrait deliberately leaves room above
 * and below so each player's thumbs own a private strip of glass.
 */
const PORT_ARENA: Rect = { x: 24, y: 104, w: 1232, h: 512 };

export function designArena(): Rect {
  if (isPortrait()) {
    // Portrait keeps the authored 16:9 stage centred; the rotate gate handles
    // phones before they ever reach gameplay.
    const h = Math.min(designH(), DESIGN_H);
    return { x: PORT_ARENA.x, y: (designH() - h) / 2 + PORT_ARENA.y * 0.5, w: designW() - 48, h: h - PORT_ARENA.y };
  }
  // Full-bleed playfield. Everything a game draws is anchored to this rect, so
  // the artwork reaches the HUD row instead of stopping short of it.
  return { x: 0, y: 0, w: designW(), h: designH() };
}
