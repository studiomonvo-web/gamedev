import { C, clamp, fillRound, text } from '../core/draw';
import { chip, drawArena, drawArenaArt, spawnPoints } from '../core/kit';
import { MiniGame, type BotIntent, type GameDef } from '../core/types';
import { haptic } from '../core/haptics';
import { body, collideCircles, driveBody, integrate, type Body } from './common';
import { drawChar, drawRollingBall, spr } from './shared';

const P = ['#e84c4c', '#3d7dff', '#36c46a', '#ffc02e'];

class Sumo extends MiniGame {
  /** The badge is how close a wrestler is to the edge: pressure, not points. */
  scoreMeter = true;
  private bodies: Body[] = [];
  // The dohyo is a circle in the artwork, but the artwork is stretched to the
  // arena, so the game boundary is an ellipse that matches it pixel for pixel.
  private ring = { x: 0, y: 0, rx: 0, ry: 0 };
  /** Safe dohyo tightens through the bout; artwork remains the fixed outer bale. */
  private ringScale = 1;
  private shrinkStage = 0;
  /** Wrestlers already out, most recent first. */
  private order: number[] = [];
  /** Seconds spent over the bale — a short grace lets a fast wrestler step back in. */
  private teeter: number[] = [];
  /** Falling-over animation for the losers. */
  private tip: number[] = [];
  /** Seats committed to their walk home after stepping over the danger mark. */
  private recovers: boolean[] = [];
  /** Stops the bump sound machine-gunning while two wrestlers lean on each other. */
  private bump = 0;
  /** Winner held back a beat so the final ring-out can be watched. */
  private winner = -1;
  private crown = 0;
  /** Drives the sideways sweep so locked wrestlers break apart naturally. */
  private swayT = 0;
  /** Attack timer: 0 idle, 0.62 full cycle; holding can unlock a heavy shove. */
  private attack: number[] = [];
  /** Peak hold duration captured before a pointer is released. */
  private attackPower: number[] = [];
  /** Targets already hit during the current attack, preventing multi-hit spam. */
  private attackHits: Set<number>[] = [];

  /** Distance from the dohyo centre where 1 is the straw bale. */
  private ringDist(b: Body): number {
    return Math.hypot((b.x - this.ring.x) / (this.ring.rx * this.ringScale), (b.y - this.ring.y) / (this.ring.ry * this.ringScale));
  }

  /** A wrestler is out once their body clears the bale, not just their toe. */
  private limit(b: Body): number {
    return 1 - (b.r * 0.55) / Math.min(this.ring.rx * this.ringScale, this.ring.ry * this.ringScale);
  }

  reset(): void {
    const a = this.env.arena;
    const n = this.env.players.length;
    this.ring = { x: a.x + a.w * 0.504, y: a.y + a.h * 0.494, rx: a.w * 0.217, ry: a.h * 0.369 };
    this.ringScale = 1;
    this.shrinkStage = 0;
    this.bodies = this.env.players.map((p, i) => body(0, 0, 32 + (i === 3 ? 2 : 0), p.color));
    // Spawn on the sand, evenly around the middle. The old arena-corner spawns sat
    // outside the bale, so every wrestler was called out before the first step.
    this.bodies.forEach((b, i) => {
      const ang = (i / n) * Math.PI * 2;
      b.x = this.ring.x + Math.cos(ang) * this.ring.rx * 0.55;
      b.y = this.ring.y + Math.sin(ang) * this.ring.ry * 0.55;
      b.angle = Math.atan2(this.ring.y - b.y, this.ring.x - b.x);
    });
    this.order = [];
    this.teeter = this.bodies.map(() => 0);
    this.tip = this.bodies.map(() => 0);
    // A rematch must forget who was walking home when the last round ended.
    this.recovers = this.bodies.map(() => false);
    this.bump = 0;
    this.winner = -1;
    this.crown = 0;
    this.attack = this.bodies.map(() => 0);
    this.attackPower = this.bodies.map(() => 0);
    this.attackHits = this.bodies.map(() => new Set<number>());
    this.env.setHint('Tap to shove · hold to charge · the dohyo closes in');
  }

  update(dt: number): void {
    if (this.env.over) return;
    this.bump = Math.max(0, this.bump - dt);
    this.swayT += dt;
    const progress = clamp(this.env.elapsed / Math.max(1, this.env.elapsed + this.env.timeLeft), 0, 1);
    const closing = clamp((progress - 0.08) / 0.84, 0, 1);
    const easedClosing = closing * closing * (3 - 2 * closing);
    this.ringScale = 1 - easedClosing * 0.26;
    const stage = Math.min(3, Math.floor(easedClosing * 4));
    if (stage > this.shrinkStage) {
      this.shrinkStage = stage;
      this.env.audio.countdown(1);
      this.env.fx.flash('#ff5fa8', 0.11);
      this.env.fx.ring(this.ring.x, this.ring.y, '#ff5fa8', Math.min(this.ring.rx, this.ring.ry) * this.ringScale);
      this.env.setHint('The dohyo is closing · step back toward the middle');
    }
    // Decided: stop calling ring-outs and let the fall plus the dust play out.
    const settled = this.winner >= 0;

    this.bodies.forEach((b, i) => {
      if (!b.alive) {
        // Losers keep sliding into the sand instead of freezing mid-air.
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        const damp = Math.max(0, 1 - 5 * dt);
        b.vx *= damp;
        b.vy *= damp;
        this.tip[i] = Math.min(1, (this.tip[i] ?? 0) + dt * 4.5);
        return;
      }
      const st = this.env.input.stick(i);
      const held = this.env.input.pressed(i);
      const timer = this.attack[i] ?? 0;
      if (timer <= 0 && held) {
        this.attack[i] = 0.62;
        this.attackPower[i] = 0;
        this.attackHits[i]?.clear();
        this.env.audio.whoosh();
        this.env.fx.ring(b.x, b.y, b.color, 18);
      }
      if ((this.attack[i] ?? 0) > 0) {
        this.attack[i] = Math.max(0, (this.attack[i] ?? 0) - dt);
        if (this.env.input.down(i)) {
          this.attackPower[i] = Math.max(this.attackPower[i] ?? 0, this.env.input.holdTime(i));
        }
        const age = 0.62 - (this.attack[i] ?? 0);
        const lightWindow = age >= 0.17 && age <= 0.30;
        const heavyWindow = (this.attackPower[i] ?? 0) >= 0.34 && age >= 0.37 && age <= 0.50;
        if (lightWindow || heavyWindow) {
          const len = Math.hypot(st.x, st.y);
          const dx = len > 0.2 ? st.x / len : Math.cos(b.angle);
          const dy = len > 0.2 ? st.y / len : Math.sin(b.angle);
          const lunge = heavyWindow ? 2500 : 1650;
          b.vx += dx * lunge * dt;
          b.vy += dy * lunge * dt;
        }
      }
      driveBody(b, this.env, i, 1300, dt, 2.6);
    });

    if (!settled) {
      // Body checks. Mass follows size, and leaning into the other wrestler keeps
      // shoving every frame — that is what actually walks somebody to the bale.
      for (let i = 0; i < this.bodies.length; i++) {
        for (let j = i + 1; j < this.bodies.length; j++) {
          const a = this.bodies[i]!;
          const c = this.bodies[j]!;
          if (!a.alive || !c.alive) continue;
          const dx = c.x - a.x;
          const dy = c.y - a.y;
          const d = Math.hypot(dx, dy);
          const min = a.r + c.r;
          if (d === 0 || d >= min) continue;
          const nx = dx / d;
          const ny = dy / d;
          const ma = a.r * a.r;
          const mc = c.r * c.r;
          const total = ma + mc;
          const overlap = min - d;
          // The lighter wrestler is the one that gives ground.
          a.x -= nx * overlap * (mc / total);
          a.y -= ny * overlap * (mc / total);
          c.x += nx * overlap * (ma / total);
          c.y += ny * overlap * (ma / total);
          const rel = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny;
          if (rel < 0) {
            const imp = (-1.55 * rel) / (1 / ma + 1 / mc);
            a.vx -= (imp * nx) / ma;
            a.vy -= (imp * ny) / ma;
            c.vx += (imp * nx) / mc;
            c.vy += (imp * ny) / mc;
          }
          // Steering into the contact wins the push, steering away loses it.
          const sa = this.env.input.stick(i);
          const sc = this.env.input.stick(j);
          const lean = (sa.x * nx + sa.y * ny - sc.x * nx - sc.y * ny) * 520 * dt;
          a.vx -= nx * lean;
          a.vy -= ny * lean;
          c.vx += nx * lean;
          c.vy += ny * lean;
          // Tap lands early; holding unlocks a slower, much heavier shoulder.
          const ageA = 0.62 - (this.attack[i] ?? 0);
          const ageC = 0.62 - (this.attack[j] ?? 0);
          const heavyA = (this.attackPower[i] ?? 0) >= 0.34 && ageA >= 0.37 && ageA <= 0.50;
          const heavyC = (this.attackPower[j] ?? 0) >= 0.34 && ageC >= 0.37 && ageC <= 0.50;
          const activeA = (ageA >= 0.17 && ageA <= 0.30) || heavyA;
          const activeC = (ageC >= 0.17 && ageC <= 0.30) || heavyC;
          if (d < min + 30 && activeA && !this.attackHits[i]?.has(j)) {
            this.attackHits[i]?.add(j);
            const shove = ((heavyA ? 1160 : 620) + Math.hypot(a.vx, a.vy) * (heavyA ? 0.34 : 0.2)) * (this.env.input.isBot(i) ? 0.82 : 1);
            c.vx += nx * shove;
            c.vy += ny * shove;
            this.hitFeedback((a.x + c.x) / 2, (a.y + c.y) / 2, nx, ny, shove, heavyA);
          }
          if (d < min + 30 && activeC && !this.attackHits[j]?.has(i)) {
            this.attackHits[j]?.add(i);
            const shove = ((heavyC ? 1160 : 620) + Math.hypot(c.vx, c.vy) * (heavyC ? 0.34 : 0.2)) * (this.env.input.isBot(j) ? 0.82 : 1);
            a.vx -= nx * shove;
            a.vy -= ny * shove;
            this.hitFeedback((a.x + c.x) / 2, (a.y + c.y) / 2, -nx, -ny, shove, heavyC);
          }
          if (rel < -220 && this.bump <= 0) {
            this.bump = 0.18;
            this.env.audio.thud();
            this.env.fx.burst((a.x + c.x) / 2, (a.y + c.y) / 2, '#fff1c9', 4, 130);
            haptic('light');
          }
        }
      }

      // Ring-out last, so a shove in this frame is what tips somebody over.
      for (let i = 0; i < this.bodies.length; i++) {
        const b = this.bodies[i]!;
        if (!b.alive) continue;
        if (this.ringDist(b) > this.limit(b)) {
          // Only an outward drift counts toward a ring-out. A wrestler already
          // stepping back toward the middle is recovering, not leaving, so a
          // shove that pushed them over the bale cannot eliminate them while
          // they are visibly walking back in.
          const ox = b.x - this.ring.x;
          const oy = b.y - this.ring.y;
          const ol = Math.hypot(ox, oy) || 1;
          const outward = (b.vx * ox + b.vy * oy) / ol;
          if (outward > 40 || (this.shrinkStage > 0 && outward > -55)) this.teeter[i] = (this.teeter[i] ?? 0) + dt;
          else this.teeter[i] = Math.max(0, (this.teeter[i] ?? 0) - dt * 2);
          if ((this.teeter[i] ?? 0) > 0.6) {
            this.knockOut(i);
            if (this.env.over) return;
          }
        } else if ((this.teeter[i] ?? 0) > 0) {
          if ((this.teeter[i] ?? 0) > 0.1) this.env.fx.sparkle(b.x, b.y, '#ffe37a', 5, 120);
          this.teeter[i] = 0;
        }
      }
    }

    // How well each wrestler holds the ring: full at the middle, empty at the bale.
    this.scores = this.bodies.map((b) => (b.alive ? Math.round(100 * clamp(1 - this.ringDist(b) / this.limit(b), 0, 1)) : 0));

    if (settled) {
      this.crown -= dt;
      if (this.crown <= 0) this.finishWith([this.winner, ...this.order]);
    }
  }

