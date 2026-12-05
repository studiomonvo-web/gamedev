import type { GameDef, GameMode } from '../core/types';
import { arenaGames } from './arena';
import { arcadeGames } from './arcade';
import { courtGames } from './court';
import { puzzleGames } from './puzzle';
import { racingGames } from './racing';

/**
 * Reference order taken from the shipping 5.8.7 build's player-select
 * dispatch table (rmMultiMenu levels 1..50).
 */
const REFERENCE_ORDER = [
  'snake',
  'handgrab',
  'sumo',
  'f1',
  'grav',
  'shuffle',
  'tank',
  'football',
  'drift',
  'skating',
  'alien',
  'fly',
  'pigeon',
  'knife',
  'ballshoot',
  'paint',
  'paintpower',
  'tankdm',
  'slot',
  'pinball',
  'minigolf',
  'matchpair',
  'timer',
  'frogjump',
  'unicorn',
  'pool',
  'curling',
  'beecount',
  'cartrack',
  'orbit',
  'hamster',
  'sushi',
  'croc',
  'spacefighter',
  'lightsout',
  'shape',
  'hockey',
  'runner',
  'runner3',
  'loop',
  'memory',
  'spike',
  'coincar',
  'chase',
  'zombie',
  'icebounce',
  'planebattle',
  'pianomemory',
  'pocketballs',
  'diamondpong',
  'aliranlistrik',
  'timbangan',
  'urutangka',
];

export const CATALOG: GameDef[] = [
  ...courtGames,
  ...arcadeGames,
  ...racingGames,
  ...arenaGames,
  ...puzzleGames,
].sort(
  (a, b) => REFERENCE_ORDER.indexOf(a.id) - REFERENCE_ORDER.indexOf(b.id),
);

export function findGame(id: string): GameDef | undefined {
  return CATALOG.find((g) => g.id === id);
}

export function gamesFor(players: number): GameDef[] {
  return CATALOG.filter((g) => players >= g.minPlayers && players <= g.maxPlayers);
}

/**
 * Games with a CPU that can honestly play the round: every arena where the
 * stick alone is a complete opponent (ball sports, tanks, territory, hazard
 * dodging), plus the grid and oval racers and the tag chase. Drag-and-flick
 * games are left out on purpose - a machine that cannot aim a shot would just
 * stand there and make the human wait.
 */
export const BOT_GAMES = new Set([
  'sumo',
  'icebounce',
  'tank',
  'tankdm',
  'alien',
  'paintpower',
  'spike',
  'hockey',
  'football',
  'diamondpong',
  'snake',
  'f1',
  'chase',
]);

/**
 * Games built as one-thumb score attacks: each player runs their own board or
 * lane, so a single seat is a complete round with a number to beat.
 */
export const SOLO_GAMES = new Set([
  // Puzzle shelf: every one is a personal score sheet.
  'matchpair',
  'timer',
  'lightsout',
  'shape',
  'memory',
  'pianomemory',
  'unicorn',
  'knife',
  'pinball',
  'minigolf',
  'orbit',
  'aliranlistrik',
  'timbangan',
  'urutangka',
  // Arcade runs that keep score per lane.
  'snake',
  'frogjump',
  'beecount',
  'zombie',
  'fly',
  'spike',
  // Races against the clock rather than a rival.
  'drift',
  'cartrack',
  'runner',
  'runner3',
  'loop',
  'coincar',
  'slot',
  'skating',
]);

/**
 * Every game can face a machine now: the catalog's honest brains keep their
 * own bot(), and every other game is covered by the host's reflex rival —
 * a wandering thumb that taps, holds and flicks on believable beats, so a
 * lone player always has a live opponent to duel.
 */
export function gameModes(def: GameDef): GameMode[] {
  const modes: GameMode[] = ['local', 'bot'];
  if (SOLO_GAMES.has(def.id)) modes.push('solo');
  return modes;
}

export function supportsMode(def: GameDef, mode: GameMode): boolean {
  return mode === 'local' || gameModes(def).includes(mode);
}
