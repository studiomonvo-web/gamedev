/**
 * Round-logic guards. Everything here is driven through the real match harness
 * with synthesised pointer events, because the bugs it covers only ever showed
 * up at runtime: a badge reading a live meter as a scoring event, and a cup
 * table that rewarded the loser of a lower-is-better round.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Assets } from './src/core/assets';
import type { Sfx } from './src/core/audio';
import { Fx } from './src/core/fx';
import { Input } from './src/core/input';
import { MatchScene } from './src/core/match';
import { setView } from './src/core/viewport';
import { applyCupRound, createCup } from './src/core/tournament';
import { CATALOG } from './src/games';
import { MiniGame } from './src/core/types';
import type { GameDef, GameMode, PlayerSlot, RoundOutcome } from './src/core/types';

beforeAll(() => setView(1280, 720));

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

function seats(n: number): PlayerSlot[] {
  return Array.from({ length: n }, (_, i) => ({
    index: i,
    name: `P${i + 1}`,
    color: ['#e84c4c', '#3d7dff', '#36c46a', '#ffc02e'][i] ?? '#fff',
    deep: '#000',
    team: i,
  }));
}

/** Plays a round headlessly and records every floating score callout. */
function run(def: GameDef, n: number, mode: GameMode, frames: number, tap = false) {
  const input = new Input();
  const done: RoundOutcome[] = [];
  const scene = new MatchScene(
    { def: { ...def, duration: 8 }, players: seats(n), seed: 5, mode, onDone: (o) => done.push(o), onQuit: () => {} },
    input,
    new Proxy({}, { get: () => () => {} }) as unknown as Sfx,
    stubAssets(),
    new Fx(),
  );
  scene.enter();
  const canvas = {
    width: 1280,
    height: 720,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
  } as unknown as HTMLCanvasElement;
  Object.defineProperty(input, 'canvas', { value: canvas, configurable: true });
  const feed = input as unknown as { onDown(e: PointerEvent): void; onUp(e: PointerEvent): void };
  const seen: { text: string; player: number; frame: number; playStart: number }[] = [];
  let playStart = -1;
  for (let f = 0; f < frames; f++) {
    if (tap) {
      if (f % 12 === 0) {
        feed.onDown({ pointerId: 1, pointerType: 'mouse', clientX: 900, clientY: 500, preventDefault() {} } as unknown as PointerEvent);
      } else if (f % 12 === 2) {
        feed.onUp({ pointerId: 1, pointerType: 'mouse', preventDefault() {} } as unknown as PointerEvent);
      }
    }
    scene.update(1 / 60);
    const s = scene as unknown as { scorePops: { text: string; player: number }[]; phase: string };
    if (s.phase === 'play' && playStart < 0) playStart = f;
    for (const p of s.scorePops) {
      const key = `${p.text}@${p.player}`;
      if (!seen.some((e) => `${e.text}@${e.player}` === key)) seen.push({ text: p.text, player: p.player, frame: f, playStart });
    }
  }
  return { scene, done, seen };
}

/** A round whose score is a meter that breathes every frame, undeclared. */
class MeterGame extends MiniGame {
  reset(): void {}
  update(dt: number): void {
    void dt;
    this.scores = this.env.players.map((_p, i) => 500 + Math.round(this.env.elapsed * 90) + i * 7);
  }
  draw(): void {}
}

/** A round that hands out one honest point, then holds it. */
class EventGame extends MiniGame {
  reset(): void {}
  update(): void {
    if (this.env.elapsed > 1 && (this.scores[0] ?? 0) === 0) this.scores[0] = 1;
  }
  draw(): void {}
}

