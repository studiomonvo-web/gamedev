import { C, clamp, roundRect, text } from '../core/draw';
import { activeLesson, drawLessonToken, lessonTokenAt } from '../core/lesson';
import { chip, drawArena, drawArenaArt, spawnPoints } from '../core/kit';
import { MiniGame, type BotIntent, type GameDef } from '../core/types';
import { Projectiles, faceToward } from './common';
import { P, animalIndex, asset, drawMallet, juicyBullet, juicyShooterChar, laneRects, nearestIndex, rankList, spr, token, zones } from './shared';

interface SnakeState {
  cells: { x: number; y: number }[];
  dir: { x: number; y: number };
  want: { x: number; y: number };
  spawn: { x: number; y: number };
  flash: number;
  /** Head trail dots so a moving snake reads as a streak, not a string of chips. */
  trail: { x: number; y: number }[];
}

class SnakeGame extends MiniGame {
  private snakes: SnakeState[] = [];
  private food: { x: number; y: number }[] = [];
  private cols = 0;
  private rows = 0;
  private cell = 22;
  private ox = 0;
  private oy = 0;
  private tick = 0;

  reset(): void {
    const a = this.env.arena;
    this.cell = Math.max(22, Math.min(38, Math.floor(a.w / 34)));
    this.cols = Math.floor((a.w - 24) / this.cell);
    this.rows = Math.floor((a.h - 24) / this.cell);
    this.ox = a.x + (a.w - this.cols * this.cell) / 2;
    this.oy = a.y + (a.h - this.rows * this.cell) / 2;
    const n = this.env.players.length;
    const starts = [
      { x: 3, y: Math.floor(this.rows / 2), d: { x: 1, y: 0 } },
      { x: this.cols - 4, y: Math.floor(this.rows / 2), d: { x: -1, y: 0 } },
      { x: Math.floor(this.cols / 2), y: 3, d: { x: 0, y: 1 } },
      { x: Math.floor(this.cols / 2), y: this.rows - 4, d: { x: 0, y: -1 } },
    ];
    this.snakes = Array.from({ length: n }, (_, i) => {
      const s = starts[i] ?? starts[0]!;
      const cells = [0, 1, 2].map((k) => ({ x: s.x - s.d.x * k, y: s.y - s.d.y * k }));
      return { cells, dir: { ...s.d }, want: { ...s.d }, spawn: { x: s.x, y: s.y }, flash: 0, trail: [] };
    });
    this.food = [];
    for (let i = 0; i < 7; i++) this.spawnFood();
    this.tick = 0;
    this.env.setHint('Guide the number trail · collect lesson tokens · avoid collisions');
  }

  private spawnFood(): void {
    for (let tries = 0; tries < 60; tries++) {
      const x = this.env.rng.int(0, this.cols - 1);
      const y = this.env.rng.int(0, this.rows - 1);
      if (this.snakes.some((s) => s.cells.some((c) => c.x === x && c.y === y))) continue;
      if (this.food.some((f) => f.x === x && f.y === y)) continue;
      this.food.push({ x, y });
      // Fruit births with a pop: a ring plus a couple of sparkles so the board
      // never feels static between spawns.
      const cx = this.ox + (x + 0.5) * this.cell;
      const cy = this.oy + (y + 0.5) * this.cell;
      this.env.fx.ring(cx, cy, '#ffd24a', 12);
      this.env.fx.sparkle(cx, cy, '#fff2b0', 3, 80);
      return;
    }
  }

  update(dt: number): void {
    this.snakes.forEach((s, i) => {
      const st = this.env.input.stick(i);
      if (Math.abs(st.x) > 0.5 || Math.abs(st.y) > 0.5) {
        const want =
          Math.abs(st.x) > Math.abs(st.y) ? { x: Math.sign(st.x), y: 0 } : { x: 0, y: Math.sign(st.y) };
        if (want.x !== -s.dir.x || want.y !== -s.dir.y) s.want = want;
      }
      s.flash = Math.max(0, s.flash - dt);
    });
    this.tick += dt;
    if (this.tick < 0.12) return;
    this.tick -= 0.12;
    const occupied = new Set<string>();
    for (const s of this.snakes) for (const c of s.cells) occupied.add(`${c.x},${c.y}`);
    this.snakes.forEach((s, i) => {
      s.dir = s.want;
const head = s.cells[0]!;
      const nx = (head.x + s.dir.x + this.cols) % this.cols;
      const ny = (head.y + s.dir.y + this.rows) % this.rows;
      const headCx = this.ox + (head.x + 0.5) * this.cell;
      const headCy = this.oy + (head.y + 0.5) * this.cell;
       const otherHit = this.snakes.some((o, oi) => oi !== i && o.cells.some((c) => c.x === nx && c.y === ny));
       const bodyHit = s.cells.some((c, k) => k < s.cells.length - 1 && c.x === nx && c.y === ny) || otherHit;
       if (bodyHit) {
        s.cells = [0, 1, 2].map((k) => ({ x: s.spawn.x - s.dir.x * k, y: s.spawn.y - s.dir.y * k }));
        s.flash = 1.2;
        this.env.audio.err();
        // Crash: camera punch, radial burst, shockwave and a flash.
        this.env.fx.impact(headCx, headCy, { strength: 1.6, color: '#ff6a5a', freeze: 0.05 });
        this.env.fx.flash('#ff2a1a', 0.25);
        this.env.fx.scorePopup(headCx, headCy - 24, 'CRASH!', '#ff8a7a', 26);
        return;
      }
      s.cells.unshift({ x: nx, y: ny });
      s.trail.push({ x: nx, y: ny });
      if (s.trail.length > 6) s.trail.shift();
      const fi = this.food.findIndex((f) => f.x === nx && f.y === ny);
      if (fi >= 0) {
        this.food.splice(fi, 1);
        this.scores[i] = (this.scores[i] ?? 0) + 1;
        this.env.audio.point();
        // Eat: a ring plus a couple of sparkles at the fruit, and a punch.
        const ex = this.ox + (nx + 0.5) * this.cell;
        const ey = this.oy + (ny + 0.5) * this.cell;
        this.env.fx.ring(ex, ey, '#ff6a5a', 34);
        this.env.fx.ring(ex, ey, '#ffffff', 18);
        this.env.fx.burst(ex, ey, '#ff6a5a', 9, 190);
        this.env.fx.sparkle(ex, ey, '#fff2b0', 6, 140);
        this.env.fx.punch(0.008);
        this.spawnFood();
      } else {
        s.cells.pop();
      }
      occupied.delete(`${head.x},${head.y}`);
      void occupied;
    });
  }