  private hitFeedback(x: number, y: number, dirX: number, dirY: number, force: number, heavy: boolean): void {
    this.env.audio.thud();
    this.env.fx.impact(x, y, {
      strength: clamp(force / (heavy ? 960 : 840), 0.75, heavy ? 1.4 : 0.95),
      color: heavy ? '#ff5fa8' : '#ffe37a',
      dirX,
      dirY,
      freeze: heavy ? 0.055 : 0.022,
    });
    this.env.fx.burst(x, y, heavy ? '#ff92c7' : '#e8d3a4', heavy ? 14 : 6, heavy ? 220 : 145);
    if (heavy) {
      this.env.fx.shake(4.4);
      this.env.fx.scorePopup(x, y - 36, 'POWER!', '#ff5fa8', 26);
      haptic('medium');
    } else {
      haptic('light');
    }
  }

  private knockOut(i: number): void {
    const b = this.bodies[i]!;
    const slam = Math.hypot(b.vx, b.vy) > 330;
    b.alive = false;
    b.vx *= 0.6;
    b.vy *= 0.6;
    this.order.unshift(i);
    this.tip[i] = 0;
    this.teeter[i] = 0;
    const { audio, fx } = this.env;
    audio.hit();
    audio.thud();
    fx.burst(b.x, b.y, '#e8d3a4', 16, 240);
    fx.ring(b.x, b.y, '#ff6a4a', 34);
    fx.shock(b.x, b.y, '#fff6d8', 50);
    fx.scorePopup(b.x, b.y - 30, slam ? 'SLAM!' : 'OUT!', '#ffe37a', 34);
    fx.hitStop(0.08);
    fx.shake(7);
    haptic('heavy');
    if (this.bodies.filter((x) => x.alive).length <= 1) {
      this.winner = this.bodies.findIndex((x) => x.alive);
      this.crown = 0.42;
      // Nobody left (a double ring-out): the last one out still ends up on top.
      if (this.winner < 0) this.winner = this.order[0]!;
    }
  }

  /**
   * Placement points for the card. The live HUD number is the ring meter, so a
   * meter reading of 0 never decides the round on its own.
   */
  private finishWith(ranking: number[]): void {
    // A double ring-out can hand the same wrestler to the list twice, and the
    // result card needs every player exactly once.
    const order = ranking.filter((p, k) => p >= 0 && p < this.bodies.length && ranking.indexOf(p) === k);
    for (let i = 0; i < this.bodies.length; i++) if (!order.includes(i)) order.push(i);
    const n = order.length;
    const pts = this.bodies.map(() => 0);
    order.forEach((p, k) => {
      pts[p] = (n - k) * 100;
    });
    this.finish(order, pts);
  }

  onTimeUp(): void {
    const inside = this.bodies
      .map((b, i) => ({ b, i }))
      .filter((e) => e.b.alive)
      .sort((a, c) => this.ringDist(a.b) - this.ringDist(c.b))
      .map((e) => e.i);
    // Clock beat the ring-outs: whoever is nearest the middle holds the dohyo.
    this.finishWith([...inside, ...this.order]);
  }

  /**
   * CPU wrestler: a duel has a rhythm — square up, close in, shove in the
   * exchange, and step back toward the middle the moment the bale getsclose.
   */
  bot(player: number): BotIntent | null {
    const me = this.bodies[player];
    if (!me || !me.alive || this.winner >= 0) return null;
    const dOwn = this.ringDist(me);
    // Recovery with commitment: crossing the danger mark hands the seat over
    // to the walk home until it is genuinely deep inside again — a plain
    // threshold hovers forever on the line it straddles, a committed walk
    // finishes what it started.
    if (dOwn > 0.6) this.recovers[player] = true;
    else if (dOwn < 0.38) this.recovers[player] = false;
    if (this.recovers[player]) {
      const dx = this.ring.x - me.x;
      const dy = this.ring.y - me.y;
      const len = Math.hypot(dx, dy) || 1;
      return { x: dx / len, y: dy / len };
    }
    // The nearest standing rival decides the bout — but the human gets first
    // call: a party CPU should challenge the player, not wrestle its twin.
    let foe: Body | undefined;
    let best = Infinity;
    for (const other of this.bodies) {
      if (other === me || !other.alive) continue;
      const gap = Math.hypot(other.x - me.x, other.y - me.y);
      if (gap < best) {
        best = gap;
        foe = other;
      }
    }
    if (foe && player !== 0) {
      const hero = this.bodies[0]!;
      if (hero.alive) {
        const gap = Math.hypot(hero.x - me.x, hero.y - me.y);
        if (gap < best * 1.35) {
          best = gap;
          foe = hero;
        }
      }
    }
    if (!foe) return { x: 0, y: 0 };
    const touching = best < me.r + foe.r + 34;
    if (!touching) {
      // Approach on two legs: from far away, walk to a face-off point between
      // the middle and the rival so the duel reads clean; close in, walk
      // straight at the rival so it always ends in a real exchange.
      const reach = best < 190;
      const px = reach ? foe.x : this.ring.x + (foe.x - this.ring.x) * 0.42;
      const py = reach ? foe.y : this.ring.y + (foe.y - this.ring.y) * 0.42;
      const dx = px - me.x;
      const dy = py - me.y;
      const len = Math.hypot(dx, dy) || 1;
      const step = Math.min(1, (best - (me.r + foe.r)) / 120);
      return { x: (dx / len) * (reach ? 0.85 : 0.55 + step * 0.3), y: (dy / len) * (reach ? 0.85 : 0.55 + step * 0.3) };
    }
    // In the exchange: shove, but hold back when standing at the losing edge
    // so the CPU never suicides into the bale to win a single frame. The
    // shove carries a sideways sweep on a per-seat beat, so a locked pair
    // grinds and turns instead of shuffling in place forever.
    const outer = dOwn > this.ringDist(foe) + 0.06;
    const dx = foe.x - me.x;
    const dy = foe.y - me.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = dx / len;
    const ny = dy / len;
    const sway = Math.sin(this.swayT * 1.7 + player * 2.09) * 0.62 + Math.sin(this.swayT * 2.9 + player * 1.13 + 1.2) * 0.38;
    const breathe = 0.62 + 0.38 * Math.sin(this.swayT * 0.53 + player * 1.9);
    const k = outer ? 0.55 : 1;
    const sw = 0.3 * sway * breathe;
    const sx = nx - ny * sw;
    const sy = ny + nx * sw;
    const sl = Math.hypot(sx, sy) || 1;
    const attackBeat = (this.swayT + player * 1.35) % 3.8;
    const press = touching && attackBeat > 2.45 && attackBeat < 3.05;
    return { x: (sx / sl) * k, y: (sy / sl) * k, press };
  }

