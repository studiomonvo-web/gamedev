import type { Assets, Sprite } from '../core/assets';
import { C, clamp } from '../core/draw';
import type { GameEnv, Rect } from '../core/types';
import { drawChar, juicyBullet, spr } from './shared';

export interface Shot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  owner: number;
  life: number;
  bounces: number;
  color: string;
  dead: boolean;
  damage: number;
}

/** Simple projectile pool shared by the shooting games. */
export class Projectiles {
  shots: Shot[] = [];

  spawn(opts: Partial<Shot> & { x: number; y: number; vx: number; vy: number; owner: number }): Shot {
    const s: Shot = {
      r: 6,
      life: 3,
      bounces: 0,
      color: C.gold,
      dead: false,
      damage: 1,
      ...opts,
    };
    this.shots.push(s);
    return s;
  }

  update(dt: number, arena: Rect, bounce = 0, onWall?: (s: Shot) => void): void {
    for (const s of this.shots) {
      if (s.dead) continue;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      if (s.life <= 0) {
        s.dead = true;
        continue;
      }
      let hit = false;
      if (s.x - s.r < arena.x && s.vx < 0) {
        s.x = arena.x + s.r;
        hit = true;
      }
      if (s.x + s.r > arena.x + arena.w && s.vx > 0) {
        s.x = arena.x + arena.w - s.r;
        hit = true;
      }
      if (s.y - s.r < arena.y && s.vy < 0) {
        s.y = arena.y + s.r;
        hit = true;
      }
      if (s.y + s.r > arena.y + arena.h && s.vy > 0) {
        s.y = arena.y + arena.h - s.r;
        hit = true;
      }
      if (hit) {
        if (bounce > 0 && s.bounces < bounce) {
          if (s.x <= arena.x + s.r || s.x >= arena.x + arena.w - s.r) s.vx *= -1;
          if (s.y <= arena.y + s.r || s.y >= arena.y + arena.h - s.r) s.vy *= -1;
          s.bounces++;
        } else {
          s.dead = true;
        }
        onWall?.(s);
      }
    }
    this.shots = this.shots.filter((s) => !s.dead);
  }

  /** Kenney particle star, the shared bullet sprite. */
  static readonly BULLET: Sprite = { sheet: 'fx.spark', col: 0, row: 0, cols: 1, rows: 1, inset: 0 };

  draw(g: CanvasRenderingContext2D, assets?: Assets, env?: GameEnv): void {
    for (const s of this.shots) {
      const ang = Math.atan2(s.vy, s.vx) + Math.PI / 4;
      if (env) {
        juicyBullet(env, g, s.x, s.y, s.r * 3.4, ['fx.spark'], ang, s.owner, s.life);
        continue;
      }
      if (assets?.drawSprite(g, Projectiles.BULLET, s.x, s.y, s.r * 3.4, ang)) continue;
    }
  }
}

export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  angle: number;
  alive: boolean;
  color: string;
  /** Last horizontal heading, 1 right / -1 left; keeps the sprite mirrored. */
  face: number;
}

export function body(x: number, y: number, r: number, color: string): Body {
  return { x, y, vx: 0, vy: 0, r, angle: 0, alive: true, color, face: 1 };
}

export function integrate(b: Body, dt: number, friction = 3, maxSpeed = 900): void {
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  const damp = Math.max(0, 1 - friction * dt);
  b.vx *= damp;
  b.vy *= damp;
  const sp = Math.hypot(b.vx, b.vy);
  if (sp > maxSpeed) {
    b.vx = (b.vx / sp) * maxSpeed;
    b.vy = (b.vy / sp) * maxSpeed;
  }
}

/** Resolve overlap between two circular bodies, exchanging momentum. */
export function collideCircles(a: Body, b: Body, restitution = 1): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = a.r + b.r;
  if (d === 0 || d >= min) return false;
  const nx = dx / d;
  const ny = dy / d;
  const overlap = min - d;
  a.x -= nx * overlap * 0.5;
  a.y -= ny * overlap * 0.5;
  b.x += nx * overlap * 0.5;
  b.y += ny * overlap * 0.5;
  const rvx = b.vx - a.vx;
  const rvy = b.vy - a.vy;
  const rel = rvx * nx + rvy * ny;
  if (rel > 0) return true;
  const impulse = (-(1 + restitution) * rel) / 2;
  a.vx -= impulse * nx;
  a.vy -= impulse * ny;
  b.vx += impulse * nx;
  b.vy += impulse * ny;
  return true;
}

