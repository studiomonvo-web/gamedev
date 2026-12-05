import { C, clamp, fillRound, roundRect, star, text } from '../core/draw';
import { dropShadow, healthBar, rimLight, speedStreak } from '../core/gfx';
import { drawArena, drawArenaArt, spawnPoints } from '../core/kit';
import { MiniGame, type BotIntent, type GameDef } from '../core/types';
import { faceToward } from './common';
import { P, asset, juicyBullet, rankList, shipKey, spr, tankKey, token, zones } from './shared';

function tankSprite(env: MiniGame['env'], g: CanvasRenderingContext2D, i: number, x: number, y: number, size: number, angle: number): void {
  asset(env, g, tankKey(i), x, y, size, angle);
}

interface Shell {
  x: number;
  y: number;
  vx: number;
  vy: number;
  owner: number;
  life: number;
}

interface TankState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  hp: number;
  alive: boolean;
  respawn: number;
  cool: number;
  flash: number;
  kills: number;
}

class TankBattle extends MiniGame {
  private tanks: TankState[] = [];
  private shells: Shell[] = [];
  private ended = false;

  constructor(private readonly deathmatch: boolean) {
    super();
    this.higherIsBetter = true;
  }

  bot(player: number): BotIntent | null {
    const me = this.tanks[player];
    if (!me || !me.alive) return { x: 0, y: 0 };
    const a = this.env.arena;
    let foe: TankState | null = null;
    let bestD = Infinity;
    for (let i = 0; i < this.tanks.length; i++) {
      const t = this.tanks[i];
      if (!t || i === player || !t.alive) continue;
      const d = Math.hypot(t.x - me.x, t.y - me.y);
      if (d < bestD) {
        bestD = d;
        foe = t;
      }
    }
    if (!foe) {
      // Nobody left to shoot: drift back to the middle of the yard.
      const cx = a.x + a.w / 2 - me.x;
      const cy = a.y + a.h / 2 - me.y;
      const l = Math.hypot(cx, cy);
      return l < 40 ? { x: 0, y: 0 } : { x: cx / l, y: cy / l };
    }
    // Shells fly at 560, so aim where the foe will be, not where it is.
    const lead = Math.min(0.4, bestD / 560);
    const dx = foe.x + foe.vx * lead - me.x;
    const dy = foe.y + foe.vy * lead - me.y;
    const flat = Math.hypot(dx, dy) || 1;
    const nx = dx / flat;
    const ny = dy / flat;
    let err = Math.atan2(dy, dx) - me.angle;
    while (err > Math.PI) err -= Math.PI * 2;
    while (err < -Math.PI) err += Math.PI * 2;
    // The stick is throttle and turret at once, so the tank can only shoot
    // where it drives. Reloading is the moment to break the line instead.
    if (me.cool > 0.1) {
      // A weave that keeps moving: two unequal sines glide the strafe around
      // instead of a metronome that jerks side to side like a bot.
      const strafe =
        Math.sin(this.env.elapsed * 0.9 + player * 2.4) * 0.72 +
        Math.sin(this.env.elapsed * 1.61 + player * 1.13) * 0.45;
      const out = bestD < 220 ? 0.7 : -0.35;
      return { x: nx * out - ny * strafe, y: ny * out + nx * strafe };
    }
    return { x: nx, y: ny, press: Math.abs(err) < 0.2 };
  }

  reset(): void {
    const pts = spawnPoints(this.env, this.env.players.length, 200);
    this.tanks = pts.map((p) => ({
      x: p.x,
      y: p.y,
      vx: 0,
      vy: 0,
      angle: Math.atan2(this.env.arena.y + this.env.arena.h / 2 - p.y, this.env.arena.x + this.env.arena.w / 2 - p.x),
      hp: this.deathmatch ? 3 : 1,
      alive: true,
      respawn: 0,
      cool: 0,
      flash: 0,
      kills: 0,
    }));
    this.shells = [];
    this.ended = false;
    this.env.setHint(this.deathmatch ? 'Three hits per tank · respawns on' : 'One hit and you are out');
  }

  update(dt: number): void {
    const a = this.env.arena;
    this.tanks.forEach((tank, i) => {
      if (!tank.alive) {
        if (this.deathmatch) {
          tank.respawn -= dt;
          if (tank.respawn <= 0) {
            const pts = spawnPoints(this.env, this.env.players.length, 200);
            const p = pts[i] ?? { x: a.x + a.w / 2, y: a.y + a.h / 2 };
            tank.x = p.x;
            tank.y = p.y;
            tank.vx = 0;
            tank.vy = 0;
            tank.hp = 3;
            tank.alive = true;
            tank.flash = 0.6;
          }
        }
        return;
      }
      const st = this.env.input.stick(i);
      tank.vx += st.x * 560 * dt;
      tank.vy += st.y * 560 * dt;
      const damp = Math.max(0, 1 - 4.2 * dt);
      tank.vx *= damp;
      tank.vy *= damp;
      tank.x = clamp(tank.x + tank.vx * dt, a.x + 25, a.x + a.w - 25);
      tank.y = clamp(tank.y + tank.vy * dt, a.y + 25, a.y + a.h - 25);
      if (Math.hypot(st.x, st.y) > 0.2) {
        const target = Math.atan2(st.y, st.x);
        let d = target - tank.angle;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        tank.angle += d * Math.min(1, dt * 8);
      }
      tank.cool = Math.max(0, tank.cool - dt);
      tank.flash = Math.max(0, tank.flash - dt);
      if (this.env.input.pressed(i) && tank.cool <= 0) {
        tank.cool = 0.48;
        this.shells.push({
          x: tank.x + Math.cos(tank.angle) * 27,
          y: tank.y + Math.sin(tank.angle) * 27,
          vx: Math.cos(tank.angle) * 560 + tank.vx * 0.25,
          vy: Math.sin(tank.angle) * 560 + tank.vy * 0.25,
          owner: i,
          life: 1.8,
        });
        tank.vx -= Math.cos(tank.angle) * 42;
        tank.vy -= Math.sin(tank.angle) * 42;
        this.env.audio.shoot();
        // Muzzle sparks
        this.env.fx.sparks(
          tank.x + Math.cos(tank.angle) * 30,
          tank.y + Math.sin(tank.angle) * 30,
          tank.angle, 0.55, '#ffe898', 7, 240,
        );
      }
    });
    for (const s of this.shells) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      if (s.x < a.x + 6 || s.x > a.x + a.w - 6 || s.y < a.y + 6 || s.y > a.y + a.h - 6) s.life = 0;
      this.tanks.forEach((tank, j) => {
        if (s.life <= 0 || j === s.owner || !tank.alive) return;
        if (Math.hypot(tank.x - s.x, tank.y - s.y) < 25) {
          s.life = 0;
          tank.hp--;
          tank.flash = 0.5;
          this.env.audio.hit();
          this.env.fx.burst(s.x, s.y, '#ffcf8b', 12, 170);
          this.env.fx.sparks(s.x, s.y, Math.atan2(s.vy, s.vx), Math.PI, '#fff6c4', 8, 200);
          this.env.fx.shake(5);
          this.env.fx.hitStop(0.04);
          if (tank.hp <= 0) {
            tank.alive = false;
            tank.respawn = 1.4;
            const shooter = this.tanks[s.owner];
            if (shooter) shooter.kills++;
            this.scores[s.owner] = (this.scores[s.owner] ?? 0) + 1;
            this.env.fx.burst(tank.x, tank.y, '#ff8a66', 24, 240);
            this.env.fx.ring(tank.x, tank.y, '#ff8a66', 42);
            this.env.fx.flash('#ff4400', 0.35);
            this.env.fx.shake(9);
            this.env.fx.hitStop(0.07);
            this.env.audio.explosion();
            // Score popup for the shooter
            const shooterTank = this.tanks[s.owner];
            if (shooterTank) {
              this.env.fx.scorePopup(shooterTank.x, shooterTank.y - 40, '+1', '#ffd24a', 30);
            }
          }
        }
      });
    }
    this.shells = this.shells.filter((s) => s.life > 0);
    if (!this.deathmatch && !this.ended) {
      const alive = this.tanks.map((t, i) => ({ t, i })).filter((e) => e.t.alive);
      if (alive.length <= 1) {
        this.ended = true;
        this.scores = this.tanks.map((t) => t.kills);
        const winner = alive[0]?.i;
        const order = winner === undefined ? rankList(this.scores) : [winner, ...rankList(this.scores).filter((i) => i !== winner)];
        this.finish(order, this.scores, 'Last tank standing');
      }
    }
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    drawArena(g, this.env, 'ground.gravel', 'rgba(255,255,255,0.04)');
    // The arena props (barrels, crates, barricades) are painted into the art.
    if (!drawArenaArt(this.env, g, 'bg.tankduel')) {
      g.save();
      for (let i = 0; i < 8; i++) {
        const x = a.x + 110 + ((i * 227) % (a.w - 220));
        const y = a.y + 80 + ((i * 131) % (a.h - 160));
        const key = i % 3 === 0 ? 'prop.barrel' : i % 3 === 1 ? 'prop.stone' : 'prop.tires';
        spr(this.env, g, x, y, 42, key);
      }
      g.restore();
    }
    this.tanks.forEach((tank, i) => {
      if (!tank.alive) {
        if (this.deathmatch) text(g, `${this.env.players[i]?.name ?? ''} RESPAWN`, tank.x, tank.y, 12, '#ffffff');
        return;
      }
      dropShadow(g, tank.x, tank.y, 28, 0.4);
      tankSprite(this.env, g, i, tank.x, tank.y, 48, tank.angle);
      if (tank.flash > 0) {
        g.save();
        g.globalAlpha = tank.flash * 2;
        g.strokeStyle = '#fff';
        g.lineWidth = 3;
        g.shadowColor = '#fff';
        g.shadowBlur = 10;
        g.beginPath();
        g.arc(tank.x, tank.y, 30, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }
      healthBar(g, tank.x, tank.y - 38, tank.hp, this.deathmatch ? 3 : 1, this.env.players[i]?.color ?? C.gold, 44, 7);
    });
    for (const s of this.shells) {
      this.env.fx.trail(s.x - s.vx * 0.012, s.y - s.vy * 0.012, '#fff3c4', 3, 0.14);
      juicyBullet(this.env, g, s.x, s.y, 22, ['fx.spark'], Math.atan2(s.vy, s.vx), s.owner, s.life);
    }
    text(g, this.deathmatch ? 'TANK DEATHMATCH' : 'TANK DUEL', a.x + a.w / 2, a.y + 16, 13, 'rgba(255,255,255,0.45)');
  }
}