function synthetic(id: string, create: () => MiniGame): GameDef {
  return {
    id,
    name: id,
    blurb: '',
    tags: ['PARTY'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 8,
    instructions: [],
    create,
  };
}

describe('round logic', () => {
  it('never announces a score nobody earned while the glass is untouched', () => {
    const ghosts: string[] = [];
    for (const def of CATALOG) {
      const n = Math.min(Math.max(2, def.minPlayers), def.maxPlayers);
      const { seen } = run(def, n, 'local', 800, false);
      for (const e of seen) {
        const value = Number(e.text.match(/-?\d+/)?.[0] ?? '0') || 0;
        const openFrame = e.playStart >= 0 ? e.frame - e.playStart : 999;
        // Nobody touched the glass: a callout in the opening beat, or one that
        // claims a swing no minigame awards in a single point, is the harness
        // reading a meter (ring pressure, laps, credits) as a scoring event.
        if (openFrame < 15 || Math.abs(value) > 3) {
          ghosts.push(`${def.id}: ${e.text}@P${e.player} open=${openFrame}f`);
        }
      }
    }
    expect(ghosts).toEqual([]);
  }, 600_000);

  it('mirrors a declared meter quietly, even with thumbs flying', () => {
    const noisy: string[] = [];
    for (const def of CATALOG) {
      if (!def.create().scoreMeter) continue;
      const n = Math.min(Math.max(2, def.minPlayers), def.maxPlayers);
      const { seen } = run(def, n, 'local', 800, true);
      if (seen.length) noisy.push(`${def.id}: ${seen.map((s) => s.text).join(', ')}`);
    }
    expect(noisy).toEqual([]);
  }, 600_000);

  it('treats a per-frame meter as progress, not as a stream of points', () => {
    const { seen } = run(synthetic('meter', () => new MeterGame()), 2, 'local', 420, false);
    expect(seen.map((s) => s.text)).toEqual([]);
  });

  it('still announces a real point the moment it settles', () => {
    const { seen } = run(synthetic('event', () => new EventGame()), 2, 'local', 420, false);
    expect(seen.map((s) => `${s.text}@${s.player}`)).toContain('+1@0');
  });

  it('awards cup points to the winner of a lower-is-better round', () => {
    const cup = createCup(['minigolf'], 3, 1, { shuffle: <T>(a: T[]) => a } as never);
    const pts = applyCupRound(cup, 'minigolf', { ranking: [2, 0, 1], scores: [14, 18, 9] });
    expect(pts).toEqual([1, 0, 2]);
    expect(cup.scores).toEqual([1, 0, 2]);
  });

  it('shares cup points on a dead heat', () => {
    const cup = createCup(['sumo'], 3, 1, { shuffle: <T>(a: T[]) => a } as never);
    // players 1 and 2 tie on 3 rings, player 0 is last with none
    const pts = applyCupRound(cup, 'sumo', { ranking: [1, 2, 0], scores: [0, 3, 3] });
    expect(pts).toEqual([0, 2, 2]);
  });

  it('every round still reaches a fair result under a busy thumb', () => {
    const bad: string[] = [];
    for (const def of CATALOG) {
      const n = Math.min(Math.max(2, def.minPlayers), def.maxPlayers);
      const { done, scene } = run(def, n, 'local', 900, true);
      const s = (scene as unknown as { game: { scores: number[] } }).game.scores;
      if (s.some((v) => !Number.isFinite(v))) bad.push(`${def.id}: non-finite ${JSON.stringify(s)}`);
      const o = done[0];
      if (!o) bad.push(`${def.id}: no outcome`);
      else if (o.ranking.length !== n || new Set(o.ranking).size !== n) bad.push(`${def.id}: ranking ${JSON.stringify(o.ranking)}`);
    }
    expect(bad).toEqual([]);
  }, 600_000);

  it('closes the Sumo dohyo during a round and keeps its live meter finite', () => {
    const def = CATALOG.find((game) => game.id === 'sumo')!;
    const { scene } = run(def, 2, 'local', 1000, false);
    const sumo = (scene as unknown as { game: { ringScale: number; scores: number[] } }).game;
    expect(sumo.ringScale).toBeLessThan(0.8);
    expect(sumo.scores).toHaveLength(2);
    expect(sumo.scores.every(Number.isFinite)).toBe(true);
  });
});
