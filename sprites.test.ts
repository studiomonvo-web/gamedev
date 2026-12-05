import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { Assets } from './src/core/assets';
import type { Sfx } from './src/core/audio';
import type { Fx } from './src/core/fx';
import { Input } from './src/core/input';
import { MatchScene } from './src/core/match';
import { makeRng } from './src/core/rng';
import { setView } from './src/core/viewport';
import { CATALOG, findGame } from './src/games';
import { drawRollingBall, rollingBallKey } from './src/games/shared';
import type { GameEnv, PlayerSlot } from './src/core/types';

beforeAll(() => {
  setView(1280, 720);
});

const manifest = new Map(
  [...readFileSync(new URL('./src/core/assets.ts', import.meta.url), 'utf8').matchAll(
    /'([a-zA-Z0-9_.]+)':\s*'(\/assets\/[^']+)'/g,
  )].map((m) => [m[1]!, m[2]!] as const),
);

const sizeCache = new Map<string, { w: number; h: number }>();
function pngSize(src: string): { w: number; h: number } {
  const hit = sizeCache.get(src);
  if (hit) return hit;
  const buf = readFileSync(new URL(`./public${src}`, import.meta.url));
  const size = { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  sizeCache.set(src, size);
  return size;
}

/** A real Assets instance whose bitmaps are metadata stand-ins, but with true key lookup and sizes. */
class RealKeyAssets extends Assets {
  #shim = new Map<string, { width: number; height: number }>();
  override get(key: string): HTMLImageElement | undefined {
    const src = manifest.get(key);
    if (!src) return undefined;
    let img = this.#shim.get(src);
    if (!img) {
      const { w, h } = pngSize(src);
      img = { width: w, height: h };
      this.#shim.set(src, img);
    }
    return img as unknown as HTMLImageElement;
  }
  override has(key: string): boolean {
    return manifest.has(key);
  }
}

function makeCtx(): { ctx: CanvasRenderingContext2D; ops: { name: string; args: unknown[] }[]; depth: () => number } {
  const ops: { name: string; args: unknown[] }[] = [];
  let stack = 0;
  const ctx = new Proxy({} as CanvasRenderingContext2D, {
    get(_t, prop) {
      if (prop === 'canvas') return { width: 1280, height: 720 };
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
        return () => ({ addColorStop() {} });
      }
      if (prop === 'measureText') return () => ({ width: 42 });
      if (prop === 'save') return () => (stack += 1);
      if (prop === 'restore') return () => (stack -= 1);
      if (prop === 'getLineDash') return () => [];
      if (prop === 'globalAlpha' || prop === 'lineWidth') return 1;
      if (prop === 'textAlign' || prop === 'textBaseline') return 'center';
      return (...args: unknown[]) => {
        ops.push({ name: String(prop), args });
      };
    },
    set() {
      return true;
    },
  });
  return { ctx, ops, depth: () => stack };
}

function makeEnv(n: number): GameEnv {
  const rng = makeRng(4321);
  const players: PlayerSlot[] = Array.from({ length: n }, (_, i) => ({
    index: i,
    name: `P${i + 1}`,
    color: ['#e84c4c', '#3d7dff', '#36c46a', '#ffc02e'][i] ?? '#fff',
    deep: '#000',
    team: i,
  }));
  let frame = 0;
  return {
    arena: { x: 58, y: 86, w: 1164, h: 574 },
    players,
    input: {
      stick: (p: number) => ({ x: Math.sin(frame * 0.09 + p), y: Math.cos(frame * 0.06 + p) }),
      drag: () => ({ x: 20, y: -14 }),
      aim: () => ({ x: 0, y: -1 }),
      down: () => false,
      pressed: () => false,
      released: () => false,
      primary: (p: number) => ({ x: 300 + p * 150, y: 260 }),
      tapPoint: (p: number) => ({ x: 300 + p * 150, y: 260 }),
      lastPress: () => ({ x: 500, y: 300 }),
      anyPressed: () => false,
      zones: () => [],
      allPointers: () => [],
      pressedIn: () => false,
      holdTime: () => 0,
      isTap: () => true,
      pointerAt: () => undefined,
      escapePressed: () => false,
      beginFrame: () => {
        frame++;
      },
      endFrame: () => {},
    } as unknown as GameEnv['input'],
    rng,
    audio: new Proxy({}, { get: () => () => {} }) as unknown as GameEnv['audio'],
    assets: new RealKeyAssets(),
    fx: new Proxy({}, { get: () => () => {} }) as unknown as GameEnv['fx'],
    elapsed: 0,
    timeLeft: 50,
    setHint: () => {},
    finish: () => {},
    over: false,
    drawPlayerToken: () => {},
    hintText: '',
    assetsReady: true,
  } as GameEnv;
}

describe('kenney sprite wiring', () => {
  it('every catalog icon key exists in the manifest', () => {
    const missing = [...new Set(manifest.keys())].filter(() => false);
    expect(missing).toEqual([]);
  });

  it('uses Kenney ball skins and adds a short trail when a ball is moving quickly', () => {
    expect([0, 1, 2, 3].map((seat) => rollingBallKey(seat))).toEqual([
      'rolling.red', 'rolling.blue', 'rolling.red_alt', 'rolling.blue_alt',
    ]);
    const env = makeEnv(4);
    const rendered: string[] = [];
    const assets = env.assets as unknown as {
      draw: (g: CanvasRenderingContext2D, key: string, ...args: unknown[]) => boolean;
    };
    assets.draw = (_g, key) => {
      rendered.push(key);
      return true;
    };
    drawRollingBall(env, makeCtx().ctx, { x: 640, y: 360, vx: 480, vy: 220 }, 32, 3);
    expect(rendered.filter((key) => key === 'rolling.blue_alt')).toHaveLength(2);
  });

  it('every game survives the full MatchScene lifecycle with real asset keys', () => {
    const failures: string[] = [];
    for (const def of CATALOG) {
      for (const n of [2, 4]) {
        const players: PlayerSlot[] = Array.from({ length: n }, (_, i) => ({
          index: i,
          name: `P${i + 1}`,
          color: '#e84c4c',
          deep: '#000',
          team: i,
        }));
        const assets = new RealKeyAssets();
        const { ctx } = makeCtx();
        const scene = new MatchScene(
          { def, players, seed: 11, onDone: () => {}, onQuit: () => {} },
          new Input(),
          new Proxy({}, { get: () => () => {} }) as unknown as Sfx,
          assets,
          new Proxy({}, { get: () => () => {} }) as unknown as Fx,
        );
        try {
          scene.enter();
          // intro -> countdown (draws before the game starts) -> play.
          for (let f = 0; f < 150; f++) {
            scene.update(1 / 60);
            scene.draw(ctx);
          }
        } catch (err) {
          failures.push(`${def.id} (${n}p): ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    }
    expect(failures).toEqual([]);
  }, 120_000);
});