  draw(g: CanvasRenderingContext2D): void {
    drawArena(g, this.env, 'ground.beige', 'rgba(255,255,255,0.04)');
    const { x, y, rx, ry } = this.ring;
    // The dohyo is painted into the artwork; only fall back to drawing it.
    if (!drawArenaArt(this.env, g, 'bg.sumo')) {
      g.fillStyle = '#c9a57a';
      g.beginPath();
      g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#f4e3c4';
      g.lineWidth = 8;
      g.beginPath();
      g.ellipse(x, y, rx - 4, ry - 4, 0, 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = 0.35;
      g.strokeStyle = '#7a5c3c';
      g.lineWidth = 2;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a) * (rx - 6), y + Math.sin(a) * (ry - 6));
        g.stroke();
      }
      g.globalAlpha = 1;
    }
    // A moving safety line makes the shrinking rule readable before it bites.
    g.save();
    g.setLineDash([15, 11]);
    g.lineDashOffset = -this.env.elapsed * 22;
    g.strokeStyle = this.shrinkStage >= 2 ? '#ff5fa8' : '#ffd23f';
    g.globalAlpha = 0.48 + Math.abs(Math.sin(this.env.elapsed * 3.2)) * 0.18;
    g.lineWidth = 4;
    g.shadowColor = this.shrinkStage >= 2 ? '#ff5fa8' : '#ffd23f';
    g.shadowBlur = 14;
    g.beginPath();
    const radius = Math.min(rx * this.ringScale, ry * this.ringScale);
    const largestBody = Math.max(32, ...this.bodies.map((b) => b.r));
    const safeScale = this.ringScale * (1 - (largestBody * 0.55) / Math.max(1, radius));
    g.ellipse(x, y, rx * safeScale, ry * safeScale, 0, 0, Math.PI * 2);
    g.stroke();
    g.restore();
    // Contact shadows first, so the wrestlers read as standing on the sand.
    for (const b of this.bodies) {
      g.fillStyle = 'rgba(60,36,18,0.2)';
      g.beginPath();
      g.ellipse(b.x + 2, b.y + b.r * 0.62, b.r * 0.95, b.r * 0.44, 0, 0, Math.PI * 2);
      g.fill();
    }
    this.bodies.forEach((b, i) => {
      if (!b.alive) {
        // The loser stays on the sand, tipped over, instead of blinking out.
        drawChar(this.env, g, i, b, b.r * 3, 0.6, (Math.PI / 2) * (this.tip[i] ?? 0));
        return;
      }
      if ((this.teeter[i] ?? 0) > 0) {
        // Edge warning: the bale flashes red while the grace runs.
        const pulse = 0.35 + Math.abs(Math.sin(this.env.elapsed * 24)) * 0.45;
        g.strokeStyle = `rgba(255,86,68,${pulse.toFixed(3)})`;
        g.lineWidth = 4;
        g.beginPath();
        g.ellipse(b.x, b.y, b.r * 1.55, b.r * 1.15, 0, 0, Math.PI * 2);
        g.stroke();
      }
      drawChar(this.env, g, i, b, b.r * 3);
      const at = this.attack[i] ?? 0;
      if (at > 0) {
        const age = 0.62 - at;
        const charged = (this.attackPower[i] ?? 0) >= 0.34;
        const active = (age >= 0.17 && age <= 0.30) || (charged && age >= 0.37 && age <= 0.50);
        g.strokeStyle = charged ? '#ff5fa8' : active ? '#fff3a6' : '#b998fa';
        g.globalAlpha = active ? 0.98 : 0.72;
        g.lineWidth = active ? 7 : 4;
        g.beginPath();
        g.arc(b.x, b.y, b.r * (active ? 1.8 : 1.55), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (age / 0.62));
        g.stroke();
        g.globalAlpha = 1;
        if (charged) text(g, 'POWER', b.x, b.y - b.r * 2.15, 13, '#ff5fa8');
      }
      text(g, String(i + 1), b.x, b.y + b.r * 0.94, 15, 'rgba(0,0,0,0.55)');
    });
  }
}

class IceBounce extends MiniGame {
  /** A live count of shrink circles survived, so the badge means something. */
  scoreMeter = true;
  private bodies: Body[] = [];
  private zone = 300;
  private tick = 0;
  private order: number[] = [];
  /** Shrink circles each skater was inside when the ice tightened. */
  private survived: number[] = [];

  reset(): void {
    const a = this.env.arena;
    this.zone = Math.min(a.w, a.h) * 0.44;
    this.tick = 0;
    this.order = [];
    this.survived = new Array<number>(this.env.players.length).fill(0);
    const n = this.env.players.length;
    this.bodies = this.env.players.map((p, i) => {
      const b = body(0, 0, 24, p.color);
      // Spawn inside the safe zone: the old corner spawns sat outside it, so the
      // first shrink wiped out the whole round.
      const ang = (i / n) * Math.PI * 2;
      b.x = a.x + a.w / 2 + Math.cos(ang) * this.zone * 0.5;
      b.y = a.y + a.h / 2 + Math.sin(ang) * this.zone * 0.5;
      return b;
    });
    this.env.setHint('The safe zone shrinks — stay inside');
  }

  update(dt: number): void {
    const a = this.env.arena;
    const cx = a.x + a.w / 2;
    const cy = a.y + a.h / 2;
    this.tick += dt;
    if (this.tick > 3.2) {
      this.tick = 0;
      this.zone = Math.max(90, this.zone - 26);
      this.env.audio.countdown(1);
      for (let i = 0; i < this.bodies.length; i++) {
        const b = this.bodies[i]!;
        if (!b.alive) continue;
        if (Math.hypot(b.x - cx, b.y - cy) > this.zone - b.r) {
          b.alive = false;
          this.order.unshift(i);
          this.env.audio.err();
          this.env.fx.burst(b.x, b.y, '#bfe8ff', 16, 220);
        } else {
          // Inside when it tightened: that is the point the mode is played for.
          this.survived[i] = (this.survived[i] ?? 0) + 1;
          this.env.fx.ring(b.x, b.y, this.env.players[i]?.color ?? '#bfe8ff', 14);
        }
      }
    }
    this.bodies.forEach((b, i) => {
      if (!b.alive) return;
      const s = this.env.input.stick(i);
      b.vx += s.x * 900 * dt;
      b.vy += s.y * 900 * dt;
      integrate(b, dt, 0.35, 820);
      if (b.x - b.r < a.x || b.x + b.r > a.x + a.w) {
        b.vx *= -0.92;
        b.x = clamp(b.x, a.x + b.r, a.x + a.w - b.r);
      }
      if (b.y - b.r < a.y || b.y + b.r > a.y + a.h) {
        b.vy *= -0.92;
        b.y = clamp(b.y, a.y + b.r, a.y + a.h - b.r);
      }
    });
    for (let i = 0; i < this.bodies.length; i++)
      for (let j = i + 1; j < this.bodies.length; j++) {
        const a = this.bodies[i]!;
        const b = this.bodies[j]!;
        if (a.alive && b.alive) collideCircles(a, b, 1);
      }
    const alive = this.bodies.map((b, i) => (b.alive ? i : -1)).filter((i) => i >= 0);
    this.scores = [...this.survived];
    if (alive.length === 1) this.finish([alive[0]!, ...this.order], this.scores);
  }

  onTimeUp(): void {
    // Still standing first, then the most circles survived; between equals the
    // skater knocked out last ranks higher (order holds newest first).
    const ranked = this.bodies
      .map((b, i) => ({ i, alive: b.alive ? 1 : 0, s: this.survived[i] ?? 0, out: this.order.indexOf(i) }))
      .sort(
        (x, y) =>
          y.alive - x.alive ||
          y.s - x.s ||
          (x.out < 0 ? 99 : x.out) - (y.out < 0 ? 99 : y.out),
      )
      .map((e) => e.i);
    this.finish(ranked, this.scores);
  }

  /** CPU skater: tuck into the shrinking rink and keep circling for position. */
  bot(player: number): BotIntent | null {
    const b = this.bodies[player];
    if (!b || !b.alive) return null;
    const a = this.env.arena;
    const dx = b.x - (a.x + a.w / 2);
    const dy = b.y - (a.y + a.h / 2);
    const dist = Math.hypot(dx, dy);
    // Hug the middle well inside the wall, with a slow orbit so it moves.
    if (dist > Math.max(60, this.zone * 0.55)) {
      const len = dist || 1;
      return { x: -dx / len, y: -dy / len };
    }
    const len = dist || 1;
    return { x: (-dy / len) * 0.7, y: (dx / len) * 0.7 };
  }

