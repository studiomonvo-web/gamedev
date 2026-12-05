import { clamp, roundRect } from '../core/draw';
import { activeLesson, drawLessonToken, lessonObjectFor, lessonTokenAt } from '../core/lesson';
import type { GameEnv, Rect } from '../core/types';

export const P = ['#e84c4c', '#3d7dff', '#36c46a', '#ffc02e'];
export const PD = ['#982a2a', '#21489c', '#1b7a3f', '#a87a0c'];

/**
 * NookPlay Belajar: draws the level's learning token in place of an object a
 * game paints by hand (a food, a seed, a target, a card face). Returns false
 * when no lesson is running, so the caller falls through to its own art.
 */
export function drawLessonObject(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  index = 0,
  angle = 0,
  alpha = 1,
): boolean {
  const lesson = activeLesson();
  if (!lesson) return false;
  drawLessonToken(g, lessonTokenAt(lesson, index), x, y, size, angle, alpha);
  return true;
}

export function rankList(scores: number[], higher = true): number[] {
  return scores
    .map((s, i) => ({ s, i }))
    .sort((a, b) => (higher ? b.s - a.s : a.s - b.s) || a.i - b.i)
    .map((e) => e.i);
}

export function zones(a: Rect, n: number): Rect[] {
  if (n <= 1) return [{ ...a }];
  if (n === 2) {
    return [
      { x: a.x, y: a.y, w: a.w / 2, h: a.h },
      { x: a.x + a.w / 2, y: a.y, w: a.w / 2, h: a.h },
    ];
  }
  if (n === 3) {
    return [
      { x: a.x, y: a.y, w: a.w, h: a.h / 2 },
      { x: a.x, y: a.y + a.h / 2, w: a.w / 2, h: a.h / 2 },
      { x: a.x + a.w / 2, y: a.y + a.h / 2, w: a.w / 2, h: a.h / 2 },
    ];
  }
  return [
    { x: a.x, y: a.y, w: a.w / 2, h: a.h / 2 },
    { x: a.x + a.w / 2, y: a.y, w: a.w / 2, h: a.h / 2 },
    { x: a.x, y: a.y + a.h / 2, w: a.w / 2, h: a.h / 2 },
    { x: a.x + a.w / 2, y: a.y + a.h / 2, w: a.w / 2, h: a.h / 2 },
  ];
}

const CHIP = ['chip.red', 'chip.blue', 'chip.green', 'chip.yellow'] as const;
const TOKEN = ['token.red', 'token.blue', 'token.green', 'token.yellow'] as const;

export function token(env: GameEnv, g: CanvasRenderingContext2D, i: number, x: number, y: number, r: number, angle = 0): void {
  spr(env, g, x, y, r * 2.3, [CHIP[i % 4]!, TOKEN[i % 4]!], angle, i);
}

/**
 * Render-only scale for gameplay entities (characters, vehicles, balls, pickups).
 * Hitboxes and physics never read this: it only makes what the player follows
 * bigger relative to the arena. Large backdrop pieces (over 140 px) are left alone.
 */
let visualScale = 1;
const VISUAL_SCALE: Record<string, number> = {
  tank: 1.55, tankdm: 1.5, hockey: 1.5, football: 1.4, sumo: 1.35, f1: 1.7, drift: 1.6, slot: 1.6,
  cartrack: 1.5, pocketballs: 1.3, pool: 1.3, minigolf: 1.3, frogjump: 1.5, spacefighter: 1.4,
  planebattle: 1.35, alien: 1.3, fly: 1.4, chase: 1.4, zombie: 1.4, skating: 1.4, grav: 1.3,
  // Board and card games already fill their boards: leave them exactly as drawn.
  matchpair: 1, memory: 1, pianomemory: 1, lightsout: 1, shape: 1, timer: 1, beecount: 1, snake: 1,
};
export function setVisualScale(gameId: string): void {
  visualScale = VISUAL_SCALE[gameId] ?? 1.25;
}
const entityScale = (size: number): number => (size <= 140 ? visualScale : 1);

