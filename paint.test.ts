import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Sfx } from './src/core/audio';
import type { Fx } from './src/core/fx';
import { Input } from './src/core/input';
import { MatchScene } from './src/core/match';
import { designArena, setView } from './src/core/viewport';
import { CATALOG, findGame } from './src/games';
import type { PlayerSlot } from './src/core/types';

const manifest = new Map(
  [...readFileSync(new URL('./src/core/assets.ts', import.meta.url), 'utf8').matchAll(
    /'([a-zA-Z0-9_.]+)':\s*'(\/assets\/[^']+)'/g,
  )].map((m) => [m[1]!, m[2]!] as const),
);

/** Logs every bitmap destination so a test can prove the turf really covers the arena. */
function recorder(): { ctx: CanvasRenderingContext2D; images: number[][] } {
  const images: number[][] = [];
  const state: Record<string, unknown> = {};
  const methods: Record<string, (...args: never[]) => unknown> = {
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    createPattern: () => null,
    measureText: () => ({ width: 42, actualBoundingBoxAscent: 10 }),
    getLineDash: () => [],
    drawImage: (...args: unknown[]) => {
      images.push(args.slice(-4).map(Number));
    },
  };
  const ctx = new Proxy({} as CanvasRenderingContext2D, {
    get(_target, prop) {
      const key = String(prop);
      if (key === 'canvas') return { width: 1280, height: 720 };
      if (key in state) return state[key];
      if (key in methods) return methods[key];
      return () => {};
    },
    set(_target, prop, value) {
      state[String(prop)] = value;
      return true;
    },
  });
  return { ctx, images };
}

function fieldAssets(): unknown {
  return {
    draw: () => false,
    get: () => undefined,
    has: (key: string) => manifest.has(key),
    // A Kenney ground sheet resolves exactly like the browser after loadAll():
    // the sheet is a 1x1 grid, so frame() hands back the whole bitmap and the
    // arena turf blits into the arena rect.
    frame: (sprite: { sheet: string; cols?: number; rows?: number }) =>
      sprite.sheet.startsWith('ground.')
        ? { img: { width: 832, height: 1024 }, sx: 0, sy: 0, sw: 832 / (sprite.cols ?? 1), sh: 1024 / (sprite.rows ?? 1) }
        : null,
    drawSprite: () => true,
    drawNine: () => true,
  };
}

function players(n: number): PlayerSlot[] {
  return Array.from({ length: n }, (_, i) => ({
    index: i,
    name: `P${i + 1}`,
    color: '#e84c4c',
    deep: '#000',
    team: i,
  }));
}

function runScene(id: string, ctx: CanvasRenderingContext2D, frames: number): void {
  const def = findGame(id)!;
  const scene = new MatchScene(
    { def, players: players(4), seed: 3, onDone: () => {}, onQuit: () => {} },
    new Input(),
    new Proxy({}, { get: () => () => {} }) as unknown as Sfx,
    fieldAssets() as never,
    new Proxy({}, { get: () => () => {} }) as unknown as Fx,
  );
  scene.enter();
  for (let f = 0; f < frames; f++) {
    scene.update(1 / 60);
    scene.draw(ctx);
  }
}

// The arena is derived from the live viewport, so ask the engine instead of
// hardcoding the inset maths here.
let ARENA = { x: 0, y: 0, w: 0, h: 0 };

beforeAll(() => {
  setView(1280, 720);
  ARENA = designArena();
});

describe('arena painting', () => {
  it('Snake Snack paints its Kenney turf across the arena', () => {
    const { ctx, images } = recorder();
    // ~144 unattended intro frames + 183 countdown frames, then play.
    runScene('snake', ctx, 400);
    const turf = images.filter(([x, y, w, h]) => x === ARENA.x && y === ARENA.y && w === ARENA.w && h === ARENA.h);
    expect(turf.length).toBeGreaterThan(0);
  }, 60_000);

  it('every arena game paints Kenney turf, not just a flat fill', () => {
    const blank: string[] = [];
    let checked = 0;
    for (const def of CATALOG) {
      const { ctx, images } = recorder();
      try {
        runScene(def.id, ctx, 360);
      } catch (err) {
        blank.push(`${def.id}: threw ${err instanceof Error ? err.message : String(err)}`);
        continue;
      }
      const turf = images.filter(([x, y, w, h]) => x === ARENA.x && y === ARENA.y && w === ARENA.w && h === ARENA.h);
      if (turf.length === 0) continue;
      checked++;
      if (turf.length < 20) blank.push(`${def.id}: turf painted only ${turf.length}x`);
    }
    expect(blank).toEqual([]);
    // All six arcade turf games plus the court/racing/arena/puzzle arenas.
    expect(checked).toBeGreaterThanOrEqual(26);
  }, 180_000);
});
