import { C, clamp, roundRect, star, text } from '../core/draw';
import { dropShadow, speedStreak } from '../core/gfx';
import { haptic, hapticImpact } from '../core/haptics';
import { drawArena, drawArenaArt, spawnPoints } from '../core/kit';
import { MiniGame, type BotIntent, type GameDef } from '../core/types';
import { drawOvalTrack, faceToward } from './common';
import { P, asset, carKey, laneRects, rankList, spr, token } from './shared';

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function carSprite(env: MiniGame['env'], g: CanvasRenderingContext2D, i: number, x: number, y: number, size: number, angle: number): void {
  dropShadow(g, x, y + size * 0.1, size * 0.5, 0.4);
  asset(env, g, carKey(i), x, y, size, angle);
}

// ── Driving feel ────────────────────────────────────────────────────────────
// Every cue below is deliberately tiny so a car can emit one per frame without
// the arena turning into a fireworks show.

/** Tyre smoke off a wheel: a soft puff that drifts and fades. */
function tyreSmoke(env: MiniGame['env'], x: number, y: number, size = 6, color = 'rgba(255,255,255,0.5)'): void {
  env.fx.trail(x + (Math.random() - 0.5) * 5, y + (Math.random() - 0.5) * 5, color, size, 0.34);
}

/** Rubber laid on the road by a sliding wheel. */
function skidMark(env: MiniGame['env'], x: number, y: number, size = 5): void {
  env.fx.trail(x, y, 'rgba(24,16,34,0.9)', size, 0.55);
}

/** Short burst of grit under a spinning or landing wheel. */
function gravel(env: MiniGame['env'], x: number, y: number, angle: number, amount = 3, color = '#e8dcc0'): void {
  env.fx.sparks(x, y, angle, 1.1, color, amount, 150);
}

/**
 * Lap / gate callout: every driving game announces progress the same way so
 * the beat lands as one language — a popup, a ring, a chime, then a punch.
 */
function lapCall(env: MiniGame['env'], x: number, y: number, lap: number, total: number, color: string): void {
  const last = lap >= total - 1;
  env.fx.scorePopup(x, y, last ? 'LAST LAP!' : `LAP ${lap + 1}/${total}`, last ? '#ff9ae0' : color, last ? 30 : 24);
  env.fx.ring(x, y, last ? '#ff9ae0' : color, 30);
  env.fx.punch(last ? 0.03 : 0.016);
  env.audio.lap(lap + 1);
  haptic(last ? 'heavy' : 'medium');
}

/** A solid knock: sparks, a shake that leans away from the impact, a thud. */
function knock(env: MiniGame['env'], x: number, y: number, dirX: number, dirY: number, strength = 1, color = '#ffd56f'): void {
  env.fx.impact(x, y, { strength, color, dirX, dirY });
  env.audio.crash();
  hapticImpact(strength);
}

/** Flame out of the exhaust while the throttle is pinned. */
function exhaust(env: MiniGame['env'], x: number, y: number, angle: number, power: number, color: string): void {
  const back = angle + Math.PI;
  env.fx.trail(x + Math.cos(back) * 4, y + Math.sin(back) * 4, color, 3 + Math.random() * 4 * power, 0.2);
  if (power > 0.6) env.fx.sparks(x, y, back, 0.6, '#ffd06a', 1, 120);
}


interface F1Car {
  theta: number;
  off: number;
  speed: number;
  lap: number;
  prev: number;
  flash: number;
  /** 0..1 throttle glow, eased so the flame grows instead of flickering on. */
  boost: number;
  /** Cooldown between two wall scrapes on the same car. */
  hit: number;
}

/** Grand Prix plays on its own artwork; these are the oval's measurements in
 * that picture, so the cars drive the track they are drawn on. */
const GP_ART_KEY = 'bg.grandprix';
const GP_ART = { w: 1548, h: 1016, cx: 772, cy: 492, rx: 517, ry: 260, lane: 110 };
const TAU = Math.PI * 2;
/** Throttle model: the car rolls on its own, holding the zone is the boost. */
const CRUISE = 300;
const BOOST = 70;

class F1Race extends MiniGame {
  /** The badge is lap progress times a hundred, not a stack of points. */
  scoreMeter = true;
  private cars: F1Car[] = [];
  private cx = 0;
  private cy = 0;
  private rx = 0;
  private ry = 0;
  private trackW = 106;
  /** Where the artwork lands inside the arena, in design units. */
  private art = { x: 0, y: 0, w: 0, h: 0 };
  /** Seats the host drives with a brain, learned from bot(). */
  private cpu = new Set<number>();

  reset(): void {
    const a = this.env.arena;
    this.cpu.clear();
    // Cover-fit: the picture fills the field without stretching, and the oval
    // survives the crop, so the car geometry can be read straight off it.
    const s = Math.max(a.w / GP_ART.w, a.h / GP_ART.h);
    const w = GP_ART.w * s;
    const h = GP_ART.h * s;
    this.art = { x: a.x + (a.w - w) / 2, y: a.y + (a.h - h) / 2, w, h };
    this.cx = this.art.x + GP_ART.cx * s;
    this.cy = this.art.y + GP_ART.cy * s;
    this.rx = GP_ART.rx * s;
    this.ry = GP_ART.ry * s;
    this.trackW = GP_ART.lane * s;
    const n = this.env.players.length;
    this.cars = this.env.players.map((_p, i) => ({
      theta: -0.06 - i * 0.035,
      off: (i - (n - 1) / 2) * (this.trackW * 0.17),
      speed: 0,
      lap: 0,
      prev: -0.06 - i * 0.035,
      flash: 0,
      boost: 0,
      hit: 0,
    }));
    this.env.setHint('Tap to steer · hold to boost · 3 laps to win');
  }

  /** Progress around the race, in laps. */
  private progress(car: F1Car): number {
    return car.lap + car.theta / TAU;
  }

  /**
   * The machine's throttle is a pace car: it opens up while it trails the phone
   * and backs off once it is ahead, and its top speed sits under a held boost.
   * The flag is therefore decided by the player's own thumb, never by a hidden
   * speed edge — a tapping player still wins if they keep it off the barrier.
   */
  private pace(car: F1Car): number {
    const you = this.cars[0];
    const lead = you ? this.progress(you) : this.progress(car);
    // Sits above a plain cruise and below a held boost: a thumb that never
    // boosts loses the lead, a few good holds take it back, a pinned throttle
    // keeps it. The machine never has a speed the player cannot answer.
    return clamp(318 - (this.progress(car) - lead) * 100, 270, 340);
  }

  /** Every finisher's lap count, so the result card speaks in laps. */
  private captions(): string[] {
    return this.cars.map((c) => `${this.progress(c).toFixed(1)} laps`);
  }

  onTimeUp(): void {
    this.scores = this.cars.map((c) => Math.round(this.progress(c) * 100));
    this.finish(this.rank(), [...this.scores], 'Time · most laps', this.captions());
  }

  /** World position and heading of a car riding the oval. */
  private pose(car: F1Car): { x: number; y: number; angle: number } {
    const x = this.cx + (this.rx + car.off) * Math.cos(car.theta);
    const y = this.cy + (this.ry + car.off) * Math.sin(car.theta);
    const angle = Math.atan2((this.ry + car.off) * Math.cos(car.theta), -(this.rx + car.off) * Math.sin(car.theta)) + Math.PI / 2;
    return { x, y, angle };
  }