  draw(g: CanvasRenderingContext2D): void {
    drawArena(g, this.env, 'ground.ice_red', 'rgba(180,230,255,0.06)');
    const a = this.env.arena;
    const cx = a.x + a.w / 2;
    const cy = a.y + a.h / 2;
    g.fillStyle = 'rgba(150,220,255,0.10)';
    g.beginPath();
    g.arc(cx, cy, this.zone, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(190,235,255,0.6)';
    g.lineWidth = 3;
    g.setLineDash([10, 10]);
    g.beginPath();
    g.arc(cx, cy, this.zone, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    this.bodies.forEach((b, i) => {
      if (b.alive) {
        drawChar(this.env, g, i, b, b.r * 3);
        text(g, String(i + 1), b.x, b.y + b.r * 0.94, 15, 'rgba(0,0,0,0.55)');
      }
    });
    chip(g, `ZONE ${Math.round(this.zone)}`, a.x + a.w - 96, a.y + 28, C.ink);
  }
}

interface PaddleGameState {
  bodies: Body[];
  puck: Body;
  score: number[];
  flip: number;
}

class Hockey extends MiniGame {
  private s: PaddleGameState = { bodies: [], puck: body(0, 0, 16, '#f4f1e8'), score: [], flip: 1 };

  reset(): void {
    const a = this.env.arena;
    const n = this.env.players.length;
    this.s = {
      bodies: this.env.players.map((p) => body(0, 0, 30, p.color)),
      puck: body(a.x + a.w / 2, a.y + a.h / 2, 15, '#f4f1e8'),
      score: new Array<number>(n).fill(0),
      flip: 1,
    };
    this.s.bodies.forEach((b, i) => {
      const left = n === 2 ? i === 0 : i % 2 === 0;
      b.x = a.x + (left ? a.w * 0.22 : a.w * 0.78);
      b.y = a.y + a.h * (0.3 + 0.4 * ((i >> 1) % 2));
    });
    this.env.setHint('First to 3 goals');
  }

  update(dt: number): void {
    const a = this.env.arena;
    const n = this.env.players.length;
    this.s.bodies.forEach((b, i) => {
      const left = n === 2 ? i === 0 : i % 2 === 0;
      const targetX = left ? a.x + a.w * 0.25 : a.x + a.w * 0.75;
      const s = this.env.input.stick(i);
      // A paddle has to arrive with real speed: weakly nudged pucks die from
      // table friction long before they reach the goal, which turns every
      // air-hockey round into a 0-0 camp at the halfway line.
      b.vx += s.x * 3200 * dt;
      b.vy += s.y * 3200 * dt;
      integrate(b, dt, 4.5);
      b.x = clamp(b.x, left ? a.x + b.r : a.x + a.w * 0.5 + b.r, left ? a.x + a.w * 0.5 - b.r : a.x + a.w - b.r);
      b.y = clamp(b.y, a.y + b.r, a.y + a.h - b.r);
      void targetX;
    });
    const p = this.s.puck;
    integrate(p, dt, 0.22, 1150);
    if (p.x - p.r < a.x || p.x + p.r > a.x + a.w) {
      p.vx *= -0.95;
      p.x = clamp(p.x, a.x + p.r, a.x + a.w - p.r);
    }
    if (p.y - p.r < a.y || p.y + p.r > a.y + a.h) {
      p.vy *= -0.95;
      p.y = clamp(p.y, a.y + p.r, a.y + a.h - p.r);
    }
    for (const b of this.s.bodies) {
      collideCircles(b, p, 1.05);
    }
    // goals
    const goalH = a.h * 0.34;
    const gy = a.y + (a.h - goalH) / 2;
    if (p.y > gy && p.y < gy + goalH) {
      // A breach of the left goal is a point for the right-hand side, and the
      // reverse: players defend the end their paddle lives in.
      if (p.x - p.r < a.x + 6) this.goal(true);
      if (p.x + p.r > a.x + a.w - 6) this.goal(false);
    }
    if (this.s.score.some((v) => v >= 3)) {
      const teamScore = this.s.score;
      const ranking = this.teamRanking(teamScore);
      this.finish(ranking, teamScore);
    }
    this.scores = this.s.score;
    this.recenterPuck();
    void n;
  }

  private goal(leftGoal: boolean): void {
    const n = this.env.players.length;
    // The scorer is the side opposite to the goal that was breached.
    const winners = n === 2 ? [leftGoal ? 1 : 0] : leftGoal ? [1, 3] : [0, 2];
    for (const w of winners) {
      if (w < n) this.s.score[w] = (this.s.score[w] ?? 0) + 1;
    }
    this.env.audio.point();
    this.env.fx.burst(this.s.puck.x, this.s.puck.y, C.gold, 18, 240);
    const a = this.env.arena;
    this.s.puck.x = a.x + a.w / 2;
    this.s.puck.y = a.y + a.h / 2;
    this.s.puck.vx = 0;
    this.s.puck.vy = 0;
  }

  private recenterPuck(): void {
    const a = this.env.arena;
    if (Math.abs(this.s.puck.vx) < 8 && Math.abs(this.s.puck.vy) < 8 && this.s.flip > 0) {
      this.s.flip = 0;
    }
    void a;
  }

  private teamRanking(score: number[]): number[] {
    return score.map((s, i) => ({ s, i })).sort((a, b) => b.s - a.s || a.i - b.i).map((e) => e.i);
  }

  /**
   * CPU paddle: get behind the puck on its own half and hit it up-field;
   * otherwise sit on the halfway line shadowing the puck.
   */
  bot(player: number): BotIntent | null {
    const me = this.s.bodies[player];
    if (!me) return null;
    const a = this.env.arena;
    const n = this.env.players.length;
    const left = n === 2 ? player === 0 : player % 2 === 0;
    const p = this.s.puck;
    const mid = a.x + a.w * 0.5;
    const mine = left ? p.x < mid : p.x >= mid;
    let tx: number;
    let ty: number;
    if (mine) {
      // Stand on the far side of the puck from the goal it is being hit into.
      const gx = left ? a.x + a.w : a.x;
      const gy = a.y + a.h / 2;
      const dx = p.x - gx;
      const dy = p.y - gy;
      const len = Math.hypot(dx, dy) || 1;
      tx = p.x + (dx / len) * 34;
      ty = p.y + (dy / len) * 34;
      // Lined up already: drive straight through the puck.
      if (Math.hypot(tx - me.x, ty - me.y) < 52) {
        tx = p.x;
        ty = p.y + (p.y - me.y) * 0.25;
      }
    } else {
      tx = left ? a.x + a.w * 0.38 : a.x + a.w * 0.62;
      ty = a.y + a.h / 2 + (p.y - (a.y + a.h / 2)) * 0.55;
    }
    const pad = me.r + 2;
    const cx = clamp(tx, left ? a.x + pad : mid + pad, left ? mid - pad : a.x + a.w - pad);
    const cy = clamp(ty, a.y + pad, a.y + a.h - pad);
    const dx = cx - me.x;
    const dy = cy - me.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: dx / len, y: dy / len };
  }

  draw(g: CanvasRenderingContext2D): void {
    drawArena(g, this.env, 'ground.ice', 'rgba(255,255,255,0.03)');
    const a = this.env.arena;
    g.strokeStyle = 'rgba(255,255,255,0.25)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(a.x + a.w / 2, a.y);
    g.lineTo(a.x + a.w / 2, a.y + a.h);
    g.stroke();
    g.beginPath();
    g.arc(a.x + a.w / 2, a.y + a.h / 2, 70, 0, Math.PI * 2);
    g.stroke();
    const goalH = a.h * 0.34;
    const gy = a.y + (a.h - goalH) / 2;
    g.fillStyle = 'rgba(255,204,51,0.5)';
    g.fillRect(a.x, gy, 8, goalH);
    g.fillRect(a.x + a.w - 8, gy, 8, goalH);
    this.s.bodies.forEach((b, i) => drawChar(this.env, g, i, b, b.r * 3));
    spr(this.env, g, this.s.puck.x, this.s.puck.y, this.s.puck.r * 2.6, 'prop.puck');
    this.env.players.forEach((p, i) => {
      text(g, `${p.name[0]} ${this.s.score[i] ?? 0}`, a.x + 90 + i * 92, a.y + 24, 16, p.color);
    });
  }
}

class Football extends MiniGame {
  private bodies: Body[] = [];
  private ball: Body = body(0, 0, 18, '#ffffff');
  private score: number[] = [];

  reset(): void {
    const a = this.env.arena;
    this.bodies = this.env.players.map((p) => body(0, 0, 30, p.color));
    this.bodies.forEach((b, i) => {
      const pts = spawnPoints(this.env, this.env.players.length, 90);
      b.x = pts[i]!.x;
      b.y = pts[i]!.y;
    });
    this.ball = body(a.x + a.w / 2, a.y + a.h / 2, 17, '#f7f4e9');
    this.score = new Array<number>(this.env.players.length).fill(0);
    this.env.setHint('Score in the goal you are facing');
  }