/** Always paints a 2D sprite. Tries keys, then player chip, then star. */
export function spr(
  env: GameEnv,
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  key: string | string[],
  angle = 0,
  player = 0,
  alpha = 1,
): void {
  const i = ((player % 4) + 4) % 4;
  const requested = Array.isArray(key) ? key : [key];
  const s = Math.max(6, size * entityScale(size));

  // NookPlay Belajar: while a curriculum lesson runs, a game's objects (coins,
  // stars, balls, targets) are redrawn as the level's learning tokens. Only the
  // requested key is tested, so actors and fallbacks are never touched.
  for (const k of requested) {
    const tok = k ? lessonObjectFor(k, i) : null;
    if (tok) {
      g.save();
      g.globalAlpha = alpha * 0.3;
      g.fillStyle = '#0a0a12';
      g.beginPath();
      g.ellipse(x, y + s * 0.36, s * 0.4, s * 0.19, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
      drawLessonToken(g, tok, x, y, s, angle, alpha);
      return;
    }
  }

  const keys = [...requested, CHIP[i]!, TOKEN[i]!, 'fx.star', 'fx.circle', 'prop.star'];
  // Ground every entity with a soft contact shadow so it reads off the arena
  // artwork instead of blending into the background texture.
  g.save();
  g.globalAlpha = alpha * 0.3;
  g.fillStyle = '#0a0a12';
  g.beginPath();
  g.ellipse(x, y + s * 0.36, s * 0.4, s * 0.19, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
  for (const k of keys) {
    if (k && env.assets.draw(g, k, x, y, s, angle, alpha)) return;
  }
  env.drawPlayerToken(g, i, x, y, s * 0.42, angle);
}

const ROLLING_BALL_KEYS = ['rolling.red', 'rolling.blue', 'rolling.red_alt', 'rolling.blue_alt'] as const;

/** Kenney red/blue ball skins in four-seat order, with alternate patterns for seats 3–4. */
export function rollingBallKey(player: number, variant = 0): string {
  const index = ((Math.trunc(player) + variant) % ROLLING_BALL_KEYS.length + ROLLING_BALL_KEYS.length) % ROLLING_BALL_KEYS.length;
  return ROLLING_BALL_KEYS[index]!;
}

/** A round game piece rendered as a rolling Kenney sprite rather than a flat circle. */
export function drawRollingBall(
  env: GameEnv,
  g: CanvasRenderingContext2D,
  ball: { x: number; y: number; vx: number; vy: number },
  size: number,
  player = 0,
  key = rollingBallKey(player),
): void {
  const speed = Math.hypot(ball.vx, ball.vy);
  const speed01 = clamp(speed / 760, 0, 1);
  const heading = speed > 8 ? Math.atan2(ball.vy, ball.vx) : 0;
  const spin = speed > 8 ? env.elapsed * (0.5 + speed01 * 3.6) : Math.sin(env.elapsed * 0.9 + player) * 0.04;
  const pulse = 1 + Math.sin(env.elapsed * 13 + player * 0.9) * 0.025 * speed01;
  const echoes = speed > 720 ? 2 : speed > 240 ? 1 : 0;

  // Brief sprite afterimages make a fast flick or ricochet readable on a phone.
  for (let i = echoes; i > 0; i--) {
    const distance = size * (0.28 + speed01 * 0.16) * i;
    spr(
      env,
      g,
      ball.x - Math.cos(heading) * distance,
      ball.y - Math.sin(heading) * distance,
      size * (1 - i * 0.09),
      key,
      spin - i * 0.22,
      player,
      (0.1 * speed01) / i,
    );
  }

  // Compress against velocity, but leave the hitbox and collision radius untouched.
  g.save();
  g.translate(ball.x, ball.y);
  g.rotate(heading);
  g.scale(1 + speed01 * 0.1, 1 - speed01 * 0.045);
  g.rotate(-heading);
  spr(env, g, 0, 0, size * pulse, key, spin, player);
  g.restore();
}

export function asset(
  env: GameEnv,
  g: CanvasRenderingContext2D,
  key: string,
  x: number,
  y: number,
  size: number,
  angle = 0,
  alpha = 1,
): boolean {
  spr(env, g, x, y, size, key, angle, 0, alpha);
  return true;
}

/**
 * Player character frame. `t` is the round clock and `moving` picks the walk
 * cycle over the breathing idle; the per-seat phase keeps four runners out of
 * lockstep. Games that do not animate can still call it with defaults.
 */
export function charKey(i: number, t = 0, moving = false): string {
  const colour = ['red', 'blue', 'green', 'yellow'][i] ?? 'red';
  const count = moving ? 8 : 4;
  const fps = moving ? 12 : 4;
  const frame = Math.floor((t * fps + i * 0.37) % count);
  return `character.${colour}.${moving ? 'walk' : 'idle'}${frame}`;
}

/** Minimal body shape the character painter needs. */
export interface CharBody {
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  face?: number;
}

/**
 * Paints a full-body player character as a billboard: always upright, mirrored
 * toward the way it runs, with a contact shadow and a forward lean.
 * Standing still settles into the breathing idle cycle, so nobody freezes into
 * a statue between plays. `tip` rotates a knocked-out wrestler onto its side.
 */
interface CharAnim {
  sp: number;
  pop: number;
  was: boolean;
  last: number;
  dust: number;
  faceX: number;
}
const charAnim: CharAnim[] = [];

export function drawChar(
  env: GameEnv,
  g: CanvasRenderingContext2D,
  player: number,
  b: CharBody,
  size: number,
  alpha = 1,
  tip = 0,
): void {
  const vx = b.vx ?? 0;
  const vy = b.vy ?? 0;
  const sp = Math.hypot(vx, vy);
  const moving = sp > 26;
  const key = charKey(player, env.elapsed, moving);
  let a = charAnim[player];
  if (!a) a = charAnim[player] = { sp: 0, pop: 0, was: false, last: env.elapsed, dust: 0, faceX: 1 };
  const dt = Math.min(0.05, Math.max(0, env.elapsed - a.last));
  a.last = env.elapsed;
  a.sp += (sp - a.sp) * Math.min(1, dt * 14);
  // Start kick stretches the body, a stop squashes it, both ease out fast.
  if (moving && !a.was) a.pop = 1;
  if (!moving && a.was) a.pop = -1;
  a.was = moving;
  a.pop *= Math.exp(-dt * 9);
  const run = clamp(a.sp / 320, 0, 1);
  const wob = Math.sin(env.elapsed * 22 + player * 1.7);
  const sy = 1 + a.pop * 0.14 + run * 0.045 * wob;
  const sx = 1 - a.pop * 0.1 - run * 0.03 * wob;
  const want = b.face ?? (vx < -10 ? -1 : vx > 10 ? 1 : a.faceX >= 0 ? 1 : -1);
  // Paper turn: the sprite swings through edge-on instead of popping around.
  a.faceX += (want - a.faceX) * Math.min(1, dt * 20);
  const lean = clamp(vx / 900, -1, 1) * (moving ? 0.2 : 0.03) + clamp(vy / 1600, -1, 1) * 0.04 * (want < 0 ? -1 : 1) + tip;
  size *= entityScale(size);
  const feetY = b.y + size * 0.32;

  g.save();
  g.globalAlpha *= alpha * (0.26 - run * 0.05);
  g.fillStyle = '#0a0a12';
  g.beginPath();
  g.ellipse(b.x, feetY, size * (0.3 - a.pop * 0.05) * (1 + run * 0.08), size * 0.11, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();

  if (moving && run > 0.35) {
    a.dust -= dt;
    if (a.dust <= 0) {
      a.dust = 0.1;
      env.fx.burst(b.x - Math.sign(vx || 1) * size * 0.12, feetY - 2, 'rgba(255,255,255,0.75)', 2, 50);
    }
  }

  g.save();
  g.translate(b.x, feetY);
  g.rotate(lean);
  g.scale(a.faceX * sx, sy);
  if (!env.assets.draw(g, key, 0, -size * 0.44, size, 0, alpha, false)) {
    spr(env, g, 0, -size * 0.44, size, `character.${['red', 'blue', 'green', 'yellow'][player] ?? 'red'}`, 0, player, alpha);
  }
  g.restore();
}

export function carKey(i: number): string {
  return `car.${['red', 'blue', 'green', 'yellow'][i] ?? 'red'}`;
}

export function tankKey(i: number): string {
  return `tank.${['red', 'blue', 'green', 'yellow'][i] ?? 'red'}`;
}

export function shipKey(i: number): string {
  return `space.ship_${['red', 'blue', 'green', 'orange'][i] ?? 'red'}`;
}

export function animalIndex(i: number): string {
  const keys = ['bear', 'frog', 'crocodile', 'owl', 'panda', 'rabbit', 'monkey', 'parrot', 'penguin', 'duck', 'chicken', 'narwhal'];
  return `animal.${keys[i % keys.length]}`;
}

export function nearestIndex(x: number, y: number, points: { x: number; y: number }[], max = Infinity): number {
  let best = -1;
  let bd = max;
  points.forEach((p, i) => {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return best;
}

export function faceAngle(dx: number, dy: number): number {
  return Math.atan2(dy, dx);
}

export function keepInside(p: { x: number; y: number; r: number; vx?: number; vy?: number }, a: Rect): void {
  p.x = clamp(p.x, a.x + p.r, a.x + a.w - p.r);
  p.y = clamp(p.y, a.y + p.r, a.y + a.h - p.r);
}

export function laneRects(a: Rect, n: number): Rect[] {
  return Array.from({ length: n }, (_, i) => ({ x: a.x, y: a.y + (a.h / n) * i, w: a.w, h: a.h / n }));
}

/**
 * Draws a bullet/projectile sprite with pulsing glow, scale oscillation,
 * and optional spin so it feels alive rather than a flat static sprite.
 */
export function juicyBullet(
  env: GameEnv,
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  baseSize: number,
  key: string | string[],
  angle: number,
  player: number,
  life: number,
): void {
  const t = env.elapsed;
  const pulse = 1 + 0.2 * Math.sin(t * 14 + player * 2.1);
  const spin = angle + Math.sin(t * 10 + player) * 0.15;
  const size = baseSize * pulse;
  const color = P[((player % 4) + 4) % 4]!;
  const alpha = Math.min(1, life * 3);

  // Outer glow
  g.save();
  g.globalAlpha = alpha * 0.45;
  g.shadowColor = color;
  g.shadowBlur = 18 * pulse;
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, size * 0.42, 0, Math.PI * 2);
  g.fill();
  g.restore();

  // Sprite
  g.save();
  g.globalAlpha = alpha;
  g.shadowColor = '#fff';
  g.shadowBlur = 6;
  spr(env, g, x, y, size, key, spin, player, alpha);
  g.restore();
}

/**
 * Draws a shooter character using animated full-body sprite with a glow aura
 * so it doesn't look like a flat token chip.
 */
export function juicyShooterChar(
  env: GameEnv,
  g: CanvasRenderingContext2D,
  player: number,
  x: number,
  y: number,
  size: number,
  angle: number,
  invuln = 0,
): void {
  const color = P[((player % 4) + 4) % 4]!;
  const moving = true;
  const key = charKey(player, env.elapsed, moving);
  const bob = Math.abs(Math.sin(env.elapsed * 10 + player * 1.7)) * size * 0.05;
  const blink = invuln > 0 && Math.sin(env.elapsed * 28) > 0;
  if (blink) return;

  // Colored aura glow underneath
  g.save();
  g.globalAlpha = 0.35;
  g.shadowColor = color;
  g.shadowBlur = 16;
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y + size * 0.2, size * 0.35, 0, Math.PI * 2);
  g.fill();
  g.restore();

  // Character sprite
  const cy = y - bob;
  if (!env.assets.draw(g, key, x, cy, size, 0, 1, Math.cos(angle) < 0)) {
    spr(env, g, x, cy, size, `character.${['red','blue','green','yellow'][player] ?? 'red'}`, 0, player);
  }
}

/**
 * Cartoon mallet drawn as vector art: wooden grip, rubber head, metal bands.
 * Local space puts the grip at the origin and the head up the -y axis, so a
 * caller swings it by rotating around the grip point.
 */
export function drawMallet(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  angle: number,
  headColor = '#e8453c',
): void {
  const s = size;
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  // Handle shadow, then the handle itself.
  g.fillStyle = 'rgba(0,0,0,0.22)';
  roundRect(g, -s * 0.07 + 2, -s * 0.58 + 2, s * 0.14, s * 0.66, s * 0.06);
  g.fill();
  const wood = g.createLinearGradient(-s * 0.07, 0, s * 0.07, 0);
  wood.addColorStop(0, '#c98d4c');
  wood.addColorStop(0.45, '#f2c98f');
  wood.addColorStop(1, '#b5763b');
  g.fillStyle = wood;
  roundRect(g, -s * 0.07, -s * 0.58, s * 0.14, s * 0.66, s * 0.06);
  g.fill();
  g.strokeStyle = 'rgba(48,24,12,0.55)';
  g.lineWidth = Math.max(1.5, s * 0.025);
  roundRect(g, -s * 0.07, -s * 0.58, s * 0.14, s * 0.66, s * 0.06);
  g.stroke();
  // Grip wrap.
  g.fillStyle = 'rgba(70,38,18,0.4)';
  for (let i = 0; i < 3; i++) g.fillRect(-s * 0.08, -s * 0.12 + i * s * 0.07, s * 0.16, s * 0.02);
  // Head: chunky rounded block with a lit top and a dark rim.
  const hw = s * 0.82;
  const hh = s * 0.34;
  g.fillStyle = 'rgba(0,0,0,0.22)';
  roundRect(g, -hw / 2 + 2, -s * 0.86 + 3, hw, hh, s * 0.12);
  g.fill();
  g.fillStyle = headColor;
  roundRect(g, -hw / 2, -s * 0.88, hw, hh, s * 0.12);
  g.fill();
  g.save();
  roundRect(g, -hw / 2, -s * 0.88, hw, hh, s * 0.12);
  g.clip();
  g.fillStyle = 'rgba(255,255,255,0.32)';
  g.fillRect(-hw / 2, -s * 0.88, hw, hh * 0.42);
  g.fillStyle = 'rgba(0,0,0,0.14)';
  g.fillRect(-hw / 2, -s * 0.62, hw, hh * 0.3);
  g.restore();
  g.strokeStyle = 'rgba(36,16,10,0.65)';
  g.lineWidth = Math.max(2, s * 0.035);
  roundRect(g, -hw / 2, -s * 0.88, hw, hh, s * 0.12);
  g.stroke();
  // Metal bands at both ends of the head.
  g.fillStyle = '#d7dbe4';
  g.fillRect(-hw / 2 + s * 0.05, -s * 0.82, s * 0.06, hh * 0.55);
  g.fillRect(hw / 2 - s * 0.11, -s * 0.82, s * 0.06, hh * 0.55);
  g.restore();
}

/**
 * Throwing knife, blade up the -y axis with the wrapped grip at the origin.
 * Drawn rather than imported so every throw reads at any size.
 */
export function drawKnife(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  angle: number,
): void {
  const s = size;
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  // Blade: tapered steel with a bright edge.
  const steel = g.createLinearGradient(-s * 0.09, 0, s * 0.09, 0);
  steel.addColorStop(0, '#f4f7ff');
  steel.addColorStop(0.45, '#c9d3e4');
  steel.addColorStop(1, '#8f9bb0');
  g.beginPath();
  g.moveTo(-s * 0.1, -s * 0.1);
  g.lineTo(s * 0.1, -s * 0.1);
  g.lineTo(s * 0.07, -s * 0.62);
  g.lineTo(0, -s * 0.82);
  g.lineTo(-s * 0.07, -s * 0.62);
  g.closePath();
  g.fillStyle = steel;
  g.fill();
  g.strokeStyle = 'rgba(30,38,54,0.6)';
  g.lineWidth = Math.max(1.2, s * 0.02);
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.fillRect(-s * 0.03, -s * 0.72, s * 0.02, s * 0.55);
  // Guard.
  g.fillStyle = '#8a8f9c';
  roundRect(g, -s * 0.17, -s * 0.11, s * 0.34, s * 0.09, s * 0.03);
  g.fill();
  g.strokeStyle = 'rgba(28,24,32,0.55)';
  g.lineWidth = Math.max(1, s * 0.018);
  roundRect(g, -s * 0.17, -s * 0.11, s * 0.34, s * 0.09, s * 0.03);
  g.stroke();
  // Wrapped grip and pommel.
  g.fillStyle = '#3a2a22';
  roundRect(g, -s * 0.07, -s * 0.02, s * 0.14, s * 0.32, s * 0.05);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.22)';
  for (let i = 0; i < 3; i++) g.fillRect(-s * 0.07, s * 0.03 + i * s * 0.08, s * 0.14, s * 0.02);
  g.fillStyle = '#c9cdd8';
  roundRect(g, -s * 0.09, s * 0.29, s * 0.18, s * 0.07, s * 0.03);
  g.fill();
  g.restore();
}

/** Screw-base light bulb: glass dome, metal thread, filament and a halo when lit. */
export function drawBulb(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  lit: boolean,
  color = '#ffd65a',
): void {
  g.save();
  // Halo first so the glass sits inside its own light.
  if (lit) {
    g.fillStyle = 'rgba(255,214,90,0.22)';
    g.beginPath();
    g.arc(x, y, r * 1.5, 0, Math.PI * 2);
    g.fill();
  }
  // Thread base.
  g.fillStyle = lit ? '#b9a77a' : '#6c7280';
  roundRect(g, x - r * 0.42, y + r * 0.62, r * 0.84, r * 0.5, r * 0.1);
  g.fill();
  g.strokeStyle = 'rgba(20,16,28,0.45)';
  g.lineWidth = Math.max(1, r * 0.04);
  for (let i = 0; i < 3; i++) {
    g.beginPath();
    g.moveTo(x - r * 0.42, y + r * 0.7 + i * r * 0.14);
    g.lineTo(x + r * 0.42, y + r * 0.7 + i * r * 0.14);
    g.stroke();
  }
  // Glass dome.
  const glass = g.createRadialGradient(x - r * 0.3, y - r * 0.36, r * 0.1, x, y, r);
  glass.addColorStop(0, lit ? '#fffbe0' : '#8a93a6');
  glass.addColorStop(0.55, lit ? color : '#414a5e');
  glass.addColorStop(1, lit ? '#e0a12c' : '#2b3242');
  g.fillStyle = glass;
  g.beginPath();
  g.arc(x, y - r * 0.05, r, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = lit ? 'rgba(255,246,200,0.9)' : 'rgba(255,255,255,0.2)';
  g.lineWidth = Math.max(2, r * 0.07);
  g.stroke();
  // Filament: two posts and a zigzag that only shines when powered.
  g.strokeStyle = lit ? '#fff6c4' : 'rgba(200,210,230,0.5)';
  g.lineWidth = Math.max(1.5, r * 0.06);
  g.beginPath();
  g.moveTo(x - r * 0.22, y + r * 0.4);
  g.lineTo(x - r * 0.22, y);
  g.lineTo(x - r * 0.08, y - r * 0.26);
  g.lineTo(x + r * 0.08, y);
  g.lineTo(x + r * 0.22, y - r * 0.26);
  g.lineTo(x + r * 0.22, y + r * 0.4);
  g.stroke();
  // Specular blob on the glass.
  g.fillStyle = 'rgba(255,255,255,0.45)';
  g.beginPath();
  g.ellipse(x - r * 0.3, y - r * 0.36, r * 0.24, r * 0.16, -0.6, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** Stopwatch dial: steel case, crown, tick ring and a sweep hand. */
export function drawStopwatch(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  angle: number,
  accent = '#ffd76e',
): void {
  g.save();
  // Crown and pushers.
  g.fillStyle = '#9aa2b1';
  roundRect(g, x - r * 0.22, y - r * 1.26, r * 0.44, r * 0.3, r * 0.08);
  g.fill();
  g.strokeStyle = 'rgba(24,20,32,0.5)';
  g.lineWidth = Math.max(1, r * 0.05);
  roundRect(g, x - r * 0.22, y - r * 1.26, r * 0.44, r * 0.3, r * 0.08);
  g.stroke();
  g.fillStyle = '#9aa2b1';
  g.beginPath();
  g.moveTo(x + r * 0.86, y - r * 0.5);
  g.lineTo(x + r * 1.12, y - r * 0.62);
  g.lineTo(x + r * 1.12, y - r * 0.4);
  g.closePath();
  g.fill();
  // Case.
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.beginPath();
  g.arc(x, y + r * 0.08, r * 1.02, 0, Math.PI * 2);
  g.fill();
  const caseGrad = g.createLinearGradient(x, y - r, x, y + r);
  caseGrad.addColorStop(0, '#e9edf5');
  caseGrad.addColorStop(0.5, '#b7bfcd');
  caseGrad.addColorStop(1, '#7d8595');
  g.fillStyle = caseGrad;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(24,20,32,0.55)';
  g.lineWidth = Math.max(2, r * 0.09);
  g.stroke();
  // Face.
  g.fillStyle = '#fdf8ec';
  g.beginPath();
  g.arc(x, y, r * 0.76, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(40,36,50,0.25)';
  g.lineWidth = Math.max(1, r * 0.035);
  g.stroke();
  // Ticks.
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const inner = i % 3 === 0 ? r * 0.52 : r * 0.62;
    g.strokeStyle = i % 3 === 0 ? '#2b2836' : 'rgba(43,40,54,0.45)';
    g.lineWidth = Math.max(1.5, r * (i % 3 === 0 ? 0.07 : 0.04));
    g.beginPath();
    g.moveTo(x + Math.cos(a) * inner, y + Math.sin(a) * inner);
    g.lineTo(x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.7);
    g.stroke();
  }
  // Hand.
  g.strokeStyle = accent;
  g.lineWidth = Math.max(2, r * 0.1);
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x - Math.cos(angle) * r * 0.1, y - Math.sin(angle) * r * 0.1);
  g.lineTo(x + Math.cos(angle) * r * 0.56, y + Math.sin(angle) * r * 0.56);
  g.stroke();
  g.fillStyle = '#2b2836';
  g.beginPath();
  g.arc(x, y, r * 0.08, 0, Math.PI * 2);
  g.fill();
  g.restore();
}