  update(dt: number): void {
    const n = this.env.players.length;
    const limit = this.trackW / 2 - 18;
    let fastest = 0;
    this.cars.forEach((car, i) => {
      const st = this.env.input.stick(i);
      const hold = this.env.input.down(i);
      const cpu = this.cpu.has(i);
      // Auto-throttle: the car drives itself, so tap-to-steer is a complete
      // control. Holding the zone is the boost — that is the whole skill.
      const target = cpu ? this.pace(car) : CRUISE + (hold ? BOOST : 0);
      car.speed += (target - car.speed) * Math.min(1, dt * 1.15);
      // Throttle glow eases both ways, so the flame breathes with the hold. A
      // CPU flame shows how hard its pace car is chasing.
      const glow = cpu ? clamp((target - 292) / 26, 0, 1) : hold ? 1 : 0;
      car.boost += (glow - car.boost) * Math.min(1, dt * 7);
      fastest = Math.max(fastest, car.boost * car.speed);
      car.prev = car.theta;
      car.theta += (car.speed * dt) / 360;
      car.hit = Math.max(0, car.hit - dt);
      car.off += st.x * dt * 96;
      const wall = Math.abs(car.off) > limit;
      car.off = clamp(car.off, -limit, limit);
      car.flash = Math.max(0, car.flash - dt);
      const at = this.pose(car);
      if (wall && car.hit <= 0) {
        // Kissing the barrier costs speed and throws sparks off the rumble strip.
        car.hit = 0.22;
        car.speed *= 0.948;
        gravel(this.env, at.x, at.y, st.x > 0 ? Math.PI : 0, 5, '#ffe2a8');
        this.env.fx.shakeDir(st.x > 0 ? 1 : -1, 0, 2.6);
        haptic('light');
      }
      if (car.boost > 0.2 && car.speed > 210) {
        exhaust(this.env, at.x, at.y, at.angle, car.boost, this.env.players[i]?.color ?? C.gold);
        if (car.boost > 0.75) tyreSmoke(this.env, at.x, at.y, 4, 'rgba(255,214,120,0.34)');
      }
      if (car.theta > TAU) {
        car.theta -= TAU;
        car.prev -= TAU;
        car.lap++;
        if (car.lap < 3) lapCall(this.env, at.x, at.y - 30, car.lap, 3, this.env.players[i]?.color ?? C.gold);
      }
      if (car.lap >= 3) {
        const progress = this.cars.map((c) => this.progress(c));
        const order = rankList(progress, true);
        this.scores = progress.map((p) => Math.round(p * 100));
        const first = order.indexOf(i);
        if (first > 0) {
          order.splice(first, 1);
          order.unshift(i);
        }
        // The flag: confetti at the line, a camera punch and one long cheer.
        this.env.fx.confetti(at.x, at.y, 26);
        this.env.fx.flash('#ffffff', 0.2);
        this.env.fx.punch(0.04);
        haptic('success');
        // The card states the margin, so a close loss is a fact and not a sulk.
        // Against the machine the gap is phrased from the phone seat's side:
        // "0.19 back" answers "why did I lose" in one glance.
        const margin = (progress[order[0] ?? 0] ?? 0) - (progress[order[1] ?? 0] ?? 0);
        const mine = progress[0] ?? 0;
        let verdict = margin < 0.05 ? '3 laps · photo finish' : `3 laps · by ${margin.toFixed(2)}`;
        if (this.cpu.size > 0) {
          verdict =
            (order[0] ?? 0) === 0
              ? margin < 0.05
                ? '3 laps · photo finish'
                : `3 laps · won by ${margin.toFixed(2)}`
              : `3 laps · ${((progress[order[0] ?? 0] ?? 0) - mine).toFixed(2)} back`;
        }
        this.finish(order, this.scores, verdict, this.captions());
      }
    });
    // One engine bed for the field rather than one per car.
    this.env.audio.engine(clamp(fastest / 380, 0, 1), 1);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = this.cars[i];
        const b = this.cars[j];
        if (!a || !b) continue;
        if (Math.abs(a.theta - b.theta) < 0.035 && Math.abs(a.off - b.off) < 30) {
          const dir = a.off <= b.off ? -1 : 1;
          a.off += dir * dt * 60;
          b.off -= dir * dt * 60;
          // One tap of the brakes per contact. Draining speed every frame
          // glued two cars together and quietly made the whole field slow.
          if (a.hit <= 0 || b.hit <= 0) {
            a.speed *= 0.97;
            b.speed *= 0.97;
            a.hit = 0.3;
            b.hit = 0.3;
            const at = this.pose(a);
            knock(this.env, at.x, at.y, a.off - b.off, 0, 0.9, '#ffd56f');
            this.env.fx.sparkle(at.x, at.y, '#fff2b8', 4, 120);
          }
          a.flash = 0.2;
          b.flash = 0.2;
        }
      }
    }
    this.scores = this.cars.map((c) => Math.round(this.progress(c) * 100));
  }

  /** CPU driver: hold a tidy line and let the pace car do the throttling. */
  bot(player: number): BotIntent | null {
    const car = this.cars[player];
    if (!car) return null;
    this.cpu.add(player);
    // Each machine weaves on its own phase: two rivals on the same line spend
    // the race shunting each other and never show their real pace.
    const lane = Math.sin(car.theta * 2 + player * 1.3) * this.trackW * 0.2;
    const err = lane - car.off;
    return { x: clamp(err / 34, -1, 1), y: 0 };
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    // The turf stays down as the fallback for the first frames (the artwork is a
    // 1.3 MB decode) and for headless tests; the picture simply covers it.
    drawArena(g, this.env, 'ground.road_grass', 'rgba(255,255,255,0.035)');
    const art = this.env.assets.get(GP_ART_KEY);
    if (art) {
      g.save();
      g.beginPath();
      g.rect(a.x, a.y, a.w, a.h);
      g.clip();
      g.drawImage(art, this.art.x, this.art.y, this.art.w, this.art.h);
      g.restore();
    } else {
      drawOvalTrack(g, this.cx, this.cy, this.rx, this.ry, this.trackW, '#3b3f4c', '#eee9d6');
      for (let k = 0; k < 10; k++) {
        const ang = (k / 10) * Math.PI * 2;
        const px = this.cx + (this.rx + this.trackW * 0.92) * Math.cos(ang);
        const py = this.cy + (this.ry + this.trackW * 0.92) * Math.sin(ang);
        this.env.assets.draw(g, k % 3 === 0 ? 'prop.tree' : k % 3 === 1 ? 'prop.cone' : 'prop.tires', px, py, 46);
      }
    }
    g.save();
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = 4;
    g.setLineDash([10, 12]);
    g.beginPath();
    g.ellipse(this.cx, this.cy, this.rx, this.ry, 0, -0.09, 0.03);
    g.stroke();
    g.restore();
    const carSize = clamp(this.trackW * 0.44, 24, 46);
    this.cars.forEach((car, i) => {
      const { x, y, angle } = this.pose(car);
      const color = this.env.players[i]?.color ?? C.gold;
      // Motion smear runs along the tangent, so a boosting car reads as fast
      // even while it is standing still in screen space.
      const vx = -(this.rx + car.off) * Math.sin(car.theta);
      const vy = (this.ry + car.off) * Math.cos(car.theta);
      const vm = Math.hypot(vx, vy) || 1;
      speedStreak(g, x, y, (vx / vm) * car.speed, (vy / vm) * car.speed, carSize * 0.5, color);
      if (car.boost > 0.35) {
        g.save();
        g.globalAlpha = 0.16 + car.boost * 0.3;
        g.fillStyle = color;
        g.beginPath();
        g.arc(x, y, carSize * (0.72 + car.boost * 0.16), 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
      carSprite(this.env, g, i, x, y, carSize, angle);
      if (car.flash > 0) {
        g.strokeStyle = '#fff';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(x, y, carSize * 0.56, 0, Math.PI * 2);
        g.stroke();
      }
      text(g, `L${Math.min(3, car.lap + 1)}`, x, y - carSize * 0.78, 11, '#ffffff');
    });
    text(g, 'GRAND PRIX', a.x + a.w / 2, a.y + 16, 13, 'rgba(255,255,255,0.45)');
    const me = this.cars[0];
    if (!me) return;
    // Live standings on the infield: the gap is a number the player can watch
    // close, so a loss never arrives out of nowhere.
    if (this.cpu.size > 0) {
      const mine = this.progress(me);
      const ahead = this.cars.filter((c) => this.progress(c) > mine + 0.0005).length;
      const best = Math.max(...this.cars.map((c) => this.progress(c)));
      const place = `${ahead + 1}${ahead === 0 ? 'ST' : ahead === 1 ? 'ND' : ahead === 2 ? 'RD' : 'TH'}`;
      text(g, ahead === 0 ? 'LEADING' : `${place} · -${(best - mine).toFixed(2)} LAP`, this.cx, this.cy - 8, 20, ahead === 0 ? '#dbffdf' : '#ffe0e0');
    }
    text(g, `LAP ${Math.min(3, me.lap + 1)}/3`, this.cx, this.cy + 16, 13, 'rgba(255,255,255,0.75)');
    // Throttle gauge on the player's car: an empty bar is the whole lesson.
    const at = this.pose(me);
    const bw = 46;
    g.fillStyle = 'rgba(11,6,26,0.55)';
    g.fillRect(at.x - bw / 2, at.y + 26, bw, 7);
    g.fillStyle = me.boost > 0.5 ? '#ffd24a' : '#8fd0ff';
    g.fillRect(at.x - bw / 2 + 1, at.y + 27, (bw - 2) * clamp(me.boost, 0, 1), 5);
  }
}

interface DriftCar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  combo: number;
  flash: number;
  trail: { x: number; y: number }[];
  smoke: number;
  /** Highest whole combo step already announced. */
  milestone: number;
  /** Cooldown on wall scrape sparks. */
  scrape: number;
}

class DriftLot extends MiniGame {
  /** Drift score accrues every frame of a slide: a meter, not a goal. */
  scoreMeter = true;
  private cars: DriftCar[] = [];

  reset(): void {
    const pts = spawnPoints(this.env, this.env.players.length, 190);
    this.cars = pts.map((p, i) => ({
      x: p.x,
      y: p.y,
      vx: 0,
      vy: 0,
      angle: i % 2 === 0 ? Math.PI : 0,
      combo: 0,
      flash: 0,
      trail: [],
      smoke: 0,
      milestone: 0,
      scrape: 0,
    }));
    this.env.setHint('Hold to accelerate · tap a side to slide');
  }