  update(dt: number): void {
    const a = this.env.arena;
    const n = this.env.players.length;
    this.bodies.forEach((b, i) => driveBody(b, this.env, i, 1500, dt, 5));
    integrate(this.ball, dt, 0.5, 1000);
    const b = this.ball;
    // The pitch artwork runs left to right, so the goals sit on the short ends.
    if (b.y - b.r < a.y || b.y + b.r > a.y + a.h) {
      b.vy *= -0.92;
      b.y = clamp(b.y, a.y + b.r, a.y + a.h - b.r);
    }
    const goalH = a.h * 0.34;
    const gy = a.y + (a.h - goalH) / 2;
    const inGoal = b.y > gy && b.y < gy + goalH;
    if (b.x - b.r < a.x + 4) {
      if (inGoal) this.goal(false);
      else {
        b.vx *= -0.92;
        b.x = a.x + b.r;
      }
    }
    if (b.x + b.r > a.x + a.w - 4) {
      if (inGoal) this.goal(true);
      else {
        b.vx *= -0.92;
        b.x = a.x + a.w - b.r;
      }
    }
    for (const body2 of this.bodies) {
      if (collideCircles(body2, b, 1.15)) this.env.audio.bounce();
    }
    for (let i = 0; i < this.bodies.length; i++)
      for (let j = i + 1; j < this.bodies.length; j++) collideCircles(this.bodies[i]!, this.bodies[j]!, 0.9);
    // Player 1 defends top in a 2-player duel, otherwise P1/P3 top and P2/P4 bottom.
    this.scores = this.score;
    void n;
  }

  private goal(attackerRight: boolean): void {
    const n = this.env.players.length;
    const scorers = n === 2 ? [attackerRight ? 1 : 0] : attackerRight ? [0, 2] : [1, 3];
    for (const s of scorers) if (s < n) this.score[s] = (this.score[s] ?? 0) + 1;
    this.env.audio.point();
    this.env.fx.burst(attackerRight ? this.env.arena.x + this.env.arena.w : this.env.arena.x, this.env.arena.y + this.env.arena.h / 2, C.gold, 22, 260);
    const a = this.env.arena;
    this.ball.x = a.x + a.w / 2;
    this.ball.y = a.y + a.h / 2;
    this.ball.vx = 0;
    this.ball.vy = 0;
    // Any seat can end the match, not just the first two: in a 3-4 player
    // party the far seats must be able to win outright as well.
    if (this.score.some((s) => s >= 3)) {
      const ranking = this.score.map((s, i) => ({ s, i })).sort((x, y) => y.s - x.s || x.i - y.i).map((e) => e.i);
      this.finish(ranking, this.score);
    }
  }

  /**
   * CPU striker: curve round to the far side of the ball, then push it at the
   * goal it is credited for. Same rule the score sheet uses.
   */
  bot(player: number): BotIntent | null {
    const me = this.bodies[player];
    if (!me) return null;
    const a = this.env.arena;
    const n = this.env.players.length;
    const right = n === 2 ? player === 1 : player % 2 === 0;
    const goalX = right ? a.x + a.w : a.x;
    const goalY = a.y + a.h / 2;
    const ball = this.ball;
    const dx = ball.x - goalX;
    const dy = ball.y - goalY;
    const len = Math.hypot(dx, dy) || 1;
    const stagingX = ball.x + (dx / len) * 42;
    const stagingY = ball.y + (dy / len) * 42;
    const behind = Math.hypot(stagingX - me.x, stagingY - me.y) < 62;
    // Behind the ball: charge it. Elsewhere: run to the staging spot.
    const tx = behind ? goalX : stagingX;
    const ty = behind ? goalY : stagingY;
    const sx = clamp(tx, a.x + me.r, a.x + a.w - me.r) - me.x;
    const sy = clamp(ty, a.y + me.r, a.y + a.h - me.r) - me.y;
    const d = Math.hypot(sx, sy) || 1;
    return { x: sx / d, y: sy / d };
  }

  draw(g: CanvasRenderingContext2D): void {
    drawArena(g, this.env, 'ground.grass', 'rgba(255,255,255,0.07)');
    const a = this.env.arena;
    // The pitch, halfway line and centre circle come with the artwork.
    if (!drawArenaArt(this.env, g, 'bg.football')) {
      g.strokeStyle = 'rgba(255,255,255,0.45)';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(a.x + a.w / 2, a.y);
      g.lineTo(a.x + a.w / 2, a.y + a.h);
      g.stroke();
      g.beginPath();
      g.arc(a.x + a.w / 2, a.y + a.h / 2, 80, 0, Math.PI * 2);
      g.stroke();
    }
    const goalH = a.h * 0.34;
    const gy = a.y + (a.h - goalH) / 2;
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fillRect(a.x, gy, 8, goalH);
    g.fillRect(a.x + a.w - 8, gy, 8, goalH);
    this.bodies.forEach((b, i) => drawChar(this.env, g, i, b, b.r * 3));
    drawRollingBall(this.env, g, this.ball, this.ball.r * 2.5, 0, 'prop.soccer');
    this.env.players.forEach((p, i) => text(g, `${p.name[0]} ${this.score[i] ?? 0}`, a.x + 80 + i * 92, a.y + 26, 16, p.color));
  }
}

class Curling extends MiniGame {
  /** Shot value is re-counted from where the stones lie, sliding included. */
  scoreMeter = true;
  private stones: (Body & { owner: number; moving: boolean })[] = [];
  private aim = { active: false, player: -1, sx: 0, sy: 0, x: 0, y: 0 };
  private throwsLeft: number[] = [];
  private center = { x: 0, y: 0 };

  reset(): void {
    const a = this.env.arena;
    this.center = { x: a.x + a.w * 0.72, y: a.y + a.h * 0.5 };
    this.stones = [];
    this.throwsLeft = new Array<number>(this.env.players.length).fill(3);
    this.env.setHint('Tap to aim, then release to slide');
  }

  update(dt: number): void {
    const a = this.env.arena;
    for (const s of this.stones) {
      if (!s.moving) continue;
      integrate(s, dt, 0.55, 900);
      s.x = clamp(s.x, a.x + s.r, a.x + a.w - s.r);
      s.y = clamp(s.y, a.y + s.r, a.y + a.h - s.r);
      if (Math.hypot(s.vx, s.vy) < 12) {
        s.moving = false;
        s.vx = 0;
        s.vy = 0;
      }
    }
    for (let i = 0; i < this.stones.length; i++)
      for (let j = i + 1; j < this.stones.length; j++) {
        const x = this.stones[i]!;
        const y = this.stones[j]!;
        if (x.moving || y.moving) {
          if (collideCircles(x, y, 0.92)) this.env.audio.bounce();
        }
      }

    this.env.players.forEach((_p, i) => {
      const cpu = this.env.input.isBot(i);
      // The shared synthetic pointer aims where the brain wanders; a stone sent
      // into its own wall never reaches the house. CPU seats get their own shot.
      const held = cpu ? undefined : this.env.input.primary(i);
      let hx = 0;
      let hy = 0;
      let down = false;
      if (held) {
        hx = held.x;
        hy = held.y;
        down = true;
      } else if (cpu && this.env.input.down(i)) {
        const d = this.env.input.drag(i);
        if (Math.hypot(d.x, d.y) > 20) {
          hx = this.botShot(i).x;
          hy = this.botShot(i).y;
          down = true;
        }
      }
      if (down) {
        if (!this.aim.active || this.aim.player !== i) {
          this.aim = { active: true, player: i, sx: held ? hx : 0, sy: held ? hy : 0, x: hx, y: hy };
        }
        this.aim.x = hx;
        this.aim.y = hy;
      } else if (this.aim.active && this.aim.player === i) {
        this.launch(i, this.aim.sx, this.aim.sy, this.aim.x, this.aim.y);
        this.aim.active = false;
      }
    });

    const stuck = this.stones.length > 0 && this.stones.every((s) => !s.moving);
    this.scores = this.scoreStones();
    if (this.throwsLeft.every((t) => t <= 0) && stuck) this.finishRanked();
  }

  /** Pull that sends seat `i`'s stone at the button, wobbled so it can miss. */
  private botShot(i: number): { x: number; y: number } {
    const a = this.env.arena;
    const sx = a.x + 80;
    const sy = a.y + a.h * (0.25 + 0.5 * (i / Math.max(1, this.env.players.length - 1)));
    const dx = this.center.x - sx;
    const dy = this.center.y - sy;
    const dist = Math.hypot(dx, dy) || 1;
    // Power that lands the stone on the button, not past it: stone speed decays
    // at 0.55/s, so reach ≈ v / 0.55 and the pull length maps to that speed.
    const reach = clamp((dist * 0.55) / 620, 0.15, 1) * 160;
    // Deterministic wobble: a rival that never rushes the button is unfair,
    // one that always paints it is boring.
    const wob = Math.sin(this.env.elapsed * 2.7 + i * 1.9) * 0.1;
    const cos = Math.cos(wob);
    const sin = Math.sin(wob);
    return { x: ((dx * cos - dy * sin) / dist) * reach, y: ((dx * sin + dy * cos) / dist) * reach };
  }

