import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { App } from './src/core/app';
import { makeRng } from './src/core/rng';
import { createCup } from './src/core/tournament';
import { setView } from './src/core/viewport';
import { CATALOG } from './src/games';
import type { GameEnv, PlayerSlot, RoundOutcome } from './src/core/types';
import { CupScene } from './src/ui/cup';
import { MenuScene } from './src/ui/menu';

// The layout engine reads the live viewport; headless runs use a 16:9 desktop.
beforeAll(() => {
  setView(1280, 720);
});

function makeCtx(): CanvasRenderingContext2D {
  return new Proxy({} as CanvasRenderingContext2D, {
    get(_t, prop) {
      if (prop === 'canvas') return { width: 1280, height: 720 };
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
        return () => ({ addColorStop() {} });
      }
      if (prop === 'measureText') return () => ({ width: 42 });
      if (prop === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
      if (prop === 'globalAlpha' || prop === 'lineWidth') return 1;
      if (prop === 'textAlign' || prop === 'textBaseline') return 'center';
      return () => {};
    },
    set() {
      return true;
    },
  });
}

function makeEnv(
  n: number,
  seed: number,
): { env: GameEnv; outcome: () => RoundOutcome | undefined; finishCalls: () => number } {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  let frame = 0;
  const players: PlayerSlot[] = Array.from({ length: n }, (_, i) => ({
    index: i,
    name: `P${i + 1}`,
    color: ['#e84c4c', '#3d7dff', '#36c46a', '#ffc02e'][i] ?? '#fff',
    deep: '#000',
    team: i,
  }));
  const arena = { x: 34, y: 92, w: 1212, h: 594 };
  let over = false;
  let outcome: RoundOutcome | undefined;
  let finishCount = 0;
  const input = {
    stick: (p: number) => ({ x: Math.sin(frame * 0.11 + p), y: Math.cos(frame * 0.07 + p) }),
    drag: () => ({ x: 24, y: -18 }),
    aim: () => ({ x: 0, y: -1 }),
    down: (p: number) => frame % 4 !== p,
    pressed: (p: number) => frame % 19 === p,
    isBot: () => false,
    released: (p: number) => frame % 29 === p,
    primary: (p: number) => (frame % 11 === p ? { x: 300 + p * 150, y: 260 } : undefined),
    tapPoint: (p: number) => ({ x: 300 + p * 150, y: 260 }),
    lastPress: () => (frame % 13 === 0 ? { x: 500, y: 300 } : undefined),
    anyPressed: () => frame % 13 === 0,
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
  };
  const env = {
    arena,
    players,
    input: input as unknown as GameEnv['input'],
    rng: {
      next,
      range: (min, max) => min + next() * (max - min),
      int: (min, max) => Math.floor(min + next() * (max - min + 1)),
      pick: <T>(items: readonly T[]) => items[Math.floor(next() * items.length)] as T,
      chance: (p) => next() < p,
      shuffle: <T>(items: T[]) => {
        const out = [...items];
        for (let i = out.length - 1; i > 0; i--) {
          const j = Math.floor(next() * (i + 1));
          [out[i], out[j]] = [out[j]!, out[i]!];
        }
        return out;
      },
    },
    audio: new Proxy(
      { enabled: true },
      { get: (t, p) => (p in t ? t[p as keyof typeof t] : () => {}) },
    ) as unknown as GameEnv['audio'],
    assets: {
      draw: () => true,
      get: () => undefined,
      frame: () => null,
      drawSprite: () => true,
      drawNine: () => false,
    } as unknown as GameEnv['assets'],
    fx: new Proxy(
      {},
      { get: () => () => {} },
    ) as unknown as GameEnv['fx'],
    elapsed: 0,
    timeLeft: 45,
    setHint: () => {},
    finish: (result: RoundOutcome) => {
      over = true;
      outcome = result;
      finishCount++;
    },
    get over() {
      return over;
    },
    drawPlayerToken: () => {},
    hintText: '',
  } as unknown as GameEnv;
  return { env, outcome: () => outcome, finishCalls: () => finishCount };
}