  update(dt: number): void {
    const a = this.env.arena;
    let loudest = 0;
    this.cars.forEach((car, i) => {
      const st = this.env.input.stick(i);
      const gas = this.env.input.down(i) ? 1 : 0.45;
      const color = this.env.players[i]?.color ?? C.gold;
      const speed = Math.hypot(car.vx, car.vy);
      car.angle += st.x * dt * (1.15 + speed * 0.002);
      car.vx += Math.cos(car.angle) * (210 + gas * 170) * dt;
      car.vy += Math.sin(car.angle) * (210 + gas * 170) * dt;
      const damp = Math.max(0, 1 - 1.1 * dt);
      car.vx *= damp;
      car.vy *= damp;
      const cap = 560;
      const sp = Math.hypot(car.vx, car.vy);
      if (sp > cap) {
        car.vx = (car.vx / sp) * cap;
        car.vy = (car.vy / sp) * cap;
      }
      car.x += car.vx * dt;
      car.y += car.vy * dt;
      car.scrape = Math.max(0, car.scrape - dt);
      // Which walls the car just rubbed, so the sparks land on the right side.
      let wallX = 0;
      let wallY = 0;
      if (car.x < a.x + 20) {
        car.x = a.x + 20;
        car.vx = Math.abs(car.vx) * 0.55;
        wallX = 1;
      }
      if (car.x > a.x + a.w - 20) {
        car.x = a.x + a.w - 20;
        car.vx = -Math.abs(car.vx) * 0.55;
        wallX = -1;
      }
      if (car.y < a.y + 20) {
        car.y = a.y + 20;
        car.vy = Math.abs(car.vy) * 0.55;
        wallY = 1;
      }
      if (car.y > a.y + a.h - 20) {
        car.y = a.y + a.h - 20;
        car.vy = -Math.abs(car.vy) * 0.55;
        wallY = -1;
      }
      const velAng = Math.atan2(car.vy, car.vx);
      const slip = Math.abs(wrapAngle(velAng - car.angle));
      const moving = Math.hypot(car.vx, car.vy);
      if ((wallX || wallY) && moving > 120 && car.scrape <= 0) {
        // Rubbing the barrier throws sparks off the bodywork and rattles the frame.
        car.scrape = 0.18;
        gravel(this.env, car.x, car.y, Math.atan2(-car.vy, -car.vx), 4, '#ffe2a8');
        this.env.fx.shakeDir(wallX, wallY, 2.4);
        haptic('light');
      }
      if (moving > 70) {
        car.combo = slip > 0.28 ? Math.min(9, car.combo + dt * 2.4) : Math.max(0, car.combo - dt * 1.8);
        this.scores[i] = (this.scores[i] ?? 0) + slip * moving * dt * (0.42 + car.combo * 0.075);
        // Every whole step of the combo gets announced, so the slide builds
        // instead of quietly ticking a counter in the corner.
        const step = Math.floor(car.combo);
        if (step > car.milestone && step >= 2) {
          car.milestone = step;
          this.env.fx.scorePopup(car.x, car.y - 32, `DRIFT x${step}`, color, 18 + step * 2);
          this.env.fx.ring(car.x, car.y, color, 24);
          this.env.fx.punch(0.006 + step * 0.0018);
          this.env.audio.combo(step);
          haptic(step >= 5 ? 'medium' : 'light');
        } else if (step < car.milestone) {
          car.milestone = step;
        }
      } else {
        car.milestone = 0;
      }
      car.flash = Math.max(0, car.flash - dt);
      if (moving > 110) {
        const slide = clamp(slip * 1.6, 0, 1);
        // Rubber on the tarmac, thicker the harder the car is sideways.
        skidMark(this.env, car.x - Math.cos(car.angle) * 13, car.y - Math.sin(car.angle) * 13, 4 + slide * 3);
        skidMark(this.env, car.x + Math.cos(car.angle) * 13, car.y + Math.sin(car.angle) * 13, 4 + slide * 3);
        car.smoke -= dt;
        if (car.smoke <= 0) {
          car.smoke = 0.06 + (1 - slide) * 0.05;
          const bx = car.x - Math.cos(car.angle) * 16;
          const by = car.y - Math.sin(car.angle) * 16;
          tyreSmoke(this.env, bx, by, 5 + slide * 6, slide > 0.45 ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.28)');
          if (slide > 0.5) gravel(this.env, bx, by, car.angle + Math.PI, 2, '#ffd9a0');
        }
        car.trail.push({ x: car.x, y: car.y });
        if (car.trail.length > 90) car.trail.shift();
      }
      loudest = Math.max(loudest, (slip * moving) / 560);
    });
    // One tyre bed for the whole lot; the loudest slide sets the pitch.
    this.env.audio.skid(loudest);
    this.env.audio.engine(clamp(0.4 + loudest * 0.6, 0, 1), 1.15);
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    drawArena(g, this.env, 'ground.road', 'rgba(255,255,255,0.035)');
    g.save();
    g.strokeStyle = 'rgba(255,220,140,0.14)';
    g.lineWidth = 3;
    for (let i = 0; i < 7; i++) {
      g.beginPath();
      g.arc(a.x + 120 + i * 190, a.y + 80 + (i % 2) * 300, 74, 0, Math.PI * 2);
      g.stroke();
    }
    this.cars.forEach((car, i) => {
      g.strokeStyle = this.env.players[i]?.color ?? P[i] ?? C.gold;
      g.globalAlpha = 0.22;
      g.lineWidth = 11;
      g.beginPath();
      car.trail.forEach((p, k) => (k === 0 ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y)));
      g.stroke();
      g.globalAlpha = 1;
    });
    g.restore();
    this.cars.forEach((car, i) => {
      const color = this.env.players[i]?.color ?? C.gold;
      speedStreak(g, car.x, car.y, car.vx, car.vy, 20, color);
      // Combo ring fills with the slide, so the build-up is readable at a glance.
      if (car.combo > 0.4) {
        const k = Math.min(1, car.combo / 9);
        g.save();
        g.lineCap = 'round';
        g.strokeStyle = 'rgba(10,4,26,0.35)';
        g.lineWidth = 5;
        g.beginPath();
        g.arc(car.x, car.y, 30, 0, Math.PI * 2);
        g.stroke();
        g.strokeStyle = car.combo >= 6 ? '#ff5fa2' : car.combo >= 4 ? '#ffd56f' : color;
        g.lineWidth = 5;
        g.beginPath();
        g.arc(car.x, car.y, 30, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
        g.stroke();
        g.restore();
      }
      carSprite(this.env, g, i, car.x, car.y, 40, car.angle + Math.PI / 2);
      if (car.combo >= 2) text(g, `x${car.combo.toFixed(1)}`, car.x, car.y - 42, 13, color);
    });
    text(g, 'DRIFT LOT', a.x + a.w / 2, a.y + 16, 13, 'rgba(255,255,255,0.45)');
  }
}

interface Skater {
  x: number;
  v: number;
  flash: number;
}

class SkateRace extends MiniGame {
  /** Meters skated along the rink, re-read from position each frame. */
  scoreMeter = true;
  private skaters: Skater[] = [];
  private goal = 0;

  reset(): void {
    const a = this.env.arena;
    // The rink artwork already paints start/finish dashes near its short ends.
    this.goal = a.x + a.w * 0.963;
    this.skaters = this.env.players.map(() => ({ x: a.x + a.w * 0.068, v: 0, flash: 0 }));
    this.env.setHint('Tap fast to build speed · first over the line wins');
  }

  update(dt: number): void {
    const a = this.env.arena;
    const lanes = laneRects({ x: a.x, y: a.y + a.h * 0.15, w: a.w, h: a.h * 0.7 }, this.skaters.length);
    this.skaters.forEach((s, i) => {
      const lane = lanes[i];
      const y = lane ? lane.y + lane.h / 2 : a.y + a.h / 2;
      if (this.env.input.pressed(i)) {
        s.v += 74;
        this.env.audio.click();
        // Every stride answers in the hand and kicks a little ice loose.
        haptic('tap');
        gravel(this.env, s.x + 8, y + 10, 0.2, 3, '#eaf8ff');
        this.env.fx.punch(0.004);
      }
      if (this.env.input.down(i)) s.v += 26 * dt;
      s.v *= Math.max(0, 1 - 0.55 * dt);
      s.v = Math.min(590, s.v);
      s.x += s.v * dt;
      s.flash = Math.max(0, s.flash - dt);
    });
    this.scores = this.skaters.map((s) => Math.round(s.x - a.x));
    const winner = this.skaters.findIndex((s) => s.x >= this.goal);
    if (winner >= 0) {
      this.env.fx.confetti(this.goal, this.arenaMidY(winner), 24);
      this.env.fx.flash('#ffffff', 0.18);
      this.env.fx.punch(0.035);
      haptic('success');
      const order = [winner];
      this.skaters
        .map((s, i) => ({ s, i }))
        .filter((e) => e.i !== winner)
        .sort((p, q) => q.s.x - p.s.x)
        .forEach((e) => order.push(e.i));
      this.finish(order, [...this.scores], 'Finish line');
    }
  }