  private launch(i: number, sx: number, sy: number, x: number, y: number): void {
    if (this.stones.filter((s) => s.owner === i).length >= 3) return;
    const dx = x - sx;
    const dy = y - sy;
    const power = Math.min(1, Math.hypot(dx, dy) / 160);
    if (power < 0.08) return;
    const len = Math.hypot(dx, dy) || 1;
    const a = this.env.arena;
    const stone = body(a.x + 80, a.y + a.h * (0.25 + 0.5 * (i / Math.max(1, this.env.players.length - 1))), 19, P[i]!) as Body & {
      owner: number;
      moving: boolean;
    };
    stone.owner = i;
    stone.moving = true;
    stone.vx = (dx / len) * 620 * power;
    stone.vy = (dy / len) * 620 * power;
    this.stones.push(stone);
    this.throwsLeft[i] = (this.throwsLeft[i] ?? 0) - 1;
    this.env.audio.bounce();
    // A stone leaving the hack: a ring at the launch point and a small punch.
    this.env.fx.ring(stone.x, stone.y, P[i]!, 16);
    this.env.fx.punch(0.005);
  }

  private scoreStones(): number[] {
    const out = new Array<number>(this.env.players.length).fill(0);
    const sorted = [...this.stones].sort(
      (a, b) => Math.hypot(a.x - this.center.x, a.y - this.center.y) - Math.hypot(b.x - this.center.x, b.y - this.center.y),
    );
    for (const s of sorted) {
      if (Math.hypot(s.x - this.center.x, s.y - this.center.y) > 74) break;
      out[s.owner] = (out[s.owner] ?? 0) + 1;
    }
    return out;
  }

  private finishRanked(): void {
    const scores = this.scoreStones();
    const ranking = scores.map((s, i) => ({ s, i })).sort((a, b) => b.s - a.s || a.i - b.i).map((e) => e.i);
    this.finish(ranking, scores);
  }

  onTimeUp(): void {
    this.finishRanked();
  }

  draw(g: CanvasRenderingContext2D): void {
    drawArena(g, this.env, 'ground.ice_red', 'rgba(0,0,0,0.04)');
    const c = this.center;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(c.x, c.y, 74, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#e84c4c';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(c.x, c.y, 72, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#3d7dff';
    g.beginPath();
    g.arc(c.x, c.y, 34, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(c.x, c.y, 12, 0, Math.PI * 2);
    g.fill();
    for (const s of this.stones) {
      drawChar(this.env, g, s.owner, s, s.r * 3);
    }
    if (this.aim.active) {
      const dx = this.aim.x - this.aim.sx;
      const dy = this.aim.y - this.aim.sy;
      const len = Math.hypot(dx, dy) || 1;
      g.strokeStyle = P[this.aim.player] ?? '#fff';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(this.aim.sx, this.aim.sy);
      g.lineTo(this.aim.sx + (dx / len) * Math.min(160, len) * 1.4, this.aim.sy + (dy / len) * Math.min(160, len) * 1.4);
      g.stroke();
    }
    this.env.players.forEach((p, i) => {
      text(g, `${p.name[0]} ${this.throwsLeft[i] ?? 0}`, this.env.arena.x + 60 + i * 90, this.env.arena.y + this.env.arena.h - 24, 15, p.color);
    });
  }
}

interface PoolBall extends Body {
  owner: number;
  pocketed: boolean;
  lastHit: number;
  cue: boolean;
}

class Pool extends MiniGame {
  private balls: PoolBall[] = [];
  private pockets: { x: number; y: number; r: number }[] = [];
  private pull: { player: number; sx: number; sy: number; x: number; y: number } | null = null;

  reset(): void {
    const a = this.field();
    this.pockets = [
      { x: a.x + 32, y: a.y + 32, r: 24 },
      { x: a.x + a.w / 2, y: a.y + 20, r: 24 },
      { x: a.x + a.w - 32, y: a.y + 32, r: 24 },
      { x: a.x + 32, y: a.y + a.h - 32, r: 24 },
      { x: a.x + a.w / 2, y: a.y + a.h - 20, r: 24 },
      { x: a.x + a.w - 32, y: a.y + a.h - 32, r: 24 },
    ];
    this.balls = [];
    const n = this.env.players.length;
    for (let i = 0; i < n; i++) {
      const b = body(a.x + a.w * (0.25 + (0.5 * i) / Math.max(1, n - 1)), a.y + a.h * 0.8, 16, P[i]!) as PoolBall;
      b.owner = i;
      b.pocketed = false;
      b.lastHit = i;
      b.cue = true;
      this.balls.push(b);
    }
    for (let i = 0; i < 7; i++) {
      const angle = (i / 7) * Math.PI * 2;
      const b = body(a.x + a.w / 2 + Math.cos(angle) * (46 + (i % 2) * 26), a.y + a.h / 2 + Math.sin(angle) * 62, 14, i === 0 ? '#1b1b1b' : '#f0e0a8') as PoolBall;
      b.owner = -1;
      b.pocketed = false;
      b.lastHit = -1;
      b.cue = false;
      this.balls.push(b);
    }
    this.env.setHint('Tap behind the cue ball, then release');
  }

  update(dt: number): void {
    const a = this.field();
    for (const b of this.balls) {
      if (b.pocketed) continue;
      integrate(b, dt, 0.62, 1200);
      if (b.x - b.r < a.x) {
        b.x = a.x + b.r;
        b.vx = Math.abs(b.vx) * 0.85;
      }
      if (b.x + b.r > a.x + a.w) {
        b.x = a.x + a.w - b.r;
        b.vx = -Math.abs(b.vx) * 0.85;
      }
      if (b.y - b.r < a.y) {
        b.y = a.y + b.r;
        b.vy = Math.abs(b.vy) * 0.85;
      }
      if (b.y + b.r > a.y + a.h) {
        b.y = a.y + a.h - b.r;
        b.vy = -Math.abs(b.vy) * 0.85;
      }
    }
    for (let i = 0; i < this.balls.length; i++)
      for (let j = i + 1; j < this.balls.length; j++) {
        const x = this.balls[i]!;
        const y = this.balls[j]!;
        if (x.pocketed || y.pocketed) continue;
        if (collideCircles(x, y, 0.98)) {
          if (x.cue) y.lastHit = x.owner;
          if (y.cue) x.lastHit = y.owner;
          this.env.audio.bounce();
        }
      }
    for (const b of this.balls) {
      if (b.pocketed) continue;
      for (const p of this.pockets) {
        if (Math.hypot(b.x - p.x, b.y - p.y) < p.r) {
          b.pocketed = true;
          if (!b.cue && b.lastHit >= 0) {
            this.scores[b.lastHit] = (this.scores[b.lastHit] ?? 0) + 1;
            this.env.audio.point();
            this.env.fx.burst(p.x, p.y, P[b.lastHit] ?? C.gold, 14, 180);
          } else {
            this.env.audio.err();
          }
          break;
        }
      }
    }
    // respawn pocketed cue balls
    for (const b of this.balls) {
      if (b.cue && b.pocketed) {
        b.pocketed = false;
        b.x = a.x + a.w / 2;
        b.y = a.y + a.h * 0.8;
        b.vx = 0;
        b.vy = 0;
      }
    }
    // aiming
    const active = this.env.input.primary(0);
    const n = this.env.players.length;
    for (let i = 0; i < n; i++) {
      const cpu = this.env.input.isBot(i);
      // A CPU cue aimed by the generic brain sends the ball into a rail; give
      // it a shot at an actual object ball instead.
      const held = cpu ? undefined : this.env.input.primary(i);
      let hx = 0;
      let hy = 0;
      let down = false;
      if (held) {
        hx = held.x;
        hy = held.y;
        down = true;
      } else if (cpu && this.env.input.down(i)) {
        const d = this.env.input.drag(i);
        if (Math.hypot(d.x, d.y) > 20) {
          hx = this.botShot(i).x;
          hy = this.botShot(i).y;
          down = true;
        }
      }
      if (down) {
        if (!this.pull || this.pull.player !== i) {
          this.pull = { player: i, sx: held ? hx : 0, sy: held ? hy : 0, x: hx, y: hy };
        }
        this.pull.x = hx;
        this.pull.y = hy;
      } else if (this.pull && this.pull.player === i) {
        this.shoot(i, this.pull.sx, this.pull.sy, this.pull.x, this.pull.y);
        this.pull = null;
      }
    }
    void active;
    if (this.balls.filter((b) => !b.cue && !b.pocketed).length === 0) {
      const ranking = this.scores.map((s, i) => ({ s, i })).sort((x, y) => y.s - x.s || x.i - y.i).map((e) => e.i);
      this.finish(ranking, this.scores);
    }
  }

  /** Cue pull aimed at the nearest object ball; shoot() fires along -pull. */
  private botShot(i: number): { x: number; y: number } {
    const cue = this.balls.find((b) => b.cue && b.owner === i && !b.pocketed);
    if (!cue) return { x: 0, y: -150 };
    let tx = this.field().x + this.field().w / 2;
    let ty = this.field().y + this.field().h / 2;
    let best = Infinity;
    for (const b of this.balls) {
      if (b.cue || b.pocketed) continue;
      const d = Math.hypot(b.x - cue.x, b.y - cue.y);
      if (d < best) {
        best = d;
        tx = b.x;
        ty = b.y;
      }
    }
    const dx = tx - cue.x;
    const dy = ty - cue.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: (-dx / len) * 150, y: (-dy / len) * 150 };
  }

  private shoot(i: number, sx: number, sy: number, x: number, y: number): void {
    const cue = this.balls.find((b) => b.cue && b.owner === i);
    if (!cue) return;
    const dx = x - sx;
    const dy = y - sy;
    const len = Math.hypot(dx, dy);
    if (len < 12) return;
    const power = Math.min(1, len / 150) * 980;
    cue.vx = (-dx / len) * power;
    cue.vy = (-dy / len) * power;
    this.env.audio.hit();
  }

  draw(g: CanvasRenderingContext2D): void {
    drawArena(g, this.env, 'ground.grass_wide', 'rgba(0,0,0,0.08)');
    const a = this.field();
    g.strokeStyle = '#5a3a1d';
    g.lineWidth = 10;
    g.strokeRect(a.x + 6, a.y + 6, a.w - 12, a.h - 12);
    for (const p of this.pockets) {
      g.fillStyle = '#0a0d19';
      g.beginPath();
      g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      g.fill();
    }
    for (const [i, b] of this.balls.entries()) {
      if (b.pocketed) continue;
      drawRollingBall(this.env, g, b, b.r * 2.4, b.cue ? b.owner : i);
    }
    if (this.pull) {
      const dx = this.pull.x - this.pull.sx;
      const dy = this.pull.y - this.pull.sy;
      g.strokeStyle = P[this.pull.player] ?? '#fff';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(this.pull.sx, this.pull.sy);
      g.lineTo(this.pull.sx - dx, this.pull.sy - dy);
      g.stroke();
    }
    this.env.players.forEach((p, i) => text(g, `${p.name[0]} ${this.scores[i] ?? 0}`, a.x + 80 + i * 92, a.y + 24, 16, p.color));
  }
}

class PocketBalls extends MiniGame {
  private balls: (Body & { owner: number; dragging: boolean })[] = [];
  private pockets: { x: number; y: number; r: number }[] = [];
  private center = { x: 0, y: 0 };
  /** Last flick vector per seat, captured while the finger is still down. */
  private pulls: { x: number; y: number }[] = [];