describe('catalog smoke', () => {
  it('has 53 unique games', () => {
    expect(CATALOG).toHaveLength(53);
    expect(new Set(CATALOG.map((g) => g.id)).size).toBe(53);
  });

  // ~150 rounds x 240 frames: slower machines need headroom over the default.
  it('starts, updates and draws every game for 2-4 players', () => {
    for (const def of CATALOG) {
      for (const n of [2, 3, 4]) {
        if (n < def.minPlayers || n > def.maxPlayers) continue;
        const game = def.create();
        const { env, outcome, finishCalls } = makeEnv(n, 1234 + n);
        game.start(env);
        const g = makeCtx();
        for (let i = 0; i < 240; i++) {
          env.elapsed += 0.016;
          env.timeLeft = Math.max(0.1, 45 - env.elapsed);
          env.input.beginFrame(0.016);
          if (!env.over) game.update(0.016);
          game.draw(g);
          env.input.endFrame();
        }
        if (!env.over) game.onTimeUp();
        game.draw(g);
        expect(game.scores.length, `${def.id}/${n} scores`).toBe(n);
        const result = outcome();
        expect(result, `${def.id}/${n} finish`).toBeDefined();
        expect(result?.ranking, `${def.id}/${n} ranking length`).toHaveLength(n);
        expect([...(result?.ranking ?? [])].sort((a, b) => a - b), `${def.id}/${n} ranking set`).toEqual(
          [...Array(n).keys()],
        );
        if (result?.scores) {
          expect(result.scores, `${def.id}/${n} result scores`).toHaveLength(n);
        }
        expect(finishCalls(), `${def.id}/${n} finish calls`).toBe(1);
      }
    }
  }, 30_000);
});

describe('menus', () => {
  it('draws every menu screen and the cup table without throwing', () => {
    const assets = {
      draw: () => false,
      get: () => undefined,
      frame: () => null,
      drawSprite: () => false,
      drawNine: () => false,
      failures: [],
    };
    for (const n of [2, 3, 4]) {
      const probe = makeEnv(n, 99);
      const app = {
        assets,
        playerCount: n,
        players: () => Array.from({ length: n }, (_, i) => ({ index: i, name: `P${i + 1}` })),
        settings: { sound: true, music: true },
        input: { ...probe.env.input, hover: { x: -100, y: -100 }, topInset: 0 },
        audio: new Proxy({}, { get: () => () => {} }),
      };
      const hooks = {
        startGame: () => {},
        startCup: () => {},
        setPlayerCount: () => {},
        toggleSound: () => {},
        toggleMusic: () => {},
      };
      const menu = new MenuScene(app as unknown as App, hooks);
      const g = makeCtx();
      for (const screen of ['home', 'roster', 'games', 'cup', 'settings', 'howto']) {
        menu.screen = screen as typeof menu.screen;
        menu.update(0.016);
        menu.draw(g);
      }
      // Portrait phone layout of the same screens must also paint cleanly.
      setView(390, 844, { top: 47, right: 0, bottom: 34, left: 0 });
      for (const screen of ['home', 'roster', 'games', 'cup', 'settings', 'howto']) {
        menu.screen = screen as typeof menu.screen;
        menu.update(0.016);
        menu.draw(g);
      }
      setView(1280, 720);

      const cup = createCup(CATALOG.map((d) => d.id), n, 5, makeRng(7));
      const cupHooks = { next: () => {}, restart: () => {}, menu: () => {} };
      for (const final of [false, true]) {
        const scene = new CupScene(app as unknown as App, cup, CATALOG[0] ?? null, final, cupHooks);
        scene.enter();
        scene.update(0.016);
        scene.draw(g);
      }
    }
  });
});

describe('asset manifest', () => {
  const source = readFileSync(new URL('./src/core/assets.ts', import.meta.url), 'utf8');
  const entries = [
    ...source.matchAll(/'([a-zA-Z0-9_.]+)':\s*'(\/assets\/[^']+)'/g),
  ].map((m) => [m[1]!, m[2]!] as const);

  it('maps every manifest key to an existing file', () => {
    expect(entries.length).toBeGreaterThan(0);
    for (const [key, src] of entries) {
      expect(existsSync(new URL(`./public${src}`, import.meta.url)), `${key} -> ${src}`).toBe(true);
    }
  });

  it('has a manifest entry for every catalog icon', () => {
    const keys = new Set(entries.map(([key]) => key));
    for (const def of CATALOG) {
      if (def.icon) expect(keys.has(def.icon), `${def.id}: ${def.icon}`).toBe(true);
    }
  });
});