  private arenaMidY(i: number): number {
    const a = this.env.arena;
    const band = a.h / Math.max(1, this.skaters.length);
    return a.y + a.h * 0.5 - band * (this.skaters.length - 1) * 0.5 + band * i;
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    // Keep the lanes inside the rink boards instead of on the snow banks.
    const lanes = laneRects({ x: a.x, y: a.y + a.h * 0.15, w: a.w, h: a.h * 0.7 }, this.skaters.length);
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    const grad = g.createLinearGradient(0, a.y, 0, a.y + a.h);
    grad.addColorStop(0, '#9fd8e8');
    grad.addColorStop(1, '#5ea9c8');
    // The rink is the artwork; the lanes and finish line are drawn on it.
    if (!drawArenaArt(this.env, g, 'bg.speedskate')) {
      g.fillStyle = grad;
      g.fillRect(a.x, a.y, a.w, a.h);
    }
    for (let i = 0; i < this.skaters.length; i++) {
      const lane = lanes[i];
      if (!lane) continue;
      if (i % 2 === 0) {
        g.fillStyle = 'rgba(255,255,255,0.08)';
        g.fillRect(lane.x, lane.y, lane.w, lane.h);
      }
      g.strokeStyle = 'rgba(255,255,255,0.45)';
      g.lineWidth = 2;
      g.setLineDash([18, 18]);
      g.beginPath();
      g.moveTo(lane.x, lane.y + lane.h);
      g.lineTo(lane.x + lane.w, lane.y + lane.h);
      g.stroke();
      g.setLineDash([]);
    }
    const goalX = this.goal;
    g.strokeStyle = '#fff';
    g.lineWidth = 7;
    g.setLineDash([12, 12]);
    g.beginPath();
    g.moveTo(goalX, a.y);
    g.lineTo(goalX, a.y + a.h);
    g.stroke();
    g.setLineDash([]);
    g.restore();
    this.skaters.forEach((s, i) => {
      const lane = lanes[i];
      if (!lane) return;
      const y = lane.y + lane.h / 2;
      g.fillStyle = 'rgba(255,255,255,0.28)';
      g.fillRect(a.x + a.w * 0.068, y + 22, Math.max(0, s.x - a.x - a.w * 0.068), 4);
      // Skaters leave a spray of white behind the blade at speed.
      if (s.v > 160) speedStreak(g, s.x - 16, y + 8, -s.v, 0, 14, '#ffffff');
      token(this.env, g, i, Math.min(s.x, a.x + a.w - 24), y, 19, 0);
      text(g, `${Math.round((s.x - a.x) / 10)}m`, s.x, y - 28, 12, '#0c3748');
    });
    text(g, 'SPEED SKATE', a.x + a.w / 2, a.y + a.h * 0.075, 13, 'rgba(255,255,255,0.65)');
  }
}

interface SlotCar {
  theta: number;
  prev: number;
  speed: number;
  lane: number;
  lap: number;
  spin: number;
  flash: number;
}

class SlotRace extends MiniGame {
  /** Laps around the oval scaled to thousands — a progress meter. */
  scoreMeter = true;
  private cars: SlotCar[] = [];
  private cx = 0;
  private cy = 0;
  private rx = 0;
  private ry = 0;

  reset(): void {
    const a = this.env.arena;
    this.cx = a.x + a.w / 2;
    this.cy = a.y + a.h / 2;
    this.rx = Math.min(a.w / 2 - 92, 430);
    this.ry = Math.min(a.h / 2 - 74, 205);
    this.cars = this.env.players.map((_p, i) => ({
      theta: -0.04 - i * 0.04,
      prev: -0.04 - i * 0.04,
      speed: 80,
      lane: i % 4,
      lap: 0,
      spin: 0,
      flash: 0,
    }));
    this.env.setHint('Hold to speed up · ease off before the corners');
  }

  update(dt: number): void {
    let hottest = 0;
    this.cars.forEach((car, i) => {
      const hold = this.env.input.down(i);
      const curve = Math.abs(Math.cos(car.theta));
      const color = this.env.players[i]?.color ?? C.gold;
      car.flash = Math.max(0, car.flash - dt);
      const at = this.pose(car);
      if (car.spin > 0) {
        car.spin -= dt;
        car.speed *= Math.max(0, 1 - 2.4 * dt);
        car.theta += (car.speed * dt) / 390;
        // A spinning car scrubs rubber off the line with a steady plume.
        if (car.spin > 0.15) {
          tyreSmoke(this.env, at.x, at.y, 7, 'rgba(255,255,255,0.45)');
          if (Math.random() < 0.4) gravel(this.env, at.x, at.y, car.theta + Math.PI / 2, 2, '#ffc98a');
        }
      } else {
        car.speed += ((hold ? 315 : 175) - car.speed) * Math.min(1, dt * 1.6);
        if (hold && car.speed > 286 - curve * 74) {
          car.spin = 0.8;
          car.flash = 1;
          // Too hot through the corner: a full-on wreck beat.
          knock(this.env, at.x, at.y, Math.cos(car.theta), Math.sin(car.theta), 2.2, '#ff9a9a');
          this.env.fx.flash('#ff7a6a', 0.16);
          this.env.fx.scorePopup(at.x, at.y - 30, 'SPIN OUT!', '#ff9a9a', 22);
          tyreSmoke(this.env, at.x, at.y, 9, 'rgba(255,255,255,0.6)');
        }
        car.theta += (car.speed * dt) / 390;
        if (car.speed > 250) exhaust(this.env, at.x, at.y, Math.atan2(Math.cos(car.theta), -Math.sin(car.theta)), (car.speed - 250) / 70, color);
      }
      hottest = Math.max(hottest, car.speed / 320);
      car.prev = car.theta;
      if (car.theta > Math.PI * 2) {
        car.theta -= Math.PI * 2;
        car.prev -= Math.PI * 2;
        car.lap++;
        if (car.lap < 3) lapCall(this.env, at.x, at.y - 34, car.lap, 3, color);
      }
      if (car.lap >= 3) {
        this.scores = this.cars.map((c) => Math.round((c.lap + c.theta / (Math.PI * 2)) * 1000));
        const order = rankList(this.cars.map((c) => c.lap + c.theta / (Math.PI * 2)), true);
        const k = order.indexOf(i);
        if (k > 0) {
          order.splice(k, 1);
          order.unshift(i);
        }
        this.env.fx.confetti(at.x, at.y, 24);
        this.env.fx.punch(0.04);
        haptic('success');
        this.finish(order, this.scores, 'Slot final');
      }
    });
    this.env.audio.engine(clamp(hottest, 0, 1), 1.25);
    this.scores = this.cars.map((c) => Math.round((c.lap + c.theta / (Math.PI * 2)) * 1000));
  }

  /** World position and heading of a car on the oval. */
  private pose(car: SlotCar): { x: number; y: number; angle: number } {
    const off = -39 + car.lane * 26;
    const x = this.cx + (this.rx + off) * Math.cos(car.theta);
    const y = this.cy + (this.ry + off) * Math.sin(car.theta);
    const angle = Math.atan2((this.ry + off) * Math.cos(car.theta), -(this.rx + off) * Math.sin(car.theta));
    return { x, y, angle };
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    drawArena(g, this.env, 'ground.ice', 'rgba(255,255,255,0.035)');
    drawOvalTrack(g, this.cx, this.cy, this.rx, this.ry, 116, '#4d4770', '#f0ead6');
    g.save();
    g.strokeStyle = 'rgba(80,240,255,0.28)';
    g.lineWidth = 4;
    g.beginPath();
    g.ellipse(this.cx, this.cy, this.rx + 26, this.ry + 26, 0, 0, Math.PI * 2);
    g.stroke();
    g.restore();
    this.cars.forEach((car, i) => {
      const off = -39 + car.lane * 26;
      const x = this.cx + (this.rx + off) * Math.cos(car.theta);
      const y = this.cy + (this.ry + off) * Math.sin(car.theta);
      const ang = Math.atan2((this.ry + off) * Math.cos(car.theta), -(this.rx + off) * Math.sin(car.theta));
      const color = this.env.players[i]?.color ?? C.gold;
      // Speed smear along the tangent, so a pinned throttle reads as motion.
      const vm = Math.hypot((this.rx + off) * Math.sin(car.theta), (this.ry + off) * Math.cos(car.theta)) || 1;
      speedStreak(
        g,
        x,
        y,
        (-(this.rx + off) * Math.sin(car.theta) / vm) * car.speed,
        ((this.ry + off) * Math.cos(car.theta) / vm) * car.speed,
        15,
        color,
      );
      if (car.spin > 0) {
        g.save();
        g.translate(x, y);
        g.rotate(car.spin * 24);
        carSprite(this.env, g, i, 0, 0, 34, ang + Math.PI / 2);
        g.restore();
      } else {
        carSprite(this.env, g, i, x, y, 34, ang + Math.PI / 2);
      }
      if (car.spin > 0) text(g, 'SPIN!', x, y - 26, 12, '#ff9494');
    });
    text(g, 'SLOT CIRCUIT', a.x + a.w / 2, a.y + 16, 13, 'rgba(255,255,255,0.45)');
  }
}

interface RoadCar {
  x: number;
  flash: number;
  /** Coins collected in quick succession — one callout per chain. */
  combo: number;
  comboAt: number;
}

interface RoadItem {
  band: number;
  x: number;
  y: number;
  kind: 'coin' | 'cone';
}

class CarTrack extends MiniGame {
  private cars: RoadCar[] = [];
  private items: RoadItem[] = [];
  private spawnT = 0;
  private scroll = 0;

  reset(): void {
    const a = this.env.arena;
    this.cars = this.env.players.map(() => ({ x: a.x + a.w / 2, flash: 0, combo: 0, comboAt: -9 }));
    this.items = [];
    this.spawnT = 0;
    this.scroll = 0;
    this.env.setHint('Tap a side to change lane · grab coins');
  }