  /**
   * CPU snake: take the step that closes on the nearest fruit without turning
   * back into its own body.
   */
  bot(player: number): BotIntent | null {
    const s = this.snakes[player];
    const head = s?.cells[0];
    if (!s || !head) return null;
    let best: { x: number; y: number } | null = null;
    let bestScore = -Infinity;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      // Reversing is instant death, and the tail tip moves away this tick.
      if (dx === -s.dir.x && dy === -s.dir.y) continue;
      const nx = (head.x + dx + this.cols) % this.cols;
      const ny = (head.y + dy + this.rows) % this.rows;
      if (s.cells.some((c, k) => k < s.cells.length - 1 && c.x === nx && c.y === ny)) continue;
      const room = this.food.reduce((m, f) => Math.min(m, Math.abs(f.x - nx) + Math.abs(f.y - ny)), 999);
      if (-room > bestScore) {
        bestScore = -room;
        best = { x: dx, y: dy };
      }
    }
    return best ?? { x: s.dir.x, y: s.dir.y };
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    // Packed dirt, like the tank and sumo arenas: no lawn, no checkerboard.
    drawArena(g, this.env, 'ground.gravel', 'rgba(60,30,10,0.05)');
    for (const f of this.food) {
      const cx = this.ox + (f.x + 0.5) * this.cell;
      const cy = this.oy + (f.y + 0.5) * this.cell;
      const lesson = activeLesson();
      if (lesson) {
        // Belajar: the fruit is the level's learning object, so eating teaches.
        const tok = lessonTokenAt(lesson, (f.x * 31 + f.y * 17) % 12);
        const bob = Math.sin(this.env.elapsed * 4 + f.x) * 2;
        drawLessonToken(g, tok, cx, cy + bob, this.cell * 1.08);
        continue;
      }
      // Paper apple: nothing else in the arena is red and round, so it reads at a glance.
      const bob = Math.sin(this.env.elapsed * 4 + f.x) * 2;
      const r = this.cell * 0.55;
      const pulse = 1 + Math.sin(this.env.elapsed * 6 + f.y) * 0.06;
      g.save();
      g.translate(cx, cy + bob);
      g.scale(pulse, pulse);
      g.fillStyle = 'rgba(10,10,18,0.3)';
      g.beginPath();
      g.ellipse(0, r * 0.95, r * 0.8, r * 0.28, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.8)';
      g.lineWidth = 3;
      g.beginPath();
      g.arc(0, 0, r * 1.22, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = '#0c2740';
      g.beginPath();
      g.arc(0, 3, r, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#e8453c';
      g.beginPath();
      g.arc(0, 0, r, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#0c2740';
      g.lineWidth = 3;
      g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.55)';
      g.beginPath();
      g.ellipse(-r * 0.35, -r * 0.4, r * 0.28, r * 0.16, -0.5, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#35b95a';
      g.strokeStyle = '#0c2740';
      g.beginPath();
      g.ellipse(r * 0.28, -r * 1.02, r * 0.38, r * 0.2, -0.6, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.restore();
    }
    this.snakes.forEach((s, i) => {
      const color = this.env.players[i]?.color ?? P[i]!;
      s.cells.forEach((c, k) => {
        const cx = this.ox + (c.x + 0.5) * this.cell;
        const cy = this.oy + (c.y + 0.5) * this.cell;
        g.globalAlpha = s.flash > 0 && Math.sin(s.flash * 30) > 0 ? 0.35 : 1;
        spr(this.env, g, cx, cy, this.cell * (k === 0 ? 1.5 : 1.05), k === 0 ? animalIndex(i) : `chip.${['red', 'blue', 'green', 'yellow'][i] ?? 'red'}`, Math.atan2(s.dir.y, s.dir.x), i);
        g.globalAlpha = 1;
      });
      // Head trail: fading dots along the recent path so a moving snake reads
      // as a streak instead of a string of chips that teleports.
      s.trail.forEach((t, k) => {
        const tx = this.ox + (t.x + 0.5) * this.cell;
        const ty = this.oy + (t.y + 0.5) * this.cell;
        g.globalAlpha = (1 - k / s.trail.length) * 0.45;
        g.fillStyle = color;
        g.beginPath();
        g.arc(tx, ty, this.cell * 0.3, 0, Math.PI * 2);
        g.fill();
      });
      g.globalAlpha = 1;
      text(g, String(this.scores[i] ?? 0), a.x + 20, a.y + 20 + i * 18, 12, color, 'left');
    });
  }
}

interface GrabHole {
  owner: number;
  x: number;
  y: number;
  kind: 'fish' | 'bomb' | null;
  t: number;
  /** Time since this hole last surfaced: drives the pop-out, never a float. */
  age: number;
}

class HandGrab extends MiniGame {
  private holes: GrabHole[] = [];
  private timers: number[] = [];
  private stun: number[] = [];
  /** Mallet swings: grip point plus a 1 -> 0 countdown, so every tap lands. */
  private swings: { x: number; y: number; t: number; owner: number }[] = [];

  reset(): void {
    const a = this.env.arena;
    const zs = zones(a, this.env.players.length);
    this.holes = [];
    this.swings = [];
    // Column centres measured off the artwork's two fish ponds, which mirror each other.
    const cols = [0.164, 0.478, 0.786];
    zs.forEach((z, owner) => {
      const flip = z.x >= a.x + a.w / 2;
      for (let r = 0; r < 2; r++)
        for (let c = 0; c < 3; c++) {
          this.holes.push({
            owner,
            // The artwork's own hole grid, so fish surface from its holes.
            x: z.x + z.w * (flip ? 1 - cols[c]! : cols[c]!),
            y: z.y + z.h * (0.321 + r * 0.348),
            kind: null,
            t: 0,
            age: 0,
          });
        }
    });
    this.timers = this.env.players.map(() => 0.4 + this.env.rng.range(0, 0.5));
    this.stun = this.env.players.map(() => 0);
    this.env.setHint('Tap fish · never tap a bomb');
  }

  update(dt: number): void {
    this.swings.forEach((s) => (s.t -= dt * 3.4));
    this.swings = this.swings.filter((s) => s.t > 0);
    this.env.players.forEach((_p, i) => {
      this.stun[i] = Math.max(0, (this.stun[i] ?? 0) - dt);
      this.timers[i] = (this.timers[i] ?? 0) - dt;
      if ((this.timers[i] ?? 0) <= 0) {
        this.timers[i] = 0.5 + this.env.rng.range(0, 0.65);
        const empty = this.holes.filter((h) => h.owner === i && !h.kind);
        if (empty.length) {
          const h = empty[this.env.rng.int(0, empty.length - 1)]!;
          h.kind = this.env.rng.chance(0.28) ? 'bomb' : 'fish';
          h.t = 1.5;
          h.age = 0;
          // The pond answers the moment something breaks the surface: one
          // wide ripple sheet plus droplets that gravity owns outright.
          this.env.fx.splash(h.x, h.y + 2, '#cbefff', 7, 120);
          this.env.fx.ring(h.x, h.y + 4, 'rgba(214,244,255,0.75)', 34);
          this.env.fx.ring(h.x, h.y + 4, 'rgba(150,210,235,0.5)', 52);
        }
      }
    });
    for (const h of this.holes) {
      if (!h.kind) continue;
      h.t -= dt;
      h.age += dt;
      if (h.t <= 0) h.kind = null;
    }
    this.env.players.forEach((_p, i) => {
      if (!this.env.input.pressed(i) || (this.stun[i] ?? 0) > 0) return;
      const ptr = this.env.input.primary(i);
      const pt = ptr ? { x: ptr.x, y: ptr.y } : null;
      const active = this.holes.filter((h) => h.owner === i && h.kind);
      if (!active.length) return;
      let hit: GrabHole | undefined;
      if (pt) {
        let best = Infinity;
        for (const h of active) {
          const d = Math.hypot(h.x - pt.x, h.y - pt.y);
          if (d < 58 && d < best) {
            best = d;
            hit = h;
          }
        }
      } else {
        hit = active.find((h) => h.kind === 'fish') ?? active[0];
      }
      if (!hit) return;
      // The mallet comes down where the thumb landed (or over the hole on pad).
      this.swings.push({ x: pt?.x ?? hit.x, y: pt?.y ?? hit.y - 18, t: 1, owner: i });
      if (hit.kind === 'fish') {
        this.scores[i] = (this.scores[i] ?? 0) + 1;
        this.env.audio.point();
        this.env.fx.splash(hit.x, hit.y - 4, '#e6f9ff', 11, 175);
        this.env.fx.ring(hit.x, hit.y + 2, '#e6f9ff', 26);
        this.env.fx.burst(hit.x, hit.y - 10, '#bfe9ff', 5, 90);
        this.env.fx.sparkle(hit.x, hit.y - 24, '#ffe37a', 4, 110);
        this.env.fx.scorePopup(hit.x, hit.y - 34, '+1', '#ffd24a', 21);
      } else {
        this.scores[i] = (this.scores[i] ?? 0) - 2;
        this.stun[i] = 0.9;
        this.env.audio.err();
        // A bomb is weight: shockwave, camera punch and a short freeze, not a
        // confetti puff. The ring and sparks carry the force outwards.
        this.env.fx.impact(hit.x, hit.y, { strength: 1.4, color: '#ff9a5c', freeze: 0.045 });
        this.env.fx.sparks(hit.x, hit.y - 6, -Math.PI / 2, 1.5, '#ffb066', 7, 200);
        this.env.fx.flash('#ff5a2a', 0.09);
        this.env.fx.scorePopup(hit.x, hit.y - 34, '-2', '#ff8a6a', 23);
      }
      hit.kind = null;
      hit.t = 0;
    });
  }

  draw(g: CanvasRenderingContext2D): void {
    drawArena(g, this.env, 'ground.beige', 'rgba(255,255,255,0.04)');
    const art = drawArenaArt(this.env, g, 'bg.handgrab');
    const zs = zones(this.env.arena, this.env.players.length);
    zs.forEach((z, i) => {
      if (!art) {
        g.strokeStyle = `${this.env.players[i]?.color ?? P[i]}`;
        g.globalAlpha = 0.28;
        g.lineWidth = 3;
        roundRect(g, z.x + 8, z.y + 8, z.w - 16, z.h - 16, 16);
        g.stroke();
        g.globalAlpha = 1;
      }
      text(g, `${this.env.players[i]?.name ?? ''}`, z.x + 34, z.y + 26, 14, this.env.players[i]?.color ?? P[i]!);
    });
    for (const h of this.holes) {
      if (!art) {
        g.fillStyle = '#0b1b26';
        g.beginPath();
        g.ellipse(h.x, h.y + 6, 38, 20, 0, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = 'rgba(160,220,240,0.3)';
        g.lineWidth = 3;
        g.stroke();
      }
      if (h.kind === 'fish') {
        // Unity-style tween choreography: snap up with an overshoot settle,
        // hold rock steady at the waterline, sink clean before it times out.
        // No idle float anywhere — a character only moves when told to.
        const t = Math.min(1, h.age / 0.16);
        let rise = 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
        if (h.t < 0.4) rise *= clamp(h.t / 0.4, 0, 1);
        spr(this.env, g, h.x, h.y - 6 - 10 * rise, 56 * (0.72 + 0.28 * Math.min(1, rise)), 'animal.duck');
      } else if (h.kind === 'bomb') {
        const t = Math.min(1, h.age / 0.13);
        let rise = 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
        if (h.t < 0.35) rise *= clamp(h.t / 0.35, 0, 1);
        spr(this.env, g, h.x, h.y - 4 - 7 * rise, 40 * (0.74 + 0.26 * Math.min(1, rise)), ['space.meteor', 'fx.flame']);
      }
    }
    // Swinging mallet over the hit: leans back, then snaps down onto the spot.
    for (const s of this.swings) {
      const k = Math.max(0, Math.min(1, s.t));
      const angle = -1.75 + (1 - k) * 2.0;
      drawMallet(
        g,
        s.x + 16,
        s.y + 30 - 26 * (1 - k),
        62,
        angle,
        this.env.players[s.owner]?.color ?? P[s.owner]!,
      );
    }
    this.env.players.forEach((_p, i) => {
      if ((this.stun[i] ?? 0) > 0) chip(g, 'STUNNED', zs[i]!.x + zs[i]!.w / 2, zs[i]!.y + zs[i]!.h - 26, '#ffb0a0');
    });
  }
}

interface GravPlayer {
  dist: number;
  up: boolean;
  hurt: number;
  done: boolean;
  y: number;
  /** Rail position 0..1 (ceiling..floor), eased — the swoop is the flip. */
  v: number;
}

/** Gravity Dash plays on its own corridor artwork, shipped in /public. */
const GRAV_ART_KEY = 'bg.gravitydash';

class Grav extends MiniGame {
  /** Distance down the track, re-read every frame: a meter. */
  scoreMeter = true;
  private racers: GravPlayer[] = [];
  private obstacles: { lane: number; at: number; side: number }[] = [];
  private finishDist = 620;

  reset(): void {
    this.racers = this.env.players.map(() => ({ dist: 0, up: false, hurt: 0, done: false, y: 0, v: 1 }));
    this.obstacles = [];
    this.racers.forEach((_r, lane) => {
      for (let k = 0; k < 7; k++) {
        this.obstacles.push({
          lane,
          at: 80 + k * 76 + this.env.rng.range(-18, 18),
          side: this.env.rng.chance(0.5) ? -1 : 1,
        });
      }
    });
    this.env.setHint('Tap to flip gravity · reach the finish');
  }

  update(dt: number): void {
    const a = this.env.arena;
    const n = this.racers.length;
    const band = a.h / n;
    this.racers.forEach((r, i) => {
      if (r.done) return;
      r.hurt = Math.max(0, r.hurt - dt);
      r.dist += (r.hurt > 0 ? 120 : 230) * dt;
      if (this.env.input.pressed(i)) {
        r.up = !r.up;
        this.env.audio.click();
      }
      for (const o of this.obstacles) {
        if (o.lane !== i) continue;
        // A racerside counts as the rail it has landed on, not the one it
        // left: mid-flight the racer is between rails and untouchable.
        const landedUp = r.v < 0.47;
        if (Math.abs(o.at - r.dist) < 13 && (o.side === -1 ? landedUp : !landedUp) && r.hurt <= 0) {
          r.hurt = 1;
          r.dist = Math.max(0, r.dist - 22);
          this.env.audio.err();
          // Spike hit: camera punch, radial burst, shockwave and a flash.
          const hx = a.x + 150 + r.dist;
          const hy = a.y + band * (i + 0.5);
          this.env.fx.impact(hx, hy, { strength: 1.4, color: '#ff7a5a', freeze: 0.04 });
          this.env.fx.flash('#ff3a1a', 0.18);
          this.env.fx.scorePopup(hx, hy - 26, 'OUCH!', '#ff8a6a', 22);
        }
      }
      // The racer glides between rails on an eased swoop instead of
      // teleporting, and holds dead level on its rail — no idle hover.
      const rail = r.up ? 0.26 : 0.74;
      r.v += (rail - r.v) * Math.min(1, dt * 7.5);
      r.y = a.y + band * i + band * r.v;
      this.scores[i] = Math.floor(r.dist);
      if (r.dist >= this.finishDist) {
        r.dist = this.finishDist;
        r.done = true;
        this.env.audio.win();
        // Finish line: confetti, flash, punch and a camera roll — the flag moment.
        const fx = a.x + 150 + this.finishDist;
        const fy = a.y + band * (i + 0.5);
        this.env.fx.confetti(fx, fy, 26);
        this.env.fx.flash('#ffffff', 0.2);
        this.env.fx.punch(0.04);
        this.env.fx.ring(fx, fy, this.env.players[i]?.color ?? P[i]!, 34);
        this.finish(rankList(this.scores), [...this.scores]);
      }
    });
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    const n = this.racers.length;
    const band = a.h / n;
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    const art = this.env.assets.get(GRAV_ART_KEY);
    if (art) {
      // The picture is drawn for the floor/ceiling split, so stretch it to the
      // field: its rails then land exactly on the band edges.
      g.drawImage(art, a.x, a.y, a.w, a.h);
      if (n > 2) {
        g.fillStyle = 'rgba(12,8,30,0.4)';
        for (let i = 1; i < n; i++) g.fillRect(a.x, a.y + band * i - 1, a.w, 2);
      }
    } else {
      for (let i = 0; i < n; i++) {
        const top = a.y + band * i;
        g.fillStyle = i % 2 === 0 ? '#122e44' : '#10293d';
        g.fillRect(a.x, top, a.w, band);
        g.fillStyle = 'rgba(120,220,255,0.08)';
        for (let x = a.x + 20; x < a.x + a.w; x += 46) g.fillRect(x, top + 10, 2, band - 20);
        g.strokeStyle = 'rgba(160,235,255,0.35)';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(a.x, top + 6);
        g.lineTo(a.x + a.w, top + 6);
        g.moveTo(a.x, top + band - 6);
        g.lineTo(a.x + a.w, top + band - 6);
        g.stroke();
      }
    }
    for (let i = 0; i < n; i++) {
      const top = a.y + band * i;
      for (const o of this.obstacles) {
        if (o.lane !== i) continue;
        const x = a.x + 150 + (o.at - (this.racers[i]?.dist ?? 0));
        if (x < a.x - 40 || x > a.x + a.w + 40) continue;
        const y = o.side === -1 ? top + 6 : top + band - 6;
        g.fillStyle = '#ff7755';
        g.beginPath();
        for (let k = 0; k < 6; k++) {
          const px = x - 18 + k * 7;
          const py = o.side === -1 ? y + (k % 2 === 0 ? 0 : 22) : y - (k % 2 === 0 ? 0 : 22);
          if (k === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.lineTo(x + 24, y);
        g.closePath();
        g.fill();
      }
      const r = this.racers[i];
      if (!r) continue;
      const px = a.x + 150 + r.dist;
      const color = this.env.players[i]?.color ?? P[i]!;
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.beginPath();
      g.ellipse(px, r.y + 14, 18, 7, 0, 0, Math.PI * 2);
      g.fill();
      token(this.env, g, i, px, r.y, 15, -Math.PI / 2 + Math.PI * clamp(r.v, 0, 1));
      if (r.hurt > 0) {
        g.strokeStyle = `rgba(255,255,255,${0.4 + Math.sin(r.hurt * 24) * 0.3})`;
        g.lineWidth = 3;
        g.beginPath();
        g.arc(px, r.y, 24, 0, Math.PI * 2);
        g.stroke();
      }
      text(g, `${Math.floor(r.dist)}m`, a.x + a.w - 24, top + 22, 13, color, 'right');
    }
    g.fillStyle = 'rgba(255,220,90,0.8)';
    for (let i = 0; i < n; i++) {
      const y = a.y + band * i;
      g.fillRect(a.x + 150 + this.finishDist, y + 8, 4, band - 16);
    }
    g.restore();
  }
}

interface FlyLane {
  y: number;
  vy: number;
  lanes: number;
  pipes: { x: number; gap: number; passed: boolean }[];
  timer: number;
  invuln: number;
}

class FlyGame extends MiniGame {
  private birds: FlyLane[] = [];
  private birdX = 0;

  reset(): void {
    const a = this.env.arena;
    this.birdX = a.x + 150;
    this.birds = this.env.players.map(() => ({
      y: 0,
      vy: 0,
      lanes: 0,
      pipes: [],
      timer: 0.5,
      invuln: 0,
    }));
    this.birds.forEach((_b, i) => {
      const band = a.h / this.birds.length;
      this.birds[i]!.y = a.y + band * (i + 0.5);
      this.birds[i]!.lanes = i;
    });
    this.env.setHint('Tap to flap · thread every gap');
  }

  update(dt: number): void {
    const a = this.env.arena;
    const n = this.birds.length;
    const band = a.h / n;
    this.birds.forEach((b, i) => {
      const top = a.y + band * i;
      const floor = top + band - 26;
      b.invuln = Math.max(0, b.invuln - dt);
      b.vy += 650 * dt;
      if (this.env.input.pressed(i)) {
        b.vy = -330;
        this.env.audio.click();
      }
      b.y += b.vy * dt;
      if (b.y < top + 24) {
        b.y = top + 24;
        b.vy = Math.max(0, b.vy);
      }
      if (b.y > floor) {
        b.y = floor;
        b.vy = -160;
      }
      b.timer -= dt;
      if (b.timer <= 0) {
        b.timer = 1.3 + this.env.rng.range(0, 0.5);
        b.pipes.push({ x: a.x + a.w + 40, gap: top + 50 + this.env.rng.range(0, band - 110), passed: false });
        // A new pipe pair spawns with a soft ring so the eye tracks the incoming
        // obstacle instead of a rectangle appearing at the screen edge.
        this.env.fx.ring(a.x + a.w + 40, top + band / 2, 'rgba(255,255,255,0.5)', 10);
      }
      for (const p of b.pipes) {
        p.x -= 190 * dt;
        if (!p.passed && p.x < this.birdX) {
          p.passed = true;
          this.scores[i] = (this.scores[i] ?? 0) + 1;
          this.env.audio.point();
          // Clean pass: a ring, a sparkle and a small punch — the reward for
          // threading the needle.
          this.env.fx.ring(this.birdX, b.y, '#8be36b', 22);
          this.env.fx.sparkle(this.birdX, b.y, '#fff2b0', 4, 100);
          this.env.fx.punch(0.005);
        }
        if (b.invuln <= 0 && Math.abs(p.x - this.birdX) < 48 && (b.y < p.gap - 70 || b.y > p.gap + 70)) {
          b.invuln = 1.2;
          this.scores[i] = Math.max(0, (this.scores[i] ?? 0) - 1);
          b.y = top + band * 0.5;
          b.vy = 0;
          this.env.audio.err();
          // Pipe hit: impact, shockwave, flash and a score popup.
          this.env.fx.impact(this.birdX, b.y, { strength: 1.3, color: '#ff7a5a', freeze: 0.04 });
          this.env.fx.flash('#ff3a1a', 0.16);
          this.env.fx.scorePopup(this.birdX, b.y - 26, '-1', '#ff8a6a', 22);
        }
      }
      b.pipes = b.pipes.filter((p) => p.x > a.x - 80);
      this.scores[i] = this.scores[i] ?? 0;
    });
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    const n = this.birds.length;
    const band = a.h / n;
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    const skies = ['#79d5ef', '#8be0e8', '#a8e6c8', '#ffe2a8'];
    for (let i = 0; i < n; i++) {
      const top = a.y + band * i;
      g.fillStyle = skies[i % skies.length]!;
      g.fillRect(a.x, top, a.w, band);
      g.fillStyle = 'rgba(255,255,255,0.35)';
      for (let k = 0; k < 5; k++) {
        const cx = a.x + ((k * 277 + i * 90) % a.w);
        g.beginPath();
        g.ellipse(cx, top + 38, 34, 12, 0, 0, Math.PI * 2);
        g.ellipse(cx + 26, top + 32, 24, 10, 0, 0, Math.PI * 2);
        g.fill();
      }
      g.strokeStyle = 'rgba(20,50,60,0.15)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(a.x, top + band);
      g.lineTo(a.x + a.w, top + band);
      g.stroke();
      const b = this.birds[i];
      if (!b) continue;
      for (const p of b.pipes) {
        const gapTop = p.gap - 70;
        const gapBot = p.gap + 70;
        const pipeW = 62;
        g.fillStyle = '#2f9e56';
        g.fillRect(p.x - pipeW / 2, top + 4, pipeW, gapTop - top - 4);
        g.fillRect(p.x - pipeW / 2, gapBot, pipeW, a.y + band * (i + 1) - gapBot - 4);
        g.fillStyle = '#46c471';
        g.fillRect(p.x - pipeW / 2 - 6, gapTop - 18, pipeW + 12, 18);
        g.fillRect(p.x - pipeW / 2 - 6, gapBot, pipeW + 12, 18);
      }
      g.save();
      g.translate(this.birdX, b.y);
      g.rotate(clamp(b.vy / 900, -0.5, 0.7));
      g.fillStyle = this.env.players[i]?.color ?? P[i]!;
      g.beginPath();
      g.ellipse(0, 0, 20, 15, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.75)';
      g.beginPath();
      g.ellipse(-5, -2, 9, 6, -0.6, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ffb84a';
      g.beginPath();
      g.moveTo(18, 0);
      g.lineTo(31, 5);
      g.lineTo(18, 10);
      g.closePath();
      g.fill();
      g.fillStyle = '#1a2630';
      g.beginPath();
      g.arc(10, -5, 2.6, 0, Math.PI * 2);
      g.fill();
      g.restore();
      if (b.invuln > 0) {
        g.strokeStyle = `rgba(255,255,255,${0.5 + Math.sin(b.invuln * 20) * 0.3})`;
        g.lineWidth = 3;
        g.beginPath();
        g.arc(this.birdX, b.y, 26, 0, Math.PI * 2);
        g.stroke();
      }
      text(g, `${this.scores[i] ?? 0}`, a.x + a.w - 22, top + 20, 15, '#0d3325', 'right');
    }
    g.restore();
  }
}

interface Pigeon {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  alive: boolean;
}

class PigeonGame extends MiniGame {
  private pigeons: Pigeon[] = [];
  private slings: { x: number; y: number }[] = [];
  private aim: { x: number; y: number }[] = [];
  private aiming: boolean[] = [];
  private cooldown: number[] = [];
  private proj = new Projectiles();

  reset(): void {
    this.slings = spawnPoints(this.env, this.env.players.length, 70);
    this.aim = this.env.players.map(() => ({ x: 0, y: -1 }));
    this.aiming = this.env.players.map(() => false);
    this.cooldown = this.env.players.map(() => 0);
    this.pigeons = [];
    this.proj = new Projectiles();
    for (let i = 0; i < 5; i++) this.spawnPigeon();
    this.env.setHint('Tap to aim · release to sling a pellet');
  }

  private spawnPigeon(): void {
    const a = this.env.arena;
    const left = this.env.rng.chance(0.5);
    this.pigeons.push({
      x: left ? a.x + 30 : a.x + a.w - 30,
      y: a.y + 70 + this.env.rng.range(0, a.h - 140),
      vx: (left ? 1 : -1) * (85 + this.env.rng.range(0, 50)),
      vy: this.env.rng.range(-25, 25),
      phase: this.env.rng.range(0, 6.28),
      alive: true,
    });
    // A new bird taking the air gets a soft ring so the flock reads as growing.
    this.env.fx.ring(left ? a.x + 30 : a.x + a.w - 30, this.pigeons[this.pigeons.length - 1]!.y, 'rgba(255,255,255,0.4)', 10);
  }

  update(dt: number): void {
    const a = this.env.arena;
    for (const p of this.pigeons) {
      p.x += p.vx * dt;
      // Straight-line cruise: direction changes come from events, not a sine.
      p.y += p.vy * dt;
      p.phase += dt;
      if (p.x < a.x - 50 || p.x > a.x + a.w + 50) p.alive = false;
      if (p.y < a.y + 30 || p.y > a.y + a.h - 30) p.vy *= -1;
    }
    this.pigeons = this.pigeons.filter((p) => p.alive);
    while (this.pigeons.length < 5) this.spawnPigeon();
    this.proj.update(dt, a, 0);
    for (const s of this.proj.shots) {
      for (const p of this.pigeons) {
        if (!p.alive) continue;
        if (Math.hypot(s.x - p.x, s.y - p.y) < 22) {
          p.alive = false;
          s.dead = true;
          this.scores[s.owner] = (this.scores[s.owner] ?? 0) + 1;
          this.env.audio.point();
          // Tag: burst, ring, sparkle and a floating +1 so every kill reads.
          this.env.fx.burst(p.x, p.y, '#e8e8f0', 12, 160);
          this.env.fx.ring(p.x, p.y, '#ffffff', 26);
          this.env.fx.sparkle(p.x, p.y - 10, '#ffe37a', 5, 110);
          this.env.fx.scorePopup(p.x, p.y - 26, '+1', '#ffd24a', 22);
          this.env.fx.punch(0.006);
        }
      }
    }
    this.env.players.forEach((_p, i) => {
      this.cooldown[i] = Math.max(0, (this.cooldown[i] ?? 0) - dt);
      const ptr = this.env.input.primary(i);
      if (ptr) {
        this.aiming[i] = true;
        const d = this.env.input.drag(i);
        if (Math.hypot(d.x, d.y) > 8) this.aim[i] = { x: d.x / Math.hypot(d.x, d.y), y: d.y / Math.hypot(d.x, d.y) };
      } else if (this.aiming[i]) {
        this.fire(i);
        this.aiming[i] = false;
      } else if (this.env.input.pressed(i)) {
        const st = this.env.input.stick(i);
        if (Math.hypot(st.x, st.y) > 0.2) this.aim[i] = { x: st.x / Math.hypot(st.x, st.y), y: st.y / Math.hypot(st.x, st.y) };
        this.fire(i);
      }
    });
  }

  private fire(i: number): void {
    if ((this.cooldown[i] ?? 0) > 0) return;
    this.cooldown[i] = 0.32;
    const s = this.slings[i] ?? this.slings[0]!;
    const dir = this.aim[i] ?? { x: 0, y: -1 };
    this.proj.spawn({
      x: s.x + dir.x * 26,
      y: s.y + dir.y * 26,
      vx: dir.x * 820,
      vy: dir.y * 820,
      owner: i,
      r: 5,
      life: 1.7,
      color: P[i] ?? C.gold,
    });
    this.env.audio.hit();
  }

  draw(g: CanvasRenderingContext2D): void {
    drawArena(g, this.env, 'ground.ice', 'rgba(255,255,255,0.16)');
    const a = this.env.arena;
    g.fillStyle = 'rgba(255,255,255,0.3)';
    for (let k = 0; k < 6; k++) {
      g.beginPath();
      g.ellipse(a.x + 120 + k * 210, a.y + 90 + (k % 2) * 60, 60, 18, 0, 0, Math.PI * 2);
      g.fill();
    }
    this.pigeons.forEach((p, idx) => {
      // A bird reads by pitch: it tips into its climb or dive and its wing
      // beat quickens while pulling up — never a flat sticker on a sine.
      const flap = Math.sin(p.phase * 12 + (p.vy < 0 ? 0.5 : 0));
      const pitch = clamp(p.vy / 240, -1, 1) * 0.4 + flap * 0.08;
      spr(this.env, g, p.x, p.y, 52, idx % 2 === 0 ? 'animal.parrot' : 'animal.owl', pitch);
    });
    this.proj.draw(g, this.env.assets);
    this.slings.forEach((s, i) => {
      const color = this.env.players[i]?.color ?? P[i]!;
      g.strokeStyle = '#6d4b2f';
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(s.x, s.y + 18);
      g.lineTo(s.x - 14, s.y - 16);
      g.moveTo(s.x, s.y + 18);
      g.lineTo(s.x + 14, s.y - 16);
      g.stroke();
      g.strokeStyle = '#c9b18a';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(s.x - 14, s.y - 16);
      g.lineTo(s.x + 14, s.y - 16);
      g.stroke();
      g.fillStyle = color;
      g.beginPath();
      g.arc(s.x, s.y + 20, 9, 0, Math.PI * 2);
      g.fill();
      if (this.aiming[i]) {
        const dir = this.aim[i]!;
        g.strokeStyle = color;
        g.globalAlpha = 0.6;
        g.setLineDash([8, 8]);
        g.beginPath();
        g.moveTo(s.x, s.y);
        g.lineTo(s.x + dir.x * 120, s.y + dir.y * 120);
        g.stroke();
        g.setLineDash([]);
        g.globalAlpha = 1;
      }
    });
  }
}

interface BallTarget {
  x: number;
  y: number;
  phase: number;
  r: number;
}

class BallShoot extends MiniGame {
  private turrets: { x: number; y: number; angle: number }[] = [];
  private targets: BallTarget[] = [];
  private cooldown: number[] = [];
  private proj = new Projectiles();

  reset(): void {
    const pts = spawnPoints(this.env, this.env.players.length, 90);
    this.turrets = pts.map((p, i) => ({ x: p.x, y: p.y, angle: (i / pts.length) * Math.PI * 2 }));
    this.targets = [];
    this.cooldown = this.env.players.map(() => 0);
    this.proj = new Projectiles();
    for (let i = 0; i < 6; i++) this.spawnTarget();
    this.env.setHint('Tap to fire · turrets sweep on their own');
  }

  private spawnTarget(): void {
    const a = this.env.arena;
    this.targets.push({
      x: a.x + 120 + this.env.rng.range(0, a.w - 240),
      y: a.y + 100 + this.env.rng.range(0, a.h - 200),
      phase: this.env.rng.range(0, 6.28),
      r: 22,
    });
    // New targets pop in with a ring so the board never feels empty.
    this.env.fx.ring(this.targets[this.targets.length - 1]!.x, this.targets[this.targets.length - 1]!.y, 'rgba(255,255,255,0.5)', 12);
  }

  update(dt: number): void {
    const a = this.env.arena;
    this.turrets.forEach((t, i) => {
      const st = this.env.input.stick(i);
      t.angle += (0.65 + st.x * 2.8) * dt;
      this.cooldown[i] = Math.max(0, (this.cooldown[i] ?? 0) - dt);
      if (this.env.input.pressed(i) && (this.cooldown[i] ?? 0) <= 0) {
        this.cooldown[i] = 0.22;
        this.proj.spawn({
          x: t.x + Math.cos(t.angle) * 34,
          y: t.y + Math.sin(t.angle) * 34,
          vx: Math.cos(t.angle) * 780,
          vy: Math.sin(t.angle) * 780,
          owner: i,
          r: 7,
          life: 1.4,
          color: this.env.players[i]?.color ?? P[i]!,
        });
        this.env.audio.hit();
      }
    });
    for (const t of this.targets) {
      t.phase += dt * 0.8;
      t.x += Math.cos(t.phase) * 26 * dt;
      t.y += Math.sin(t.phase * 1.3) * 34 * dt;
    }
    this.proj.update(dt, a, 1);
    for (const s of this.proj.shots) {
      for (const t of this.targets) {
        if (s.dead) continue;
        if (Math.hypot(s.x - t.x, s.y - t.y) < t.r + s.r) {
          s.dead = true;
          this.scores[s.owner] = (this.scores[s.owner] ?? 0) + 1;
          t.x = a.x + 120 + this.env.rng.range(0, a.w - 240);
          t.y = a.y + 100 + this.env.rng.range(0, a.h - 200);
          this.env.audio.point();
          // Pop: burst, ring, sparkle and a floating +1 at the target.
          this.env.fx.burst(t.x, t.y, '#ffd166', 14, 200);
          this.env.fx.ring(t.x, t.y, '#ffd166', 26);
          this.env.fx.sparkle(t.x, t.y, '#fff2b0', 5, 130);
          this.env.fx.scorePopup(t.x, t.y - 28, '+1', '#ffd24a', 22);
          this.env.fx.punch(0.006);
        }
      }
    }
  }

  draw(g: CanvasRenderingContext2D): void {
    drawArena(g, this.env, 'ground.road_grass', 'rgba(120,190,255,0.06)');
    this.targets.forEach((t, i) => {
      const pulse = 1 + Math.sin(t.phase * 4) * 0.08;
      g.save();
      g.translate(t.x, t.y);
      g.strokeStyle = i % 2 === 0 ? '#ffd166' : '#ff7a8a';
      g.lineWidth = 5;
      g.beginPath();
      g.arc(0, 0, t.r + 4, 0, Math.PI * 2);
      g.stroke();
      g.restore();
      spr(this.env, g, t.x, t.y, t.r * 2.1 * pulse, i % 2 === 0 ? 'prop.cone' : 'prop.star');
    });
    this.proj.draw(g, this.env.assets, this.env);
    this.turrets.forEach((t, i) => {
      const color = this.env.players[i]?.color ?? P[i]!;
      spr(this.env, g, t.x, t.y, 52, `tank.${['red', 'blue', 'green', 'yellow'][i] ?? 'red'}`, t.angle, i);
      text(g, `${this.scores[i] ?? 0}`, t.x, t.y - 36, 14, color);
    });
  }
}

interface FrogLane {
  pad: number;
  phase: number;
  jump: number;
  from: number;
  to: number;
}

class FrogJump extends MiniGame {
  private lanes: FrogLane[] = [];
  private padCount = 7;

  reset(): void {
    this.lanes = this.env.players.map(() => ({ pad: 0, phase: this.env.rng.range(0, 6.28), jump: 0, from: 0, to: 0 }));
    this.env.setHint('Tap when the meter hits the green zone');
  }

  private padX(_i: number, pad: number): number {
    const a = this.env.arena;
    return a.x + 90 + (pad / (this.padCount - 1)) * (a.w - 180);
  }

  update(dt: number): void {
    this.lanes.forEach((l, i) => {
      l.phase += dt * 2.1;
      l.jump = Math.max(0, l.jump - dt * 2.5);
      if (l.jump <= 0 && l.from !== l.to) {
        l.from = l.to;
      }
      if (!this.env.input.pressed(i)) return;
      const power = (Math.sin(l.phase) + 1) / 2;
      const reach = 55 + power * 210;
      const spacing = (this.env.arena.w - 180) / (this.padCount - 1);
      const diff = Math.abs(reach - spacing);
      if (diff < 62) {
        l.pad = Math.min(this.padCount - 1, l.pad + 1);
        this.scores[i] = (this.scores[i] ?? 0) + (diff < 26 ? 2 : 1);
        this.env.audio.point();
        l.from = i;
        l.to = l.pad;
        l.jump = 1;
        const lx = this.padX(i, l.pad);
        const ly = this.laneY(i);
        // Landing: a ring, a splash of green sparkles and a small punch. The
        // better the landing, the brighter the callout.
        this.env.fx.ring(lx, ly, '#8be36b', 18);
        this.env.fx.sparkle(lx, ly - 8, diff < 26 ? '#fff2b0' : '#c6ff9a', 6, 110);
        this.env.fx.punch(0.005);
        this.env.fx.burst(lx, ly, '#8be36b', 8, 120);
        if (diff < 26) {
          this.env.fx.scorePopup(lx, ly - 30, '+2', '#ffd24a', 22);
          this.env.fx.ring(lx, ly, '#ffd24a', 24);
        }
      } else {
        l.pad = Math.max(0, l.pad - 1);
        this.scores[i] = Math.max(0, (this.scores[i] ?? 0) - 1);
        this.env.audio.err();
        l.from = l.pad;
        l.to = l.pad;
        l.jump = 0.5;
        // Miss: a red ring and a floating -1 so the mistake is obvious.
        const lx = this.padX(i, Math.max(0, l.pad));
        const ly = this.laneY(i);
        this.env.fx.ring(lx, ly, '#ff6a5a', 20);
        this.env.fx.scorePopup(lx, ly - 28, '-1', '#ff8a6a', 20);
      }
      if (l.pad >= this.padCount - 1) {
        this.scores[i] = (this.scores[i] ?? 0) + 10;
        this.env.audio.win();
        const lx = this.padX(i, this.padCount - 1);
        const ly = this.laneY(i);
        // Finish: confetti, flash, punch and a ring — the flag moment.
        this.env.fx.confetti(lx, ly, 26);
        this.env.fx.flash('#ffffff', 0.18);
        this.env.fx.punch(0.03);
        this.env.fx.ring(lx, ly, '#ffe27e', 34);
        this.finish(rankList(this.scores), [...this.scores]);
      }
    });
  }

  private laneY(i: number): number {
    const band = this.env.arena.h / this.lanes.length;
    return this.env.arena.y + band * (i + 0.5);
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    g.fillStyle = '#2e7f8f';
    g.fillRect(a.x, a.y, a.w, a.h);
    g.fillStyle = 'rgba(12,80,96,0.28)';
    g.fillRect(a.x, a.y, a.w, a.h);
    g.strokeStyle = 'rgba(190,245,255,0.22)';
    g.lineWidth = 2;
    for (let k = 0; k < 20; k++) {
      g.beginPath();
      g.ellipse(a.x + 80 + ((k * 173) % (a.w - 160)), a.y + 40 + ((k * 97) % (a.h - 80)), 46, 8, 0, 0, Math.PI * 2);
      g.stroke();
    }
    this.lanes.forEach((l, i) => {
      const y = this.laneY(i);
      const top = a.y + (a.h / this.lanes.length) * i;
      const band = a.h / this.lanes.length;
      g.fillStyle = 'rgba(10,40,50,0.16)';
      g.fillRect(a.x, top, a.w, band);
      for (let p = 0; p < this.padCount; p++) {
        const px = this.padX(i, p);
        this.env.assets.draw(g, 'prop.grass', px, y + 14, 86);
        g.strokeStyle = p <= l.pad ? '#d6ff9a' : 'rgba(255,255,255,0.28)';
        g.lineWidth = 3;
        g.beginPath();
        g.ellipse(px, y + 16, 40, 18, 0, 0, Math.PI * 2);
        g.stroke();
        if (p === l.pad) {
          g.strokeStyle = '#fff3a8';
          g.lineWidth = 4;
          g.beginPath();
          g.ellipse(px, y + 16, 45, 21, 0, 0, Math.PI * 2);
          g.stroke();
        }
      }
      let fx = this.padX(i, l.pad);
      if (l.jump > 0) {
        const t = 1 - l.jump;
        const from = this.padX(i, l.from);
        const to = this.padX(i, l.to);
        fx = from + (to - from) * t;
      }
      const lift = Math.sin((1 - l.jump) * Math.PI) * 34;
      if (asset(this.env, g, 'animal.frog', fx, y - 10 - lift, 46)) {
      } else {
        g.fillStyle = '#7cd45a';
        g.beginPath();
        g.arc(fx, y - 10 - lift, 18, 0, Math.PI * 2);
        g.fill();
      }
      const power = (Math.sin(l.phase) + 1) / 2;
      const bx = a.x + 26 + (a.w - 52) * power;
      g.fillStyle = 'rgba(0,0,0,0.32)';
      g.fillRect(a.x + 20, top + band - 12, a.w - 40, 7);
      g.fillStyle = power > 0.4 && power < 0.62 ? '#8be36b' : (this.env.players[i]?.color ?? P[i]!);
      g.fillRect(a.x + 26, top + band - 10, (a.w - 52) * power, 4);
      text(g, `${this.scores[i] ?? 0}`, a.x + a.w - 20, top + 18, 12, '#ffffff', 'right');
      void bx;
    });
    g.restore();
  }
}

interface Bullet2 {
  x: number;
  y: number;
  vx: number;
  vy: number;
  owner: number;
  life: number;
}

interface Walker {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  angle: number;
  invuln: number;
}

class ZombieGame extends MiniGame {
  private walkers: Walker[] = [];
  private zombies: { x: number; y: number; r: number; speed: number }[] = [];
  private bullets: Bullet2[] = [];
  private spawn = 0;

  reset(): void {
    const pts = spawnPoints(this.env, this.env.players.length, 80);
    this.walkers = pts.map((p) => ({ x: p.x, y: p.y, vx: 0, vy: 0, r: 18, angle: 0, invuln: 0 }));
    this.zombies = [];
    this.bullets = [];
    this.spawn = 0;
    this.env.setHint('Tap to move and shoot · keep the horde away');
  }

  private spawnZombie(): void {
    const a = this.env.arena;
    const edge = this.env.rng.int(0, 3);
    const x = edge === 0 ? a.x - 20 : edge === 1 ? a.x + a.w + 20 : a.x + this.env.rng.range(0, a.w);
    const y = edge === 2 ? a.y - 20 : edge === 3 ? a.y + a.h + 20 : a.y + this.env.rng.range(0, a.h);
    this.zombies.push({ x, y, r: 16, speed: 45 + this.env.rng.range(0, 45) });
  }

  update(dt: number): void {
    const a = this.env.arena;
    this.spawn -= dt;
    if (this.spawn <= 0) {
      this.spawn = 0.7;
      if (this.zombies.length < 22) this.spawnZombie();
    }
    this.walkers.forEach((w, i) => {
      const st = this.env.input.stick(i);
      w.vx += st.x * 760 * dt;
      w.vy += st.y * 760 * dt;
      w.vx *= Math.max(0, 1 - 4.5 * dt);
      w.vy *= Math.max(0, 1 - 4.5 * dt);
      w.x = clamp(w.x + w.vx * dt, a.x + 20, a.x + a.w - 20);
      w.y = clamp(w.y + w.vy * dt, a.y + 20, a.y + a.h - 20);
      faceToward(w, w.vx, w.vy, dt, 20);
      w.invuln = Math.max(0, w.invuln - dt);
      if (this.env.input.pressed(i)) {
        this.bullets.push({
          x: w.x + Math.cos(w.angle) * 24,
          y: w.y + Math.sin(w.angle) * 24,
          vx: Math.cos(w.angle) * 700,
          vy: Math.sin(w.angle) * 700,
          owner: i,
          life: 1.2,
        });
        this.env.audio.hit();
      }
    });
    for (const b of this.bullets) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      for (const z of this.zombies) {
        if (z.r > 0 && Math.hypot(b.x - z.x, b.y - z.y) < 20) {
          z.r = -1;
          b.life = 0;
          this.scores[b.owner] = (this.scores[b.owner] ?? 0) + 1;
          this.env.audio.point();
          this.env.fx.burst(z.x, z.y, '#78c94a', 14, 180);
          this.env.fx.ring(z.x, z.y, '#8be36b', 24);
          this.env.fx.sparkle(z.x, z.y - 8, '#fff2b0', 4, 110);
          this.env.fx.scorePopup(z.x, z.y - 24, '+1', '#ffd24a', 22);
          this.env.fx.punch(0.006);
        }
      }
    }
    this.bullets = this.bullets.filter((b) => b.life > 0);
    this.zombies = this.zombies.filter((z) => z.r > 0);
    for (const z of this.zombies) {
      let target = -1;
      let bd = Infinity;
      this.walkers.forEach((w, i) => {
        const d = Math.hypot(w.x - z.x, w.y - z.y);
        if (d < bd) {
          bd = d;
          target = i;
        }
      });
      if (target >= 0) {
        const w = this.walkers[target]!;
        const d = Math.max(1, bd);
        z.x += ((w.x - z.x) / d) * z.speed * dt;
        z.y += ((w.y - z.y) / d) * z.speed * dt;
        if (bd < z.r + w.r && w.invuln <= 0) {
          w.invuln = 1.2;
          this.scores[target] = Math.max(0, (this.scores[target] ?? 0) - 2);
          w.vx = -((w.x - z.x) / d) * 420;
          w.vy = -((w.y - z.y) / d) * 420;
          z.r = -1;
          this.env.audio.err();
          this.env.fx.impact(w.x, w.y, { strength: 1.5, color: '#ff6a5a', dirX: (w.x - z.x) / d, dirY: (w.y - z.y) / d });
          this.env.fx.flash('#ff2a1a', 0.25);
          this.env.fx.scorePopup(w.x, w.y - 30, '-2', '#ff8a6a', 24);
          this.env.fx.shake(6);
          this.env.fx.hitStop(0.05);
        }
      }
    }
    this.zombies = this.zombies.filter((z) => z.r > 0);
  }

  draw(g: CanvasRenderingContext2D): void {
    drawArena(g, this.env, 'ground.gravel', 'rgba(190,220,120,0.05)');
    const a = this.env.arena;
    g.fillStyle = 'rgba(255,255,255,0.04)';
    for (let x = a.x + 40; x < a.x + a.w; x += 130) g.fillRect(x, a.y, 2, a.h);
    this.bullets.forEach((b) => {
      this.env.fx.trail(b.x - b.vx * 0.016, b.y - b.vy * 0.016, '#fff3b0', 3, 0.10);
      juicyBullet(this.env, g, b.x, b.y, 22, ['fx.spark'], Math.atan2(b.vy, b.vx), b.owner, b.life);
    });
    for (const z of this.zombies) {
      spr(this.env, g, z.x, z.y, z.r * 2.5, 'prop.alien', Math.sin(z.x) * 0.1);
    }
    this.walkers.forEach((w, i) => {
      juicyShooterChar(this.env, g, i, w.x, w.y, w.r * 2.8, w.angle, w.invuln);
      const color = this.env.players[i]?.color ?? P[i]!;
      g.strokeStyle = color;
      g.lineWidth = 5;
      g.shadowColor = color;
      g.shadowBlur = 6;
      g.beginPath();
      g.moveTo(w.x + Math.cos(w.angle) * 18, w.y + Math.sin(w.angle) * 18);
      g.lineTo(w.x + Math.cos(w.angle) * 38, w.y + Math.sin(w.angle) * 38);
      g.stroke();
      g.shadowBlur = 0;
      if (w.invuln > 0) {
        g.strokeStyle = 'rgba(255,255,255,0.6)';
        g.beginPath();
        g.arc(w.x, w.y, 26, 0, Math.PI * 2);
        g.stroke();
      }
    });
  }
}

interface BeeUnit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  state: 'free' | 'home';
  respawn: number;
}

class BeeCount extends MiniGame {
  private bees: BeeUnit[][] = [];
  private hives: { x: number; y: number }[] = [];
  private zs: { x: number; y: number; w: number; h: number }[] = [];

  reset(): void {
    this.zs = zones(this.env.arena, this.env.players.length);
    this.hives = this.zs.map((z) => ({ x: z.x + z.w / 2, y: z.y + z.h * 0.78 }));
    this.bees = this.zs.map((z, owner) =>
      Array.from({ length: 5 }, () => this.makeBee(z, owner)),
    );
    this.env.setHint('Tap a bee to send it home · most bees wins');
  }

private makeBee(z: { x: number; y: number; w: number; h: number }, _owner: number): BeeUnit {
    return {
      x: z.x + 30 + this.env.rng.range(0, z.w - 60),
      y: z.y + 30 + this.env.rng.range(0, z.h - 60),
      vx: this.env.rng.range(-35, 35),
      vy: this.env.rng.range(-35, 35),
      state: 'free',
      respawn: 0,
    };
  }

  update(dt: number): void {
    this.bees.forEach((list, owner) => {
      const z = this.zs[owner]!;
      list.forEach((b, bi) => {
        if (b.state === 'home') {
          b.respawn -= dt;
          if (b.respawn <= 0) {
            list[bi] = this.makeBee(z, owner);
            // A fresh bee leaving the hive gets a soft ring so the swarm reads as refilling.
            this.env.fx.ring(this.hives[owner]!.x, this.hives[owner]!.y, this.env.players[owner]?.color ?? P[owner]!, 14);
          }
          return;
        }
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.x < z.x + 24 || b.x > z.x + z.w - 24) {
          b.vx *= -1;
          b.x = clamp(b.x, z.x + 24, z.x + z.w - 24);
        }
        if (b.y < z.y + 24 || b.y > z.y + z.h - 24) {
          b.vy *= -1;
          b.y = clamp(b.y, z.y + 24, z.y + z.h - 24);
        }
        if (this.env.rng.chance(0.01)) {
          b.vx = this.env.rng.range(-40, 40);
          b.vy = this.env.rng.range(-40, 40);
        }
      });
      if (!this.env.input.pressed(owner)) return;
      const ptr = this.env.input.primary(owner);
      let pick = -1;
      if (ptr) {
        const free = list.filter((b) => b.state === 'free');
        pick = nearestIndex(ptr.x, ptr.y, free, 90);
        if (pick >= 0) {
          const bee = free[pick]!;
          bee.state = 'home';
          bee.respawn = 1.1;
          this.scores[owner] = (this.scores[owner] ?? 0) + 1;
          this.env.audio.point();
          this.env.fx.burst(bee.x, bee.y, '#ffd166', 10, 140);
          this.env.fx.ring(bee.x, bee.y, '#ffd166', 20);
          this.env.fx.sparkle(bee.x, bee.y - 8, '#fff2b0', 4, 110);
          this.env.fx.scorePopup(bee.x, bee.y - 26, '+1', '#ffd24a', 20);
          this.env.fx.punch(0.005);
        }
      }
    });
  }

  draw(g: CanvasRenderingContext2D): void {
    drawArena(g, this.env, 'ground.grass', 'rgba(255,255,255,0.08)');
    this.zs.forEach((z, i) => {
      const color = this.env.players[i]?.color ?? P[i]!;
      g.globalAlpha = 0.2;
      g.fillStyle = color;
      roundRect(g, z.x + 8, z.y + 8, z.w - 16, z.h - 16, 16);
      g.fill();
      g.globalAlpha = 1;
      const h = this.hives[i]!;
      g.fillStyle = '#b07828';
      g.beginPath();
      g.ellipse(h.x, h.y, 46, 30, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#e0a83a';
      for (let k = -1; k <= 1; k++) {
        g.beginPath();
        g.ellipse(h.x + k * 22, h.y - 12 + Math.abs(k) * 10, 18, 9, 0, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = '#3b2a12';
      g.beginPath();
      g.ellipse(h.x, h.y + 8, 9, 6, 0, 0, Math.PI * 2);
      g.fill();
      text(g, `${this.scores[i] ?? 0}`, z.x + z.w / 2, z.y + 30, 18, '#14300e');
      this.bees[i]!.forEach((b) => {
        if (b.state !== 'free') return;
        spr(this.env, g, b.x, b.y, 30, 'animal.owl', 0);
      });
    });
  }
}

interface ShufflePuck {
  x: number;
  y: number;
  vx: number;
  vy: number;
  owner: number;
  moving: boolean;
  /** Score band the puck last rested in, so a settle only rings once. */
  lastZone: number;
}

class Shuffle extends MiniGame {
  /** The badge is the value of the pucks at rest, recounted each frame. */
  scoreMeter = true;
  private pucks: ShufflePuck[] = [];
  private pulls: { player: number; sx: number; sy: number; x: number; y: number } | null = null;
  private throwsLeft: number[] = [];

  reset(): void {
    this.pucks = [];
    this.pulls = null;
    this.throwsLeft = this.env.players.map(() => 3);
    this.env.setHint('Tap behind, then release · park pucks in the scoring zones');
  }

  private startY(i: number): number {
    const a = this.env.arena;
    return a.y + (a.h / this.env.players.length) * (i + 0.5);
  }

  update(dt: number): void {
    const a = this.env.arena;
    for (const p of this.pucks) {
      if (!p.moving) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const damp = Math.max(0, 1 - 0.8 * dt);
      p.vx *= damp;
      p.vy *= damp;
      if (p.x > a.x + a.w - 20) {
        p.x = a.x + a.w - 20;
        p.vx *= -0.45;
      }
      if (p.x < a.x + 20) {
        p.x = a.x + 20;
        p.vx *= -0.45;
      }
      if (p.y < a.y + 20) {
        p.y = a.y + 20;
        p.vy *= -0.45;
      }
      if (p.y > a.y + a.h - 20) {
        p.y = a.y + a.h - 20;
        p.vy *= -0.45;
      }
      if (Math.hypot(p.vx, p.vy) < 8) {
        p.vx = 0;
        p.vy = 0;
        p.moving = false;
        this.zoneCallout(p, p.lastZone);
        p.lastZone = this.zoneScore(p.x);
      }
    }
    for (let i = 0; i < this.pucks.length; i++)
      for (let j = i + 1; j < this.pucks.length; j++) {
        const p = this.pucks[i]!;
        const q = this.pucks[j]!;
        if (!p.moving && !q.moving) continue;
        const dx = q.x - p.x;
        const dy = q.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d > 0 && d < 38) {
          const nx = dx / d;
          const ny = dy / d;
          const overlap = 38 - d;
          p.x -= nx * overlap * 0.5;
          p.y -= ny * overlap * 0.5;
          q.x += nx * overlap * 0.5;
          q.y += ny * overlap * 0.5;
          const rel = (q.vx - p.vx) * nx + (q.vy - p.vy) * ny;
          if (rel < 0) {
            p.vx += rel * nx * 0.9;
            p.vy += rel * ny * 0.9;
            q.vx -= rel * nx * 0.9;
            q.vy -= rel * ny * 0.9;
          }
          this.env.audio.bounce();
        }
      }
    this.env.players.forEach((_p, i) => {
      const cpu = this.env.input.isBot(i);
      // A CPU seat gets the shared synthetic pointer, but that one aims wherever
      // the brain wanders — into its own wall, scoring nothing all round. Give
      // the machine its own throw aimed up the table at the scoring bands.
      const ptr = cpu ? undefined : this.env.input.primary(i);
      const moving = this.pucks.some((p) => p.owner === i && p.moving);
      let hx = 0;
      let hy = 0;
      let held = false;
      if (ptr) {
        hx = ptr.x;
        hy = ptr.y;
        held = true;
      } else if (cpu && this.env.input.down(i)) {
        const d = this.env.input.drag(i);
        const len = Math.hypot(d.x, d.y);
        if (len > 20) {
          // Full-length pull, vertical spread taken from the brain's flick.
          const spread = clamp(d.y / len, -0.7, 0.7);
          hx = 150 * Math.cos(spread);
          hy = 150 * Math.sin(spread);
          held = true;
        }
      }
      if (held) {
        if (!this.pulls || this.pulls.player !== i) {
          this.pulls = { player: i, sx: ptr ? hx : 0, sy: ptr ? hy : 0, x: hx, y: hy };
        }
        this.pulls.x = hx;
        this.pulls.y = hy;
      } else if (this.pulls && this.pulls.player === i) {
        if (!moving && (this.throwsLeft[i] ?? 0) > 0) this.launch(i, this.pulls.sx, this.pulls.sy, this.pulls.x, this.pulls.y);
        this.pulls = null;
      }
    });
    this.scores = this.env.players.map((_p, i) => this.pucks.filter((p) => p.owner === i).reduce((sum, p) => sum + this.zoneScore(p.x), 0));
    const allDone = this.throwsLeft.every((t) => t <= 0) && this.pucks.every((p) => !p.moving);
    if (allDone) this.finish(rankList(this.scores), [...this.scores]);
  }

  private zoneScore(x: number): number {
    const a = this.env.arena;
    const d = a.x + a.w - x;
    if (d < 90) return 100;
    if (d < 170) return 70;
    if (d < 260) return 40;
    if (d < 360) return 15;
    return 0;
  }

  /** A puck that just came to rest in a scoring band: ring, sparkles, punch. */
  private zoneCallout(p: ShufflePuck, prev: number): void {
    const score = this.zoneScore(p.x);
    if (score <= 0 || score === prev) return;
    const color = this.env.players[p.owner]?.color ?? P[p.owner]!;
    this.env.fx.ring(p.x, p.y, color, 18);
    this.env.fx.sparkle(p.x, p.y - 8, '#fff2b0', 4, 100);
    this.env.fx.punch(0.004);
    this.env.fx.scorePopup(p.x, p.y - 24, `+${score}`, '#ffe37a', 20);
  }

  private launch(i: number, sx: number, sy: number, x: number, y: number): void {
    const dx = x - sx;
    const dy = y - sy;
    const len = Math.hypot(dx, dy);
    if (len < 16) return;
    this.throwsLeft[i] = (this.throwsLeft[i] ?? 0) - 1;
    const puck: ShufflePuck = {
      x: this.env.arena.x + 70,
      y: this.startY(i),
      vx: (dx / len) * Math.min(1, len / 180) * 980,
      vy: (dy / len) * Math.min(1, len / 180) * 980,
      owner: i,
      moving: true,
      lastZone: 0,
    };
    this.pucks.push(puck);
    this.env.audio.bounce();
    // A puck leaving the deck: a ring at the launch point and a small punch.
    this.env.fx.ring(this.env.arena.x + 70, this.startY(i), this.env.players[i]?.color ?? P[i]!, 14);
    this.env.fx.punch(0.004);
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    drawArena(g, this.env, 'ground.beige_red', 'rgba(255,235,200,0.06)');
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    g.fillStyle = 'rgba(255,230,180,0.13)';
    for (let x = a.x; x < a.x + a.w; x += 34) g.fillRect(x, a.y, 2, a.h);
    const bands = [
      { d: 360, color: 'rgba(255,255,255,0.08)', label: '15' },
      { d: 260, color: 'rgba(255,230,140,0.11)', label: '40' },
      { d: 170, color: 'rgba(255,190,90,0.16)', label: '70' },
      { d: 90, color: 'rgba(255,150,70,0.25)', label: '100' },
    ];
    for (const b of bands) {
      g.fillStyle = b.color;
      g.fillRect(a.x + a.w - b.d, a.y, b.d, a.h);
    }
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.lineWidth = 2;
    for (const b of bands) {
      g.beginPath();
      g.moveTo(a.x + a.w - b.d, a.y);
      g.lineTo(a.x + a.w - b.d, a.y + a.h);
      g.stroke();
      text(g, b.label, a.x + a.w - b.d / 2, a.y + 18, 12, '#fff6dd');
    }
    g.restore();
    this.pucks.forEach((p) => {
      spr(this.env, g, p.x, p.y, 46, `chip.${['red', 'blue', 'green', 'yellow'][p.owner] ?? 'red'}`, 0, p.owner);
    });
    this.env.players.forEach((p, i) => {
      text(g, `${p.name[0]} ${this.throwsLeft[i] ?? 0}`, a.x + 75, this.startY(i) - 28, 12, p.color);
    });
    if (this.pulls) {
      const i = this.pulls.player;
      g.strokeStyle = this.env.players[i]?.color ?? P[i]!;
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(this.pulls.sx, this.pulls.sy);
      g.lineTo(this.pulls.x, this.pulls.y);
      g.stroke();
      g.beginPath();
      g.arc(this.pulls.x, this.pulls.y, 9, 0, Math.PI * 2);
      g.stroke();
    }
    text(g, 'SHUFFLEBOARD', a.x + a.w / 2, a.y + 16, 13, 'rgba(255,255,255,0.5)');
    void chip;
  }
}

export const arcadeGames: GameDef[] = [
  {
    id: 'snake',
    name: 'Number Trail',
    blurb: 'Collect learning tokens and grow your trail without collisions.',
    tags: ['ARCADE'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'stick',
    duration: 55,
    instructions: ['Tap left or right to steer.', 'Collect lesson tokens to grow your trail.', 'Avoid walls and other trails.', 'The longest trail wins when time runs out.'],
    icon: 'animal.snake',
    create: () => new SnakeGame(),
  },
  {
    id: 'handgrab',
    name: 'Grab and Count',
    blurb: 'Snatch fish, dodge the bombs.',
    tags: ['REFLEX'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 40,
    instructions: ['Fish pop out of your holes.', 'Tap them before they duck away.', 'Bombs cost two points and stun you.', 'Winner: the most fish snatched at time-up.'],
    icon: 'animal.duck',
    create: () => new HandGrab(),
  },
  {
    id: 'grav',
    name: 'Gravity Guess',
    blurb: 'Flip between floor and ceiling.',
    tags: ['RACE'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 45,
    instructions: ['You race forward automatically.', 'Tap to flip gravity.', 'Dodge the red spikes on both walls.', 'Winner: the furthest metre count with the most flips.'],
    icon: 'space.ship_green',
    create: () => new Grav(),
  },
  {
    id: 'fly',
    name: 'Flying Count',
    blurb: 'Flap through an endless pipe yard.',
    tags: ['ARCADE'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 50,
    instructions: ['Tap to flap upward.', 'Thread the gap in each pipe pair.', 'A hit costs a point and resets your height.', 'Winner: the most clean pipes passed at time-up.'],
    icon: 'animal.parrot',
    create: () => new FlyGame(),
  },
  {
    id: 'pigeon',
    name: 'Target Letters',
    blurb: 'Sling pellets at swooping birds.',
    tags: ['PRECISION'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'drag',
    duration: 45,
    instructions: ['Tap away from the target to aim.', 'Release to fire along your tap.', 'Every pigeon is one point.', 'Winner: the most pigeons tagged before the clock dies.'],
    icon: 'animal.owl',
    create: () => new PigeonGame(),
  },
  {
    id: 'ballshoot',
    name: 'Color Ball',
    blurb: 'Sweep a turret and pop targets.',
    tags: ['ARCADE'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 40,
    instructions: ['Turrets sweep automatically.', 'Tap a side to steer.', 'Tap to fire at the rings.', 'Winner: the most ring hits at time-up.'],
    icon: 'tank.red',
    create: () => new BallShoot(),
  },
  {
    id: 'frogjump',
    name: 'Frog Counts',
    blurb: 'Time a leap from lily pad to lily pad.',
    tags: ['REFLEX'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 45,
    instructions: ['Tap to lock the jump meter.', 'Land close to the green zone.', 'Reach the last pad first.', 'Winner: the first frog to land the last pad.'],
    icon: 'animal.frog',
    create: () => new FrogJump(),
  },
  {
    id: 'zombie',
    name: 'Veggie Sort',
    blurb: 'Run and shoot before the horde arrives.',
    tags: ['ARENA'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'stick',
    duration: 50,
    instructions: ['Tap a side to move.', 'Tap to fire where you face.', 'Each zombie is one point; contact hurts.', 'Winner: the highest zombie count left standing.'],
    icon: 'character.green',
    create: () => new ZombieGame(),
  },
  {
    id: 'beecount',
    name: 'Counting Bees',
    blurb: 'Round up your own buzzing swarm.',
    tags: ['ARCADE'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 40,
    instructions: ['Bees wander through your garden.', 'Tap a bee to send it to your hive.', 'Collected bees score one each.', 'Winner: the most bees homed at time-up.'],
    icon: 'animal.bear',
    create: () => new BeeCount(),
  },
  {
    id: 'shuffle',
    name: 'Shuffle Sort',
    blurb: 'Slide three pucks into the scoring end.',
    tags: ['PRECISION'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'drag',
    duration: 50,
    instructions: ['Tap behind, then release to slide.', 'Farther taps hit harder.', 'Park pucks in the 70 and 100 bands.', 'Winner: the highest band score at time-up.'],
    icon: 'sports.puck',
    create: () => new Shuffle(),
  },
];

void animalIndex;
void laneRects;
void C;