  reset(): void {
    const a = this.env.arena;
    this.center = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
    this.pockets = [0, 1, 2, 3, 4, 5].map((i) => {
      const ang = (i / 6) * Math.PI * 2;
      return { x: this.center.x + Math.cos(ang) * Math.min(a.w, a.h) * 0.4, y: this.center.y + Math.sin(ang) * Math.min(a.w, a.h) * 0.4, r: 26 };
    });
    this.pulls = [];
    this.balls = this.env.players.map((p, i) => {
      const b = body(0, 0, 17, p.color) as Body & { owner: number; dragging: boolean };
      const ang = (i / this.env.players.length) * Math.PI * 2;
      b.x = this.center.x + Math.cos(ang) * 90;
      b.y = this.center.y + Math.sin(ang) * 90;
      b.owner = i;
      b.dragging = false;
      return b;
    });
    this.env.setHint('Flick your ball into a pocket');
  }

  update(dt: number): void {
    const a = this.env.arena;
    for (const b of this.balls) {
      if (b.dragging) continue;
      integrate(b, dt, 0.9, 900);
      if (b.x < a.x + b.r || b.x > a.x + a.w - b.r) b.vx *= -0.85;
      if (b.y < a.y + b.r || b.y > a.y + a.h - b.r) b.vy *= -0.85;
      b.x = clamp(b.x, a.x + b.r, a.x + a.w - b.r);
      b.y = clamp(b.y, a.y + b.r, a.y + a.h - b.r);
    }
    for (let i = 0; i < this.balls.length; i++)
      for (let j = i + 1; j < this.balls.length; j++) collideCircles(this.balls[i]!, this.balls[j]!, 0.95);
    this.balls.forEach((b) => {
      const held = this.env.input.primary(b.owner);
      if (held) {
        b.dragging = true;
        b.x = held.x;
        b.y = held.y;
        b.vx = 0;
        b.vy = 0;
        // Keep the actual pull (finger displacement), not the offset from the
        // zone centre: the flick direction is where the thumb travelled.
        this.pulls[b.owner] = this.env.input.drag(b.owner);
      } else if (b.dragging) {
        b.dragging = false;
        const s = this.pulls[b.owner] ?? { x: 0, y: 0 };
        const len = Math.hypot(s.x, s.y);
        // A tap that never travelled is not a flick: leave the ball where the
        // player dropped it instead of inventing a random direction.
        if (len >= 8) {
          const speed = Math.min(900, len * 3.2);
          b.vx = (s.x / len) * speed;
          b.vy = (s.y / len) * speed;
        }
      }
      for (const p of this.pockets) {
        if (Math.hypot(b.x - p.x, b.y - p.y) < p.r) {
          this.scores[b.owner] = (this.scores[b.owner] ?? 0) + 1;
          this.env.audio.point();
          const color = this.env.players[b.owner]?.color ?? P[b.owner]!;
          this.env.fx.burst(p.x, p.y, color, 14, 180);
          this.env.fx.ring(p.x, p.y, color, 26);
          this.env.fx.scorePopup(p.x, p.y - 26, '+1', color, 22);
          this.env.fx.punch(0.006);
          const ang = Math.random() * Math.PI * 2;
          b.x = this.center.x + Math.cos(ang) * 90;
          b.y = this.center.y + Math.sin(ang) * 90;
          b.vx = 0;
          b.vy = 0;
          break;
        }
      }
    });
  }

  draw(g: CanvasRenderingContext2D): void {
    drawArena(g, this.env, 'ground.beige_red', 'rgba(255,255,255,0.04)');
    const c = this.center;
    const r = Math.min(this.env.arena.w, this.env.arena.h) * 0.4;
    g.fillStyle = '#3d2b4a';
    g.beginPath();
    g.arc(c.x, c.y, r + 20, 0, Math.PI * 2);
    g.fill();
    for (const p of this.pockets) {
      g.fillStyle = '#0a0d19';
      g.beginPath();
      g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      g.fill();
    }
    for (const b of this.balls) {
      if (b.dragging) {
        const pull = this.pulls[b.owner] ?? { x: 0, y: 0 };
        const len = Math.hypot(pull.x, pull.y);
        if (len > 8) {
          const power = Math.min(1, len / 240);
          const dx = pull.x / len;
          const dy = pull.y / len;
          const reach = 34 + power * 146;
          g.save();
          g.globalAlpha = 0.55 + power * 0.35;
          g.strokeStyle = P[b.owner] ?? '#fff';
          g.lineWidth = 3 + power * 3;
          g.setLineDash([12, 9]);
          g.lineDashOffset = -this.env.elapsed * 42;
          g.beginPath();
          g.moveTo(b.x, b.y);
          g.lineTo(b.x + dx * reach, b.y + dy * reach);
          g.stroke();
          g.setLineDash([]);
          for (let k = 1; k <= 4; k++) {
            const t = k / 5;
            spr(this.env, g, b.x + dx * reach * t, b.y + dy * reach * t, 10 - t * 3, 'fx.spark', this.env.elapsed * 2, b.owner, 0.45 + power * 0.35);
          }
          g.restore();
        }
      }
      drawRollingBall(this.env, g, b, b.r * 2.4, b.owner, 'prop.ball');
      text(g, String(this.scores[b.owner] ?? 0), b.x, b.y - b.r - 12, 13, '#fff');
    }
  }
}

type Side = 'left' | 'right' | 'top' | 'bottom';

class DiamondPong extends MiniGame {
  private ball = body(0, 0, 12, '#fff');
  private paddles: { side: Side; pos: number }[] = [];
  private lives: number[] = [];
  /** Seats knocked out, most recent first, so the card ranks the last out higher. */
  private eliminated: number[] = [];
  private resetDelay = 0;

  reset(): void {
    const n = this.env.players.length;
    const sides: Side[] = n === 2 ? ['left', 'right'] : n === 3 ? ['left', 'right', 'top'] : ['left', 'right', 'top', 'bottom'];
    this.paddles = sides.map((side) => ({ side, pos: 0.5 }));
    this.lives = new Array<number>(n).fill(3);
    this.eliminated = [];
    this.launch(1);
    this.env.setHint('Defend your wall');
  }

  private launch(dir: number): void {
    const a = this.field();
    this.ball.x = a.x + a.w / 2;
    this.ball.y = a.y + a.h / 2;
    // Seeded, so a replay of the same round serves the same opening serve.
    const ang = this.env.rng.range(-0.4, 0.4);
    this.ball.vx = Math.cos(ang) * 430 * dir;
    this.ball.vy = Math.sin(ang) * 430;
  }