/** Move a body with an analogue stick and friction, kept inside a rectangle. */
export function driveBody(b: Body, env: GameEnv, player: number, accel: number, dt: number, friction = 5, pad = 0): void {
  const s = env.input.stick(player);
  b.vx += s.x * accel * dt;
  b.vy += s.y * accel * dt;
  integrate(b, dt, friction);
  // Planted feet: a body standing still is harder to shove across the ground
  // than one already running, so idle drift settles instead of gliding.
  if (Math.abs(s.x) < 0.18 && Math.abs(s.y) < 0.18) {
    const plant = Math.max(0, 1 - 3.2 * dt);
    b.vx *= plant;
    b.vy *= plant;
  }
  const a = env.arena;
  const nx = clamp(b.x, a.x + b.r + pad, a.x + a.w - b.r - pad);
  const ny = clamp(b.y, a.y + b.r + pad, a.y + a.h - b.r - pad);
  if (nx !== b.x) b.vx *= -0.4;
  if (ny !== b.y) b.vy *= -0.4;
  b.x = nx;
  b.y = ny;
  // Facing turns on the short arc instead of snapping between +π and -π —
  // a sprite that flickers 180° every hit is the tell-tale of lazy math.
  if (Math.abs(b.vx) > 24) b.face = b.vx < 0 ? -1 : 1;
  const sp = Math.hypot(b.vx, b.vy);
  if (sp > 42) {
    const target = Math.atan2(b.vy, b.vx);
    let turn = target - b.angle;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    const maxTurn = 10 * dt;
    b.angle += turn > maxTurn ? maxTurn : turn < -maxTurn ? -maxTurn : turn;
  }
}

/**
 * Turns a sprite toward its motion on the shortest arc, capped per frame, so
 * a direction change tilts the body around instead of snapping 180° at once.
 */
export function faceToward(
  b: { angle: number },
  vx: number,
  vy: number,
  dt: number,
  from: number,
  rate = 11,
): void {
  if (Math.hypot(vx, vy) < from) return;
  const target = Math.atan2(vy, vx);
  let turn = target - b.angle;
  while (turn > Math.PI) turn -= Math.PI * 2;
  while (turn < -Math.PI) turn += Math.PI * 2;
  const max = rate * dt;
  b.angle += turn > max ? max : turn < -max ? -max : turn;
}

export function drawRing(g: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, stroke?: string, width = 3): void {  g.fillStyle = fill;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = width;
    g.stroke();
  }
}

export function drawBody(g: CanvasRenderingContext2D, b: Body, env?: GameEnv, player = 0, key?: string): void {
  if (!env) return;
  if (key) {
    spr(env, g, b.x, b.y, b.r * 2.5, key, b.angle, player);
    return;
  }
  drawChar(env, g, player, b, b.r * 2.9);
}

/** Draws a rounded, slightly perspective-free oval track. */
export function drawOvalTrack(
  g: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  width: number,
  color = '#2b3355',
  line = '#e9e4d4',
): void {
  g.save();
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = line;
  g.lineWidth = 3;
  g.setLineDash([18, 18]);
  g.beginPath();
  g.ellipse(cx, cy, rx + width / 2, ry + width / 2, 0, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.ellipse(cx, cy, rx - width / 2, ry - width / 2, 0, 0, Math.PI * 2);
  g.stroke();
  g.restore();
}

/** Angle of the closest point on an oval to (x,y), used for lap sorting. */
export function ovalAngle(x: number, y: number, cx: number, cy: number): number {
  let a = Math.atan2(y - cy, x - cx);
  if (a < 0) a += Math.PI * 2;
  return a;
}

/** Draws a slim progress bar used by distance/rhythm games. */
export function progressBar(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, t: number, color: string): void {
  g.fillStyle = 'rgba(255,255,255,0.12)';
  g.fillRect(x, y, w, h);
  g.fillStyle = color;
  g.fillRect(x, y, w * clamp(t, 0, 1), h);
}

/** Format a short instruction list for HUD use. */
export function hint(env: GameEnv, text: string): void {
  env.setHint(text);
}
