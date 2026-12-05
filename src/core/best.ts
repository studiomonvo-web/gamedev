/**
 * Personal bests for solo challenges. Kept tiny and guarded: a private-mode
 * browser or a headless test simply has no record to compare against.
 */
const STORAGE_KEY = 'nookplay.best.v1';

type Table = Record<string, number>;

function read(): Table {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Table = {};
    for (const [k, v] of Object.entries(parsed as Table)) {
      if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function write(table: Table): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(table));
  } catch {
    /* storage full or blocked: the round still plays */
  }
}

/** Best recorded score, or null when this challenge has never been finished. */
export function bestScore(id: string): number | null {
  const v = read()[id];
  return v === undefined ? null : v;
}

/**
 * Files a finished solo run and reports whether it beat the old mark.
 * `higherIsBetter` follows the minigame's own ranking direction.
 */
export function recordBest(id: string, score: number, higherIsBetter = true): { best: number; record: boolean } {
  if (!Number.isFinite(score)) return { best: 0, record: false };
  const table = read();
  const prev = table[id];
  const beaten = prev === undefined || (higherIsBetter ? score > prev : score < prev);
  if (!beaten) return { best: prev, record: false };
  table[id] = score;
  write(table);
  return { best: score, record: prev !== undefined };
}