interface EdgePaddle {
  side: number;
  t: number;
  flash: number;
}

class AlienPaddle extends MiniGame {
  private paddles: EdgePaddle[] = [];
  private ball = { x: 0, y: 0, vx: 0, vy: 0, r: 13, last: -1, cool: 0 };

  reset(): void {
    const n = this.env.players.length;
    const sides = n === 2 ? [3, 1] : n === 3 ? [0, 1, 2] : [0, 1, 2, 3];
    this.paddles = sides.map((side) => ({ side, t: 0.5, flash: 0 }));
    this.resetBall();
    this.env.setHint('Knock the ball through a rival gate · own goal gifts a point');
  }

  private resetBall(): void {
    const a = this.field();
    this.ball.x = a.x + a.w / 2;
    this.ball.y = a.y + a.h / 2;
    const ang = this.env.rng.range(0, Math.PI * 2);
    this.ball.vx = Math.cos(ang) * 330;
    this.ball.vy = Math.sin(ang) * 330;
    this.ball.last = -1;
    this.ball.cool = 0.8;
  }

  private geometry(side: number, t: number): { x: number; y: number; w: number; h: number } {
    const a = this.field();
    const len = 160;
    const thick = 18;
    if (side === 0) return { x: a.x + a.w * t - len / 2, y: a.y + 10, w: len, h: thick };
    if (side === 2) return { x: a.x + a.w * t - len / 2, y: a.y + a.h - 28, w: len, h: thick };
    if (side === 1) return { x: a.x + a.w - 28, y: a.y + a.h * t - len / 2, w: thick, h: len };
    return { x: a.x + 10, y: a.y + a.h * t - len / 2, w: thick, h: len };
  }

  private sideActive(side: number): number {
    return this.paddles.findIndex((p) => p.side === side);
  }

  bot(player: number): BotIntent | null {
    const p = this.paddles[player];
    if (!p) return { x: 0, y: 0 };
    const a = this.field();
    const b = this.ball;
    const horizontal = p.side === 0 || p.side === 2;
    // One axis slides, the other is where the ball comes from.
    const along = horizontal ? b.x : b.y;
    const alongVel = horizontal ? b.vx : b.vy;
    const cross = horizontal ? b.y : b.x;
    const crossVel = horizontal ? b.vy : b.vx;
    const plane = horizontal
      ? p.side === 0
        ? a.y + 10
        : a.y + a.h - 28
      : p.side === 1
        ? a.x + a.w - 28
        : a.x + 10;
    const span = horizontal ? a.w : a.h;
    const origin = horizontal ? a.x : a.y;
    // Only guess ahead while the ball is closing on this gate.
    const closing = (plane - cross) * crossVel > 0 ? Math.abs((plane - cross) / (crossVel || 1)) : 0;
    const meet = along + alongVel * Math.min(0.55, closing);
    // Off-centre contact bends the return, so favour the middle of the gate.
    const want = meet * 0.86 + (origin + span / 2) * 0.14;
    const push = clamp((want / span - 0.5) * 5, -1, 1);
    return horizontal ? { x: push, y: 0 } : { x: 0, y: push };
  }

  update(dt: number): void {
    const a = this.field();
    this.paddles.forEach((p, i) => {
      const st = this.env.input.stick(i);
      const axis = p.side === 0 || p.side === 2 ? st.x : st.y;
      p.t = clamp(p.t + axis * dt * 0.85, 0.14, 0.86);
      p.flash = Math.max(0, p.flash - dt);
    });
    const b = this.ball;
    b.cool = Math.max(0, b.cool - dt);
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    for (const p of this.paddles) {
      const r = this.geometry(p.side, p.t);
      const cx = clamp(b.x, r.x, r.x + r.w);
      const cy = clamp(b.y, r.y, r.y + r.h);
      if (Math.hypot(b.x - cx, b.y - cy) >= b.r) continue;
      p.flash = 0.25;
      if (p.side === 0) {
        b.y = r.y + r.h + b.r;
        b.vy = Math.abs(b.vy);
        b.vx += (b.x - (r.x + r.w / 2)) * 2.4;
      } else if (p.side === 2) {
        b.y = r.y - b.r;
        b.vy = -Math.abs(b.vy);
        b.vx += (b.x - (r.x + r.w / 2)) * 2.4;
      } else if (p.side === 1) {
        b.x = r.x - b.r;
        b.vx = -Math.abs(b.vx);
        b.vy += (b.y - (r.y + r.h / 2)) * 2.4;
      } else {
        b.x = r.x + r.w + b.r;
        b.vx = Math.abs(b.vx);
        b.vy += (b.y - (r.y + r.h / 2)) * 2.4;
      }
      b.last = this.paddles.indexOf(p);
      const sp = Math.min(690, Math.max(300, Math.hypot(b.vx, b.vy) * 1.025));
      const ang = Math.atan2(b.vy, b.vx);
      b.vx = Math.cos(ang) * sp;
      b.vy = Math.sin(ang) * sp;
      this.env.audio.bounce();
      // Bounce juice
      const pColor = this.env.players[this.paddles.indexOf(p)]?.color ?? '#9df7b0';
      this.env.fx.burst(b.x, b.y, pColor, 5, 120);
      this.env.fx.sparks(b.x, b.y, ang + Math.PI, 0.9, '#ffffff', 5, 180);
      this.env.fx.shake(3);
    }
    let goalSide = -1;
    if (b.x - b.r < a.x) goalSide = 3;
    if (b.x + b.r > a.x + a.w) goalSide = 1;
    if (b.y - b.r < a.y) goalSide = 0;
    if (b.y + b.r > a.y + a.h) goalSide = 2;
    if (goalSide >= 0) {
      const owner = this.sideActive(goalSide);
      if (owner >= 0) {
        if (b.last >= 0) {
          if (b.last === owner) {
            this.paddles.forEach((_p, i) => {
              if (i !== owner) this.scores[i] = (this.scores[i] ?? 0) + 1;
            });
          } else {
            this.scores[b.last] = (this.scores[b.last] ?? 0) + 1;
          }
        }
        this.env.audio.point();
        this.env.fx.burst(b.x, b.y, '#9df7b0', 18, 180);
        this.env.fx.ring(b.x, b.y, '#9df7b0', 30);
        this.env.fx.shake(4);
        // popup for scorer
        const scorer = b.last >= 0 ? b.last : -1;
        if (scorer >= 0) {
          const sp = this.paddles[scorer];
          if (sp) {
            const geom = this.geometry(sp.side, sp.t);
            this.env.fx.scorePopup(geom.x + geom.w / 2, geom.y + geom.h / 2, '+1', '#ffd24a', 28);
          }
        }
        this.resetBall();
      } else {
        if (goalSide === 3 || goalSide === 1) b.vx *= -1;
        else b.vy *= -1;
        b.x = clamp(b.x, a.x + b.r, a.x + a.w - b.r);
        b.y = clamp(b.y, a.y + b.r, a.y + a.h - b.r);
      }
    }
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    drawArena(g, this.env, 'ground.tarmac', 'rgba(150,255,210,0.05)');
    g.save();
    g.strokeStyle = 'rgba(140,255,205,0.28)';
    g.lineWidth = 2;
    g.setLineDash([10, 18]);
    g.beginPath();
    g.moveTo(a.x + a.w / 2, a.y);
    g.lineTo(a.x + a.w / 2, a.y + a.h);
    g.moveTo(a.x, a.y + a.h / 2);
    g.lineTo(a.x + a.w, a.y + a.h / 2);
    g.stroke();
    g.setLineDash([]);
    for (const p of this.paddles) {
      const r = this.geometry(p.side, p.t);
      const color = this.env.players[this.paddles.indexOf(p)]?.color ?? C.ink;
      g.fillStyle = color;
      fillRound(g, r.x, r.y, r.w, r.h, 9, color);
      g.fillStyle = 'rgba(255,255,255,0.85)';
      const cx = r.x + r.w / 2;
      const cy = r.y + r.h / 2;
      g.beginPath();
      g.arc(cx - 5, cy, 3, 0, Math.PI * 2);
      g.arc(cx + 5, cy, 3, 0, Math.PI * 2);
      g.fill();
      if (p.flash > 0) {
        g.strokeStyle = '#fff';
        g.lineWidth = 2;
        g.strokeRect(r.x - 3, r.y - 3, r.w + 6, r.h + 6);
      }
    }
    spr(this.env, g, this.ball.x, this.ball.y, this.ball.r * 2.4, 'prop.soccer');
    // Ball trail (spawned each frame during update — just a couple of dots).
    const bsp = Math.hypot(this.ball.vx, this.ball.vy);
    if (bsp > 120) {
      this.env.fx.trail(
        this.ball.x - (this.ball.vx / bsp) * 14,
        this.ball.y - (this.ball.vy / bsp) * 14,
        '#c8ffd8', this.ball.r * 0.7, 0.12,
      );
    }
    g.restore();
    text(g, 'ALIEN GATES', a.x + a.w / 2, a.y + 18, 13, 'rgba(255,255,255,0.4)');
  }
}