  update(dt: number): void {
    const a = this.field();
    this.scores = this.lives.map((l) => l);
    if (this.resetDelay > 0) {
      this.resetDelay -= dt;
      if (this.resetDelay <= 0) this.launch(this.env.rng.chance(0.5) ? 1 : -1);
      return;
    }
    this.paddles.forEach((p, i) => {
      // A player who has lost every life is out: their wall is neutral and
      // their paddle no longer answers the stick.
      if ((this.lives[i] ?? 0) <= 0) return;
      const s = this.env.input.stick(i);
      if (p.side === 'left' || p.side === 'right') p.pos = clamp(p.pos + s.y * dt * 1.3, 0.06, 0.94);
      else p.pos = clamp(p.pos + s.x * dt * 1.3, 0.06, 0.94);
    });
    const b = this.ball;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    const padLen = 130;
    const hitPaddle = (side: Side): boolean => {
      const idx = this.paddles.findIndex((q) => q.side === side);
      if (idx < 0) return false;
      if ((this.lives[idx] ?? 0) <= 0) return false;
      const p = this.paddles[idx]!;
      if (side === 'left' || side === 'right') {
        const py = a.y + a.h * p.pos;
        return Math.abs(b.y - py) < padLen / 2 + b.r;
      }
      const px = a.x + a.w * p.pos;
      return Math.abs(b.x - px) < padLen / 2 + b.r;
    };
    if (b.x - b.r < a.x) {
      if (hitPaddle('left')) {
        b.x = a.x + b.r;
        b.vx = Math.abs(b.vx) * 1.03;
        this.env.audio.bounce();
      } else this.concede(this.paddles.findIndex((p) => p.side === 'left'));
    }
    if (b.x + b.r > a.x + a.w) {
      if (hitPaddle('right')) {
        b.x = a.x + a.w - b.r;
        b.vx = -Math.abs(b.vx) * 1.03;
        this.env.audio.bounce();
      } else this.concede(this.paddles.findIndex((p) => p.side === 'right'));
    }
    if (b.y - b.r < a.y) {
      if (hitPaddle('top')) {
        b.y = a.y + b.r;
        b.vy = Math.abs(b.vy) * 1.03;
        this.env.audio.bounce();
      } else this.concede(this.paddles.findIndex((p) => p.side === 'top'));
    }
    if (b.y + b.r > a.y + a.h) {
      if (hitPaddle('bottom')) {
        b.y = a.y + a.h - b.r;
        b.vy = -Math.abs(b.vy) * 1.03;
        this.env.audio.bounce();
      } else this.concede(this.paddles.findIndex((p) => p.side === 'bottom'));
    }
    const alive = this.lives.map((l, i) => (l > 0 ? i : -1)).filter((i) => i >= 0);
    if (alive.length <= 1 && this.lives.length > 1) {
      // Last one eliminated is runner-up, so the elimination order is the
      // tail of the ranking (not simple seat order).
      const out = this.eliminated.filter((i) => i >= 0 && !alive.includes(i));
      for (let i = 0; i < this.lives.length; i++) if (!alive.includes(i) && !out.includes(i)) out.push(i);
      this.finish([...alive, ...out]);
    }
  }

  private neutralBounce(): void {
    const b = this.ball;
    const a = this.field();
    if (b.x < a.x + a.w / 2) b.vx = Math.abs(b.vx);
    else b.vx = -Math.abs(b.vx);
    if (b.y < a.y + a.h / 2) b.vy = Math.abs(b.vy);
    else b.vy = -Math.abs(b.vy);
  }

  private concede(index: number): void {
    // A neutral wall, or a wall whose owner has already been knocked out,
    // simply bounces the ball back into play.
    if (index < 0 || (this.lives[index] ?? 0) <= 0) {
      this.neutralBounce();
      return;
    }
    this.lives[index] = (this.lives[index] ?? 0) - 1;
    if (this.lives[index] === 0) this.eliminated.unshift(index);
    this.scores = this.lives.map((l) => l);
    this.env.audio.err();
    this.env.fx.burst(this.ball.x, this.ball.y, P[index] ?? C.gold, 20, 260);
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.resetDelay = 0.9;
  }

  /**
   * CPU paddle: read the ball a beat ahead on the axis it can actually cover.
   * The paddle tops out at 1.3 screens a second, so a fast corner still wins.
   */
  bot(player: number): BotIntent | null {
    const paddle = this.paddles[player];
    if (!paddle || (this.lives[player] ?? 0) <= 0) return null;
    const a = this.field();
    const b = this.ball;
    const vertical = paddle.side === 'left' || paddle.side === 'right';
    // Lead the ball only while it is coming this way; otherwise track it.
    const heading = vertical
      ? (paddle.side === 'left' ? b.vx < 0 : b.vx > 0)
      : (paddle.side === 'top' ? b.vy < 0 : b.vy > 0);
    const lead = heading ? 0.16 : 0.05;
    const target = vertical ? b.y + b.vy * lead : b.x + b.vx * lead;
    const cur = (vertical ? a.y : a.x) + (vertical ? a.h : a.w) * paddle.pos;
    const dir = clamp((target - cur) / 22, -1, 1);
    return vertical ? { x: 0, y: dir } : { x: dir, y: 0 };
  }

  draw(g: CanvasRenderingContext2D): void {
    drawArena(g, this.env, 'ground.tarmac', 'rgba(255,255,255,0.03)');
    const a = this.field();
    const padLen = 130;
    this.paddles.forEach((p, i) => {
      g.fillStyle = P[i] ?? '#fff';
      if (p.side === 'left' || p.side === 'right') {
        const x = p.side === 'left' ? a.x + 8 : a.x + a.w - 20;
        g.fillRect(x, a.y + a.h * p.pos - padLen / 2, 12, padLen);
      } else {
        const y = p.side === 'top' ? a.y + 8 : a.y + a.h - 20;
        g.fillRect(a.x + a.w * p.pos - padLen / 2, y, padLen, 12);
      }
      text(g, String(this.lives[i] ?? 0), p.side === 'left' ? a.x + 40 : p.side === 'right' ? a.x + a.w - 40 : a.x + a.w * p.pos, p.side === 'top' ? a.y + 34 : a.y + a.h - 34, 18, P[i]);
    });
    drawRollingBall(this.env, g, this.ball, this.ball.r * 2.6, 1);
    fillRound(g, a.x + a.w / 2 - 20, a.y + a.h / 2 - 20, 40, 40, 6, 'rgba(255,204,51,0.2)');
  }
}

export const courtGames: GameDef[] = [
  {
    id: 'sumo',
    name: 'Size Sumo',
    blurb: 'Tap to shove · hold to charge · stay inside the closing ring.',
    tags: ['ARENA'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'stick',
    duration: 45,
    instructions: ['Tap toward a rival for a quick shove.', 'Hold for 0.34 seconds to charge a heavy shoulder.', 'The dohyo closes in; recover toward the middle.', 'Winner: last wrestler inside the ring.'],
    icon: 'animal.panda',
    create: () => new Sumo(),
  },
  {
    id: 'icebounce',
    name: 'Angle Bounce',
    blurb: 'Slippery pucks in a shrinking rink.',
    tags: ['ARENA'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'stick',
    duration: 45,
    instructions: ['Slide with almost no friction.', 'The glowing circle shrinks every few seconds.', 'Be inside when it tightens.', 'Winner: whoever is safe inside the most shrink circles.'],
    icon: 'animal.penguin',
    create: () => new IceBounce(),
  },
  {
    id: 'hockey',
    name: 'Number Hockey',
    blurb: 'Guard your goal, smash the puck.',
    tags: ['ARENA'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'stick',
    duration: 50,
    instructions: ['Defend your side of the table.', 'First side to three goals wins.', 'Your paddle stays in your half.', 'Winner: first side to three goals, or most goals at time-up.'],
    icon: 'sports.puck',
    create: () => new Hockey(),
  },
  {
    id: 'football',
    name: 'Goal Counting',
    blurb: 'Kick the ball into the far goal.',
    tags: ['ARENA'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'stick',
    duration: 50,
    instructions: ['Push your disc into the ball.', 'Score in the goal at the far end.', 'Three goals takes it.', 'Winner: first side to three goals, or most goals at time-up.'],
    icon: 'sports.ball',
    create: () => new Football(),
  },
  {
    id: 'curling',
    name: 'Clock Curling',
    blurb: 'Slide stones closest to the button.',
    tags: ['PRECISION'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'drag',
    duration: 50,
    instructions: ['Tap behind your stone, then release.', 'Farther taps slide further.', 'Only stones in the house score.', 'Winner: the most points parked in the house.'],
    icon: 'prop.stone',
    create: () => new Curling(),
  },
  {
    id: 'pool',
    name: 'Number Pockets',
    blurb: 'Cue ball, six pockets, no mercy.',
    tags: ['PRECISION'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'drag',
    duration: 55,
    instructions: ['Tap behind the cue ball, then release.', 'Pocket an object ball to score.', 'The last hitter gets the point.', 'Winner: the most balls pocketed by the clock.'],
    icon: 'sports.ball',
    create: () => new Pool(),
  },
  {
    id: 'pocketballs',
    name: 'Balance Balls',
    blurb: 'Flick your ball into a pocket.',
    tags: ['PRECISION'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'drag',
    duration: 45,
    instructions: ['Tap away from your ball and release.', 'Pockets ring the table.', 'Every pocketed ball scores one.', 'Winner: the most balls pocketed by the clock.'],
    icon: 'sports.tennis',
    create: () => new PocketBalls(),
  },
  {
    id: 'diamondpong',
    name: 'Doubles Pong',
    blurb: 'Four walls, one ball, three lives.',
    tags: ['ARENA'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'stick',
    duration: 50,
    instructions: ['Slide along your wall.', 'Return the ball or lose a life.', 'Three lives each.', 'Winner: the last player with lives still standing.'],
    icon: 'sports.puck',
    create: () => new DiamondPong(),
  },
];
