import { beforeAll, describe, expect, it } from 'vitest';
import type { Assets } from './src/core/assets';
import type { Sfx } from './src/core/audio';
import { Fx } from './src/core/fx';
import { Input } from './src/core/input';
import { MatchScene } from './src/core/match';
import { setView } from './src/core/viewport';
import { BOT_GAMES, CATALOG, SOLO_GAMES, findGame, gameModes, supportsMode } from './src/games';
import type { GameDef, GameMode, PlayerSlot, RoundOutcome } from './src/core/types';

beforeAll(() => {
  setView(1280, 720);
});

const COLORS = ['#e84c4c', '#3d7dff', '#36c46a', '#ffc02e'];

/** Recorded canvas text, so a test can prove which card actually drew. */
function makeCtx(log: string[]): CanvasRenderingContext2D {
  return new Proxy({} as CanvasRenderingContext2D, {
    get(_t, prop) {
      if (prop === 'canvas') return { width: 1280, height: 720 };
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
        return () => ({ addColorStop() {} });
      }
      if (prop === 'measureText') return () => ({ width: 42 });
      if (prop === 'fillText' || prop === 'strokeText') {
        return (text: string) => log.push(text);
      }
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

/** Bitmaps are irrelevant here: only the wiring and the round flow are under test. */
function stubAssets(): Assets {
  return {
    draw: () => true,
    get: () => undefined,
    has: () => false,
    frame: () => null,
    drawSprite: () => true,
    drawNine: () => false,
    failures: [],
  } as unknown as Assets;
}

function seats(n: number, mode: GameMode): PlayerSlot[] {
  return Array.from({ length: n }, (_, i) => ({
    index: i,
    name: mode === 'local' ? `P${i + 1}` : i === 0 ? 'You' : `CPU ${i + 1}`,
    label: mode === 'local' ? undefined : i === 0 ? 'YOU' : 'CPU',
    color: COLORS[i] ?? '#fff',
    deep: '#000',
    team: i,
  }));
}

interface Harness {
  scene: MatchScene;
  input: Input;
  done: RoundOutcome[];
}

/** A real MatchScene with a short clock, so a full round fits in a test. */
function harness(def: GameDef, n: number, mode: GameMode, seconds = 4): Harness {
  const input = new Input();
  const done: RoundOutcome[] = [];
  const scene = new MatchScene(
    {
      def: { ...def, duration: seconds },
      players: seats(n, mode),
      seed: 9,
      mode,
      onDone: (o) => done.push(o),
      onQuit: () => {},
    },
    input,
    new Proxy({}, { get: () => () => {} }) as unknown as Sfx,
    stubAssets(),
    new Fx(),
  );
  scene.enter();
  return { scene, input, done };
}

describe('play modes', () => {
  it('offers a mode only where the game can carry it', () => {
    for (const id of [...BOT_GAMES, ...SOLO_GAMES]) expect(findGame(id), id).toBeDefined();
    const sumo = findGame('sumo')!;
    expect(gameModes(sumo)).toEqual(['local', 'bot']);
    expect(gameModes(findGame('minigolf')!)).toEqual(['local', 'bot', 'solo']);
    expect(supportsMode(findGame('minigolf')!, 'solo')).toBe(true);
    // Every duel has a rival now: catalog games without an honest bot() are
    // covered by the host's reflex seat, so no round offers a statue.
    expect(gameModes(findGame('croc')!)).toEqual(['local', 'bot']);
    // Spike Floor is both a solo survival run and a bot arena.
    expect(gameModes(findGame('spike')!)).toEqual(['local', 'bot', 'solo']);
    // The honest brains are still backed by a real bot(), not the reflex.
    for (const id of BOT_GAMES) {
      expect(typeof findGame(id)!.create().bot, `${id} has no bot()`).toBe('function');
    }
  });

  it('keeps one touch zone per seat in local rounds', () => {
    const h = harness(findGame('sumo')!, 3, 'local');
    expect(h.input.players).toBe(3);
  });

  it('runs versus CPU rounds where the machine actually steers', () => {
    const failures: string[] = [];
    for (const def of CATALOG) {
      const id = def.id;
      const log: string[] = [];
      const g = makeCtx(log);
      const h = harness(def, 3, 'bot', 6);
      if (h.input.players !== 1) failures.push(`${id}: human touch does not own the glass`);
      const steered = new Set<number>();
      try {
        for (let f = 0; f < 900; f++) {
          h.scene.update(1 / 60);
          h.scene.draw(g);
          for (const seat of [1, 2]) {
            const s = h.input.stick(seat);
            if (Math.abs(s.x) + Math.abs(s.y) > 0.05) steered.add(seat);
          }
        }
      } catch (err) {
        failures.push(`${id}: ${err instanceof Error ? err.message : String(err)}`);
        continue;
      }
      if (!steered.has(1) || !steered.has(2)) failures.push(`${id}: a CPU seat never steered`);
      if (!log.includes('VS CPU')) failures.push(`${id}: no VS CPU badge`);
      const banner = log.some((t) => t.includes('WINS!') || t === 'DEAD HEAT');
      if (!banner) failures.push(`${id}: never reached the result banner`);
    }
    expect(failures).toEqual([]);
  }, 600_000);

  it('runs every solo challenge on a single seat and grades it', () => {
    const failures: string[] = [];
    for (const id of SOLO_GAMES) {
      const def = findGame(id);
      if (!def) continue;
      const log: string[] = [];
      const g = makeCtx(log);
      const h = harness(def, 1, 'solo');
      try {
        for (let f = 0; f < 760; f++) {
          h.scene.update(1 / 60);
          h.scene.draw(g);
        }
      } catch (err) {
        failures.push(`${id}: ${err instanceof Error ? err.message : String(err)}`);
        continue;
      }
      if (h.input.players !== 1) failures.push(`${id}: touch zones not merged`);
      const banner = log.some((t) => t === 'RUN COMPLETE' || t === 'NEW BEST!');
      if (!banner) failures.push(`${id}: no solo result banner`);
    }
    expect(failures).toEqual([]);
  }, 180_000);
});
