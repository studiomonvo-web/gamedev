import type { Rng, RoundOutcome } from './types';
import { placements } from './kit';

export interface CupState {
  rounds: string[];
  current: number;
  scores: number[];
  history: { gameId: string; scores: number[]; points: number[] }[];
  finished: boolean;
}

export const CUP_LENGTHS = [3, 5, 7] as const;

export function createCup(gameIds: string[], players: number, rounds: number, rng: Rng): CupState {
  const pool = rng.shuffle([...gameIds]);
  const chosen = pool.slice(0, Math.min(rounds, pool.length));
  return {
    rounds: chosen,
    current: 0,
    scores: new Array<number>(players).fill(0),
    history: [],
    finished: false,
  };
}

/**
 * Cup points are "players beaten": first place takes n-1, last place 0, and
 * tied players receive identical points. Taken from the round's own ranking,
 * because raw scores are not comparable across minigames - golf is won with
 * the smallest number, a sumo ring with the largest, and a lap meter with
 * thousands. The order the game decided on is the only honest input.
 */
function pointsFromRanking(ranking: number[], scores: number[] | undefined, seats: number): number[] {
  const n = ranking.length;
  const out = new Array<number>(Math.max(seats, n)).fill(0);
  let k = 0;
  while (k < n) {
    const head = ranking[k]!;
    let j = k;
    // A dead heat in the underlying round shares the group's best placement.
    if (scores) {
      while (j + 1 < n && scores[ranking[j + 1]!] === scores[head]) j++;
    }
    const share = n - 1 - k;
    for (let m = k; m <= j; m++) out[ranking[m]!] = share;
    k = j + 1;
  }
  return out;
}

/** Applies one finished round to the cup and returns the points awarded. */
export function applyCupRound(cup: CupState, gameId: string, outcome: RoundOutcome): number[] {
  const pts = pointsFromRanking(outcome.ranking, outcome.scores, cup.scores.length);
  const raw = outcome.scores ?? outcome.ranking.map((_, i) => outcome.ranking.length - i);
  for (let i = 0; i < cup.scores.length; i++) {
    cup.scores[i] = (cup.scores[i] ?? 0) + (pts[i] ?? 0);
  }
  cup.history.push({ gameId, scores: [...raw], points: pts });
  cup.current += 1;
  if (cup.current >= cup.rounds.length) cup.finished = true;
  return pts;
}

export function standings(cup: CupState): number[] {
  const order = cup.scores.map((s, i) => ({ s, i }));
  order.sort((a, b) => b.s - a.s || a.i - b.i);
  return order.map((o) => o.i);
}

/** Dense placement per player for the final table (ties get equal place). */
export function cupPlacements(cup: CupState): number[] {
  return placements(cup.scores);
}

export function cupWinners(cup: CupState): number[] {
  const best = Math.max(...cup.scores);
  return cup.scores.map((s, i) => (s === best ? i : -1)).filter((i) => i >= 0);
}