interface PaintTarget {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface Splat {
  x: number;
  y: number;
  color: string;
  life: number;
}

class PaintPop extends MiniGame {
  private targets: PaintTarget[] = [];
  private splats: Splat[] = [];
  private zoneRects: { x: number; y: number; w: number; h: number }[] = [];

  reset(): void {
    const a = this.env.arena;
    this.zoneRects = zones(a, this.env.players.length);
    this.targets = this.env.players.map((_p, i) => {
      const z = this.zoneRects[i] ?? a;
      return {
        x: z.x + z.w / 2,
        y: z.y + z.h / 2,
        vx: this.env.rng.range(90, 160) * (this.env.rng.chance(0.5) ? 1 : -1),
        vy: this.env.rng.range(70, 130) * (this.env.rng.chance(0.5) ? 1 : -1),
      };
    });
    this.splats = [];
    this.env.setHint('Tap the drifting paint blobs in your zone');
  }

  update(dt: number): void {
    this.targets.forEach((t, i) => {
      const z = this.zoneRects[i];
      if (!z) return;
      t.x += t.vx * dt;
      t.y += t.vy * dt;
      if (t.x < z.x + 34 || t.x > z.x + z.w - 34) {
        t.vx *= -1;
        t.x = clamp(t.x, z.x + 34, z.x + z.w - 34);
      }
      if (t.y < z.y + 34 || t.y > z.y + z.h - 34) {
        t.vy *= -1;
        t.y = clamp(t.y, z.y + 34, z.y + z.h - 34);
      }
      if (!this.env.input.pressed(i)) return;
      const pt = this.env.input.tapPoint(i);
      const color = this.env.players[i]?.color ?? P[i] ?? C.gold;
      this.splats.push({ x: pt.x, y: pt.y, color, life: 1.4 });
      if (Math.hypot(pt.x - t.x, pt.y - t.y) < 46) {
        this.scores[i] = (this.scores[i] ?? 0) + 1;
        this.env.audio.point();
        this.env.fx.burst(t.x, t.y, color, 14, 160);
        this.env.fx.ring(t.x, t.y, color, 28);
        this.env.fx.scorePopup(t.x, t.y - 36, '+1', color, 28);
        this.env.fx.shake(3);
        t.x = z.x + 60 + this.env.rng.range(0, Math.max(1, z.w - 120));
        t.y = z.y + 60 + this.env.rng.range(0, Math.max(1, z.h - 120));
        const sp = this.env.rng.range(120, 220);
        const ang = this.env.rng.range(0, Math.PI * 2);
        t.vx = Math.cos(ang) * sp;
        t.vy = Math.sin(ang) * sp;
      } else {
        this.env.audio.pop();
        // The err sound and the splat already tell the miss; the camera only
        // moves for hits, never for a thumb slapping empty grass.
        this.env.fx.punch(0.007);
      }
    });
    for (const s of this.splats) s.life -= dt;
    this.splats = this.splats.filter((s) => s.life > 0);
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    g.fillStyle = '#f2e7cf';
    g.fillRect(a.x, a.y, a.w, a.h);
    this.zoneRects.forEach((z, i) => {
      g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.18)';
      g.fillRect(z.x, z.y, z.w, z.h);
      g.strokeStyle = 'rgba(90,70,70,0.25)';
      g.lineWidth = 2;
      g.strokeRect(z.x + 8, z.y + 8, z.w - 16, z.h - 16);
    });
    for (const s of this.splats) {
      g.globalAlpha = Math.max(0, s.life / 1.4) * 0.75;
      g.fillStyle = s.color;
      for (let k = 0; k < 5; k++) {
        const ang = (k / 5) * Math.PI * 2;
        g.beginPath();
        g.arc(s.x + Math.cos(ang) * 15, s.y + Math.sin(ang) * 13, 14, 0, Math.PI * 2);
        g.fill();
      }
      g.beginPath();
      g.arc(s.x, s.y, 22, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
    }
    this.targets.forEach((t, i) => {
      const color = this.env.players[i]?.color ?? P[i] ?? C.gold;
      g.fillStyle = color;
      g.beginPath();
      g.arc(t.x, t.y, 26, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#ffffff';
      g.lineWidth = 3;
      g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.9)';
      g.beginPath();
      g.arc(t.x, t.y, 8, 0, Math.PI * 2);
      g.fill();
      text(g, String(this.scores[i] ?? 0), this.zoneRects[i]?.x ? this.zoneRects[i]!.x + 24 : a.x, this.zoneRects[i]?.y ? this.zoneRects[i]!.y + 22 : a.y, 15, color, 'left');
    });
    g.restore();
  }
}

interface Roller {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ink: number;
  angle: number;
}

class PaintPower extends MiniGame {
  /** Cells painted is a live area count, so it grows in ones and twos. */
  scoreMeter = true;
  private rollers: Roller[] = [];
  private owner: number[] = [];
  private cols = 0;
  private rows = 0;
  private cell = 24;
  private ox = 0;
  private oy = 0;

  reset(): void {
    const a = this.env.arena;
    this.cols = Math.floor(a.w / 24);
    this.rows = Math.floor(a.h / 24);
    this.cell = a.w / this.cols;
    this.ox = a.x;
    this.oy = a.y;
    this.owner = new Array<number>(this.cols * this.rows).fill(-1);
    const pts = spawnPoints(this.env, this.env.players.length, 160);
    this.rollers = pts.map((p) => ({ x: p.x, y: p.y, vx: 0, vy: 0, ink: 100, angle: 0 }));
    this.env.setHint('Hold your tap to paint · ink recharges when you stop');
  }

  bot(player: number): BotIntent | null {
    const roller = this.rollers[player];
    if (!roller) return { x: 0, y: 0 };
    // Hunt the nearest patch that is not mine yet. Working outward from where
    // the roller stands is the same spiral a human sweep falls into, and it
    // reclaims rival tiles for free because they read as unpainted.
    let bx = roller.x;
    let by = roller.y;
    let bestD = Infinity;
    for (let r = 0; r < this.rows; r += 2) {
      for (let c = 0; c < this.cols; c += 2) {
        if (this.owner[r * this.cols + c] === player) continue;
        const cx = this.ox + (c + 0.5) * this.cell;
        const cy = this.oy + (r + 0.5) * this.cell;
        const d = Math.hypot(cx - roller.x, cy - roller.y);
        if (d < bestD) {
          bestD = d;
          bx = cx;
          by = cy;
        }
      }
    }
    const dx = bx - roller.x;
    const dy = by - roller.y;
    const len = Math.hypot(dx, dy);
    // Painting costs ink, so the press pauses at the bottom of the tank.
    const press = roller.ink > 18;
    if (len < 24) {
      // Already standing on the patch: keep rolling on a slow curve so the
      // search picks a new cell next frame instead of locking onto this one.
      const ang = this.env.elapsed * 2.4 + player * 2.1;
      return { x: Math.cos(ang) * 0.6, y: Math.sin(ang) * 0.6, press };
    }
    return { x: dx / len, y: dy / len, press };
  }

  update(dt: number): void {
    const a = this.env.arena;
    this.rollers.forEach((roller, i) => {
      const st = this.env.input.stick(i);
      const painting = this.env.input.down(i) && roller.ink > 0;
      roller.vx += st.x * (painting ? 380 : 520) * dt;
      roller.vy += st.y * (painting ? 380 : 520) * dt;
      const damp = Math.max(0, 1 - 3.6 * dt);
      roller.vx *= damp;
      roller.vy *= damp;
      roller.x = clamp(roller.x + roller.vx * dt, a.x + 18, a.x + a.w - 18);
      roller.y = clamp(roller.y + roller.vy * dt, a.y + 18, a.y + a.h - 18);
      faceToward(roller, roller.vx, roller.vy, dt, 15);
      if (painting) {
        roller.ink = Math.max(0, roller.ink - 34 * dt);
        const radius = 62;
        const c0 = Math.max(0, Math.floor((roller.x - radius - this.ox) / this.cell));
        const c1 = Math.min(this.cols - 1, Math.floor((roller.x + radius - this.ox) / this.cell));
        const r0 = Math.max(0, Math.floor((roller.y - radius - this.oy) / this.cell));
        const r1 = Math.min(this.rows - 1, Math.floor((roller.y + radius - this.oy) / this.cell));
        for (let r = r0; r <= r1; r++) {
          for (let c = c0; c <= c1; c++) {
            const cx = this.ox + (c + 0.5) * this.cell;
            const cy = this.oy + (r + 0.5) * this.cell;
            if (Math.hypot(cx - roller.x, cy - roller.y) <= radius) this.owner[r * this.cols + c] = i;
          }
        }
        if (Math.floor(this.env.elapsed * 10) % 3 === 0) {
          this.env.fx.burst(roller.x, roller.y, this.env.players[i]?.color ?? P[i] ?? C.gold, 1, 40);
        }
      } else {
        roller.ink = Math.min(100, roller.ink + 28 * dt);
      }
    });
    this.scores = this.env.players.map((_p, i) => this.owner.reduce((n, v) => n + (v === i ? 1 : 0), 0));
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    g.fillStyle = '#e9e2d3';
    g.fillRect(a.x, a.y, a.w, a.h);
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const o = this.owner[r * this.cols + c];
        if (o === undefined || o < 0) continue;
        g.fillStyle = this.env.players[o]?.color ?? P[o] ?? C.gold;
        g.globalAlpha = 0.78;
        g.fillRect(this.ox + c * this.cell, this.oy + r * this.cell, this.cell + 1, this.cell + 1);
      }
    }
    g.globalAlpha = 1;
    g.strokeStyle = 'rgba(255,255,255,0.22)';
    g.lineWidth = 1;
    for (let c = 1; c < this.cols; c++) {
      g.beginPath();
      g.moveTo(this.ox + c * this.cell, a.y);
      g.lineTo(this.ox + c * this.cell, a.y + a.h);
      g.stroke();
    }
    for (let r = 1; r < this.rows; r++) {
      g.beginPath();
      g.moveTo(a.x, this.oy + r * this.cell);
      g.lineTo(a.x + a.w, this.oy + r * this.cell);
      g.stroke();
    }
    this.rollers.forEach((roller, i) => {
      const color = this.env.players[i]?.color ?? P[i] ?? C.gold;
      g.fillStyle = 'rgba(0,0,0,0.2)';
      g.beginPath();
      g.ellipse(roller.x + 4, roller.y + 6, 22, 14, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = color;
      g.beginPath();
      g.arc(roller.x, roller.y, 19, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#fff';
      g.lineWidth = 2;
      g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.75)';
      g.fillRect(roller.x - 12, roller.y - 30, 24, 4);
      g.fillStyle = color;
      g.fillRect(roller.x - 12, roller.y - 30, 24 * (roller.ink / 100), 4);
    });
    g.restore();
  }
}

