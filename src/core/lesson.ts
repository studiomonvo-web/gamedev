/**
 * NookPlay Belajar - in-game content layer.
 *
 * A curriculum level keeps the minigame's rules but swaps the objects the game
 * throws around (coins, stars, balls, targets, card faces) for the level's
 * learning tokens. Everything here is generated from the topic in
 * `curriculum.ts`, so the art stays in the house chunky style and no game needs
 * bespoke art. Tokens are guaranteed distinct so matching games stay solvable.
 */
import { roundRect, textOutline } from './draw';
import type { LevelInfo } from './curriculum';

export type TokenShape = 'circle' | 'square' | 'triangle' | 'star' | 'hex' | 'heart';
export type LessonTheme = 'number' | 'letter' | 'shape' | 'swatch' | 'word';

export interface LessonToken {
  /** `swatch` is a solid colour dot, `shape` a shape, the rest show text. */
  glyph: 'letter' | 'number' | 'word' | 'shape' | 'swatch';
  text?: string;
  shape?: TokenShape;
  color: string;
}

export interface Lesson {
  grade: string;
  subject: string;
  topic: string;
  theme: LessonTheme;
  /** Where number themes start counting from. */
  seed: number;
  /** Noun words for the word theme. */
  words: string[];
}

export function lessonGameTitle(lesson: Pick<Lesson, 'topic'> | null | undefined, fallback: string): string {
  return lesson?.topic.trim() || fallback;
}

const INK = '#0c2740';
const PAPER = '#ffffff';
const SHAPES: TokenShape[] = ['circle', 'square', 'triangle', 'star', 'hex', 'heart'];
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/**
 * Sprite keys that are unambiguously "prizes" in every game that uses them:
 * coins, stars, pickups and sports balls. Player actors (characters, cars,
 * tanks, ships, animals used as avatars) are deliberately left alone.
 */
const PRIZE_KEYS = new Set<string>([
  'prop.coin',
  'prop.coin_silver',
  'prop.coin_bronze',
  'prop.star',
  'prop.star_silver',
  'puzzle.coin',
  'puzzle.ball_blue',
  'puzzle.ball_grey',
  'space.pickup_star',
  'prop.soccer',
  'prop.ball',
  'prop.tennis',
  'prop.puck',
  'prop.golf',
  'prop.bowling',
  'sports.soccer',
  'sports.ball',
  'sports.tennis',
  'sports.puck',
  'sports.golf',
  'sports.bowling',
]);

/**
 * Games whose content object is an animal or a target that the shared prize
 * list cannot know about. Keyed by game id.
 */
const GAME_CONTENT_KEYS: Record<string, string[]> = {
  handgrab: ['animal.duck'],
  pigeon: ['animal.parrot', 'animal.owl'],
  ballshoot: ['prop.cone'],
  fly: ['animal.owl'],
  zombie: ['prop.alien'],
};

interface Active {
  lesson: Lesson;
  keys: Set<string>;
}

let active: Active | null = null;

/** Called by the match host when a round opens, and with null when it closes. */
export function setActiveLesson(lesson: Lesson | null, gameId?: string): void {
  if (!lesson) {
    active = null;
    return;
  }
  const keys = new Set(PRIZE_KEYS);
  for (const k of GAME_CONTENT_KEYS[gameId ?? ''] ?? []) keys.add(k);
  active = { lesson, keys };
}

export function activeLesson(): Lesson | null {
  return active?.lesson ?? null;
}