  update(dt: number): void {
    const a = this.env.arena;
    const lanes = laneRects(a, this.cars.length);
    this.scroll += dt * 190;
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = 0.42;
      const band = this.env.rng.int(0, this.cars.length - 1);
      const lane = lanes[band];
      if (lane) {
        const x = lane.x + 60 + this.env.rng.range(0, Math.max(20, lane.w - 120));
        this.items.push({ band, x, y: lane.y - 30, kind: this.env.rng.chance(0.4) ? 'coin' : 'cone' });
      }
    }
    this.cars.forEach((car, i) => {
      const lane = lanes[i];
      if (!lane) return;
      const st = this.env.input.stick(i);
      car.x += st.x * dt * 360;
      car.x = clamp(car.x, lane.x + 32, lane.x + lane.w - 32);
      car.flash = Math.max(0, car.flash - dt);
      const carY = lane.y + lane.h - 44;
      for (const item of this.items) {
        if (item.band !== i) continue;
        const d = Math.hypot(item.x - car.x, item.y - carY);
        if (d < 29) {
          if (item.kind === 'coin') {
            this.scores[i] = (this.scores[i] ?? 0) + 1;
            // Chain coins for a rising callout, the way a good run should feel.
            car.combo = this.env.elapsed - car.comboAt < 1.3 ? Math.min(9, car.combo + 1) : 1;
            car.comboAt = this.env.elapsed;
            this.env.audio.point();
            if (car.combo >= 3) this.env.audio.combo(car.combo);
            this.env.fx.burst(item.x, item.y, C.gold, 8, 100);
            this.env.fx.sparkle(item.x, item.y, '#fff2b0', 4, 120);
            this.env.fx.ring(item.x, item.y, C.gold, 16);
            this.env.fx.scorePopup(item.x, item.y - 8, car.combo >= 2 ? `+1 x${car.combo}` : '+1', '#ffe37a', car.combo >= 4 ? 24 : 20);
            this.env.fx.punch(0.005 + Math.min(0.01, car.combo * 0.0012));
            haptic(car.combo >= 4 ? 'medium' : 'light');
          } else {
            car.flash = 0.7;
            car.combo = 0;
            this.scores[i] = Math.max(0, (this.scores[i] ?? 0) - 1);
            knock(this.env, item.x, item.y, 0, 1, 1.4, '#ffb37a');
            this.env.fx.scorePopup(item.x, item.y - 10, '-1', '#ff9a9a', 20);
            this.env.fx.flash('#ff7a6a', 0.1);
          }
          item.y = 99999;
        }
      }
    });
    for (const item of this.items) item.y += dt * 260;
    this.items = this.items.filter((item) => item.y < a.y + a.h + 50);
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    const lanes = laneRects(a, this.cars.length);
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    g.fillStyle = '#38504a';
    g.fillRect(a.x, a.y, a.w, a.h);
    lanes.forEach((lane, i) => {
      g.fillStyle = i % 2 === 0 ? '#414b45' : '#39433e';
      g.fillRect(lane.x, lane.y, lane.w, lane.h);
      g.strokeStyle = 'rgba(255,255,255,0.3)';
      g.lineWidth = 3;
      g.setLineDash([22, 26]);
      g.beginPath();
      g.moveTo(lane.x + 12, lane.y + this.scroll % 48);
      g.lineTo(lane.x + lane.w - 12, lane.y + this.scroll % 48);
      g.stroke();
      g.setLineDash([]);
    });
    for (const item of this.items) {
      if (item.kind === 'coin') {
        // Soft halo first, so the coin pops off the tarmac before it is close.
        g.save();
        g.globalAlpha = 0.22;
        g.fillStyle = C.gold;
        g.beginPath();
        g.arc(item.x, item.y, 22, 0, Math.PI * 2);
        g.fill();
        g.restore();
        g.fillStyle = C.gold;
        g.beginPath();
        g.arc(item.x, item.y, 12, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = '#b87b00';
        g.lineWidth = 2;
        g.stroke();
        star(g, item.x, item.y, 6, 4, 0.4);
        g.fillStyle = '#fff2b0';
        g.fill();
      } else {
        g.fillStyle = '#e46a32';
        g.beginPath();
        g.moveTo(item.x, item.y - 15);
        g.lineTo(item.x + 13, item.y + 12);
        g.lineTo(item.x - 13, item.y + 12);
        g.closePath();
        g.fill();
        g.fillStyle = '#fff';
        g.fillRect(item.x - 9, item.y + 2, 18, 3);
      }
    }
    this.cars.forEach((car, i) => {
      const lane = lanes[i];
      if (!lane) return;
      // The road scrolls past, so a downward smear sells the speed.
      speedStreak(g, car.x, lane.y + lane.h - 44, 0, 320, 18, this.env.players[i]?.color ?? C.gold);
      carSprite(this.env, g, i, car.x, lane.y + lane.h - 44, 40, Math.PI);
      if (car.flash > 0) {
        g.strokeStyle = '#ff8a8a';
        g.lineWidth = 3;
        g.beginPath();
        g.arc(car.x, lane.y + lane.h - 44, 23, 0, Math.PI * 2);
        g.stroke();
      }
      if (car.combo >= 2) text(g, `x${car.combo}`, car.x, lane.y + lane.h - 76, 13, '#ffe37a');
    });
    g.restore();
    text(g, 'COAST RUN', a.x + a.w / 2, a.y + 16, 13, 'rgba(255,255,255,0.5)');
  }
}

interface RunnerState {
  jump: number;
  vy: number;
  stun: number;
  dist: number;
}

interface Hurdle {
  band: number;
  x: number;
  low: boolean;
}

class TrackRunner extends MiniGame {
  /** Metres run, so the badge reads as distance and never as points. */
  scoreMeter = true;
  private runners: RunnerState[] = [];
  private hurdles: Hurdle[] = [];
  private spawnT = 0;
  private speed = 220;
  private tick = 0;

  reset(): void {
    this.runners = this.env.players.map(() => ({ jump: 0, vy: 0, stun: 0, dist: 0 }));
    this.hurdles = [];
    this.spawnT = 0;
    this.speed = 220;
    this.tick = 0;
    this.env.setHint('Tap to jump the hurdles · don’t break stride');
  }

  update(dt: number): void {
    const a = this.env.arena;
    this.tick += dt;
    this.speed = 220 + Math.min(180, this.tick * 4.2);
    const lanes = laneRects(a, this.runners.length);
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = 0.85;
      const band = this.env.rng.int(0, this.runners.length - 1);
      this.hurdles.push({ band, x: a.x + a.w + 38, low: this.env.rng.chance(0.5) });
      // A new hurdle appears at the far end with a soft ring so the eye tracks
      // the incoming barrier instead of a rectangle popping in at the edge.
      this.env.fx.ring(a.x + a.w + 38, a.y + a.h / 2, 'rgba(255,255,255,0.4)', 10);
    }
    this.runners.forEach((r, i) => {
      const lane = lanes[i];
      if (!lane) return;
      const runnerX = lane.x + 118;
      const ground = lane.y + lane.h - 32;
      if (this.env.input.pressed(i) && r.jump <= 0.01 && r.stun <= 0) {
        r.vy = 360;
        this.env.audio.click();
        haptic('tap');
        gravel(this.env, runnerX, ground + 6, Math.PI / 2, 3, '#d8c9a4');
      }
      r.vy -= 980 * dt;
      r.jump = Math.max(0, r.jump + r.vy * dt);
      if (r.jump <= 0) {
        r.jump = 0;
        r.vy = 0;
      }
      r.stun = Math.max(0, r.stun - dt);
      r.dist += this.speed * dt * (r.stun > 0 ? 0.3 : 1);
      this.scores[i] = Math.round(r.dist / 8);
      for (const h of this.hurdles) {
        if (h.band !== i) continue;
        if (Math.abs(h.x - runnerX) < 25 && h.x > a.x && r.jump < (h.low ? 24 : 46) && r.stun <= 0) {
          r.stun = 0.6;
          r.dist = Math.max(0, r.dist - 70);
          // Clipping a hurdle costs distance and rattles the runner.
          knock(this.env, h.x, ground - 10, 1, 0, 1.2, '#ffb37a');
          this.env.fx.scorePopup(h.x, ground - 30, 'OUCH!', '#ffb0b0', 20);
          h.x = -9999;
        }
      }
    });
    for (const h of this.hurdles) h.x -= this.speed * dt;
    this.hurdles = this.hurdles.filter((h) => h.x > a.x - 60 && h.x > -8000);
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    const lanes = laneRects(a, this.runners.length);
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    lanes.forEach((lane, i) => {
      g.fillStyle = i % 2 === 0 ? '#88b968' : '#7bad5c';
      g.fillRect(lane.x, lane.y, lane.w, lane.h);
      g.fillStyle = '#6b5136';
      g.fillRect(lane.x, lane.y + lane.h - 52, lane.w, 20);
      g.strokeStyle = 'rgba(255,255,255,0.18)';
      g.lineWidth = 2;
      for (let k = 0; k < 9; k++) {
        const x = lane.x + ((k * 151 - this.speed * this.tick) % (lane.w + 80)) + 20;
        g.beginPath();
        g.moveTo(x, lane.y + lane.h - 47);
        g.lineTo(x + 22, lane.y + lane.h - 47);
        g.stroke();
      }
    });
    for (const h of this.hurdles) {
      const lane = lanes[h.band];
      if (!lane || h.x < -800) continue;
      const y = lane.y + lane.h - 32;
      g.fillStyle = h.low ? '#d78a3f' : '#f0d8a0';
      g.fillRect(h.x - 7, y - (h.low ? 24 : 46), 14, h.low ? 24 : 46);
      g.fillStyle = '#8f5b2a';
      g.fillRect(h.x - 18, y - (h.low ? 26 : 48), 36, 5);
    }
    this.runners.forEach((r, i) => {
      const lane = lanes[i];
      if (!lane) return;
      const x = lane.x + 118;
      const y = lane.y + lane.h - 54 - r.jump;
      token(this.env, g, i, x, y, 17, 0);
      if (r.stun > 0) text(g, 'OUCH', x, y - 26, 12, '#ffb0b0');
      text(g, `${this.scores[i] ?? 0}m`, lane.x + lane.w - 18, lane.y + 18, 12, '#25401a', 'right');
    });
    g.restore();
  }
}