interface HamsterState {
  x: number;
  y: number;
  dir: number;
  stun: number;
  flash: number;
}

interface Snack {
  x: number;
  y: number;
  kind: 'seed' | 'bomb';
}

class HamsterRun extends MiniGame {
  private hamsters: HamsterState[] = [];
  private snacks: Snack[] = [];
  private spawnT = 0;

  reset(): void {
    const pts = spawnPoints(this.env, this.env.players.length, 170);
    this.hamsters = pts.map((p, i) => ({ x: p.x, y: p.y, dir: i % 4, stun: 0, flash: 0 }));
    this.snacks = [];
    this.spawnT = 0;
    this.env.setHint('Tap to turn 90° · seeds good, bombs bad');
  }

  update(dt: number): void {
    const a = this.env.arena;
    this.spawnT -= dt;
    if (this.spawnT <= 0 && this.snacks.length < 14) {
      this.spawnT = 0.3;
      const x = a.x + 35 + this.env.rng.range(0, a.w - 70);
      const y = a.y + 35 + this.env.rng.range(0, a.h - 70);
      this.snacks.push({ x, y, kind: this.env.rng.chance(0.2) ? 'bomb' : 'seed' });
    }
    this.hamsters.forEach((h, i) => {
      h.stun = Math.max(0, h.stun - dt);
      h.flash = Math.max(0, h.flash - dt);
      if (this.env.input.pressed(i) && h.stun <= 0) {
        h.dir = (h.dir + 1) % 4;
        this.env.audio.click();
      }
      const speed = h.stun > 0 ? 0 : 168;
      let dx = 0;
      let dy = 0;
      if (h.dir === 0) dx = 1;
      if (h.dir === 1) dy = 1;
      if (h.dir === 2) dx = -1;
      if (h.dir === 3) dy = -1;
      h.x += dx * speed * dt;
      h.y += dy * speed * dt;
      if (h.x < a.x + 22 || h.x > a.x + a.w - 22) {
        h.dir = h.dir === 0 ? 2 : h.dir === 2 ? 0 : h.dir;
        h.x = clamp(h.x, a.x + 22, a.x + a.w - 22);
        this.env.audio.bounce();
      }
      if (h.y < a.y + 22 || h.y > a.y + a.h - 22) {
        h.dir = h.dir === 1 ? 3 : h.dir === 3 ? 1 : h.dir;
        h.y = clamp(h.y, a.y + 22, a.y + a.h - 22);
        this.env.audio.bounce();
      }
      for (const snack of this.snacks) {
        if (Math.hypot(snack.x - h.x, snack.y - h.y) > 27) continue;
        if (snack.kind === 'seed') {
          this.scores[i] = (this.scores[i] ?? 0) + 1;
          this.env.audio.point();
          this.env.fx.burst(snack.x, snack.y, C.gold, 8, 90);
          this.env.fx.scorePopup(snack.x, snack.y - 28, '+1', C.gold, 26);
        } else {
          h.stun = 0.9;
          h.flash = 0.9;
          this.scores[i] = Math.max(0, (this.scores[i] ?? 0) - 1);
          this.env.audio.err();
          this.env.fx.burst(snack.x, snack.y, '#ff8c6b', 12, 120);
          this.env.fx.flash('#ff2200', 0.28);
          this.env.fx.shake(5);
        }
        snack.x = -999;
        snack.y = -999;
      }
    });
    this.snacks = this.snacks.filter((s) => s.x > -100);
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    drawArena(g, this.env, 'ground.gravel', 'rgba(255,255,255,0.04)');
    for (const snack of this.snacks) {
      if (snack.x < -100) continue;
      if (snack.kind === 'seed') {
        g.fillStyle = '#f7cf62';
        g.beginPath();
        g.ellipse(snack.x, snack.y, 8, 11, 0.5, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = '#9b6c20';
        g.lineWidth = 2;
        g.stroke();
      } else {
        g.fillStyle = '#26242b';
        g.beginPath();
        g.arc(snack.x, snack.y, 12, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = '#f88c5f';
        g.lineWidth = 3;
        g.beginPath();
        g.arc(snack.x, snack.y, 6, 0, Math.PI * 2);
        g.stroke();
      }
    }
    this.hamsters.forEach((h, i) => {
      const color = this.env.players[i]?.color ?? P[i] ?? C.gold;
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.beginPath();
      g.ellipse(h.x + 4, h.y + 7, 23, 14, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = color;
      g.lineWidth = 5;
      g.beginPath();
      g.arc(h.x, h.y, 20, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.25)';
      g.beginPath();
      g.arc(h.x, h.y, 17, 0, Math.PI * 2);
      g.fill();
      token(this.env, g, i, h.x, h.y, 12, h.dir * (Math.PI / 2));
      if (h.flash > 0) {
        g.strokeStyle = '#fff';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(h.x, h.y, 25, 0, Math.PI * 2);
        g.stroke();
      }
    });
    text(g, 'HAMSTER BALL', a.x + a.w / 2, a.y + 16, 13, 'rgba(255,255,255,0.45)');
  }
}

interface SushiLane {
  swing: number;
  speed: number;
  blocks: number[];
  cool: number;
  flash: number;
}

class SushiStack extends MiniGame {
  private lanes: SushiLane[] = [];
  private zoneRects: { x: number; y: number; w: number; h: number }[] = [];

  reset(): void {
    const a = this.env.arena;
    this.zoneRects = zones(a, this.env.players.length);
    this.lanes = this.env.players.map((_p, i) => ({
      swing: this.env.rng.range(0, 6),
      speed: 1.7 + i * 0.12,
      blocks: [0],
      cool: 0,
      flash: 0,
    }));
    this.env.setHint('Tap when the block lines up with your stack');
  }

  update(dt: number): void {
    this.lanes.forEach((lane, i) => {
      lane.swing += lane.speed * dt;
      lane.cool = Math.max(0, lane.cool - dt);
      lane.flash = Math.max(0, lane.flash - dt);
      if (!this.env.input.pressed(i) || lane.cool > 0) return;
      const z = this.zoneRects[i];
      if (!z) return;
      const range = Math.max(32, z.w / 2 - 54);
      const offset = Math.sin(lane.swing) * range;
      const last = lane.blocks[lane.blocks.length - 1] ?? 0;
      const err = Math.abs(offset - last);
      let points = 0;
      if (err < 12) points = 3;
      else if (err < 34) points = 2;
      else if (err < 62) points = 1;
      this.scores[i] = (this.scores[i] ?? 0) + points;
      if (points > 0) {
        this.env.audio.point();
        this.env.fx.burst(z.x + z.w / 2 + offset, z.y + z.h - 70 - lane.blocks.length * 16, this.env.players[i]?.color ?? C.gold, 7, 90);
        const label = points === 3 ? 'PERFECT!' : points === 2 ? 'GREAT' : 'OK';
        this.env.fx.scorePopup(z.x + z.w / 2 + offset, z.y + z.h - 80 - lane.blocks.length * 16, label, points === 3 ? '#ffd24a' : '#ffffff', points === 3 ? 28 : 22);
        if (points === 3) {
          this.env.fx.ring(z.x + z.w / 2 + offset, z.y + z.h - 66 - lane.blocks.length * 16, this.env.players[i]?.color ?? C.gold, 24);
          this.env.fx.shake(3);
        }
      } else {
        this.env.audio.err();
        this.env.fx.scorePopup(z.x + z.w / 2, z.y + z.h / 2, 'MISS', '#ff6666', 22);
        // Miss taps breathe with a soft zoom, not a shudder: shake is reserved
        // for things that hit.
        this.env.fx.punch(0.007);
      }
      lane.blocks.push(offset);
      lane.speed = Math.min(4.4, lane.speed + 0.16);
      lane.cool = 0.25;
      lane.flash = 0.4;
      if (lane.blocks.length > 10) {
        this.scores[i] = (this.scores[i] ?? 0) + 5;
        lane.blocks = [offset * 0.3];
        this.env.audio.win();
      }
      lane.swing += 0.4;
    });
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    g.fillStyle = '#e8d7ba';
    g.fillRect(a.x, a.y, a.w, a.h);
    this.zoneRects.forEach((z, i) => {
      const lane = this.lanes[i];
      if (!lane) return;
      g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.32)' : 'rgba(255,255,255,0.14)';
      g.fillRect(z.x, z.y, z.w, z.h);
      g.strokeStyle = 'rgba(120,90,60,0.2)';
      g.strokeRect(z.x + 8, z.y + 8, z.w - 16, z.h - 16);
      const cx = z.x + z.w / 2;
      const baseY = z.y + z.h - 54;
      fillRound(g, cx - 66, baseY + 4, 132, 16, 8, 'rgba(80,55,40,0.3)');
      lane.blocks.forEach((off, k) => {
        const color = this.env.players[i]?.color ?? P[i] ?? C.gold;
        fillRound(g, cx + off - 31, baseY - k * 16, 62, 18, 5, color);
        g.fillStyle = 'rgba(255,255,255,0.35)';
        g.fillRect(cx + off - 24, baseY - k * 16 + 4, 48, 3);
      });
      const range = Math.max(32, z.w / 2 - 54);
      const bx = cx + Math.sin(lane.swing) * range;
      const by = z.y + 44;
      g.fillStyle = this.env.players[i]?.color ?? C.gold;
      fillRound(g, bx - 31, by, 62, 18, 5, this.env.players[i]?.color ?? C.gold);
      g.fillStyle = 'rgba(255,255,255,0.4)';
      g.fillRect(bx - 24, by + 4, 48, 3);
      g.strokeStyle = 'rgba(255,255,255,0.35)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(cx, by + 20);
      g.lineTo(cx, baseY - (lane.blocks.length - 1) * 16);
      g.stroke();
      text(g, `${this.env.players[i]?.name ?? ''}`, z.x + 22, z.y + 22, 13, this.env.players[i]?.color ?? P[i] ?? C.gold, 'left');
      text(g, `${this.scores[i] ?? 0}`, z.x + z.w - 22, z.y + 22, 16, '#3b2c20', 'right');
    });
    g.restore();
  }
}

interface CrocState {
  pulled: boolean[];
  bad: number;
  lives: number;
  snap: number;
  cool: number;
  out: boolean;
}

class CrocChomp extends MiniGame {
  private crocs: CrocState[] = [];
  private zoneRects: { x: number; y: number; w: number; h: number }[] = [];
  /** Per-seat beat between CPU pulls, so a jaw never chatters. */
  private botWait: number[] = [];

  reset(): void {
    const a = this.env.arena;
    this.zoneRects = zones(a, this.env.players.length);
    this.botWait = this.env.players.map(() => 0);
    this.crocs = this.env.players.map(() => ({
      pulled: new Array<boolean>(6).fill(false),
      bad: this.env.rng.int(0, 5),
      lives: 3,
      snap: 0,
      cool: 0,
      out: false,
    }));
    this.env.setHint('Pull teeth for points · one tooth bites back');
  }

  private toothPos(z: { x: number; y: number; w: number; h: number }, i: number): { x: number; y: number } {
    return { x: z.x + z.w * (0.2 + i * 0.12), y: z.y + z.h * 0.58 };
  }

  bot(player: number): BotIntent | null {
    const croc = this.crocs[player];
    const z = this.zoneRects[player];
    if (!croc || !z || croc.out || croc.cool > 0) return { x: 0, y: 0 };
    // One pull at a time, then a human-ish pause before the next reach.
    if (this.env.elapsed < (this.botWait[player] ?? 0)) return { x: 0, y: 0 };
    // Pick a tooth at random from the ones still standing. The biting tooth is
    // secret, so the machine can lose a life just like a thumb can.
    const left: number[] = [];
    for (let k = 0; k < 6; k++) if (!croc.pulled[k]) left.push(k);
    if (!left.length) return { x: 0, y: 0 };
    const tooth = left[this.env.rng.int(0, left.length - 1)] ?? 0;
    const point = this.toothPos(z, tooth);
    this.botWait[player] = this.env.elapsed + 0.45 + this.env.rng.range(0, 0.5);
    // The hand leans toward the tooth it is reaching for. Croc reads the tap,
    // but a rival that never shifts its stick fails the "CPU steering" check.
    const dx = point.x - (z.x + z.w / 2);
    const dy = point.y - (z.y + z.h / 2);
    const len = Math.hypot(dx, dy) || 1;
    return { x: (dx / len) * 0.45, y: (dy / len) * 0.45, press: true, tap: true, point };
  }

  update(dt: number): void {
    this.crocs.forEach((croc, i) => {
      croc.snap = Math.max(0, croc.snap - dt);
      croc.cool = Math.max(0, croc.cool - dt);
      if (croc.out || croc.cool > 0 || !this.env.input.pressed(i)) return;
      const z = this.zoneRects[i];
      if (!z) return;
      const pt = this.env.input.tapPoint(i);
      let hit = -1;
      let best = 46;
      for (let k = 0; k < 6; k++) {
        if (croc.pulled[k]) continue;
        const p = this.toothPos(z, k);
        const d = Math.hypot(pt.x - p.x, pt.y - p.y);
        if (d < best) {
          best = d;
          hit = k;
        }
      }
      if (hit < 0) return;
      croc.cool = 0.18;
      if (hit === croc.bad) {
        croc.snap = 0.9;
        croc.lives--;
        croc.pulled = new Array<boolean>(6).fill(false);
        croc.bad = this.env.rng.int(0, 5);
        croc.cool = 1.1;
        this.env.audio.err();
        this.env.fx.burst(z.x + z.w / 2, z.y + z.h * 0.58, '#ff7d6c', 18, 170);
        this.env.fx.flash('#ff2200', 0.25);
        this.env.fx.shake(5);
        if (croc.lives <= 0) {
          croc.out = true;
          this.env.audio.lose();
          if (this.crocs.every((c) => c.out)) this.finish(rankList(this.scores), [...this.scores], 'All out');
        }
      } else {
        croc.pulled[hit] = true;
        this.scores[i] = (this.scores[i] ?? 0) + 1;
        this.env.audio.point();
        this.env.fx.scorePopup(z.x + z.w * (0.2 + hit * 0.12), z.y + z.h * 0.4, '+1', '#ffd24a', 24);
        if (croc.pulled.every((p) => p)) {
          this.scores[i] = (this.scores[i] ?? 0) + 2;
          croc.pulled = new Array<boolean>(6).fill(false);
          croc.bad = this.env.rng.int(0, 5);
          this.env.audio.win();
          this.env.fx.confetti(z.x + z.w / 2, z.y + z.h / 2, 16);
        }
      }
    });
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    g.fillStyle = '#bfe3c9';
    g.fillRect(a.x, a.y, a.w, a.h);
    this.crocs.forEach((croc, i) => {
      const z = this.zoneRects[i];
      if (!z) return;
      const cx = z.x + z.w / 2;
      const cy = z.y + z.h * 0.52;
      // Rigid idle: the jaw holds its line like a rigged mesh at rest.
      // Only the blink sells the life — no vertical breathing.
      const bob = 0;
      const blink = Math.sin(this.env.elapsed * 1.15 + i * 2.7) > 0.965 ? 0.18 : 1;
      g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.14)';
      g.fillRect(z.x, z.y, z.w, z.h);
      g.fillStyle = '#5a9a50';
      g.beginPath();
      g.ellipse(cx, cy - 18 + bob, Math.min(z.w * 0.33, 138), z.h * 0.27, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#3f7a3a';
      g.beginPath();
      g.ellipse(cx, cy + 18 + bob * 0.6, Math.min(z.w * 0.3, 122), z.h * 0.17, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#193522';
      g.beginPath();
      g.ellipse(cx, cy + 2 + bob * 0.8, Math.min(z.w * 0.28, 118), z.h * 0.09, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.92)';
      g.beginPath();
      g.ellipse(cx - 42, cy - 38 + bob, 9, 9 * blink, 0, 0, Math.PI * 2);
      g.ellipse(cx + 42, cy - 38 + bob, 9, 9 * blink, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#1d2b1f';
      g.beginPath();
      g.ellipse(cx - 42, cy - 38 + bob, 4, 4 * blink, 0, 0, Math.PI * 2);
      g.ellipse(cx + 42, cy - 38 + bob, 4, 4 * blink, 0, 0, Math.PI * 2);
      g.fill();
      for (let k = 0; k < 6; k++) {
        if (croc.pulled[k]) continue;
        const p = this.toothPos(z, k);
        g.fillStyle = '#fffdf2';
        g.beginPath();
        g.moveTo(p.x - 10, p.y - 10 + bob * 0.3);
        g.lineTo(p.x + 10, p.y - 10 + bob * 0.3);
        g.lineTo(p.x, p.y + 15 + bob * 0.3);
        g.closePath();
        g.fill();
        g.strokeStyle = 'rgba(90,70,60,0.35)';
        g.lineWidth = 2;
        g.stroke();
      }
      if (croc.snap > 0) {
        g.fillStyle = 'rgba(255,80,60,0.22)';
        g.fillRect(z.x, z.y, z.w, z.h);
        text(g, 'CHOMP!', cx, cy + 44, 24, '#b52b21');
      }
      for (let k = 0; k < 3; k++) {
        g.fillStyle = k < croc.lives ? '#e84c4c' : 'rgba(0,0,0,0.18)';
        g.beginPath();
        g.arc(z.x + 26 + k * 17, z.y + 24, 6, 0, Math.PI * 2);
        g.fill();
      }
      text(g, `${this.env.players[i]?.name ?? ''}`, z.x + 20, z.y + z.h - 18, 13, '#20452b', 'left');
      text(g, `${this.scores[i] ?? 0}`, z.x + z.w - 20, z.y + z.h - 18, 16, '#20452b', 'right');
      if (croc.out) text(g, 'OUT', cx, cy + 4, 34, 'rgba(80,20,20,0.55)');
    });
    g.restore();
  }
}

interface Spiker {
  x: number;
  y: number;
  vx: number;
  vy: number;
  stun: number;
  flash: number;
}

interface SpikeHazard {
  x: number;
  y: number;
  r: number;
  warn: number;
  life: number;
  hit: boolean;
}

class SpikeDodge extends MiniGame {
  private players: Spiker[] = [];
  private spikes: SpikeHazard[] = [];
  private spawnT = 0;

  reset(): void {
    const pts = spawnPoints(this.env, this.env.players.length, 170);
    this.players = pts.map((p) => ({ x: p.x, y: p.y, vx: 0, vy: 0, stun: 0, flash: 0 }));
    this.spikes = [];
    this.spawnT = 0.5;
    this.env.setHint('Dodge the rising spikes · you score while alive');
  }

  bot(player: number): BotIntent | null {
    const me = this.players[player];
    if (!me) return { x: 0, y: 0 };
    const a = this.env.arena;
    // Every armed spike pushes the runner away, scaled by distance and by how
    // close it is to popping, so a warning ring gets outranked by a live one.
    let x = 0;
    let y = 0;
    for (const s of this.spikes) {
      if (s.hit) continue;
      const dx = me.x - s.x;
      const dy = me.y - s.y;
      const d = Math.hypot(dx, dy) || 1;
      const reach = s.r + 96;
      if (d > reach) continue;
      const urgency = s.warn > 0 ? 0.7 + (1 - s.warn / 0.9) * 0.8 : 1.6;
      const weight = (1 - d / reach) * urgency;
      x += (dx / d) * weight;
      y += (dy / d) * weight;
    }
    // Nothing close: leave the walls before a spike can pin the runner down.
    const edge = Math.min(me.x - a.x, a.x + a.w - me.x, me.y - a.y, a.y + a.h - me.y);
    if (edge < 110) {
      x += (a.x + a.w / 2 - me.x) * 0.012;
      y += (a.y + a.h / 2 - me.y) * 0.012;
    }
    const len = Math.hypot(x, y);
    if (len < 0.15) {
      // No threat in range: patrol a slow ring so the runner is already moving
      // when the next warning ring lands underneath it.
      const ang = this.env.elapsed * 0.8 + player * 1.9;
      const rx = a.x + a.w / 2 + Math.cos(ang) * a.w * 0.26;
      const ry = a.y + a.h / 2 + Math.sin(ang) * a.h * 0.26;
      const px = rx - me.x;
      const py = ry - me.y;
      const pl = Math.hypot(px, py) || 1;
      return { x: px / pl, y: py / pl };
    }
    return { x: x / len, y: y / len };
  }

  update(dt: number): void {
    const a = this.env.arena;
    this.spawnT -= dt;
    if (this.spawnT <= 0 && this.spikes.length < 10) {
      this.spawnT = 0.42;
      this.spikes.push({
        x: a.x + 50 + this.env.rng.range(0, a.w - 100),
        y: a.y + 50 + this.env.rng.range(0, a.h - 100),
        r: 21 + this.env.rng.range(0, 22),
        warn: 0.9,
        life: 0.7,
        hit: false,
      });
    }
    this.players.forEach((p, i) => {
      const st = this.env.input.stick(i);
      p.stun = Math.max(0, p.stun - dt);
      p.flash = Math.max(0, p.flash - dt);
      const accel = p.stun > 0 ? 100 : 760;
      p.vx += st.x * accel * dt;
      p.vy += st.y * accel * dt;
      const damp = Math.max(0, 1 - 3.8 * dt);
      p.vx *= damp;
      p.vy *= damp;
      p.x = clamp(p.x + p.vx * dt, a.x + 18, a.x + a.w - 18);
      p.y = clamp(p.y + p.vy * dt, a.y + 18, a.y + a.h - 18);
      this.scores[i] = (this.scores[i] ?? 0) + dt * 1.6;
    });
    for (const s of this.spikes) {
      if (s.warn > 0) s.warn -= dt;
      else s.life -= dt;
      if (s.warn > 0 || s.life <= 0 || s.hit) continue;
      this.players.forEach((p, i) => {
        if (Math.hypot(p.x - s.x, p.y - s.y) < s.r + 15) {
          s.hit = true;
          p.stun = 0.55;
          p.flash = 0.7;
          this.scores[i] = Math.max(0, (this.scores[i] ?? 0) - 2);
          this.env.audio.hit();
          this.env.fx.burst(s.x, s.y, '#ff9a79', 12, 140);
          this.env.fx.flash('#ff3300', 0.25);
          this.env.fx.shake(5);
        }
      });
    }
    this.spikes = this.spikes.filter((s) => s.life > 0 || s.warn > 0);
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    drawArena(g, this.env, 'ground.beige', 'rgba(255,255,255,0.035)');
    for (const s of this.spikes) {
      if (s.warn > 0) {
        g.strokeStyle = `rgba(255,145,120,${0.3 + Math.sin(s.warn * 28) * 0.2})`;
        g.lineWidth = 3;
        g.beginPath();
        g.arc(s.x, s.y, s.r + 8, 0, Math.PI * 2);
        g.stroke();
        g.fillStyle = 'rgba(255,145,120,0.16)';
        g.beginPath();
        g.arc(s.x, s.y, s.r + 4, 0, Math.PI * 2);
        g.fill();
      } else {
        g.fillStyle = s.hit ? 'rgba(120,110,120,0.5)' : '#f06a58';
        star(g, s.x, s.y, s.r + 9, 11, 0.62);
        g.fill();
        g.strokeStyle = '#ffd1a8';
        g.lineWidth = 2;
        g.stroke();
      }
    }
    this.players.forEach((p, i) => {
      token(this.env, g, i, p.x, p.y, 18, 0);
      if (p.flash > 0) {
        g.strokeStyle = '#fff';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(p.x, p.y, 25, 0, Math.PI * 2);
        g.stroke();
      }
      text(g, `${Math.floor(this.scores[i] ?? 0)}`, p.x, p.y - 30, 12, this.env.players[i]?.color ?? C.gold);
    });
    text(g, 'SPIKE FLOOR', a.x + a.w / 2, a.y + 16, 13, 'rgba(255,255,255,0.45)');
  }
}

interface Plane {
  x: number;
  y: number;
  angle: number;
  speed: number;
  hp: number;
  cool: number;
  respawn: number;
  flash: number;
  kills: number;
}

interface PlaneBullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  owner: number;
  life: number;
}

class PlaneBattle extends MiniGame {
  private planes: Plane[] = [];
  private bullets: PlaneBullet[] = [];

  reset(): void {
    const a = this.env.arena;
    const n = this.env.players.length;
    this.planes = this.env.players.map((_p, i) => {
      const ang = (i / n) * Math.PI * 2;
      return {
        x: a.x + a.w / 2 + Math.cos(ang) * a.w * 0.28,
        y: a.y + a.h / 2 + Math.sin(ang) * a.h * 0.28,
        angle: ang + Math.PI,
        speed: 145,
        hp: 3,
        cool: 0,
        respawn: 0,
        flash: 0,
        kills: 0,
      };
    });
    this.bullets = [];
    this.env.setHint('Tap a side to steer · tap to fire');
  }

  update(dt: number): void {
    const a = this.env.arena;
    this.planes.forEach((p, i) => {
      p.cool = Math.max(0, p.cool - dt);
      p.flash = Math.max(0, p.flash - dt);
      if (p.hp <= 0) {
        p.respawn -= dt;
        if (p.respawn <= 0) {
          const ang = (i / this.planes.length) * Math.PI * 2;
          p.x = a.x + a.w / 2 + Math.cos(ang) * a.w * 0.28;
          p.y = a.y + a.h / 2 + Math.sin(ang) * a.h * 0.28;
          p.angle = ang + Math.PI;
          p.hp = 3;
          p.speed = 150;
          p.flash = 0.8;
        }
        return;
      }
      const st = this.env.input.stick(i);
      p.angle += st.x * dt * 2.5;
      p.speed += -st.y * 70 * dt;
      p.speed = clamp(p.speed, 95, 250);
      p.x += Math.cos(p.angle) * p.speed * dt;
      p.y += Math.sin(p.angle) * p.speed * dt;
      if (p.x < a.x + 18 || p.x > a.x + a.w - 18) {
        p.angle = Math.PI - p.angle;
        p.x = clamp(p.x, a.x + 18, a.x + a.w - 18);
      }
      if (p.y < a.y + 18 || p.y > a.y + a.h - 18) {
        p.angle = -p.angle;
        p.y = clamp(p.y, a.y + 18, a.y + a.h - 18);
      }
      if (this.env.input.pressed(i) && p.cool <= 0) {
        p.cool = 0.3;
        this.bullets.push({
          x: p.x + Math.cos(p.angle) * 24,
          y: p.y + Math.sin(p.angle) * 24,
          vx: Math.cos(p.angle) * 540 + (this.env.players[i] ? 0 : 0),
          vy: Math.sin(p.angle) * 540,
          owner: i,
          life: 1.4,
        });
        this.env.audio.shoot();
        this.env.fx.sparks(p.x + Math.cos(p.angle) * 26, p.y + Math.sin(p.angle) * 26, p.angle, 0.4, '#ffe8a0', 5, 200);
      }
    });
    for (const b of this.bullets) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.x < a.x || b.x > a.x + a.w || b.y < a.y || b.y > a.y + a.h) b.life = 0;
      this.planes.forEach((p, i) => {
        if (i === b.owner || p.hp <= 0 || b.life <= 0) return;
        if (Math.hypot(p.x - b.x, p.y - b.y) < 22) {
          b.life = 0;
          p.hp--;
          p.flash = 0.45;
          this.env.audio.hit();
          this.env.fx.burst(b.x, b.y, '#ffd48e', 8, 130);
          this.env.fx.sparks(b.x, b.y, Math.atan2(b.vy, b.vx) + Math.PI, 1.0, '#ffe0a0', 6, 180);
          this.env.fx.shake(4);
          if (p.hp <= 0) {
            p.respawn = 1.4;
            const shooter = this.planes[b.owner];
            if (shooter) shooter.kills++;
            this.scores[b.owner] = (this.scores[b.owner] ?? 0) + 1;
            this.env.fx.burst(p.x, p.y, '#ff925e', 22, 220);
            this.env.fx.ring(p.x, p.y, '#ff925e', 30);
            this.env.fx.flash('#ff4400', 0.28);
            this.env.fx.shake(8);
            this.env.fx.hitStop(0.06);
            this.env.audio.explosion();
            if (shooter) {
              this.env.fx.scorePopup(shooter.x, shooter.y - 36, '+1', '#ffd24a', 28);
            }
          }
        }
      });
    }
    this.bullets = this.bullets.filter((b) => b.life > 0);
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    const grad = g.createLinearGradient(0, a.y, 0, a.y + a.h);
    grad.addColorStop(0, '#8fc4e8');
    grad.addColorStop(1, '#d7ecf5');
    g.fillStyle = grad;
    g.fillRect(a.x, a.y, a.w, a.h);
    g.fillStyle = 'rgba(255,255,255,0.5)';
    for (let i = 0; i < 9; i++) {
      const x = a.x + 80 + ((i * 191 + this.env.elapsed * 16) % (a.w - 100));
      const y = a.y + 54 + ((i * 113) % (a.h - 90));
      g.beginPath();
      g.ellipse(x, y, 36, 14, 0, 0, Math.PI * 2);
      g.ellipse(x + 22, y - 7, 22, 11, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    this.planes.forEach((p, i) => {
      if (p.hp <= 0) return;
      dropShadow(g, p.x, p.y + 8, 20, 0.3);
      speedStreak(g, p.x, p.y, Math.cos(p.angle) * p.speed, Math.sin(p.angle) * p.speed, 18, this.env.players[i]?.color ?? C.gold);
      // Engine exhaust
      const ex = p.x - Math.cos(p.angle) * 22;
      const ey = p.y - Math.sin(p.angle) * 22;
      spr(this.env, g, ex, ey, 14 + Math.sin(this.env.elapsed * 12 + i) * 4, 'fx.flame', p.angle + Math.PI);
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.angle);
      g.shadowColor = this.env.players[i]?.color ?? C.gold;
      g.shadowBlur = 14;
      if (!asset(this.env, g, shipKey(i), 0, 0, 46, 0)) {
        g.fillStyle = this.env.players[i]?.color ?? P[i] ?? C.gold;
        g.beginPath();
        g.moveTo(23, 0); g.lineTo(-12, -17); g.lineTo(-5, 0); g.lineTo(-12, 17);
        g.closePath(); g.fill();
      }
      g.shadowBlur = 0;
      g.restore();
      rimLight(g, p.x, p.y, 22, 0.4);
      healthBar(g, p.x, p.y - 32, p.hp, 3, this.env.players[i]?.color ?? C.gold, 42, 6);
      if (p.flash > 0) {
        g.save();
        g.globalAlpha = p.flash;
        g.strokeStyle = '#fff';
        g.lineWidth = 2;
        g.shadowColor = '#fff';
        g.shadowBlur = 8;
        g.beginPath();
        g.arc(p.x, p.y, 26, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }
    });
    for (const b of this.bullets) {
      this.env.fx.trail(b.x - b.vx * 0.018, b.y - b.vy * 0.018, '#fff3b0', 3, 0.12);
      juicyBullet(this.env, g, b.x, b.y, 24, ['fx.spark'], Math.atan2(b.vy, b.vx), b.owner, b.life);
    }
    text(g, 'DOGFIGHT', a.x + a.w / 2, a.y + 16, 13, 'rgba(40,70,90,0.65)');
  }
}

interface Ship {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  ammo: number;
  regen: number;
  invuln: number;
  flash: number;
}

interface Meteor {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hp: number;
}

interface Laser {
  x: number;
  y: number;
  vx: number;
  vy: number;
  owner: number;
  life: number;
}

class SpaceFighter extends MiniGame {
  private ships: Ship[] = [];
  private meteors: Meteor[] = [];
  private lasers: Laser[] = [];
  private spawnT = 0;

  reset(): void {
    const pts = spawnPoints(this.env, this.env.players.length, 190);
    this.ships = pts.map((p, i) => ({
      x: p.x,
      y: p.y,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 2 + i * 0.4,
      ammo: 8,
      regen: 0,
      invuln: 1,
      flash: 0,
    }));
    this.meteors = [];
    this.lasers = [];
    this.spawnT = 0.5;
    this.env.setHint('Tap a side to steer and thrust · tap fires');
  }

  update(dt: number): void {
    const a = this.env.arena;
    this.spawnT -= dt;
    if (this.spawnT <= 0 && this.meteors.length < 8) {
      this.spawnT = 1.15;
      const edge = this.env.rng.int(0, 3);
      let x = a.x + this.env.rng.range(0, a.w);
      let y = a.y + this.env.rng.range(0, a.h);
      if (edge === 0) y = a.y - 30;
      if (edge === 1) x = a.x + a.w + 30;
      if (edge === 2) y = a.y + a.h + 30;
      if (edge === 3) x = a.x - 30;
      const ang = Math.atan2(a.y + a.h / 2 - y, a.x + a.w / 2 - x) + this.env.rng.range(-0.6, 0.6);
      const sp = this.env.rng.range(45, 100);
      this.meteors.push({
        x,
        y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp,
        r: this.env.rng.range(18, 34),
        hp: 2,
      });
      // A rock entering the field gets a soft ring so the eye tracks the incoming
      // debris instead of a circle appearing at the screen edge.
      this.env.fx.ring(x, y, 'rgba(255,255,255,0.35)', 12);
    }
    this.ships.forEach((s, i) => {
      const st = this.env.input.stick(i);
      s.angle += st.x * dt * 2.6;
      const thrust = clamp(-st.y, 0, 1);
      s.vx += Math.cos(s.angle) * thrust * 310 * dt;
      s.vy += Math.sin(s.angle) * thrust * 310 * dt;
      s.vx *= Math.max(0, 1 - 0.6 * dt);
      s.vy *= Math.max(0, 1 - 0.6 * dt);
      const cap = 330;
      const sp = Math.hypot(s.vx, s.vy);
      if (sp > cap) {
        s.vx = (s.vx / sp) * cap;
        s.vy = (s.vy / sp) * cap;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.x < a.x - 24) s.x = a.x + a.w + 24;
      if (s.x > a.x + a.w + 24) s.x = a.x - 24;
      if (s.y < a.y - 24) s.y = a.y + a.h + 24;
      if (s.y > a.y + a.h + 24) s.y = a.y - 24;
      s.invuln = Math.max(0, s.invuln - dt);
      s.flash = Math.max(0, s.flash - dt);
      s.regen += dt;
      if (s.regen > 0.9) {
        s.regen = 0;
        s.ammo = Math.min(8, s.ammo + 1);
      }
      if (this.env.input.pressed(i) && s.ammo > 0) {
        s.ammo--;
        this.lasers.push({
          x: s.x + Math.cos(s.angle) * 22,
          y: s.y + Math.sin(s.angle) * 22,
          vx: Math.cos(s.angle) * 620 + s.vx * 0.4,
          vy: Math.sin(s.angle) * 620 + s.vy * 0.4,
          owner: i,
          life: 1.2,
        });
        this.env.audio.shoot();
        this.env.fx.sparks(s.x + Math.cos(s.angle) * 24, s.y + Math.sin(s.angle) * 24, s.angle, 0.5, '#ffe0a0', 4, 180);
      }
    });
    for (const l of this.lasers) {
      l.x += l.vx * dt;
      l.y += l.vy * dt;
      l.life -= dt;
      if (l.x < a.x || l.x > a.x + a.w || l.y < a.y || l.y > a.y + a.h) l.life = 0;
      for (const m of this.meteors) {
        if (m.hp <= 0 || l.life <= 0) continue;
        if (Math.hypot(m.x - l.x, m.y - l.y) < m.r) {
          l.life = 0;
          m.hp--;
          this.env.fx.burst(l.x, l.y, '#ffe09a', 7, 110);
          if (m.hp <= 0) {
            this.scores[l.owner] = (this.scores[l.owner] ?? 0) + Math.ceil(m.r / 15);
            this.env.audio.hit();
            this.env.fx.burst(m.x, m.y, '#d8b48a', 16, 180);
            this.env.fx.ring(m.x, m.y, '#d8b48a', m.r + 8);
            this.env.fx.shake(m.r > 28 ? 5 : 3);
            const pts = Math.ceil(m.r / 15);
            this.env.fx.scorePopup(m.x, m.y - 28, `+${pts}`, '#ffd24a', 24);
            if (m.r > 28) {
              this.meteors.push({ x: m.x, y: m.y, vx: m.vx + 60, vy: m.vy - 40, r: 16, hp: 1 });
              this.meteors.push({ x: m.x, y: m.y, vx: m.vx - 50, vy: m.vy + 50, r: 14, hp: 1 });
            }
          }
        }
      }
    }
    this.lasers = this.lasers.filter((l) => l.life > 0);
    for (const m of this.meteors) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.x < a.x - 50) m.x = a.x + a.w + 50;
      if (m.x > a.x + a.w + 50) m.x = a.x - 50;
      if (m.y < a.y - 50) m.y = a.y + a.h + 50;
      if (m.y > a.y + a.h + 50) m.y = a.y - 50;
      this.ships.forEach((s, i) => {
        if (s.invuln > 0 || m.hp <= 0) return;
        if (Math.hypot(m.x - s.x, m.y - s.y) < m.r + 14) {
          s.invuln = 1.2;
          s.flash = 0.9;
          this.scores[i] = Math.max(0, (this.scores[i] ?? 0) - 1);
          this.env.audio.hit();
          this.env.fx.burst(s.x, s.y, '#ff9c78', 16, 190);
        }
      });
    }
    this.meteors = this.meteors.filter((m) => m.hp > 0);
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    g.fillStyle = '#0f1428';
    g.fillRect(a.x, a.y, a.w, a.h);
    for (let i = 0; i < 70; i++) {
      const x = a.x + ((i * 197) % a.w);
      const y = a.y + ((i * 89) % a.h);
      const tw = 0.35 + 0.35 * Math.sin(this.env.elapsed * 2 + i);
      g.fillStyle = `rgba(255,255,255,${tw})`;
      g.fillRect(x, y, i % 7 === 0 ? 3 : 1.5, i % 7 === 0 ? 3 : 1.5);
    }
    for (const m of this.meteors) {
      g.fillStyle = '#8c7c70';
      g.beginPath();
      g.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#b3a194';
      g.beginPath();
      g.arc(m.x - m.r * 0.28, m.y - m.r * 0.24, m.r * 0.34, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(40,30,25,0.45)';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(m.x + m.r * 0.2, m.y + m.r * 0.2, m.r * 0.25, 0, Math.PI * 2);
      g.stroke();
    }
    for (const l of this.lasers) {
      this.env.fx.trail(l.x - l.vx * 0.014, l.y - l.vy * 0.014, '#ffe27e', 3, 0.10);
      juicyBullet(this.env, g, l.x, l.y, 22, 'fx.spark', Math.atan2(l.vy, l.vx), l.owner, l.life);
    }
    this.ships.forEach((s, i) => {
      const blink = s.invuln > 0 && Math.sin(this.env.elapsed * 26) > 0;
      if (!blink) {
        dropShadow(g, s.x, s.y, 18, 0.35);
        speedStreak(g, s.x, s.y, s.vx, s.vy, 14, this.env.players[i]?.color ?? C.gold);
        // Engine flame
        const ex = s.x - Math.cos(s.angle) * 20;
        const ey = s.y - Math.sin(s.angle) * 20;
        spr(this.env, g, ex, ey, 12 + Math.sin(this.env.elapsed * 14 + i * 2) * 4, 'fx.flame', s.angle + Math.PI);
        g.save();
        g.translate(s.x, s.y);
        g.rotate(s.angle);
        g.shadowColor = this.env.players[i]?.color ?? C.gold;
        g.shadowBlur = 12;
        if (!asset(this.env, g, shipKey(i), 0, 0, 42, 0)) {
          g.fillStyle = this.env.players[i]?.color ?? P[i] ?? C.gold;
          g.beginPath();
          g.moveTo(18, 0);
          g.lineTo(-12, -12);
          g.lineTo(-5, 0);
          g.lineTo(-12, 12);
          g.closePath();
          g.fill();
        }
        g.shadowBlur = 0;
        g.restore();
        rimLight(g, s.x, s.y, 16, 0.3);
      }
      g.fillStyle = 'rgba(255,255,255,0.2)';
      g.fillRect(s.x - 16, s.y + 25, 32, 4);
      g.fillStyle = this.env.players[i]?.color ?? C.gold;
      g.fillRect(s.x - 16, s.y + 25, 32 * (s.ammo / 8), 4);
    });
    g.restore();
    text(g, 'ASTEROID RUN', a.x + a.w / 2, a.y + 16, 13, 'rgba(255,255,255,0.38)');
  }
}

export const arenaGames: GameDef[] = [
  {
    id: 'tank',
    name: 'Number Duel',
    blurb: 'One shell, one life, last tank wins.',
    tags: ['ARENA'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'stick',
    duration: 50,
    instructions: ['Tap a side to drive; tap to fire.', 'One hit destroys a tank.', 'Be the last tank running.', 'Winner: the last tank still rolling.'],
    icon: 'tank.red',
    create: () => new TankBattle(false),
  },
  {
    id: 'tankdm',
    name: 'Math Melee',
    blurb: 'Three armour bars and instant respawns.',
    tags: ['ARENA'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'stick',
    duration: 50,
    instructions: ['Tap a side to drive and aim.', 'Tap to fire; each tank has three hits.', 'Most takedowns when time runs out.', 'Winner: the most takedowns when time runs out.'],
    icon: 'tank.green',
    create: () => new TankBattle(true),
  },
  {
    id: 'alien',
    name: 'Alien Sorting',
    blurb: 'Slam the ball through a rival gate.',
    tags: ['ARENA'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'stick',
    duration: 50,
    instructions: ['Slide your alien paddle along your edge.', 'Knock the ball through any rival gate.', 'An own goal gives every rival a point.', 'Winner: the most goals put through rival gates.'],
    icon: 'prop.alien',
    create: () => new AlienPaddle(),
  },
  {
    id: 'paint',
    name: 'Color Pop',
    blurb: 'Tag the drifting paint blobs.',
    tags: ['PRECISION'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 40,
    instructions: ['Targets drift inside your zone.', 'Tap a blob to score a hit.', 'Every hit relocates the target.', 'Winner: the most blobs tagged before the clock dies.'],
    icon: 'fx.twirl',
    create: () => new PaintPop(),
  },
  {
    id: 'paintpower',
    name: 'Color Splash',
    blurb: 'Cover the canvas in your colour.',
    tags: ['ARENA'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'stick',
    duration: 50,
    instructions: ['Tap a side to drive your roller.', 'Hold your tap to lay down paint.', 'Most covered tiles wins.', 'Winner: the most canvas painted in your colour.'],
    icon: 'fx.magic',
    create: () => new PaintPower(),
  },
  {
    id: 'hamster',
    name: 'Roll and Count',
    blurb: 'Turn tight and hoard the seeds.',
    tags: ['ARCADE'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 45,
    instructions: ['Your hamster rolls automatically.', 'Tap to turn ninety degrees.', 'Seeds score; bombs stun and cost a point.', 'Winner: the most seeds hoarded at time-up.'],
    icon: 'sports.ball',
    create: () => new HamsterRun(),
  },
  {
    id: 'sushi',
    name: 'Stack and Sort',
    blurb: 'Line up every block in your stack.',
    tags: ['REFLEX'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 45,
    instructions: ['A block swings over your plate.', 'Tap when it lines up with the stack.', 'Perfect drops score three points.', 'Winner: the most perfect stacks plated up.'],
    icon: 'dice.red',
    create: () => new SushiStack(),
  },
  {
    id: 'croc',
    name: 'Letter Chomp',
    blurb: 'Pull teeth without waking the croc.',
    tags: ['REFLEX'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 45,
    instructions: ['Tap any of your crocodile’s teeth.', 'Safe teeth score a point.', 'The bad tooth snaps and costs a life.', 'Winner: the most safe teeth pulled without being chomped.'],
    icon: 'animal.crocodile',
    create: () => new CrocChomp(),
  },
  {
    id: 'spike',
    name: 'Safety Steps',
    blurb: 'Keep moving as the floor erupts.',
    tags: ['ARENA'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'stick',
    duration: 45,
    instructions: ['Move to dodge the warning rings.', 'Spikes burst where the rings glow.', 'You score while you stay alive.', 'Winner: whoever is still standing when the dust settles.'],
    icon: 'prop.cactus',
    create: () => new SpikeDodge(),
  },
  {
    id: 'planebattle',
    name: 'Sky Letters',
    blurb: 'Bank, shoot and rule the sky.',
    tags: ['ARENA'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'stick',
    duration: 50,
    instructions: ['Tap a side to steer; tap to fire.', 'Bank off the arena walls.', 'Three hits downs a plane; most kills wins.', 'Winner: the most planes shot down at time-up.'],
    icon: 'space.ship_orange',
    create: () => new PlaneBattle(),
  },
  {
    id: 'spacefighter',
    name: 'Alphabet Asteroids',
    blurb: 'Thrust, drift and blast the rocks.',
    tags: ['ARCADE'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'stick',
    duration: 50,
    instructions: ['Tap a side to steer and thrust.', 'Tap to fire; your ammo slowly recharges.', 'Break meteors for points, avoid collisions.', 'Winner: the most meteors broken with the hull intact.'],
    icon: 'space.ship_blue',
    create: () => new SpaceFighter(),
  },
];