/** True when this game id has a bespoke content list (used by tests). */
export function contentKeysFor(gameId: string): string[] {
  return [...PRIZE_KEYS, ...(GAME_CONTENT_KEYS[gameId] ?? [])];
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** The i-th distinct token of a lesson. Never ambiguous within the first 12. */
export function lessonTokenAt(lesson: Lesson, i: number): LessonToken {
  const color = `hsl(${(i * 30 + 12) % 360}, 72%, 55%)`;
  switch (lesson.theme) {
    case 'number':
      return { glyph: 'number', text: String(((lesson.seed - 1 + i) % 12) + 1), color };
    case 'letter':
      return { glyph: 'letter', text: ALPHABET[i % ALPHABET.length]!, color };
    case 'shape':
      return { glyph: 'shape', shape: SHAPES[i % SHAPES.length]!, color };
    case 'swatch':
      return { glyph: 'swatch', color };
    default: {
      const word = lesson.words[i % lesson.words.length] ?? 'BELAJAR';
      return { glyph: 'word', text: word.toUpperCase(), color };
    }
  }
}

/** The token that should stand in for a sprite key, or null when it is not content. */
export function lessonObjectFor(key: string, player = 0): LessonToken | null {
  if (!active || !active.keys.has(key)) return null;
  return lessonTokenAt(active.lesson, (hash(key) + player * 7) % 12);
}

// --------------------------------------------------------------- token art

function drawShape(g: CanvasRenderingContext2D, shape: TokenShape, r: number, color: string): void {
  g.beginPath();
  if (shape === 'circle') {
    g.arc(0, 0, r, 0, Math.PI * 2);
  } else if (shape === 'square') {
    g.rect(-r * 0.86, -r * 0.86, r * 1.72, r * 1.72);
  } else if (shape === 'triangle') {
    g.moveTo(0, -r);
    g.lineTo(r * 0.92, r * 0.78);
    g.lineTo(-r * 0.92, r * 0.78);
    g.closePath();
  } else if (shape === 'hex') {
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 2;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
  } else if (shape === 'heart') {
    g.moveTo(0, r * 0.75);
    g.bezierCurveTo(-r * 1.5, -r * 0.35, -r * 0.4, -r * 1.25, 0, -r * 0.42);
    g.bezierCurveTo(r * 0.4, -r * 1.25, r * 1.5, -r * 0.35, 0, r * 0.75);
    g.closePath();
  } else {
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? r : r * 0.45;
      const a = (Math.PI / 5) * i - Math.PI / 2;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
  }
  g.fillStyle = color;
  g.fill();
  g.lineWidth = Math.max(2, r * 0.2);
  g.strokeStyle = INK;
  g.stroke();
}

function drawChip(g: CanvasRenderingContext2D, r: number, fill: string): void {
  g.fillStyle = INK;
  roundRect(g, -r, -r + r * 0.14, r * 2, r * 2, r * 0.3);
  g.fill();
  g.fillStyle = fill;
  roundRect(g, -r, -r, r * 2, r * 2, r * 0.3);
  g.fill();
  g.lineWidth = Math.max(2, r * 0.16);
  g.strokeStyle = INK;
  g.stroke();
}

/** Paints one learning token centred at x,y. `size` is the full side length. */
export function drawLessonToken(
  g: CanvasRenderingContext2D,
  tok: LessonToken,
  x: number,
  y: number,
  size: number,
  angle = 0,
  alpha = 1,
): void {
  const r = Math.max(6, size) / 2;
  g.save();
  g.translate(x, y);

  // Contact shadow so the token sits on the arena floor like every other prop.
  g.globalAlpha = alpha * 0.3;
  g.fillStyle = '#0a0a12';
  g.beginPath();
  g.ellipse(0, r * 0.98, r * 0.78, r * 0.26, 0, 0, Math.PI * 2);
  g.fill();

  g.globalAlpha = alpha;
  g.rotate(angle);

  if (tok.glyph === 'swatch') {
    g.fillStyle = INK;
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = tok.color;
    g.beginPath();
    g.arc(0, 0, r * 0.84, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.55)';
    g.beginPath();
    g.ellipse(-r * 0.3, -r * 0.36, r * 0.24, r * 0.14, -0.5, 0, Math.PI * 2);
    g.fill();
  } else if (tok.glyph === 'shape') {
    drawChip(g, r, PAPER);
    drawShape(g, tok.shape ?? 'star', r * 0.6, tok.color);
  } else {
    drawChip(g, r, tok.color);
    const label = tok.text ?? '';
    const size2 = label.length > 4 ? size * 0.3 : label.length > 1 ? size * 0.42 : size * 0.56;
    textOutline(g, label, 0, 1, size2, '#ffffff', INK, Math.max(2, size * 0.055));
  }
  g.restore();
}

// ------------------------------------------------------------- generation

const VERBS = /^(meng|men|mem|ber|ter|di|ke)/;

/** Drops a leading Indonesian verb so the topic's noun core shows through. */
function nounCore(topic: string): string[] {
  const words = topic.split(/[\s,]+/).filter(Boolean);
  if (words.length > 1 && VERBS.test(words[0]!.toLowerCase())) words.shift();
  return words.length ? words : topic.split(/\s+/);
}

/** Builds the in-round content for one curriculum level. */
export function buildLesson(level: LevelInfo): Lesson {
  const t = level.topic.toLowerCase();
  let theme: LessonTheme = 'word';
  if (/angka|bilangan|hitung|jumlah|banyak|menghitung/.test(t)) theme = 'number';
  else if (/bentuk|bangun/.test(t)) theme = 'shape';
  else if (/warna/.test(t)) theme = 'swatch';
  else if (/huruf|bunyi|suku|kosakata|kata|rima|simbol|tanda|membaca|literasi/.test(t)) theme = 'letter';

  let words = nounCore(level.topic).map((w) => w.replace(/[^a-zA-Z0-9-]/g, '')).filter(Boolean);
  if (words.length === 0) words = [level.topic];
  // A word theme needs enough distinct nouns to fill a matching board.
  if (theme === 'word' && words.length < 6) theme = 'letter';

  return { grade: level.gradeName, subject: level.subject, topic: level.topic, theme, seed: level.n, words };
}