interface LaneRunner {
  lane: number;
  jump: number;
  vy: number;
  stun: number;
  dist: number;
  cool: number;
}

interface LaneHurdle {
  band: number;
  lane: number;
  x: number;
  low: boolean;
}

class LaneRunnerGame extends MiniGame {
  /** Metres run, same as the hurdle track: progress, not scoring. */
  scoreMeter = true;
  private runners: LaneRunner[] = [];
  private hurdles: LaneHurdle[] = [];
  private spawnT = 0;
  private tick = 0;

  reset(): void {
    this.runners = this.env.players.map(() => ({ lane: 1, jump: 0, vy: 0, stun: 0, dist: 0, cool: 0 }));
    this.hurdles = [];
    this.spawnT = 0.4;
    this.tick = 0;
    this.env.setHint('Tap to jump · flick left or right to switch lane');
  }

  update(dt: number): void {
    const a = this.env.arena;
    this.tick += dt;
    const speed = 235 + Math.min(170, this.tick * 4);
    const lanes = laneRects(a, this.runners.length);
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = 0.62;
      const band = this.env.rng.int(0, this.runners.length - 1);
      this.hurdles.push({ band, lane: this.env.rng.int(0, 2), x: a.x + a.w + 34, low: this.env.rng.chance(0.55) });
    }
    this.runners.forEach((r, i) => {
      const band = lanes[i];
      if (!band) return;
      r.cool = Math.max(0, r.cool - dt);
      const st = this.env.input.stick(i);
      if (r.cool <= 0 && Math.abs(st.x) > 0.55) {
        r.lane = clamp(r.lane + Math.sign(st.x), 0, 2);
        r.cool = 0.14;
      }
      const runnerX = band.x + 112;
      const laneW = band.w / 3;
      const runnerLaneX = band.x + laneW * (r.lane + 0.5);
      if (this.env.input.pressed(i) && r.jump <= 0.01 && r.stun <= 0) {
        r.vy = 360;
        this.env.audio.click();
        haptic('tap');
        gravel(this.env, runnerLaneX, band.y + band.h - 26, Math.PI / 2, 3, '#e6dcff');
      }
      r.vy -= 980 * dt;
      r.jump = Math.max(0, r.jump + r.vy * dt);
      if (r.jump <= 0) {
        r.jump = 0;
        r.vy = 0;
      }
      r.stun = Math.max(0, r.stun - dt);
      r.dist += speed * dt * (r.stun > 0 ? 0.35 : 1);
      this.scores[i] = Math.round(r.dist / 9);
      for (const h of this.hurdles) {
        if (h.band !== i || h.lane !== r.lane || h.x < band.x) continue;
        if (Math.abs(h.x - runnerX) < 24 && r.jump < (h.low ? 22 : 48) && r.stun <= 0) {
          r.stun = 0.55;
          r.dist = Math.max(0, r.dist - 55);
          knock(this.env, h.x, band.y + band.h - 40, 1, 0, 1.15, '#ffd76e');
          this.env.fx.scorePopup(h.x, band.y + band.h - 70, 'BUMP!', '#ffb0b0', 19);
          h.x = -9999;
        }
      }
    });
    for (const h of this.hurdles) h.x -= speed * dt;
    this.hurdles = this.hurdles.filter((h) => h.x > a.x - 80 && h.x > -8000);
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    const bands = laneRects(a, this.runners.length);
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    bands.forEach((band, i) => {
      g.fillStyle = i % 2 === 0 ? '#8f7ad1' : '#8570c7';
      g.fillRect(band.x, band.y, band.w, band.h);
      for (let k = 0; k < 3; k++) {
        g.strokeStyle = 'rgba(255,255,255,0.2)';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(band.x + (band.w / 3) * (k + 1), band.y);
        g.lineTo(band.x + (band.w / 3) * (k + 1), band.y + band.h);
        g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.1)';
        for (let m = 0; m < 8; m++) {
          const x = band.x + (band.w / 3) * k + 18 + ((m * 72) % 120);
          const y = band.y + ((m * 46 + this.tick * 160) % band.h);
          g.fillRect(x, y, 16, 4);
        }
      }
    });
    for (const h of this.hurdles) {
      const band = bands[h.band];
      if (!band || h.x < -800) continue;
      const x = h.x;
      const y = band.y + band.h - 36;
      g.fillStyle = h.low ? '#ffd76e' : '#ff8f6b';
      g.fillRect(x - 8, y - (h.low ? 25 : 48), 16, h.low ? 25 : 48);
    }
    this.runners.forEach((r, i) => {
      const band = bands[i];
      if (!band) return;
      const laneW = band.w / 3;
      const x = band.x + laneW * (r.lane + 0.5);
      const y = band.y + band.h - 58 - r.jump;
      token(this.env, g, i, x, y, 16, 0);
      if (r.stun > 0) text(g, 'OUCH', x, y - 24, 11, '#fff');
      text(g, `${this.scores[i] ?? 0}m`, band.x + band.w - 14, band.y + 16, 12, '#f5f0ff', 'right');
    });
    g.restore();
  }
}

interface LoopRunner {
  theta: number;
  prev: number;
  lane: number;
  lap: number;
  stun: number;
  flash: number;
}

interface LoopGate {
  lane: number;
  angle: number;
}

class LoopRace extends MiniGame {
  /** Laps around the loop scaled to thousands — a progress meter. */
  scoreMeter = true;
  private runners: LoopRunner[] = [];
  private gates: LoopGate[] = [];
  private cx = 0;
  private cy = 0;
  private radius = 0;

  reset(): void {
    const a = this.env.arena;
    this.cx = a.x + a.w / 2;
    this.cy = a.y + a.h / 2;
    this.radius = Math.min(a.w * 0.32, a.h * 0.36);
    this.runners = this.env.players.map((_p, i) => ({
      theta: -Math.PI / 2 - i * 0.05,
      prev: -Math.PI / 2 - i * 0.05,
      lane: i % 2,
      lap: 0,
      stun: 0,
      flash: 0,
    }));
    this.gates = [];
    for (let i = 0; i < 9; i++) this.gates.push({ lane: i % 2, angle: (i / 9) * Math.PI * 2 + 0.3 });
    this.env.setHint('Tap to switch lanes · dodge the gates');
  }

