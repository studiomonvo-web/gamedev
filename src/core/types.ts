export { DESIGN_W as VIEW_W, DESIGN_H as VIEW_H } from './viewport';

import { DESIGN_H, DESIGN_W, hudTop } from './viewport';

/**
 * Designed size in CSS pixels for the current viewport. Never letterboxes: the
 * canvas covers the whole glass and the design area follows the aspect ratio.
 */
export function fitView(cssW: number, cssH: number): { scale: number; ox: number; oy: number; w: number; h: number } {
  const scale = Math.min(cssW / DESIGN_W, cssH / DESIGN_H);
  return {
    scale,
    ox: 0,
    oy: 0,
    w: Math.max(DESIGN_W, cssW / scale),
    h: Math.max(DESIGN_H, cssH / scale),
  };
}

export type Vec = { x: number; y: number };

export const PLAYER_COLORS = ['#e84c4c', '#3d7dff', '#36c46a', '#ffc02e'] as const;
export const PLAYER_DEEP = ['#982a2a', '#21489c', '#1b7a3f', '#a87a0c'] as const;
export const PLAYER_NAMES = ['RED', 'BLUE', 'GREEN', 'YELLOW'] as const;

export interface PlayerSlot {
  index: number;
  name: string;
  color: string;
  deep: string;
  team: number;
  /** Short badge over the score chip: YOU or CPU. Locals use their colour. */
  label?: string;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type GameControl = 'stick' | 'tap' | 'hold' | 'drag' | 'aim' | 'swipe';

/**
 * Three ways into a round, handed out per game:
 * local party seats, a machine rival, or a one-thumb score attack.
 */
export type GameMode = 'local' | 'bot' | 'solo';

/**
 * What a CPU seat wants this frame.
 *
 * `x`/`y` is the stick direction the seat steers with; `press` mirrors a thumb
 * being down this frame. The optional extras let a generic reflex driver play
 * games it has no real intel about: `point` is where such a seat taps, `drag`
 * charges a flick (0..1) while holding, and `tap` marks a clean tap for the
 * games that read one.
 */
export interface BotIntent {
  x: number;
  y: number;
  /** Action held (or tapped) this frame. */
  press?: boolean;
  /** Reflex seats: where the thumb taps this frame, in world units. */
  point?: Vec;
  /** Reflex seats: flick charge while the action is held, 0..1. */
  drag?: number;
  /** Reflex seats: true on the frames a clean tap should read. */
  tap?: boolean;
}

export interface GameDef {
  id: string;
  name: string;
  blurb: string;
  tags: string[];
  minPlayers: number;
  maxPlayers: number;
  control: GameControl;
  duration: number;
  instructions: string[];
  icon?: string;
  create: () => MiniGame;
}

export interface Rng {
  next(): number;
  range(min: number, max: number): number;
  int(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
  chance(p: number): boolean;
  shuffle<T>(items: T[]): T[];
}

export interface RoundOutcome {
  /** Player indices ordered best first. Ties already collapsed by placement. */
  ranking: number[];
  /** Optional raw score per player index, shown on the result card. */
  scores?: number[];
  /** One line of plain words under the result title, e.g. "3 laps · by 0.12". */
  detail?: string;
  /** Per-seat caption shown instead of the number, e.g. "2.6 laps". */
  labels?: (string | undefined)[];
}

/**
 * A minigame owns simulation and rendering inside the arena and asks the host
 * to end the round through `finish`.
 */
export abstract class MiniGame {
  env!: GameEnv;
  /** Per-player score used by the default time-up ranking. */
  scores: number[] = [];
  higherIsBetter = true;
  /**
   * True when a score entry is a live meter rather than a pile of points: lap
   * progress, ring pressure, metres run, clock error, territory cells. The host
   * mirrors the number on the badge and never announces a change as `+1000`, so
   * a game does not have to look like a scorer to be scored fairly.
   */
  scoreMeter = false;
  /** Called once by the host after the countdown. */
  start(env: GameEnv): void {
    this.env = env;
    this.scores = new Array<number>(env.players.length).fill(0);
    this.reset();
  }
  abstract reset(): void;
  abstract update(dt: number): void;
  abstract draw(g: CanvasRenderingContext2D): void;
  /**
   * CPU brain for versus rounds: the stick that seat should steer with. Games
   * a machine cannot honestly play simply leave this undefined, which is what
   * keeps the mode sheet from offering a hopeless rival.
   */
  bot?(player: number): BotIntent | null;
  /**
   * The arena minus the floating HUD row. Games whose action hugs the top edge
   * (paddles, pockets, goals) play here so the bar never covers live play.
   */
  protected field(): Rect {
    const a = this.env.arena;
    const top = hudTop();
    return { x: a.x, y: a.y + top, w: a.w, h: a.h - top };
  }
  /** Default: rank by scores when the clock runs out. */
  onTimeUp(): void {
    this.finish(this.rank(), [...this.scores]);
  }
  protected rank(): number[] {
    const idx = this.scores.map((s, i) => ({ s, i }));
    idx.sort((a, b) => (this.higherIsBetter ? b.s - a.s : a.s - b.s) || a.i - b.i);
    return idx.map((e) => e.i);
  }
  protected finish(ranking: number[], scores?: number[], detail?: string, labels?: (string | undefined)[]): void {
    this.env.finish({ ranking, scores, detail, labels });
  }
}

export interface GameEnv {
  arena: Rect;
  input: import('./input').Input;
  players: PlayerSlot[];
  rng: Rng;
  audio: import('./audio').Sfx;
  assets: import('./assets').Assets;
  fx: import('./fx').Fx;
  elapsed: number;
  timeLeft: number;
  /** Short line rendered under the timer, e.g. "SUDDEN DEATH". */
  setHint(text: string): void;
  finish(outcome: RoundOutcome): void;
  /** True once the round has been decided. */
  readonly over: boolean;
  drawPlayerToken(g: CanvasRenderingContext2D, index: number, x: number, y: number, r: number, angle?: number): void;
}