  update(dt: number): void {
    this.runners.forEach((r, i) => {
      r.prev = r.theta;
      r.stun = Math.max(0, r.stun - dt);
      r.flash = Math.max(0, r.flash - dt);
      if (this.env.input.pressed(i) && r.stun <= 0) r.lane = r.lane === 0 ? 1 : 0;
      const speed = r.stun > 0 ? 0.45 : 1.18;
      r.theta += speed * dt;
      for (const gate of this.gates) {
        let d = Math.abs(wrapAngle(r.theta - gate.angle));
        if (d < 0.12 && gate.lane === r.lane && r.stun <= 0) {
          r.stun = 0.55;
          r.flash = 0.7;
          const gx = this.cx + Math.cos(r.theta) * this.radius;
          const gy = this.cy + Math.sin(r.theta) * this.radius;
          // Clipping a gate knocks the rider about, sparks and all.
          knock(this.env, gx, gy, -Math.cos(r.theta), -Math.sin(r.theta), 1.3, '#ff9a9a');
          this.env.fx.scorePopup(gx, gy - 22, 'CLIP!', '#ffb0b0', 20);
        }
        void d;
      }
      if (r.theta > Math.PI * 2) {
        r.theta -= Math.PI * 2;
        r.prev -= Math.PI * 2;
        r.lap++;
        if (r.lap < 3) {
          const px = this.cx + Math.cos(r.theta) * this.radius;
          const py = this.cy + Math.sin(r.theta) * this.radius;
          lapCall(this.env, px, py - 30, r.lap, 3, this.env.players[i]?.color ?? C.gold);
        }
        this.gates.forEach((gate, k) => {
          gate.angle = wrapAngle(gate.angle + (k % 2 === 0 ? 0.4 : -0.3));
        });
      }
      if (r.lap >= 3) {
        this.scores = this.runners.map((x) => Math.round((x.lap + x.theta / (Math.PI * 2)) * 1000));
        const order = rankList(this.runners.map((x) => x.lap + x.theta / (Math.PI * 2)), true);
        const k = order.indexOf(i);
        if (k > 0) {
          order.splice(k, 1);
          order.unshift(i);
        }
        this.finish(order, this.scores, 'Three loops');
      }
    });
    this.scores = this.runners.map((r) => Math.round((r.lap + r.theta / (Math.PI * 2)) * 1000));
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    drawArena(g, this.env, 'ground.tarmac', 'rgba(255,255,255,0.035)');
    g.save();
    g.strokeStyle = '#3e6c87';
    g.lineWidth = 74;
    g.beginPath();
    g.arc(this.cx, this.cy, this.radius, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.lineWidth = 2;
    g.setLineDash([10, 16]);
    g.beginPath();
    g.arc(this.cx, this.cy, this.radius + 37, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(this.cx, this.cy, this.radius - 37, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    for (const gate of this.gates) {
      const r = this.radius + (gate.lane === 0 ? -18 : 18);
      const x = this.cx + Math.cos(gate.angle) * r;
      const y = this.cy + Math.sin(gate.angle) * r;
      g.fillStyle = '#ff7f7f';
      g.save();
      g.translate(x, y);
      g.rotate(gate.angle);
      g.fillRect(-15, -5, 30, 10);
      g.restore();
    }
    g.restore();
    this.runners.forEach((r, i) => {
      const rad = this.radius + (r.lane === 0 ? -18 : 18);
      const x = this.cx + Math.cos(r.theta) * rad;
      const y = this.cy + Math.sin(r.theta) * rad;
      token(this.env, g, i, x, y, 15, r.theta + Math.PI / 2);
      if (r.stun > 0) {
        g.strokeStyle = '#fff';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(x, y, 22, 0, Math.PI * 2);
        g.stroke();
      }
      text(g, `L${Math.min(3, r.lap + 1)}`, x, y - 25, 10, '#ffffff');
    });
    text(g, 'LOOP RUSH', a.x + a.w / 2, a.y + 16, 13, 'rgba(255,255,255,0.45)');
  }
}

interface CoinCarState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  stun: number;
  flash: number;
  combo: number;
  comboAt: number;
}

interface Pickup {
  x: number;
  y: number;
  kind: 'coin' | 'bomb';
}

class CoinCar extends MiniGame {
  private cars: CoinCarState[] = [];
  private pickups: Pickup[] = [];
  private spawnT = 0;

  reset(): void {
    const pts = spawnPoints(this.env, this.env.players.length, 190);
    this.cars = pts.map((p) => ({ x: p.x, y: p.y, vx: 0, vy: 0, angle: 0, stun: 0, flash: 0, combo: 0, comboAt: -9 }));
    this.pickups = [];
    this.spawnT = 0;
    this.env.setHint('Collect coins · bombs spin you out');
  }

  update(dt: number): void {
    const a = this.env.arena;
    this.spawnT -= dt;
    const want = 16;
    if (this.spawnT <= 0 && this.pickups.length < want) {
      this.spawnT = 0.3;
      const x = a.x + 40 + this.env.rng.range(0, a.w - 80);
      const y = a.y + 40 + this.env.rng.range(0, a.h - 80);
      this.pickups.push({ x, y, kind: this.env.rng.chance(0.22) ? 'bomb' : 'coin' });
    }
    this.cars.forEach((car, i) => {
      const st = this.env.input.stick(i);
      car.stun = Math.max(0, car.stun - dt);
      car.flash = Math.max(0, car.flash - dt);
      const accel = car.stun > 0 ? 0 : 640;
      car.vx += st.x * accel * dt;
      car.vy += st.y * accel * dt;
      const damp = Math.max(0, 1 - 2.4 * dt);
      car.vx *= damp;
      car.vy *= damp;
      car.x += car.vx * dt;
      car.y += car.vy * dt;
      car.x = clamp(car.x, a.x + 22, a.x + a.w - 22);
      car.y = clamp(car.y, a.y + 22, a.y + a.h - 22);
      faceToward(car, car.vx, car.vy, dt, 20);
      if (car.stun > 0) {
        // A stunned car coughs smoke until it recovers.
        tyreSmoke(this.env, car.x, car.y, 6, 'rgba(60,50,70,0.45)');
      } else if (Math.hypot(car.vx, car.vy) > 180 && Math.random() < 0.4) {
        exhaust(this.env, car.x, car.y, car.angle, clamp(Math.hypot(car.vx, car.vy) / 420, 0, 1), this.env.players[i]?.color ?? C.gold);
      }
      for (const p of this.pickups) {
        if (Math.hypot(p.x - car.x, p.y - car.y) > 30) continue;
        if (p.kind === 'coin') {
          this.scores[i] = (this.scores[i] ?? 0) + 1;
          car.combo = this.env.elapsed - car.comboAt < 1.4 ? Math.min(9, car.combo + 1) : 1;
          car.comboAt = this.env.elapsed;
          this.env.audio.point();
          if (car.combo >= 3) this.env.audio.combo(car.combo);
          this.env.fx.burst(p.x, p.y, C.gold, 8, 100);
          this.env.fx.sparkle(p.x, p.y, '#fff2b0', 4, 130);
          this.env.fx.ring(p.x, p.y, C.gold, 16);
          this.env.fx.scorePopup(p.x, p.y - 8, car.combo >= 2 ? `+1 x${car.combo}` : '+1', '#ffe37a', 20);
          this.env.fx.punch(0.005);
          haptic('light');
        } else {
          car.stun = 0.9;
          car.flash = 0.8;
          car.combo = 0;
          this.scores[i] = Math.max(0, (this.scores[i] ?? 0) - 1);
          // A bomb is the one moment this arena is allowed to shout.
          knock(this.env, p.x, p.y, car.x - p.x, car.y - p.y, 2, '#ff9a6a');
          this.env.fx.burst(p.x, p.y, '#ff7d7d', 16, 180);
          this.env.fx.scorePopup(p.x, p.y - 10, 'BOOM!', '#ff9a9a', 24);
          this.env.fx.flash('#ff8a6a', 0.16);
          this.env.fx.hitStop(0.05);
        }
        p.x = -999;
        p.y = -999;
      }
    });
    this.pickups = this.pickups.filter((p) => p.x > -100);
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    drawArena(g, this.env, 'ground.road_dirt', 'rgba(255,255,255,0.04)');
    g.save();
    g.strokeStyle = 'rgba(255,255,255,0.25)';
    g.lineWidth = 3;
    for (let i = 0; i < 7; i++) {
      g.beginPath();
      g.moveTo(a.x + 30, a.y + 90 + i * 76);
      g.lineTo(a.x + 130, a.y + 90 + i * 76);
      g.stroke();
    }
    g.restore();
    for (const p of this.pickups) {
      if (p.x < -100) continue;
      if (p.kind === 'coin') {
        spr(this.env, g, p.x, p.y, 38, 'prop.coin', 0);
      } else {
        // Bombs breathe so a hazard never hides in the dirt texture.
        g.save();
        g.globalAlpha = 0.2 + 0.12 * Math.sin(this.env.elapsed * 7 + p.x);
        g.fillStyle = '#ff5a5a';
        g.beginPath();
        g.arc(p.x, p.y, 26, 0, Math.PI * 2);
        g.fill();
        g.restore();
        // Unmistakable bomb: black ball, shine, fuse and a flickering spark.
        g.save();
        g.lineWidth = 4;
        g.strokeStyle = '#1b1030';
        g.fillStyle = '#2b2540';
        g.beginPath();
        g.arc(p.x, p.y + 3, 19, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.55)';
        g.beginPath();
        g.arc(p.x - 7, p.y - 4, 5, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = '#c9a15a';
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(p.x + 8, p.y - 14);
        g.quadraticCurveTo(p.x + 16, p.y - 26, p.x + 8, p.y - 32);
        g.stroke();
        g.fillStyle = Math.sin(this.env.elapsed * 30 + p.x) > 0 ? '#ffd23f' : '#ff5a5a';
        g.beginPath();
        g.arc(p.x + 8, p.y - 33, 6, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    }
    this.cars.forEach((car, i) => {
      const color = this.env.players[i]?.color ?? C.gold;
      speedStreak(g, car.x, car.y, car.vx, car.vy, 20, color);
      carSprite(this.env, g, i, car.x, car.y, 42, car.angle + Math.PI / 2);
      if (car.flash > 0) {
        g.strokeStyle = '#fff';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(car.x, car.y, 26, 0, Math.PI * 2);
        g.stroke();
      }
      if (car.combo >= 2) text(g, `x${car.combo}`, car.x, car.y - 38, 13, '#ffe37a');
    });
    text(g, 'COIN RUSH', a.x + a.w / 2, a.y + 16, 13, 'rgba(255,255,255,0.45)');
  }
}

interface Chaser {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  stun: number;
  flash: number;
}

class TagChase extends MiniGame {
  private chasers: Chaser[] = [];
  private it = 0;
  private cool = 0;

  reset(): void {
    const pts = spawnPoints(this.env, this.env.players.length, 210);
    this.chasers = pts.map((p) => ({ x: p.x, y: p.y, vx: 0, vy: 0, angle: 0, stun: 0, flash: 0 }));
    this.it = this.env.rng.int(0, this.chasers.length - 1);
    this.cool = 1;
    this.env.setHint(`${this.env.players[this.it]?.name ?? ''} is IT`);
  }

  update(dt: number): void {
    const a = this.env.arena;
    this.cool = Math.max(0, this.cool - dt);
    if (this.env.players[this.it]) this.env.setHint(`${this.env.players[this.it]?.name ?? ''} is IT`);
    this.chasers.forEach((c, i) => {
      const st = this.env.input.stick(i);
      c.stun = Math.max(0, c.stun - dt);
      c.flash = Math.max(0, c.flash - dt);
      const accel = (i === this.it ? 760 : 700) * (c.stun > 0 ? 0.1 : 1);
      c.vx += st.x * accel * dt;
      c.vy += st.y * accel * dt;
      const damp = Math.max(0, 1 - 3.2 * dt);
      c.vx *= damp;
      c.vy *= damp;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.x = clamp(c.x, a.x + 20, a.x + a.w - 20);
      c.y = clamp(c.y, a.y + 20, a.y + a.h - 20);
      faceToward(c, c.vx, c.vy, dt, 15);
    });
    for (let i = 0; i < this.chasers.length; i++) {
      for (let j = i + 1; j < this.chasers.length; j++) {
        const A = this.chasers[i];
        const B = this.chasers[j];
        if (!A || !B) continue;
        const dx = B.x - A.x;
        const dy = B.y - A.y;
        const d = Math.hypot(dx, dy);
        if (d > 0 && d < 34) {
          const push = (34 - d) / 2;
          A.x -= (dx / d) * push;
          A.y -= (dy / d) * push;
          B.x += (dx / d) * push;
          B.y += (dy / d) * push;
        }
      }
    }
    const chaser = this.chasers[this.it];
    if (chaser && this.cool <= 0) {
      for (let j = 0; j < this.chasers.length; j++) {
        if (j === this.it) continue;
        const target = this.chasers[j];
        if (!target || target.stun > 0) continue;
        if (Math.hypot(target.x - chaser.x, target.y - chaser.y) < 34) {
          this.scores[this.it] = (this.scores[this.it] ?? 0) + 1;
          const color = this.env.players[j]?.color ?? C.ink;
          this.env.audio.point();
          this.env.fx.ring(target.x, target.y, color, 32);
          this.env.fx.impact(target.x, target.y, { strength: 1.5, color });
          this.env.fx.scorePopup(target.x, target.y - 34, 'TAGGED!', '#ffe37a', 24);
          this.env.fx.punch(0.014);
          haptic('medium');
          target.stun = 0.5;
          target.flash = 0.7;
          chaser.flash = 0.3;
          this.it = j;
          this.cool = 1.1;
          break;
        }
      }
    }
    this.chasers.forEach((c) => (c.flash = Math.max(0, c.flash - dt)));
    this.scores.forEach((_s, i) => {
      if (this.scores[i] === undefined) this.scores[i] = 0;
    });
  }

  /**
   * CPU runner: IT hunts the nearest seat with a lead on their speed, everyone
   * else keeps the hunter on one side and the wall off the other.
   */
  bot(player: number): BotIntent | null {
    const me = this.chasers[player];
    if (!me) return null;
    const a = this.env.arena;
    const it = this.chasers[this.it];
    let tx = me.x;
    let ty = me.y;
    if (player === this.it) {
      let target: Chaser | null = null;
      let best = Infinity;
      for (let j = 0; j < this.chasers.length; j++) {
        const other = this.chasers[j];
        if (j === this.it || !other || other.stun > 0) continue;
        const d = Math.hypot(other.x - me.x, other.y - me.y);
        if (d < best) {
          best = d;
          target = other;
        }
      }
      if (!target) return null;
      // Cut the corner on where they are heading.
      tx = target.x + target.vx * 0.28;
      ty = target.y + target.vy * 0.28;
    } else if (it) {
      // Straight away from the hunter, drifting back off the walls.
      tx = me.x + (me.x - it.x) * 0.8 + (a.x + a.w / 2 - me.x) * 0.5;
      ty = me.y + (me.y - it.y) * 0.8 + (a.y + a.h / 2 - me.y) * 0.5;
    }
    const dx = clamp(tx, a.x + 24, a.x + a.w - 24) - me.x;
    const dy = clamp(ty, a.y + 24, a.y + a.h - 24) - me.y;
    const len = Math.hypot(dx, dy) || 1;
    // The machine runs at nine tenths of a full thumb: enough to punish a bad
    // line, never enough to outrun a player who commits to the chase.
    return { x: (dx / len) * 0.9, y: (dy / len) * 0.9 };
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    drawArena(g, this.env, 'ground.gravel', 'rgba(255,255,255,0.04)');
    g.save();
    g.strokeStyle = 'rgba(255,255,255,0.18)';
    g.lineWidth = 3;
    g.setLineDash([16, 20]);
    g.beginPath();
    g.arc(a.x + a.w / 2, a.y + a.h / 2, Math.min(a.w, a.h) * 0.3, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    g.restore();
    this.chasers.forEach((c, i) => {
      const color = this.env.players[i]?.color ?? P[i] ?? C.ink;
      if (i === this.it) {
        g.fillStyle = 'rgba(255,80,80,0.2)';
        g.beginPath();
        g.arc(c.x, c.y, 38 + Math.sin(this.env.elapsed * 8) * 4, 0, Math.PI * 2);
        g.fill();
      }
      token(this.env, g, i, c.x, c.y, 20, c.angle);
      if (c.flash > 0) {
        g.strokeStyle = '#fff';
        g.lineWidth = 3;
        g.beginPath();
        g.arc(c.x, c.y, 29, 0, Math.PI * 2);
        g.stroke();
      }
      if (i === this.it) text(g, 'IT', c.x, c.y - 34, 15, '#ff8d8d');
      void color;
    });
    text(g, 'TAG CHASE', a.x + a.w / 2, a.y + 16, 13, 'rgba(255,255,255,0.45)');
  }
}

export const racingGames: GameDef[] = [
  {
    id: 'f1',
    name: 'Number Speedway',
    blurb: 'Three laps of slipstream racing.',
    tags: ['RACE'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'stick',
    duration: 55,
    instructions: ['Tap left or right to steer.', 'Hold your tap for a speed boost.', 'Three laps takes the flag.', 'Winner: first car over the three-lap finish line.'],
    icon: 'car.red',
    create: () => new F1Race(),
  },
  {
    id: 'drift',
    name: 'Shape Drift',
    blurb: 'Hold the slide for a huge score.',
    tags: ['RACE'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'stick',
    duration: 50,
    instructions: ['Hold your tap to accelerate.', 'Steer into long, sideways slides.', 'The bigger the slip, the faster you score.', 'Winner: the biggest total drift score at time-up.'],
    icon: 'car.yellow',
    create: () => new DriftLot(),
  },
  {
    id: 'skating',
    name: 'Pattern Skate',
    blurb: 'Tap for every stride to the line.',
    tags: ['RACE'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 45,
    instructions: ['Tap repeatedly to build speed.', 'Hold to glide with less drag.', 'First over the line wins.', 'Winner: the first penguin across the line.'],
    icon: 'animal.penguin',
    create: () => new SkateRace(),
  },
  {
    id: 'slot',
    name: 'Sequence Circuit',
    blurb: 'Pin the throttle without spinning out.',
    tags: ['RACE'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'hold',
    duration: 50,
    instructions: ['Hold to accelerate around the oval.', 'Ease off before the two corners.', 'Too fast in a corner causes a spin.', 'Winner: the fastest clean lap count at time-up.'],
    icon: 'car.green',
    create: () => new SlotRace(),
  },
  {
    id: 'cartrack',
    name: 'Color Coast',
    blurb: 'Weave through traffic for coins.',
    tags: ['ARCADE'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'stick',
    duration: 45,
    instructions: ['Steer left and right in your lane.', 'Collect gold coins for points.', 'Orange cones cost a point.', 'Winner: the most coins collected before the clock dies.'],
    icon: 'car.blue',
    create: () => new CarTrack(),
  },
  {
    id: 'runner',
    name: 'Number Hurdles',
    blurb: 'Jump the hurdles at full sprint.',
    tags: ['RACE'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 50,
    instructions: ['Tap to jump.', 'Clear every hurdle to keep speed.', 'Furthest runner at time-up wins.', 'Winner: whoever crosses the finish line first.'],
    icon: 'animal.rabbit',
    create: () => new TrackRunner(),
  },
  {
    id: 'runner3',
    name: 'Word Lanes',
    blurb: 'Three lanes, one clean sprint.',
    tags: ['RACE'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'swipe',
    duration: 50,
    instructions: ['Flick left or right to change lane.', 'Tap to jump low barriers.', 'Collect distance, avoid every hit.', 'Winner: the furthest total metres at time-up.'],
    icon: 'animal.monkey',
    create: () => new LaneRunnerGame(),
  },
  {
    id: 'loop',
    name: 'Pattern Loop',
    blurb: 'Switch lines on a three-lap ring.',
    tags: ['RACE'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 50,
    instructions: ['You race around the ring automatically.', 'Tap to switch between inner and outer lines.', 'Gate hits cost precious speed.', 'Winner: the most laps with the fewest gate hits.'],
    icon: 'prop.tires',
    create: () => new LoopRace(),
  },
  {
    id: 'coincar',
    name: 'Counting Rush',
    blurb: 'Scoop up cash, dodge the bombs.',
    tags: ['ARCADE'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'stick',
    duration: 50,
    instructions: ['Drive with the stick.', 'Every coin is one point.', 'Bombs cost a point and stun you.', 'Winner: the most coins on the dash at time-up.'],
    icon: 'prop.coin',
    create: () => new CoinCar(),
  },
  {
    id: 'chase',
    name: 'Letter Tag',
    blurb: 'Tag rivals and hand off the IT badge.',
    tags: ['ARENA'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'stick',
    duration: 50,
    instructions: ['Drive around the lot.', 'The glowing player is IT.', 'Touch someone to tag them and score.', 'Winner: the most successful tags before the clock dies.'],
    icon: 'animal.owl',
    create: () => new TagChase(),
  },
];
