import { C, clamp, fillRound, roundRect, star, text } from '../core/draw';
import { drawArena } from '../core/kit';
import { MiniGame, type GameDef } from '../core/types';
import { P, drawBulb, drawKnife, drawRollingBall, drawStopwatch, nearestIndex, rankList, spr, token, zones } from './shared';

const GLYPHS = ['#e84c4c', '#3d7dff', '#36c46a', '#ffc02e', '#a66bff', '#ff7eb6', '#4fd6d6', '#ff9a45'];

const GLYPH_SPRITES = [
  'puzzle.coin',
  'prop.star',
  'dice.white',
  'fx.star',
  'fx.magic',
  'prop.star_silver',
  'puzzle.ball_blue',
  'space.pickup_star',
];

function drawGlyph(env: MiniGame['env'], g: CanvasRenderingContext2D, kind: number, x: number, y: number, r: number, _color: string): void {
  spr(env, g, x, y, r * 2.2, GLYPH_SPRITES[kind % GLYPH_SPRITES.length]!);
}

interface Card {
  pair: number;
  x: number;
  y: number;
  w: number;
  h: number;
  up: boolean;
  matched: boolean;
  /** 0 = face-down, 1 = face-up; animates through to drive the flip tween. */
  flipT: number;
  /** 1 right after a match; eases to 0 for the "pop" scale burst. */
  popT: number;
}

class MatchPairGame extends MiniGame {
  private cards: Card[] = [];
  private turn = 0;
  private flipped: number[] = [];
  private pending: number[] = [];
  private lock = 0;
  private matched = 0;

  reset(): void {
    const a = this.env.arena;
    const cols = 6;
    const rows = 4;
    const gap = 8;
    const pad = 24;
    const w = (a.w - pad * 2 - gap * (cols - 1)) / cols;
    const h = (a.h - pad * 2 - gap * (rows - 1)) / rows;
    const pairs = Array.from({ length: 12 }, (_, i) => i % 12);
    const deck = this.env.rng.shuffle([...pairs, ...pairs]);
    this.cards = deck.map((pair, i) => ({
      pair,
      x: a.x + pad + (i % cols) * (w + gap),
      y: a.y + pad + Math.floor(i / cols) * (h + gap),
      w,
      h,
      up: false,
      matched: false,
      flipT: 0,
      popT: 0,
    }));
    this.turn = 0;
    this.flipped = [];
    this.pending = [];
    this.lock = 0;
    this.matched = 0;
    this.env.setHint('Take turns · flip two matching cards');
  }

  private cardAt(x: number, y: number): number {
    return this.cards.findIndex((c) => !c.matched && x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h);
  }

  update(dt: number): void {
    // Animate all card flip timers and match pop timers every frame.
    const FLIP_SPEED = 1 / 0.18; // 0.18 s flip
    const POP_DECAY = 1 / 0.38;
    for (const c of this.cards) {
      const target = c.up || c.matched ? 1 : 0;
      const diff = target - c.flipT;
      c.flipT = Math.max(0, Math.min(1, c.flipT + Math.sign(diff) * FLIP_SPEED * dt));
      if (c.popT > 0) c.popT = Math.max(0, c.popT - POP_DECAY * dt);
    }

    if (this.lock > 0) {
      this.lock -= dt;
      if (this.lock <= 0) {
        for (const k of this.pending) {
          const c = this.cards[k];
          if (c && !c.matched) c.up = false;
        }
        this.pending = [];
        this.turn = (this.turn + 1) % this.env.players.length;
      }
      return;
    }
    // A CPU seat cannot use the human-only anyPressed() path: its turn is
    // driven by its own edge input, and it flips the card nearest its thumb.
    const seat = this.turn;
    const cpu = this.env.input.isBot(seat);
    const press = this.env.input.lastPress();
    const action = cpu ? this.env.input.pressed(seat) : this.env.input.anyPressed();
    if (!press && !action) return;
    let idx = -1;
    if (cpu) {
      const pt = this.env.input.tapPoint(seat);
      let best = Infinity;
      this.cards.forEach((c, k) => {
        if (c.matched || c.up) return;
        const d = Math.hypot(c.x + c.w / 2 - pt.x, c.y + c.h / 2 - pt.y);
        if (d < best) {
          best = d;
          idx = k;
        }
      });
    } else if (press) {
      idx = this.cardAt(press.x, press.y);
    }
    if (idx < 0) idx = this.cards.findIndex((c) => !c.matched && !c.up);
    if (idx < 0) return;
    const card = this.cards[idx];
    if (!card || card.up || card.matched) return;
    card.up = true;
    this.flipped.push(idx);
    this.env.audio.click();
    // Small tap ring right on the card so the flip feels physical.
    this.env.fx.ring(card.x + card.w / 2, card.y + card.h / 2, '#fff6c7', 14);
    if (this.flipped.length < 2) return;
    const first = this.cards[this.flipped[0]!];
    const second = this.cards[this.flipped[1]!];
    if (first && second && first.pair === second.pair) {
      first.matched = true;
      second.matched = true;
      first.up = true;
      second.up = true;
      first.popT = 1;
      second.popT = 1;
      this.matched += 2;
      this.scores[this.turn] = (this.scores[this.turn] ?? 0) + 1;
      this.env.audio.point();
      // Two bursts — one per card — so the reward reads at the card level.
      const col = GLYPHS[second.pair % GLYPHS.length] ?? C.gold;
      this.env.fx.burst(first.x + first.w / 2, first.y + first.h / 2, col, 10, 130);
      this.env.fx.burst(second.x + second.w / 2, second.y + second.h / 2, col, 10, 130);
      this.env.fx.ring(second.x + second.w / 2, second.y + second.h / 2, col, 22);
      this.env.fx.punch(0.014);
      this.flipped = [];
      if (this.matched >= this.cards.length) {
        this.finish(rankList(this.scores, true), [...this.scores], 'Board cleared');
      }
    } else {
      this.env.audio.err();
      // Shake the two mismatched cards so the mistake is obvious.
      this.env.fx.shakeDir(1, 0, 2.5);
      this.pending = [...this.flipped];
      this.flipped = [];
      this.lock = 0.85;
    }
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    g.fillStyle = '#26432f';
    g.fillRect(a.x, a.y, a.w, a.h);
    // Slowly drifting dot grid for ambient life.
    const drift = this.env.elapsed * 6;
    g.fillStyle = 'rgba(255,255,255,0.04)';
    for (let x = a.x; x < a.x + a.w; x += 44) g.fillRect(x, a.y, 1, a.h);
    for (let y = a.y; y < a.y + a.h; y += 44) g.fillRect(a.x, y, a.w, 1);
    for (const card of this.cards) {
      const cx = card.x + card.w / 2;
      const cy = card.y + card.h / 2;
      // flipT drives a card-flip illusion: squash horizontally at the midpoint,
      // then draw the front or back face based on which half we're in.
      const ft = card.flipT;
      // scaleX: 0 at midpoint (ft=0.5), 1 at both ends.
      const scaleX = Math.abs(ft * 2 - 1);
      const showFront = ft >= 0.5;
      // pop overshoot on match: scale up slightly then settle.
      const popScale = card.popT > 0 ? 1 + 0.18 * Math.sin(card.popT * Math.PI) : 1;
      g.save();
      g.translate(cx, cy);
      g.scale(scaleX * popScale, popScale);
      g.translate(-cx, -cy);

      if (card.matched) {
        fillRound(g, card.x, card.y, card.w, card.h, 10, 'rgba(255,246,228,0.22)');
        // Glowing rim for matched cards.
        g.strokeStyle = GLYPHS[card.pair % GLYPHS.length] ?? C.gold;
        g.lineWidth = 3;
        g.globalAlpha = 0.6 + 0.4 * Math.sin(this.env.elapsed * 3 + card.pair);
        roundRect(g, card.x + 1, card.y + 1, card.w - 2, card.h - 2, 10);
        g.stroke();
        g.globalAlpha = 1;
        drawGlyph(this.env, g, card.pair % 6, cx, cy, card.w * 0.26, GLYPHS[card.pair % GLYPHS.length] ?? C.gold);
      } else if (showFront) {
        g.fillStyle = 'rgba(24,12,52,0.35)';
        roundRect(g, card.x, card.y + 5, card.w, card.h, 10);
        g.fill();
        fillRound(g, card.x, card.y, card.w, card.h, 10, C.paper);
        g.strokeStyle = C.bgDeep;
        g.lineWidth = 3;
        roundRect(g, card.x + 1.5, card.y + 1.5, card.w - 3, card.h - 3, 10);
        g.stroke();
        this.env.assets.draw(g, 'dice.white', cx, cy, card.w * 0.62, 0);
        drawGlyph(this.env, g, card.pair % 6, cx, cy, card.w * 0.24, GLYPHS[card.pair % GLYPHS.length] ?? C.gold);
      } else {
        g.fillStyle = 'rgba(24,12,52,0.35)';
        roundRect(g, card.x, card.y + 5, card.w, card.h, 10);
        g.fill();
        // Pending (about to flip back) cards get a red tint.
        const isPending = this.pending.includes(this.cards.indexOf(card));
        fillRound(g, card.x, card.y, card.w, card.h, 10, isPending ? '#4a1a1a' : '#3a2a63');
        g.strokeStyle = isPending ? 'rgba(232,76,76,0.7)' : 'rgba(255,246,228,0.5)';
        g.lineWidth = 2;
        roundRect(g, card.x + 6, card.y + 6, card.w - 12, card.h - 12, 7);
        g.stroke();
        // Idle cards breathe slightly, keeping the board alive.
        const breathe = 0.85 + 0.15 * Math.sin(drift + (card.x + card.y) * 0.012);
        g.globalAlpha = breathe;
        star(g, cx, cy, card.w * 0.2, 5, -Math.PI / 2 + this.env.elapsed * 0.3 + card.pair * 0.5);
        g.fillStyle = '#ffd24a';
        g.fill();
        g.globalAlpha = 1;
      }
      g.restore();
    }
    g.restore();
    const p = this.env.players[this.turn];
    if (p) {
      // A slow breath on the turn chip: the board is never a dead screenshot
      // while a seat thinks, and the pulse keeps the active colour readable.
      const breathe = 0.5 + 0.5 * Math.sin(this.env.elapsed * 2.6);
      const chipX = a.x + a.w / 2 - 108;
      const chipY = a.y + a.h - 40;
      fillRound(g, chipX, chipY, 216, 30, 15, `rgba(0,0,0,${(0.34 + breathe * 0.16).toFixed(3)})`);
      g.strokeStyle = p.color;
      g.globalAlpha = 0.25 + breathe * 0.55;
      g.lineWidth = 2;
      roundRect(g, chipX, chipY, 216, 30, 15);
      g.stroke();
      g.globalAlpha = 1;
      text(g, `${p.name.toUpperCase()} TURN`, a.x + a.w / 2, a.y + a.h - 25, 15, p.color);
    }
  }
}

class StopClock extends MiniGame {
  /** The number is hundredths of a second of error, so it is never a score. */
  scoreMeter = true;
  private target = 10;
  private clock = 0;
  private stopped: boolean[] = [];
  private stoppedAt: number[] = [];
  private zoneRects: { x: number; y: number; w: number; h: number }[] = [];

  reset(): void {
    const a = this.env.arena;
    this.target = this.env.rng.range(8, 13);
    this.clock = 0;
    this.stopped = this.env.players.map(() => false);
    this.stoppedAt = this.env.players.map(() => 0);
    this.zoneRects = zones(a, this.env.players.length);
    this.higherIsBetter = false;
    this.env.setHint('Tap to stop your clock as close to the target as possible');
  }

  update(dt: number): void {
    this.clock += dt;
    this.env.players.forEach((_p, i) => {
      if (this.env.input.pressed(i) && !this.stopped[i]) {
        this.stopped[i] = true;
        this.stoppedAt[i] = this.clock;
        this.env.audio.click();
        const at = this.stopped[i] ? (this.stoppedAt[i] ?? this.clock) : this.clock;
        const error = Math.abs(at - this.target);
        const z = this.zoneRects[i];
        const cx = z ? z.x + z.w / 2 : this.env.arena.x + this.env.arena.w / 2;
        const cy = z ? z.y + z.h / 2 : this.env.arena.y + this.env.arena.h / 2;
        const color = error < 0.15 ? '#8be36b' : error < 0.5 ? '#ffd76e' : '#ff8a8a';
        // Stopping the clock: a ring at the hand, a punch, and a callout of the error.
        this.env.fx.ring(cx, cy, color, 22);
        this.env.fx.punch(error < 0.15 ? 0.02 : 0.008);
        this.env.fx.scorePopup(cx, cy - 30, error < 0.15 ? 'PERFECT!' : `OFF BY ${error.toFixed(2)}s`, color, error < 0.15 ? 26 : 22);
      }
      const at = this.stopped[i] ? (this.stoppedAt[i] ?? this.clock) : this.clock;
      this.scores[i] = Math.round(Math.abs(at - this.target) * 100);
    });
    if (this.stopped.every(Boolean)) {
      this.finish(rankList(this.scores, false), [...this.scores], 'Closest to target');
    }
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    g.fillStyle = '#2e2b3e';
    g.fillRect(a.x, a.y, a.w, a.h);
    this.zoneRects.forEach((z, i) => {
      g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.02)';
      g.fillRect(z.x, z.y, z.w, z.h);
      g.strokeStyle = 'rgba(255,255,255,0.14)';
      g.strokeRect(z.x + 8, z.y + 8, z.w - 16, z.h - 16);
      const at = this.stopped[i] ? (this.stoppedAt[i] ?? this.clock) : this.clock;
      const error = Math.abs(at - this.target);
      const color = this.stopped[i] ? (error < 0.15 ? '#8be36b' : error < 0.5 ? '#ffd76e' : '#ff8a8a') : C.ink;
      // A real dial above the digits: the sweep hand shows the clock running.
      const dialR = Math.max(15, Math.min(26, z.h * 0.08));
      drawStopwatch(g, z.x + z.w / 2, z.y + dialR * 1.7 + 6, dialR, at * Math.PI * 2 * 1.1, color);
      text(g, at.toFixed(2), z.x + z.w / 2, z.y + z.h * 0.42, Math.min(72, z.h * 0.22), color);
      text(g, `TARGET ${this.target.toFixed(2)}s`, z.x + z.w / 2, z.y + z.h * 0.56, 16, C.muted);
      if (this.stopped[i]) {
        text(g, error < 0.15 ? 'PERFECT' : `OFF BY ${error.toFixed(2)}s`, z.x + z.w / 2, z.y + z.h * 0.7, 18, color);
      } else {
        text(g, 'READY', z.x + z.w / 2, z.y + z.h * 0.7, 18, this.env.players[i]?.color ?? C.ink);
      }
      const barW = Math.min(280, z.w - 80);
      const bx = z.x + (z.w - barW) / 2;
      const by = z.y + z.h - 34;
      fillRound(g, bx, by, barW, 12, 6, 'rgba(255,255,255,0.12)');
      const t = clamp(at / (this.target * 2), 0, 1);
      fillRound(g, bx, by, barW * t, 12, 6, this.env.players[i]?.color ?? C.gold);
      g.fillStyle = '#8be36b';
      g.fillRect(bx + barW * 0.5 - 2, by - 4, 4, 20);
    });
    g.restore();
  }
}

class ReflexLights extends MiniGame {
  private round = 1;
  private wait = 0;
  private goT = 0;
  private lit = false;
  private reacted: number[] = [];
  private foul: boolean[] = [];
  private zoneRects: { x: number; y: number; w: number; h: number }[] = [];

  reset(): void {
    const a = this.env.arena;
    this.zoneRects = zones(a, this.env.players.length);
    this.round = 1;
    this.wait = this.env.rng.range(1.6, 3.2);
    this.goT = 0;
    this.lit = false;
    this.reacted = [];
    this.foul = this.env.players.map(() => false);
    this.env.setHint('Wait for the light · tap first after it flashes');
  }

  private nextRound(): void {
    this.round++;
    if (this.round > 3) {
      this.finish(rankList(this.scores, true), [...this.scores], 'Three lights');
      return;
    }
    this.wait = this.env.rng.range(1.4, 2.8);
    this.goT = 0;
    this.lit = false;
    this.reacted = [];
    this.foul = this.env.players.map(() => false);
  }

  update(dt: number): void {
    if (!this.lit) {
      this.wait -= dt;
      this.env.players.forEach((_p, i) => {
        if (this.env.input.pressed(i) && !this.foul[i]) {
          this.foul[i] = true;
          this.scores[i] = (this.scores[i] ?? 0) - 1;
          this.env.audio.err();
          this.env.fx.burst(this.zoneRects[i]?.x ? this.zoneRects[i]!.x + this.zoneRects[i]!.w / 2 : 0, this.zoneRects[i]?.y ? this.zoneRects[i]!.y + this.zoneRects[i]!.h / 2 : 0, '#ff7a7a', 10, 120);
        }
      });
      if (this.wait <= 0) {
        this.lit = true;
        this.goT = 0;
        this.env.audio.point();
      }
      return;
    }
    this.goT += dt;
    this.env.players.forEach((_p, i) => {
      if (!this.env.input.pressed(i) || this.foul[i] || this.reacted.includes(i)) return;
      this.reacted.push(i);
      const points = [5, 3, 2, 1][this.reacted.length - 1] ?? 1;
      this.scores[i] = (this.scores[i] ?? 0) + points;
      this.env.audio.point();
      this.env.fx.burst(this.zoneRects[i]?.x ? this.zoneRects[i]!.x + this.zoneRects[i]!.w / 2 : 0, this.zoneRects[i]?.y ? this.zoneRects[i]!.y + this.zoneRects[i]!.h / 2 : 0, this.env.players[i]?.color ?? C.gold, 9, 130);
    });
    const fouls = this.foul.filter(Boolean).length;
    if (this.reacted.length + fouls >= this.env.players.length || this.goT > 2.2) this.nextRound();
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    g.fillStyle = this.lit ? '#40341f' : '#20222f';
    g.fillRect(a.x, a.y, a.w, a.h);
    this.zoneRects.forEach((z, i) => {
      g.fillStyle = 'rgba(255,255,255,0.03)';
      g.fillRect(z.x, z.y, z.w, z.h);
      const cx = z.x + z.w / 2;
      const cy = z.y + z.h / 2;
      const r = Math.min(72, z.h * 0.27);
      if (this.lit) {
        g.fillStyle = 'rgba(255,214,90,0.22)';
        g.beginPath();
        g.arc(cx, cy, r + 28 + Math.sin(this.env.elapsed * 8) * 4, 0, Math.PI * 2);
        g.fill();
      }
      // A real bulb instead of a flat disc: glass dome, filament, screw base.
      if (this.foul[i]) drawBulb(g, cx, cy, r * 0.88, true, '#ff6b6b');
      else drawBulb(g, cx, cy, r * 0.88, this.lit);
      text(g, this.foul[i] ? 'TOO SOON' : this.reacted.includes(i) ? 'GOOD' : this.lit ? 'TAP!' : 'WAIT', cx, cy + r + 28, 17, this.foul[i] ? '#ff8c8c' : C.ink);
      text(g, `${this.scores[i] ?? 0}`, cx, z.y + 26, 18, this.env.players[i]?.color ?? C.gold);
    });
    g.restore();
    text(g, `ROUND ${Math.min(3, this.round)} / 3`, a.x + a.w / 2, a.y + 18, 14, 'rgba(255,255,255,0.45)');
  }
}

interface ShapeState {
  target: number;
  options: number[];
  cool: number;
  flash: number;
  good: boolean;
  /** Per-option pop scale (0..1) — kicks when any option is tapped. */
  optPop: number[];
  /** Correct answer scale pop. */
  correctPop: number;
  /** Shake on wrong answer. */
  shakeT: number;
}

class ShapeMatch extends MiniGame {
  private states: ShapeState[] = [];
  private zoneRects: { x: number; y: number; w: number; h: number }[] = [];

  reset(): void {
    const a = this.env.arena;
    this.zoneRects = zones(a, this.env.players.length);
    this.states = this.env.players.map(() => ({ target: 0, options: [], cool: 0, flash: 0, good: false, optPop: [0, 0, 0, 0], correctPop: 0, shakeT: 0 }));
    this.states.forEach((s) => this.roll(s));
    this.env.setHint('Tap the shape that matches the big prompt');
  }

  private roll(s: ShapeState): void {
    s.target = this.env.rng.int(0, 5);
    const all = [0, 1, 2, 3, 4, 5];
    const opts = this.env.rng.shuffle(all).slice(0, 4);
    if (!opts.includes(s.target)) opts[0] = s.target;
    s.options = this.env.rng.shuffle(opts);
  }

  private optionPoints(z: { x: number; y: number; w: number; h: number }): { x: number; y: number }[] {
    const ox = z.x + z.w / 2;
    const oy = z.y + z.h * 0.68;
    const dx = Math.min(120, z.w * 0.22);
    const dy = Math.min(76, z.h * 0.2);
    return [
      { x: ox - dx, y: oy - dy },
      { x: ox + dx, y: oy - dy },
      { x: ox - dx, y: oy + dy },
      { x: ox + dx, y: oy + dy },
    ];
  }

  update(dt: number): void {
    this.states.forEach((s, i) => {
      s.cool = Math.max(0, s.cool - dt);
      s.flash = Math.max(0, s.flash - dt);
      if (s.shakeT > 0) s.shakeT = Math.max(0, s.shakeT - dt);
      if (s.correctPop > 0) s.correctPop = Math.max(0, s.correctPop - dt * 3.5);
      for (let k = 0; k < 4; k++) s.optPop[k] = Math.max(0, (s.optPop[k] ?? 0) - dt * 5);
      if (!this.env.input.pressed(i) || s.cool > 0) return;
      const z = this.zoneRects[i];
      if (!z) return;
      const pts = this.optionPoints(z);
      const ptr = this.env.input.primary(i);
      let pick = -1;
      if (ptr) pick = nearestIndex(ptr.x, ptr.y, pts, 110);
      else {
        const st = this.env.input.stick(i);
        if (Math.abs(st.x) > 0.2 || Math.abs(st.y) > 0.2) {
          pick = st.y < 0 ? (st.x < 0 ? 0 : 1) : st.x < 0 ? 2 : 3;
        } else pick = 0;
      }
      if (pick < 0) return;
      // Tap pop on the chosen option regardless of correctness.
      s.optPop[pick] = 1;
      const chosen = s.options[pick] ?? -1;
      s.cool = 0.28;
      s.flash = 0.35;
      s.good = chosen === s.target;
      if (s.good) {
        this.scores[i] = (this.scores[i] ?? 0) + 1;
        this.env.audio.point();
        s.correctPop = 1;
        const pt = pts[pick];
        this.env.fx.burst(pt?.x ?? z.x, pt?.y ?? z.y, this.env.players[i]?.color ?? C.gold, 10, 110);
        this.env.fx.ring(pt?.x ?? z.x, pt?.y ?? z.y, this.env.players[i]?.color ?? C.gold, 20);
        this.env.fx.punch(0.012);
      } else {
        this.scores[i] = Math.max(0, (this.scores[i] ?? 0) - 1);
        this.env.audio.err();
        s.shakeT = 0.25;
        this.env.fx.shakeDir(1, 0, 2.2);
      }
      this.roll(s);
    });
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    g.fillStyle = '#e8dfcd';
    g.fillRect(a.x, a.y, a.w, a.h);
    this.states.forEach((s, i) => {
      const z = this.zoneRects[i];
      if (!z) return;
      const shakeDx = s.shakeT > 0 ? Math.sin(s.shakeT * 42) * 8 * (s.shakeT / 0.25) : 0;
      g.save();
      g.translate(shakeDx, 0);
      g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.22)';
      g.fillRect(z.x, z.y, z.w, z.h);
      g.strokeStyle = s.flash > 0 ? (s.good ? '#5cbf67' : '#e84c4c') : 'rgba(100,80,70,0.22)';
      g.lineWidth = 3;
      g.strokeRect(z.x + 8, z.y + 8, z.w - 16, z.h - 16);
      const color = this.env.players[i]?.color ?? P[i] ?? C.gold;
      // Prompt glyph pops up when a new question rolls in.
      const promptScale = 1 + s.correctPop * 0.22 * Math.sin(s.correctPop * Math.PI);
      g.save();
      g.translate(z.x + z.w / 2, z.y + z.h * 0.23);
      g.scale(promptScale, promptScale);
      g.translate(-(z.x + z.w / 2), -(z.y + z.h * 0.23));
      drawGlyph(this.env, g, s.target, z.x + z.w / 2, z.y + z.h * 0.23, Math.min(44, z.h * 0.15), color);
      g.restore();
      const pts = this.optionPoints(z);
      pts.forEach((p, k) => {
        const pop = s.optPop[k] ?? 0;
        const btnScale = 1 + pop * 0.22 * Math.sin(pop * Math.PI);
        const r = Math.min(58, z.h * 0.19);
        g.save();
        g.translate(p.x, p.y);
        g.scale(btnScale, btnScale);
        g.fillStyle = 'rgba(255,255,255,0.55)';
        g.beginPath();
        g.arc(0, 0, r, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = 'rgba(80,60,60,0.16)';
        g.lineWidth = 2;
        g.stroke();
        drawGlyph(this.env, g, s.options[k] ?? 0, 0, 0, Math.min(30, z.h * 0.1), color);
        g.restore();
      });
      text(g, 'MATCH THIS', z.x + z.w / 2, z.y + 18, 12, 'rgba(70,55,50,0.65)');
      text(g, `${this.scores[i] ?? 0}`, z.x + z.w - 20, z.y + 18, 15, color, 'right');
      g.restore();
    });
    g.restore();
  }
}

interface SimonState {
  seq: number[];
  mode: 'show' | 'input';
  showIndex: number;
  t: number;
  inputPos: number;
  flash: number;
  flashPad: number;
  cool: number;
  /** Per-pad bounce scale (0..1), kicks on each show/press beat. */
  padPop: number[];
  /** Shake offset on a wrong answer. */
  shakeT: number;
}

class SimonMemory extends MiniGame {
  private states: SimonState[] = [];
  private zoneRects: { x: number; y: number; w: number; h: number }[] = [];

  reset(): void {
    const a = this.env.arena;
    this.zoneRects = zones(a, this.env.players.length);
    this.states = this.env.players.map(() => ({
      seq: [this.env.rng.int(0, 3), this.env.rng.int(0, 3)],
      mode: 'show',
      showIndex: 0,
      t: 0.7,
      inputPos: 0,
      flash: 0,
      flashPad: -1,
      cool: 0,
      padPop: [0, 0, 0, 0],
      shakeT: 0,
    }));
    this.env.setHint('Watch the pads, then repeat the order');
  }

  private pads(z: { x: number; y: number; w: number; h: number }): { x: number; y: number }[] {
    const ox = z.x + z.w / 2;
    const oy = z.y + z.h * 0.56;
    const dx = Math.min(120, z.w * 0.19);
    const dy = Math.min(64, z.h * 0.18);
    return [
      { x: ox - dx, y: oy - dy },
      { x: ox + dx, y: oy - dy },
      { x: ox - dx, y: oy + dy },
      { x: ox + dx, y: oy + dy },
    ];
  }

  update(dt: number): void {
    this.states.forEach((s, i) => {
      s.flash = Math.max(0, s.flash - dt);
      s.cool = Math.max(0, s.cool - dt);
      if (s.shakeT > 0) s.shakeT = Math.max(0, s.shakeT - dt);
      // Decay all pad pops.
      for (let k = 0; k < 4; k++) s.padPop[k] = Math.max(0, (s.padPop[k] ?? 0) - dt * 3.5);
      const z = this.zoneRects[i];
      if (!z) return;
      if (s.mode === 'show') {
        s.t -= dt;
        if (s.t <= 0) {
          if (s.showIndex < s.seq.length) {
            const pad = s.seq[s.showIndex] ?? 0;
            s.flashPad = pad;
            s.flash = 0.32;
            s.padPop[pad] = 1;
            s.showIndex++;
            s.t = 0.52;
            // Burst at the pad for a visual cue.
            const pts = this.pads(z);
            const p = pts[pad];
            if (p) this.env.fx.ring(p.x, p.y, P[pad] ?? C.gold, 18);
          } else {
            s.mode = 'input';
            s.inputPos = 0;
            s.t = 0;
          }
        }
        return;
      }
      if (!this.env.input.pressed(i) || s.cool > 0) return;
      const pts = this.pads(z);
      const ptr = this.env.input.primary(i);
      let pad = -1;
      if (ptr) pad = nearestIndex(ptr.x, ptr.y, pts, 110);
      else {
        const st = this.env.input.stick(i);
        if (Math.abs(st.x) > 0.2 || Math.abs(st.y) > 0.2) pad = st.y < 0 ? (st.x < 0 ? 0 : 1) : st.x < 0 ? 2 : 3;
        else pad = 0;
      }
      if (pad < 0) return;
      s.cool = 0.16;
      s.flashPad = pad;
      s.flash = 0.22;
      s.padPop[pad] = 1;
      const p = pts[pad];
      if (p) this.env.fx.sparkle(p.x, p.y, P[pad] ?? C.gold, 4, 80);
      if (pad === s.seq[s.inputPos]) {
        this.env.audio.point();
        s.inputPos++;
        if (s.inputPos >= s.seq.length) {
          this.scores[i] = Math.max(this.scores[i] ?? 0, s.seq.length);
          s.seq.push(this.env.rng.int(0, 3));
          s.mode = 'show';
          s.showIndex = 0;
          s.t = 0.85;
          this.env.audio.win();
          // Burst all 4 pads on a sequence complete.
          this.pads(z).forEach((pt, k) => this.env.fx.burst(pt.x, pt.y, P[k] ?? C.gold, 7, 110));
        }
      } else {
        this.env.audio.err();
        s.shakeT = 0.3;
        this.env.fx.shakeDir(1, 0, 2.8);
        s.seq = [this.env.rng.int(0, 3), this.env.rng.int(0, 3)];
        s.mode = 'show';
        s.showIndex = 0;
        s.t = 0.85;
        s.inputPos = 0;
      }
    });
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    g.fillStyle = '#202438';
    g.fillRect(a.x, a.y, a.w, a.h);
    this.states.forEach((s, i) => {
      const z = this.zoneRects[i];
      if (!z) return;
      // Zone shake on wrong answer.
      const shakeDx = s.shakeT > 0 ? Math.sin(s.shakeT * 38) * 7 * (s.shakeT / 0.3) : 0;
      g.save();
      g.translate(shakeDx, 0);
      g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.02)';
      g.fillRect(z.x, z.y, z.w, z.h);
      g.strokeStyle = 'rgba(255,255,255,0.12)';
      g.strokeRect(z.x + 8, z.y + 8, z.w - 16, z.h - 16);
      const pts = this.pads(z);
      pts.forEach((p, k) => {
        const active = s.flash > 0 && s.flashPad === k;
        const pop = (s.padPop[k] ?? 0);
        // Pop scale: overshoot on kick, settle back.
        const padScale = 1 + pop * 0.28 * Math.sin(pop * Math.PI);
        const r = Math.min(47, z.h * 0.15);
        g.save();
        g.translate(p.x, p.y);
        g.scale(padScale, padScale);
        g.fillStyle = active ? '#ffffff' : P[k] ?? C.gold;
        g.globalAlpha = active ? 1 : (s.mode === 'show' ? 0.65 : 0.9);
        g.beginPath();
        g.arc(0, 0, r, 0, Math.PI * 2);
        g.fill();
        g.globalAlpha = 1;
        g.strokeStyle = active ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.3)';
        g.lineWidth = active ? 4 : 3;
        g.stroke();
        // Glow on active pad.
        if (active) {
          g.globalAlpha = 0.35;
          g.fillStyle = P[k] ?? C.gold;
          g.beginPath();
          g.arc(0, 0, r * 1.7, 0, Math.PI * 2);
          g.fill();
          g.globalAlpha = 1;
        }
        g.restore();
      });
      text(g, s.mode === 'show' ? 'WATCH' : 'REPEAT', z.x + z.w / 2, z.y + 20, 14, s.mode === 'show' ? C.muted : this.env.players[i]?.color ?? C.gold);
      text(g, `${this.scores[i] ?? 0}`, z.x + z.w - 20, z.y + 20, 15, C.ink, 'right');
      const dots = Math.min(10, s.seq.length);
      for (let k = 0; k < dots; k++) {
        // Progress dots scale up when they get filled.
        const filled = k < s.inputPos && s.mode === 'input';
        const dotScale = filled ? 1.4 : 1;
        g.save();
        g.translate(z.x + z.w / 2 - (dots - 1) * 7 + k * 14, z.y + z.h - 18);
        g.scale(dotScale, dotScale);
        g.fillStyle = filled ? this.env.players[i]?.color ?? C.gold : 'rgba(255,255,255,0.2)';
        g.beginPath();
        g.arc(0, 0, 4, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
      g.restore();
    });
    g.restore();
  }
}

interface PianoState {
  seq: number[];
  mode: 'show' | 'play';
  showIndex: number;
  t: number;
  inputPos: number;
  flash: number;
  flashKey: number;
  cool: number;
  /** Per-key press-down depth (0..1), kicks on press and decays. */
  keyPop: number[];
  /** Shake on wrong answer. */
  shakeT: number;
}

class PianoMemory extends MiniGame {
  private states: PianoState[] = [];
  private zoneRects: { x: number; y: number; w: number; h: number }[] = [];
  private colors = ['#e84c4c', '#ff9a45', '#ffcc33', '#36c46a', '#3d7dff'];

  reset(): void {
    const a = this.env.arena;
    this.zoneRects = zones(a, this.env.players.length);
    this.states = this.env.players.map(() => ({
      seq: [this.env.rng.int(0, 4), this.env.rng.int(0, 4)],
      mode: 'show',
      showIndex: 0,
      t: 0.7,
      inputPos: 0,
      flash: 0,
      flashKey: -1,
      cool: 0,
      keyPop: [0, 0, 0, 0, 0],
      shakeT: 0,
    }));
    this.env.setHint('Listen to the keys, then play the tune back');
  }

  private keyCenters(z: { x: number; y: number; w: number; h: number }): { x: number; y: number }[] {
    const left = z.x + 22;
    const w = (z.w - 44) / 5;
    return Array.from({ length: 5 }, (_, i) => ({ x: left + w * (i + 0.5), y: z.y + z.h * 0.68 }));
  }

  update(dt: number): void {
    this.states.forEach((s, i) => {
      s.flash = Math.max(0, s.flash - dt);
      s.cool = Math.max(0, s.cool - dt);
      if (s.shakeT > 0) s.shakeT = Math.max(0, s.shakeT - dt);
      for (let k = 0; k < 5; k++) s.keyPop[k] = Math.max(0, (s.keyPop[k] ?? 0) - dt * 4);
      const z = this.zoneRects[i];
      if (!z) return;
      if (s.mode === 'show') {
        s.t -= dt;
        if (s.t <= 0) {
          if (s.showIndex < s.seq.length) {
            const key = s.seq[s.showIndex] ?? 0;
            s.flashKey = key;
            s.flash = 0.3;
            s.keyPop[key] = 1;
            s.showIndex++;
            s.t = 0.55;
            this.env.audio.point();
            // Ring at the key being shown.
            const centers = this.keyCenters(z);
            const kp = centers[key];
            if (kp) this.env.fx.ring(kp.x, kp.y, this.colors[key] ?? C.gold, 14);
          } else {
            s.mode = 'play';
            s.inputPos = 0;
            s.t = 0;
          }
        }
        return;
      }
      if (!this.env.input.pressed(i) || s.cool > 0) return;
      const centers = this.keyCenters(z);
      const ptr = this.env.input.primary(i);
      let key = -1;
      if (ptr) key = nearestIndex(ptr.x, ptr.y, centers, Math.max(40, z.w / 5));
      else {
        const st = this.env.input.stick(i);
        if (Math.abs(st.x) > 0.2) key = clamp(Math.floor(((st.x + 1) / 2) * 5), 0, 4);
        else key = 0;
      }
      if (key < 0) return;
      s.cool = 0.15;
      s.flashKey = key;
      s.flash = 0.22;
      s.keyPop[key] = 1;
      // Tiny sparkle on each key press.
      const kp = centers[key];
      if (kp) this.env.fx.sparkle(kp.x, kp.y, this.colors[key] ?? C.gold, 3, 70);
      if (key === s.seq[s.inputPos]) {
        this.env.audio.click();
        s.inputPos++;
        if (s.inputPos >= s.seq.length) {
          this.scores[i] = Math.max(this.scores[i] ?? 0, s.seq.length);
          s.seq.push(this.env.rng.int(0, 4));
          s.mode = 'show';
          s.showIndex = 0;
          s.t = 0.85;
          this.env.audio.win();
          // Burst all keys on sequence complete.
          centers.forEach((kc, k) => this.env.fx.burst(kc.x, kc.y, this.colors[k] ?? C.gold, 6, 90));
        }
      } else {
        this.env.audio.err();
        s.shakeT = 0.28;
        this.env.fx.shakeDir(1, 0, 2.6);
        s.seq = [this.env.rng.int(0, 4), this.env.rng.int(0, 4)];
        s.mode = 'show';
        s.showIndex = 0;
        s.t = 0.85;
        s.inputPos = 0;
      }
    });
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    g.fillStyle = '#2b2437';
    g.fillRect(a.x, a.y, a.w, a.h);
    this.states.forEach((s, i) => {
      const z = this.zoneRects[i];
      if (!z) return;
      const shakeDx = s.shakeT > 0 ? Math.sin(s.shakeT * 40) * 8 * (s.shakeT / 0.28) : 0;
      g.save();
      g.translate(shakeDx, 0);
      g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.02)';
      g.fillRect(z.x, z.y, z.w, z.h);
      g.strokeStyle = 'rgba(255,255,255,0.12)';
      g.strokeRect(z.x + 8, z.y + 8, z.w - 16, z.h - 16);
      const centers = this.keyCenters(z);
      const kw = (z.w - 44) / 5;
      centers.forEach((p, k) => {
        const active = s.flash > 0 && s.flashKey === k;
        const pop = s.keyPop[k] ?? 0;
        // Press-down: key dips slightly and springs back with overshoot.
        const pressY = pop > 0 ? Math.sin(pop * Math.PI) * z.h * 0.03 : 0;
        const scaleX = 1 - pop * 0.06 * Math.sin(pop * Math.PI);
        const scaleY = 1 + pop * 0.08 * Math.sin(pop * Math.PI);
        const ky = p.y - z.h * 0.17 + pressY;
        const kh = z.h * 0.34;
        g.save();
        g.translate(p.x, ky + kh / 2);
        g.scale(scaleX, scaleY);
        g.translate(-p.x, -(ky + kh / 2));
        const base = this.colors[k] ?? C.gold;
        // Keys keep their colour. An active key gets a white halo, a bright
        // face and a note drifting up; idle keys are slightly dimmed so the lit
        // one is the only thing that moves the eye.
        if (active) {
          g.fillStyle = 'rgba(255,255,255,0.35)';
          roundRect(g, p.x - kw / 2 - 6, ky - 6, kw + 8, kh + 12, 12);
          g.fill();
        }
        g.globalAlpha = active ? 1 : s.flash > 0 ? 0.55 : 0.9;
        fillRound(g, p.x - kw / 2 + 2, ky + 4, kw - 4, kh, 7, '#0c2740');
        fillRound(g, p.x - kw / 2 + 2, ky, kw - 4, kh, 7, active ? '#ffffff' : base);
        if (active) {
          g.fillStyle = base;
          roundRect(g, p.x - kw / 2 + 8, ky + kh * 0.55, kw - 16, kh * 0.38, 5);
          g.fill();
        }
        g.globalAlpha = 1;
        g.strokeStyle = '#0c2740';
        g.lineWidth = 3;
        roundRect(g, p.x - kw / 2 + 2, ky, kw - 4, kh, 7);
        g.stroke();
        text(g, `${k + 1}`, p.x, p.y + z.h * 0.11 + pressY, 14, active ? '#0c2740' : '#ffffff');
        if (active) {
          const rise = (1 - Math.min(1, s.flash / 0.3)) * 26;
          g.fillStyle = base;
          g.strokeStyle = '#0c2740';
          g.lineWidth = 3;
          g.beginPath();
          g.arc(p.x - 4, ky - 14 - rise, 7, 0, Math.PI * 2);
          g.fill();
          g.stroke();
          g.beginPath();
          g.moveTo(p.x + 2, ky - 14 - rise);
          g.lineTo(p.x + 2, ky - 36 - rise);
          g.stroke();
        }
        g.restore();
      });
      text(g, s.mode === 'show' ? 'WATCH' : 'YOUR TURN', z.x + z.w / 2, z.y + 22, 16, s.mode === 'show' ? '#d9d2ee' : '#ffffff');
      // Progress dots: one per note in the pattern, filled as you get them right.
      const n = s.seq.length;
      const dotGap = 18;
      const dx0 = z.x + z.w / 2 - ((n - 1) * dotGap) / 2;
      for (let d = 0; d < n; d++) {
        const done = s.mode === 'play' ? d < s.inputPos : d < s.showIndex;
        g.fillStyle = '#0c2740';
        g.beginPath();
        g.arc(dx0 + d * dotGap, z.y + 44 + 2, 6, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = done ? this.env.players[i]?.color ?? C.gold : '#5b4585';
        g.beginPath();
        g.arc(dx0 + d * dotGap, z.y + 44, 6, 0, Math.PI * 2);
        g.fill();
      }
      text(g, `${this.scores[i] ?? 0}`, z.x + z.w - 20, z.y + 20, 15, C.ink, 'right');
      g.restore();
    });
    g.restore();
  }
}

interface UnicornState {
  pos: number;
  dir: number;
  pause: number;
  flash: number;
  good: boolean;
}

class UnicornTiming extends MiniGame {
  private states: UnicornState[] = [];
  private zoneRects: { x: number; y: number; w: number; h: number }[] = [];

  reset(): void {
    const a = this.env.arena;
    this.zoneRects = zones(a, this.env.players.length);
    this.states = this.env.players.map((_p, i) => ({
      pos: this.env.rng.range(0.1, 0.9),
      dir: i % 2 === 0 ? 1 : -1,
      pause: 0.3,
      flash: 0,
      good: false,
    }));
    this.env.setHint('Stop the spark inside the golden band');
  }

  update(dt: number): void {
    this.states.forEach((s, i) => {
      s.flash = Math.max(0, s.flash - dt);
      if (s.pause > 0) s.pause -= dt;
      else {
        s.pos += s.dir * dt * 0.82;
        if (s.pos > 1) {
          s.pos = 1;
          s.dir = -1;
        }
        if (s.pos < 0) {
          s.pos = 0;
          s.dir = 1;
        }
      }
      if (!this.env.input.pressed(i) || s.pause > 0) return;
      const error = Math.abs(s.pos - 0.5);
      let points = 0;
      if (error < 0.055) points = 3;
      else if (error < 0.12) points = 2;
      else if (error < 0.22) points = 1;
      this.scores[i] = (this.scores[i] ?? 0) + points;
      s.good = points > 0;
      s.flash = 0.4;
      s.pause = 0.65;
      if (points > 0) this.env.audio.point();
      else this.env.audio.err();
      const z = this.zoneRects[i];
      if (!z) return;
      const bx = z.x + 36;
      const bw = z.w - 72;
      const by = z.y + z.h * 0.6;
      const mx = bx + s.pos * bw;
      const color = points > 0 ? '#8be36b' : '#ff8c8c';
      const label = points === 3 ? 'PERFECT' : points === 2 ? 'GREAT' : points === 1 ? 'OK' : 'MISS';
      this.env.fx.burst(mx, by + 12, color, points > 0 ? 10 : 12, points > 0 ? 130 : 150);
      this.env.fx.ring(mx, by + 12, color, points > 0 ? 22 : 26);
      this.env.fx.scorePopup(mx, by - 26, label, color, points > 0 ? 24 : 22);
      this.env.fx.punch(points > 0 ? 0.006 : 0.01);
    });
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    const grad = g.createLinearGradient(0, a.y, 0, a.y + a.h);
    grad.addColorStop(0, '#3b2d55');
    grad.addColorStop(1, '#221d38');
    g.fillStyle = grad;
    g.fillRect(a.x, a.y, a.w, a.h);
    this.zoneRects.forEach((z, i) => {
      g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.02)';
      g.fillRect(z.x, z.y, z.w, z.h);
      g.strokeStyle = 'rgba(255,255,255,0.1)';
      g.strokeRect(z.x + 8, z.y + 8, z.w - 16, z.h - 16);
      const bx = z.x + 36;
      const bw = z.w - 72;
      const by = z.y + z.h * 0.6;
      const bh = 24;
      fillRound(g, bx, by, bw, bh, 12, 'rgba(255,255,255,0.1)');
      g.fillStyle = 'rgba(255,214,90,0.45)';
      g.fillRect(bx + bw * 0.4, by, bw * 0.2, bh);
      g.fillStyle = '#ffe27e';
      g.fillRect(bx + bw * 0.5 - 2, by - 4, 4, bh + 8);
      const s = this.states[i];
      if (!s) return;
      const mx = bx + s.pos * bw;
      g.fillStyle = s.flash > 0 ? (s.good ? '#8be36b' : '#ff8c8c') : (this.env.players[i]?.color ?? C.gold);
      g.beginPath();
      g.arc(mx, by + bh / 2, 14, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#fff';
      g.lineWidth = 2;
      g.stroke();
      star(g, mx, by + bh / 2, 7, 5, 0.45);
      g.fillStyle = '#fff6c8';
      g.fill();
      text(g, 'STOP THE SPARK', z.x + z.w / 2, z.y + z.h * 0.28, 16, C.muted);
      text(g, `${this.scores[i] ?? 0}`, z.x + z.w - 22, z.y + 22, 17, this.env.players[i]?.color ?? C.gold, 'right');
    });
    g.restore();
  }
}

interface KnifeState {
  cool: number;
  flash: number;
  tx: number;
  ty: number;
  vx: number;
  vy: number;
  lastX: number;
  lastY: number;
  anim: number;
}

class KnifeToss extends MiniGame {
  private states: KnifeState[] = [];
  private zoneRects: { x: number; y: number; w: number; h: number }[] = [];
  /** Knives in flight, then the ones left stuck in the target. */
  private flights: { x0: number; y0: number; x1: number; y1: number; t: number }[] = [];

  reset(): void {
    const a = this.env.arena;
    this.flights = [];
    this.zoneRects = zones(a, this.env.players.length);
    this.states = this.zoneRects.map((z, i) => ({
      cool: 0,
      flash: 0,
      tx: z.x + z.w / 2,
      ty: z.y + z.h * 0.42,
      vx: (i % 2 === 0 ? 1 : -1) * 68,
      vy: 46,
      lastX: z.x + z.w / 2,
      lastY: z.y + z.h * 0.42,
      anim: 0,
    }));
    this.env.setHint('Tap the bullseye as it drifts · centre scores three');
  }

  update(dt: number): void {
    this.flights.forEach((f) => (f.t += dt * 4.5));
    this.flights = this.flights.filter((f) => f.t < 1);
    this.states.forEach((s, i) => {
      const z = this.zoneRects[i];
      if (!z) return;
      s.flash = Math.max(0, s.flash - dt);
      s.anim = Math.max(0, s.anim - dt);
      s.cool = Math.max(0, s.cool - dt);
      s.tx += s.vx * dt;
      s.ty += s.vy * dt;
      const m = 62;
      if (s.tx < z.x + m || s.tx > z.x + z.w - m) {
        s.vx *= -1;
        s.tx = clamp(s.tx, z.x + m, z.x + z.w - m);
      }
      if (s.ty < z.y + m || s.ty > z.y + z.h - m) {
        s.vy *= -1;
        s.ty = clamp(s.ty, z.y + m, z.y + z.h - m);
      }
      if (!this.env.input.pressed(i) || s.cool > 0) return;
      const ptr = this.env.input.primary(i);
      const pt = ptr ? this.env.input.tapPoint(i) : { x: z.x + z.w / 2, y: z.y + z.h * 0.42 };
      // Input is the throw gesture: knives travel from the player's grip to
      // the tap position, and only the moving target determines hit quality.
      const d = Math.hypot(pt.x - s.tx, pt.y - s.ty);
      let points = 0;
      if (d < 25) points = 3;
      else if (d < 54) points = 2;
      else if (d < 86) points = 1;
      this.scores[i] = (this.scores[i] ?? 0) + points;
      s.lastX = pt.x;
      s.lastY = pt.y;
      // A real knife leaves the hand at the bottom of the zone and sticks where
      // it landed; older knives fade so the board never turns to clutter.
      this.flights.push({ x0: z.x + z.w / 2, y0: z.y + z.h - 34, x1: pt.x, y1: pt.y, t: 0 });
      s.anim = 0.32;
      s.cool = 0.45;
      s.flash = 0.35;
      if (points > 0) this.env.audio.point();
      else this.env.audio.err();
      const color = points === 3 ? '#ffd24a' : points === 2 ? '#ffe37a' : points === 1 ? '#c6ff9a' : '#ff8a6a';
      const label = points === 3 ? 'BULLSEYE' : points === 2 ? 'NEAR' : points === 1 ? 'OK' : 'MISS';
      this.env.fx.burst(s.tx, s.ty, color, points > 0 ? 12 : 14, points > 0 ? 140 : 160);
      this.env.fx.ring(s.tx, s.ty, color, points > 0 ? 24 : 28);
      this.env.fx.scorePopup(s.tx, s.ty - 28, label, color, points > 0 ? 24 : 22);
      this.env.fx.punch(points > 0 ? 0.006 : 0.01);
    });
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    const bg = g.createLinearGradient(a.x, a.y, a.x, a.y + a.h);
    bg.addColorStop(0, '#d7aa70');
    bg.addColorStop(0.48, '#b77b49');
    bg.addColorStop(1, '#754a35');
    g.fillStyle = bg;
    g.fillRect(a.x, a.y, a.w, a.h);
    g.fillStyle = 'rgba(255, 232, 183, 0.12)';
    for (let y = a.y + 12; y < a.y + a.h; y += 28) {
      g.fillRect(a.x, y, a.w, 2);
      for (let x = a.x + ((Math.floor(y / 28) % 2) * 14); x < a.x + a.w; x += 28) {
        g.fillRect(x, y - 14, 2, 28);
      }
    }
    this.states.forEach((s, i) => {
      const z = this.zoneRects[i];
      if (!z) return;
      g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.015)';
      g.fillRect(z.x, z.y, z.w, z.h);
      // Straw tick marks around the outer ring: reads as a real board.
      g.strokeStyle = 'rgba(30,20,16,0.35)';
      g.lineWidth = 3;
      for (let t = 0; t < 24; t++) {
        const ang = (t / 24) * Math.PI * 2;
        g.beginPath();
        g.moveTo(s.tx + Math.cos(ang) * 78, s.ty + Math.sin(ang) * 78);
        g.lineTo(s.tx + Math.cos(ang) * 88, s.ty + Math.sin(ang) * 88);
        g.stroke();
      }
      g.save();
      g.shadowColor = 'rgba(47, 27, 18, 0.55)';
      g.shadowBlur = 14;
      g.shadowOffsetY = 7;
      g.fillStyle = '#f4e7c8';
      g.beginPath();
      g.arc(s.tx, s.ty, 92, 0, Math.PI * 2);
      g.fill();
      g.shadowColor = 'transparent';
      g.shadowBlur = 0;
      g.shadowOffsetY = 0;
      const rings = [82, 58, 34, 16];
      rings.forEach((r, k) => {
        g.fillStyle = k % 2 === 0 ? '#bd443c' : '#f7ead0';
        g.beginPath();
        g.arc(s.tx, s.ty, r, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = 'rgba(71, 39, 24, 0.38)';
        g.lineWidth = 2;
        g.stroke();
      });
      g.fillStyle = '#f4c84b';
      g.beginPath();
      g.arc(s.tx, s.ty, 6, 0, Math.PI * 2);
      g.fill();
      g.restore();
      text(g, `${this.scores[i] ?? 0}`, z.x + z.w - 22, z.y + 22, 17, this.env.players[i]?.color ?? C.gold, 'right');
      if (s.flash > 0) text(g, 'THROW!', z.x + z.w / 2, z.y + z.h - 20, 14, '#ffe3a8');
    });
    g.globalAlpha = 1;
    // Knives fly from the player's hand to the exact tap point. On impact they
    // stick only when the tap was close enough to the target; misses remain
    // visible at their actual landing point so the scoring feels fair.
    this.flights.forEach((f) => {
      const k = Math.min(1, f.t);
      const ease = 1 - Math.pow(1 - k, 3);
      const x = f.x0 + (f.x1 - f.x0) * ease;
      const y = f.y0 + (f.y1 - f.y0) * ease - Math.sin(k * Math.PI) * 34;
      const aim = Math.atan2(f.y1 - f.y0, f.x1 - f.x0) + Math.PI / 2;
      drawKnife(g, x, y, 42, aim + (1 - ease) * 2.6);
    });
    g.restore();
  }
}

interface PinballState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  flip: number;
  flash: number;
}

class MiniPinball extends MiniGame {
  private balls: PinballState[] = [];
  private zoneRects: { x: number; y: number; w: number; h: number }[] = [];

  reset(): void {
    const a = this.env.arena;
    this.zoneRects = zones(a, this.env.players.length);
    this.balls = this.zoneRects.map((z) => ({
      x: z.x + z.w / 2,
      y: z.y + z.h * 0.35,
      vx: this.env.rng.range(-150, 150),
      vy: 40,
      flip: 0,
      flash: 0,
    }));
    this.env.setHint('Tap to kick the flippers · bumpers score points');
  }

  update(dt: number): void {
    this.balls.forEach((ball, i) => {
      const z = this.zoneRects[i];
      if (!z) return;
      ball.flip = Math.max(0, ball.flip - dt);
      ball.flash = Math.max(0, ball.flash - dt);
      if (this.env.input.pressed(i)) ball.flip = 0.24;
      ball.vy += 235 * dt;
      ball.vx *= Math.max(0, 1 - 0.18 * dt);
      ball.vy *= Math.max(0, 1 - 0.08 * dt);
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      if (ball.x < z.x + 16) {
        ball.x = z.x + 16;
        ball.vx = Math.abs(ball.vx) * 0.85;
        this.env.audio.bounce();
      }
      if (ball.x > z.x + z.w - 16) {
        ball.x = z.x + z.w - 16;
        ball.vx = -Math.abs(ball.vx) * 0.85;
        this.env.audio.bounce();
      }
      if (ball.y < z.y + 16) {
        ball.y = z.y + 16;
        ball.vy = Math.abs(ball.vy) * 0.85;
      }
      const bumpers = [
        { x: z.x + z.w * 0.3, y: z.y + z.h * 0.36, r: 22 },
        { x: z.x + z.w * 0.7, y: z.y + z.h * 0.36, r: 22 },
        { x: z.x + z.w * 0.5, y: z.y + z.h * 0.58, r: 26 },
      ];
      for (let ki = 0; ki < bumpers.length; ki++) {
        const b = bumpers[ki]!;
        const d = Math.hypot(ball.x - b.x, ball.y - b.y);
        if (d < b.r + 8) {
          const nx = (ball.x - b.x) / Math.max(1, d);
          const ny = (ball.y - b.y) / Math.max(1, d);
          ball.x = b.x + nx * (b.r + 9);
          ball.y = b.y + ny * (b.r + 9);
          const dot = ball.vx * nx + ball.vy * ny;
          ball.vx -= 2 * dot * nx;
          ball.vy -= 2 * dot * ny;
          ball.vx *= 1.08;
          ball.vy *= 1.08;
          ball.flash = 0.18;
          this.scores[i] = (this.scores[i] ?? 0) + 1;
          this.env.audio.point();
          this.env.fx.burst(b.x, b.y, ki === 2 ? '#f7b64b' : '#56c8d6', 10, 130);
          this.env.fx.ring(b.x, b.y, ki === 2 ? '#f7b64b' : '#56c8d6', 20);
          this.env.fx.scorePopup(b.x, b.y - 24, '+1', '#ffd24a', 20);
          this.env.fx.punch(0.005);
        }
      }
      const flipY = z.y + z.h - 30;
      const flippers = [
        { x: z.x + z.w * 0.3, y: flipY },
        { x: z.x + z.w * 0.7, y: flipY },
      ];
      if (ball.flip > 0) {
        for (const f of flippers) {
          const d = Math.hypot(ball.x - f.x, ball.y - f.y);
          if (d < 44 && ball.vy > -80) {
            const side = Math.sign(ball.x - f.x) || 1;
            ball.vy = -320 - this.env.rng.range(0, 90);
            ball.vx += side * 130;
            this.env.audio.bounce();
            // A flip kick: sparks off the flipper and a small punch.
            this.env.fx.sparks(f.x, f.y, side > 0 ? 0 : Math.PI, 0.8, '#fff3c4', 5, 150);
            this.env.fx.ring(f.x, f.y, this.env.players[i]?.color ?? C.gold, 16);
            this.env.fx.punch(0.005);
          }
        }
      }
      if (ball.y > z.y + z.h + 10) {
        ball.x = z.x + z.w / 2;
        ball.y = z.y + z.h * 0.35;
        ball.vx = this.env.rng.range(-160, 160);
        ball.vy = 30;
        // A drained ball relaunches from the top with a ring so the restart reads.
        this.env.fx.ring(z.x + z.w / 2, z.y + z.h * 0.35, '#cfe8ff', 18);
      }
    });
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    g.fillStyle = '#202b39';
    g.fillRect(a.x, a.y, a.w, a.h);
    this.balls.forEach((ball, i) => {
      const z = this.zoneRects[i];
      if (!z) return;
      fillRound(g, z.x + 6, z.y + 6, z.w - 12, z.h - 12, 14, i % 2 === 0 ? '#27394a' : '#253442');
      g.strokeStyle = 'rgba(140,220,255,0.18)';
      g.lineWidth = 2;
      g.strokeRect(z.x + 6, z.y + 6, z.w - 12, z.h - 12);
      const bumpers = [
        { x: z.x + z.w * 0.3, y: z.y + z.h * 0.36, r: 22 },
        { x: z.x + z.w * 0.7, y: z.y + z.h * 0.36, r: 22 },
        { x: z.x + z.w * 0.5, y: z.y + z.h * 0.58, r: 26 },
      ];
      bumpers.forEach((b, k) => {
        const breathe = 1 + Math.sin(this.env.elapsed * 3.2 + k * 1.4) * 0.055;
        spr(this.env, g, b.x, b.y, b.r * 2.3 * breathe, 'prop.star', this.env.elapsed * 0.18 + k * 0.24, i);
      });
      const flipY = z.y + z.h - 30;
      const angle = ball.flip > 0 ? -0.62 + ball.flip * 0.2 : 0.12 + Math.sin(this.env.elapsed * 3 + i) * 0.025;
      g.save();
      g.translate(z.x + z.w * 0.3, flipY);
      g.rotate(angle);
      g.fillStyle = this.env.players[i]?.color ?? C.gold;
      fillRound(g, -25, -5, 50, 10, 5, this.env.players[i]?.color ?? C.gold);
      g.restore();
      g.save();
      g.translate(z.x + z.w * 0.7, flipY);
      g.rotate(-angle);
      g.fillStyle = this.env.players[i]?.color ?? C.gold;
      fillRound(g, -25, -5, 50, 10, 5, this.env.players[i]?.color ?? C.gold);
      g.restore();
      drawRollingBall(this.env, g, ball, 28, i);
      if (ball.flash > 0) {
        g.strokeStyle = '#fff';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(ball.x, ball.y, 13, 0, Math.PI * 2);
        g.stroke();
      }
      text(g, `${this.scores[i] ?? 0}`, z.x + z.w - 20, z.y + 22, 16, this.env.players[i]?.color ?? C.gold, 'right');
    });
    g.restore();
  }
}

interface GolfBall {
  x: number;
  y: number;
  vx: number;
  vy: number;
  strokes: number;
  holed: boolean;
}

interface Obstacle {
  x: number;
  y: number;
  w: number;
  h: number;
}

class MiniGolf extends MiniGame {
  private balls: GolfBall[] = [];
  private hole = { x: 0, y: 0, r: 23 };
  private obstacles: Obstacle[] = [];
  private aim: { x: number; y: number }[] = [];

  reset(): void {
    const a = this.env.arena;
    this.hole = { x: a.x + a.w * 0.72, y: a.y + a.h * 0.23, r: 23 };
    this.obstacles = [
      { x: a.x + a.w * 0.16, y: a.y + a.h * 0.38, w: a.w * 0.22, h: 18 },
      { x: a.x + a.w * 0.54, y: a.y + a.h * 0.52, w: a.w * 0.24, h: 18 },
      { x: a.x + a.w * 0.36, y: a.y + a.h * 0.7, w: 18, h: a.h * 0.18 },
    ];
    this.balls = this.env.players.map((_p, i) => ({
      x: a.x + a.w * (0.35 + i * 0.1),
      y: a.y + a.h - 72,
      vx: 0,
      vy: 0,
      strokes: 0,
      holed: false,
    }));
    this.aim = this.env.players.map(() => ({ x: 0, y: 0 }));
    this.higherIsBetter = false;
    this.env.setHint('Drag toward the hole · release to putt — or just tap');
  }

  override onTimeUp(): void {
    const a = this.env.arena;
    this.balls.forEach((b, i) => {
      const dist = Math.hypot(b.x - this.hole.x, b.y - this.hole.y);
      this.scores[i] = Math.round(b.strokes + (b.holed ? 0 : 6 + dist / 90));
    });
    this.finish(rankList(this.scores, false), [...this.scores], 'Strokes');
    void a;
  }

  update(dt: number): void {
    const a = this.env.arena;
    this.balls.forEach((b, i) => {
      if (b.holed) return;
      // Raw finger displacement only — no pad-centre fallback, so a stray
      // tap can never fire the ball at a random wall.
      const p = this.env.input.pointerAt(i);
      const drag = p ? { x: p.x - p.sx, y: p.y - p.sy } : { x: 0, y: 0 };
      if (this.env.input.down(i)) this.aim[i] = { ...drag };
      if (this.env.input.released(i) && Math.hypot(b.vx, b.vy) < 40) {
        const held = this.aim[i] ?? { x: 0, y: 0 };
        const len = Math.hypot(held.x, held.y);
        if (len > 12) {
          // Direct aim: the ball rolls the way the finger dragged, power
          // clamped so a long flick cannot rocket into the far wall.
          const k = (Math.min(len, 190) / len) * 7.5;
          b.vx = held.x * k;
          b.vy = held.y * k;
          b.strokes++;
          this.env.audio.click();
          // A stroke lands: a ring at the ball and a small punch.
          this.env.fx.ring(b.x, b.y, this.env.players[i]?.color ?? P[i] ?? C.gold, 16);
          this.env.fx.punch(0.004);
        } else if (!this.env.input.primary(i)) {
          // A plain tap putts straight at the hole — never a dead input.
          const dx = this.hole.x - b.x;
          const dy = this.hole.y - b.y;
          const d = Math.max(1, Math.hypot(dx, dy));
          // Speed to cover the distance under grass friction (v loses 2.2 per
          // px) and still arrive under the hole's capture speed of 340.
          const power = d * 2.2 + 200;
          b.vx = (dx / d) * power;
          b.vy = (dy / d) * power;
          b.strokes++;
          this.env.audio.click();
          this.env.fx.ring(b.x, b.y, this.env.players[i]?.color ?? P[i] ?? C.gold, 16);
          this.env.fx.punch(0.004);
        }
        this.aim[i] = { x: 0, y: 0 };
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      // Grass friction that actually stops the ball, and dead bounces: a putt
      // should settle near where it lands, not ping-pong off every wall.
      b.vx *= Math.max(0, 1 - 2.2 * dt);
      b.vy *= Math.max(0, 1 - 2.2 * dt);
      if (b.x < a.x + 12) {
        b.x = a.x + 12;
        b.vx = Math.abs(b.vx) * 0.45;
      }
      if (b.x > a.x + a.w - 12) {
        b.x = a.x + a.w - 12;
        b.vx = -Math.abs(b.vx) * 0.45;
      }
      if (b.y < a.y + 12) {
        b.y = a.y + 12;
        b.vy = Math.abs(b.vy) * 0.45;
      }
      if (b.y > a.y + a.h - 12) {
        b.y = a.y + a.h - 12;
        b.vy = -Math.abs(b.vy) * 0.45;
      }
      for (const o of this.obstacles) {
        const cx = clamp(b.x, o.x, o.x + o.w);
        const cy = clamp(b.y, o.y, o.y + o.h);
        const dx = b.x - cx;
        const dy = b.y - cy;
        const d = Math.hypot(dx, dy);
        if (d >= 11) continue;
        const nx = d > 0.001 ? dx / d : 0;
        const ny = d > 0.001 ? dy / d : -1;
        b.x = cx + nx * 12;
        b.y = cy + ny * 12;
        const dot = b.vx * nx + b.vy * ny;
        b.vx -= 2 * dot * nx;
        b.vy -= 2 * dot * ny;
        b.vx *= 0.72;
        b.vy *= 0.72;
      }
      if (Math.hypot(b.x - this.hole.x, b.y - this.hole.y) < this.hole.r && Math.hypot(b.vx, b.vy) < 340) {
        b.holed = true;
        this.scores[i] = b.strokes;
        this.env.audio.win();
        this.env.fx.burst(this.hole.x, this.hole.y, '#ffe27e', 16, 150);
        if (this.balls.every((x) => x.holed)) {
          this.finish(rankList(this.scores, false), [...this.scores], 'Hole in');
        }
      }
      this.scores[i] = b.strokes;
      // A moving ball leaves a coloured ribbon so you can read where it flew.
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > 70) this.env.fx.trail(b.x, b.y, this.env.players[i]?.color ?? C.gold, 5, 0.24);
    });
    const speed = this.balls.map((b) => Math.hypot(b.vx, b.vy));
    const moving = speed.some((s) => s > 4);
    if (!moving && this.balls.every((b) => b.holed)) {
      this.finish(rankList(this.scores, false), [...this.scores], 'Hole in');
    }
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    drawArena(g, this.env, 'ground.grass_mown', 'rgba(255,255,255,0.035)');
    g.save();
    g.strokeStyle = 'rgba(255,255,255,0.18)';
    g.lineWidth = 2;
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.arc(a.x + 130 + i * 220, a.y + 100 + (i % 2) * 300, 50, 0, Math.PI * 2);
      g.stroke();
    }
    for (const o of this.obstacles) {
      fillRound(g, o.x, o.y, o.w, o.h, 9, '#7b5a3b');
      g.strokeStyle = '#5b3e28';
      g.lineWidth = 2;
      g.strokeRect(o.x, o.y, o.w, o.h);
    }
    g.fillStyle = '#0d2a18';
    g.beginPath();
    g.arc(this.hole.x, this.hole.y, this.hole.r, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#f4f1e8';
    g.lineWidth = 3;
    g.stroke();
    g.strokeStyle = '#f4f1e8';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(this.hole.x + 14, this.hole.y - 6);
    g.lineTo(this.hole.x + 14, this.hole.y - 56);
    g.stroke();
    g.fillStyle = '#e84c4c';
    g.beginPath();
    g.moveTo(this.hole.x + 15, this.hole.y - 56);
    g.lineTo(this.hole.x + 50, this.hole.y - 45);
    g.lineTo(this.hole.x + 15, this.hole.y - 34);
    g.closePath();
    g.fill();
    this.balls.forEach((b, i) => {
      if (b.holed) return;
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.beginPath();
      g.ellipse(b.x + 3, b.y + 4, 13, 8, 0, 0, Math.PI * 2);
      g.fill();
      drawRollingBall(this.env, g, b, 26, i);
      text(g, `${b.strokes}`, b.x, b.y - 24, 12, '#eaf6dd');
      const col = this.env.players[i]?.color ?? C.gold;
      // Owner halo: a soft coloured ring so "this is the ball you hit" is clear.
      g.globalAlpha = 0.5;
      g.strokeStyle = col;
      g.lineWidth = 3;
      g.beginPath();
      g.arc(b.x, b.y, 19, 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = 1;
      const held = this.aim[i];
      if (held && Math.hypot(held.x, held.y) > 10) {
        const pull = Math.hypot(held.x, held.y);
        const len = Math.min(pull, 190);
        // The ball rolls along the drag, so the preview points the same way.
        const inv = 1 / (pull || 1);
        const dx = held.x * inv;
        const dy = held.y * inv;
        const reach = 46 + len * 1.7;
        // Guide line from ball along the heading.
        g.strokeStyle = 'rgba(255,255,255,0.4)';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(b.x, b.y);
        g.lineTo(b.x + dx * 26, b.y + dy * 26);
        g.stroke();
        // Projected path: fading dots that grow into the shot direction.
        for (let k = 1; k <= 6; k++) {
          const t = k / 6;
          g.globalAlpha = 1 - t * 0.65;
          g.fillStyle = col;
          g.beginPath();
          g.arc(b.x + dx * reach * t, b.y + dy * reach * t, 5 - t * 2.4, 0, Math.PI * 2);
          g.fill();
        }
        g.globalAlpha = 1;
        // Arrowhead at the tip so the destination is unambiguous.
        const tx = b.x + dx * reach;
        const ty = b.y + dy * reach;
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(tx + dx * 14, ty + dy * 14);
        g.lineTo(tx - dy * 8, ty + dx * 8);
        g.lineTo(tx + dy * 8, ty - dx * 8);
        g.closePath();
        g.fill();
      }
    });
    g.restore();
    text(g, 'MINI GOLF · ONE HOLE', a.x + a.w / 2, a.y + 16, 13, 'rgba(255,255,255,0.55)');
  }
}

interface OrbitItem {
  ang: number;
  lane: number;
  kind: 'orb' | 'block';
}

interface OrbitState {
  lane: number;
  items: OrbitItem[];
  spawnT: number;
  stun: number;
  flash: number;
}

class OrbitRun extends MiniGame {
  private states: OrbitState[] = [];
  private zoneRects: { x: number; y: number; w: number; h: number }[] = [];

  reset(): void {
    const a = this.env.arena;
    this.zoneRects = zones(a, this.env.players.length);
    this.states = this.zoneRects.map(() => ({ lane: 0, items: [], spawnT: 0.2, stun: 0, flash: 0 }));
    this.env.setHint('Tap to swap orbit · collect stars, dodge red blocks');
  }

  update(dt: number): void {
    const base = -Math.PI / 2;
    this.states.forEach((s, i) => {
      const z = this.zoneRects[i];
      if (!z) return;
      s.stun = Math.max(0, s.stun - dt);
      s.flash = Math.max(0, s.flash - dt);
      if (this.env.input.pressed(i) && s.stun <= 0) {
        s.lane = s.lane === 0 ? 1 : 0;
        this.env.audio.click();
      }
      s.spawnT -= dt;
      if (s.spawnT <= 0) {
        s.spawnT = 0.42;
        s.items.push({
          ang: this.env.rng.range(1.6, 4.7),
          lane: this.env.rng.int(0, 1),
          kind: this.env.rng.chance(0.26) ? 'block' : 'orb',
        });
      }
      for (const item of s.items) {
        item.ang -= dt * (s.stun > 0 ? 0.7 : 1.65);
        if (item.ang <= 0.16) {
          if (item.lane === s.lane) {
            if (item.kind === 'orb') {
              this.scores[i] = (this.scores[i] ?? 0) + 1;
              this.env.audio.point();
              const cx = z.x + z.w / 2;
              const cy = z.y + z.h / 2;
              const r = item.lane === 0 ? Math.min(z.w, z.h) * 0.22 : Math.min(z.w, z.h) * 0.34;
              const ox = cx + Math.cos(base) * r;
              const oy = cy + Math.sin(base) * r;
              this.env.fx.burst(ox, oy, '#ffe27e', 10, 130);
              this.env.fx.ring(ox, oy, '#ffe27e', 20);
              this.env.fx.sparkle(ox, oy - 8, '#fff2b0', 4, 100);
              this.env.fx.scorePopup(ox, oy - 24, '+1', '#ffd24a', 20);
              this.env.fx.punch(0.005);
            } else {
              s.stun = 0.75;
              s.flash = 0.75;
              this.scores[i] = Math.max(0, (this.scores[i] ?? 0) - 1);
              this.env.audio.err();
              const cx = z.x + z.w / 2;
              const cy = z.y + z.h / 2;
              const r = item.lane === 0 ? Math.min(z.w, z.h) * 0.22 : Math.min(z.w, z.h) * 0.34;
              const ox = cx + Math.cos(base) * r;
              const oy = cy + Math.sin(base) * r;
              this.env.fx.impact(ox, oy, { strength: 1.4, color: '#ff6a5a' });
              this.env.fx.flash('#ff2a1a', 0.22);
              this.env.fx.scorePopup(ox, oy - 24, '-1', '#ff8a6a', 22);
              this.env.fx.shake(5);
            }
          }
          item.ang = -99;
        }
      }
      s.items = s.items.filter((item) => item.ang > -10);
    });
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    g.fillStyle = '#211f3e';
    g.fillRect(a.x, a.y, a.w, a.h);
    this.states.forEach((s, i) => {
      const z = this.zoneRects[i];
      if (!z) return;
      g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.015)';
      g.fillRect(z.x, z.y, z.w, z.h);
      const cx = z.x + z.w / 2;
      const cy = z.y + z.h / 2;
      const r1 = Math.min(z.w, z.h) * 0.22;
      const r2 = Math.min(z.w, z.h) * 0.34;
      for (const r of [r1, r2]) {
        g.strokeStyle = 'rgba(255,255,255,0.14)';
        g.lineWidth = 3;
        g.beginPath();
        g.arc(cx, cy, r, 0, Math.PI * 2);
        g.stroke();
      }
      const base = -Math.PI / 2;
      for (const item of s.items) {
        const r = item.lane === 0 ? r1 : r2;
        const x = cx + Math.cos(base + item.ang) * r;
        const y = cy + Math.sin(base + item.ang) * r;
        if (item.kind === 'orb') {
          g.fillStyle = '#ffe27e';
          star(g, x, y, 9, 5, 0.45);
          g.fill();
        } else {
          g.fillStyle = '#f06a58';
          g.save();
          g.translate(x, y);
          g.rotate(item.ang);
          g.fillRect(-10, -10, 20, 20);
          g.restore();
        }
      }
      const laneR = s.lane === 0 ? r1 : r2;
      const px = cx + Math.cos(base) * laneR;
      const py = cy + Math.sin(base) * laneR;
      g.strokeStyle = this.env.players[i]?.color ?? P[i] ?? C.gold;
      g.lineWidth = 4;
      g.beginPath();
      g.arc(cx, cy, laneR, 0, Math.PI * 2);
      g.globalAlpha = 0.22;
      g.stroke();
      g.globalAlpha = 1;
      token(this.env, g, i, px, py, 14, Math.PI / 2);
      if (s.flash > 0) {
        g.strokeStyle = '#ff8d8d';
        g.lineWidth = 3;
        g.beginPath();
        g.arc(px, py, 22, 0, Math.PI * 2);
        g.stroke();
      }
      text(g, `${this.scores[i] ?? 0}`, z.x + z.w - 20, z.y + 20, 16, this.env.players[i]?.color ?? C.gold, 'right');
    });
    g.restore();
  }
}

interface CircuitState {
  pos: number;
  dir: number;
  flash: number;
  good: boolean;
  cool: number;
}

/** Belajar "listrik dan rangkaian": time the spark to close the switch. */
class CircuitFlow extends MiniGame {
  private states: CircuitState[] = [];
  private zoneRects: { x: number; y: number; w: number; h: number }[] = [];

  reset(): void {
    const a = this.env.arena;
    this.zoneRects = zones(a, this.env.players.length);
    this.states = this.env.players.map((_p, i) => ({
      pos: i % 2 === 0 ? 0.06 : 0.94,
      dir: i % 2 === 0 ? 1 : -1,
      flash: 0,
      good: false,
      cool: 0,
    }));
    this.env.setHint('Tap when the spark reaches the switch');
  }

  update(dt: number): void {
    this.states.forEach((s, i) => {
      s.flash = Math.max(0, s.flash - dt);
      if (s.cool > 0) s.cool -= dt;
      s.pos += s.dir * dt * 0.95;
      if (s.pos >= 1) { s.pos = 1; s.dir = -1; }
      if (s.pos <= 0) { s.pos = 0; s.dir = 1; }
      if (!this.env.input.pressed(i) || s.cool > 0) return;
      const err = Math.abs(s.pos - 0.5);
      const pts = err < 0.07 ? 3 : err < 0.14 ? 2 : err < 0.24 ? 1 : -1;
      this.scores[i] = (this.scores[i] ?? 0) + pts;
      s.good = pts > 0;
      s.flash = 0.45;
      s.cool = 0.5;
      if (pts > 0) this.env.audio.point();
      else this.env.audio.err();
      const z = this.zoneRects[i];
      if (!z) return;
      const mx = z.x + 48 + s.pos * (z.w - 120);
      const my = z.y + z.h * 0.56;
      const color = pts > 0 ? '#8be36b' : '#ff8c8c';
      this.env.fx.burst(mx, my, color, 10, 130);
      this.env.fx.scorePopup(mx, my - 30, pts > 0 ? `+${pts}` : 'SHORT', color, 22);
    });
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    const grad = g.createLinearGradient(0, a.y, 0, a.y + a.h);
    grad.addColorStop(0, '#122a42');
    grad.addColorStop(1, '#0a1826');
    g.fillStyle = grad;
    g.fillRect(a.x, a.y, a.w, a.h);
    this.zoneRects.forEach((z, i) => {
      const s = this.states[i];
      if (!s) return;
      g.strokeStyle = 'rgba(255,255,255,0.1)';
      g.lineWidth = 1;
      g.strokeRect(z.x + 10, z.y + 10, z.w - 20, z.h - 20);
      const x0 = z.x + 48;
      const x1 = z.x + z.w - 72;
      const y = z.y + z.h * 0.56;
      const bw = x1 - x0;
      g.strokeStyle = 'rgba(120,200,255,0.3)';
      g.lineWidth = 10;
      g.beginPath();
      g.moveTo(x0, y);
      g.lineTo(x1, y);
      g.stroke();
      const bandW = Math.max(20, bw * 0.16);
      g.fillStyle = 'rgba(255,214,90,0.25)';
      g.fillRect(x0 + bw * 0.5 - bandW / 2, y - 24, bandW, 48);
      g.strokeStyle = '#ffd65a';
      g.lineWidth = 3;
      g.strokeRect(x0 + bw * 0.5 - bandW / 2, y - 24, bandW, 48);
      g.fillStyle = '#cfe0a6';
      g.fillRect(x0 - 30, y - 18, 18, 36);
      g.fillStyle = '#8a9a6a';
      g.fillRect(x0 - 30, y - 6, 18, 6);
      drawBulb(g, x1 + 34, y, 20, s.flash > 0 && s.good);
      const mx = x0 + s.pos * bw;
      g.fillStyle = s.flash > 0 ? (s.good ? '#8be36b' : '#ff8c8c') : '#7fd4ff';
      g.beginPath();
      g.arc(mx, y, 12, 0, Math.PI * 2);
      g.fill();
      text(g, 'ALIRAN LISTRIK', z.x + z.w / 2, z.y + z.h * 0.24, 15, C.muted);
      text(g, `${this.scores[i] ?? 0}`, z.x + z.w - 20, z.y + 22, 16, this.env.players[i]?.color ?? C.gold, 'right');
    });
    g.restore();
  }
}

interface ScaleState {
  left: number;
  right: number;
  flash: number;
  good: boolean;
  cool: number;
}

/** Belajar "membandingkan jumlah": tap the heavier pan of the scale. */
class BalanceScale extends MiniGame {
  private states: ScaleState[] = [];
  private zoneRects: { x: number; y: number; w: number; h: number }[] = [];

  reset(): void {
    const a = this.env.arena;
    this.zoneRects = zones(a, this.env.players.length);
    this.states = this.env.players.map(() => this.roll());
    this.env.setHint('Tap the heavier side');
  }

  private roll(): ScaleState {
    const left = this.env.rng.int(1, 6);
    let right = this.env.rng.int(1, 6);
    while (right === left) right = this.env.rng.int(1, 6);
    return { left, right, flash: 0, good: false, cool: 0 };
  }

  update(dt: number): void {
    this.states.forEach((s, i) => {
      s.flash = Math.max(0, s.flash - dt);
      if (s.cool > 0) {
        s.cool -= dt;
        if (s.cool <= 0) this.states[i] = this.roll();
        return;
      }
      if (!this.env.input.pressed(i)) return;
      const z = this.zoneRects[i];
      const tap = this.env.input.tapPoint(i);
      const leftChosen = !z || tap.x < z.x + z.w / 2;
      const correct = leftChosen === (s.left > s.right);
      this.scores[i] = (this.scores[i] ?? 0) + (correct ? 2 : -2);
      s.good = correct;
      s.flash = 0.4;
      s.cool = 0.6;
      if (correct) this.env.audio.point();
      else this.env.audio.err();
      if (!z) return;
      this.env.fx.scorePopup(z.x + z.w / 2, z.y + z.h * 0.4, correct ? '+2' : '-2', correct ? '#8be36b' : '#ff8c8c', 24);
    });
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    const grad = g.createLinearGradient(0, a.y, 0, a.y + a.h);
    grad.addColorStop(0, '#123047');
    grad.addColorStop(1, '#0a1a2a');
    g.fillStyle = grad;
    g.fillRect(a.x, a.y, a.w, a.h);
    this.zoneRects.forEach((z, i) => {
      const s = this.states[i];
      if (!s) return;
      g.strokeStyle = 'rgba(255,255,255,0.1)';
      g.lineWidth = 1;
      g.strokeRect(z.x + 10, z.y + 10, z.w - 20, z.h - 20);
      const mid = z.x + z.w / 2;
      const y = z.y + z.h * 0.58;
      g.strokeStyle = 'rgba(255,255,255,0.25)';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(mid, z.y + z.h * 0.3);
      g.lineTo(mid, y);
      g.moveTo(mid - z.w * 0.3, y);
      g.lineTo(mid + z.w * 0.3, y);
      g.stroke();
      const tilt = (s.left - s.right) * 4;
      this.pan(g, mid - z.w * 0.3, y + tilt, s.left, s.flash > 0 && s.good);
      this.pan(g, mid + z.w * 0.3, y - tilt, s.right, s.flash > 0 && s.good);
      text(g, 'TIMBANGAN', mid, z.y + z.h * 0.24, 15, C.muted);
      text(g, `${this.scores[i] ?? 0}`, z.x + z.w - 20, z.y + 22, 16, this.env.players[i]?.color ?? C.gold, 'right');
    });
    g.restore();
  }

  private pan(g: CanvasRenderingContext2D, x: number, y: number, count: number, glow: boolean): void {
    g.strokeStyle = 'rgba(255,255,255,0.3)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x, y - 26);
    g.lineTo(x - 34, y);
    g.moveTo(x, y - 26);
    g.lineTo(x + 34, y);
    g.stroke();
    g.fillStyle = glow ? 'rgba(139,227,107,0.35)' : 'rgba(255,255,255,0.12)';
    g.fillRect(x - 40, y, 80, 12);
    for (let k = 0; k < count; k++) {
      const bx = x - 24 + (k % 3) * 20;
      const by = y - 10 - Math.floor(k / 3) * 16;
      g.fillStyle = '#ffd56f';
      g.beginPath();
      g.arc(bx, by, 8, 0, Math.PI * 2);
      g.fill();
    }
  }
}

interface OrderState {
  values: number[];
  done: boolean[];
  flash: number;
  good: boolean;
  cool: number;
}

/** Belajar "mengurutkan bilangan": tap the numbers smallest to largest. */
class NumberOrder extends MiniGame {
  private states: OrderState[] = [];
  private zoneRects: { x: number; y: number; w: number; h: number }[] = [];

  reset(): void {
    const a = this.env.arena;
    this.zoneRects = zones(a, this.env.players.length);
    this.states = this.env.players.map(() => this.roll());
    this.env.setHint('Tap the numbers from smallest to largest');
  }

  private roll(): OrderState {
    const pool = this.env.rng.shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const values = pool.slice(0, 4);
    return { values, done: values.map(() => false), flash: 0, good: false, cool: 0 };
  }

  private slotPos(k: number, z: { x: number; y: number; w: number; h: number }): { x: number; y: number } {
    return { x: z.x + z.w * (k % 2 === 0 ? 0.3 : 0.7), y: z.y + z.h * (k < 2 ? 0.42 : 0.72) };
  }

  update(dt: number): void {
    this.states.forEach((s, i) => {
      s.flash = Math.max(0, s.flash - dt);
      if (s.cool > 0) {
        s.cool -= dt;
        if (s.cool <= 0) this.states[i] = this.roll();
        return;
      }
      if (!this.env.input.pressed(i)) return;
      const z = this.zoneRects[i];
      if (!z) return;
      const tap = this.env.input.tapPoint(i);
      const slots = s.values.map((_v, idx) => this.slotPos(idx, z));
      const k = nearestIndex(tap.x, tap.y, slots);
      let target = -1;
      let best = Infinity;
      s.values.forEach((v, idx) => {
        if (!s.done[idx] && v < best) { best = v; target = idx; }
      });
      const correct = k === target;
      if (correct) {
        s.done[k] = true;
        this.scores[i] = (this.scores[i] ?? 0) + 2;
        this.env.audio.point();
      } else {
        s.done = s.values.map(() => false);
        this.scores[i] = (this.scores[i] ?? 0) - 1;
        this.env.audio.err();
      }
      s.good = correct;
      s.flash = 0.4;
      const p = slots[k];
      if (p) this.env.fx.scorePopup(p.x, p.y - 34, correct ? '+2' : '-1', correct ? '#8be36b' : '#ff8c8c', 22);
      if (s.done.every(Boolean)) s.cool = 0.6;
    });
  }

  draw(g: CanvasRenderingContext2D): void {
    const a = this.env.arena;
    g.save();
    roundRect(g, a.x, a.y, a.w, a.h, 0);
    g.clip();
    const grad = g.createLinearGradient(0, a.y, 0, a.y + a.h);
    grad.addColorStop(0, '#12293f');
    grad.addColorStop(1, '#0a1826');
    g.fillStyle = grad;
    g.fillRect(a.x, a.y, a.w, a.h);
    this.zoneRects.forEach((z, i) => {
      const s = this.states[i];
      if (!s) return;
      g.strokeStyle = 'rgba(255,255,255,0.1)';
      g.lineWidth = 1;
      g.strokeRect(z.x + 10, z.y + 10, z.w - 20, z.h - 20);
      s.values.forEach((v, k) => {
        const p = this.slotPos(k, z);
        g.fillStyle = s.done[k] ? 'rgba(139,227,107,0.3)' : 'rgba(255,255,255,0.12)';
        g.beginPath();
        g.arc(p.x, p.y, 30, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = s.done[k] ? '#8be36b' : 'rgba(255,255,255,0.35)';
        g.lineWidth = 3;
        g.stroke();
        text(g, `${v}`, p.x, p.y, 26, s.done[k] ? '#8be36b' : C.ink);
      });
      text(g, 'URUT KECIL KE BESAR', z.x + z.w / 2, z.y + z.h * 0.2, 15, C.muted);
      text(g, `${this.scores[i] ?? 0}`, z.x + z.w - 20, z.y + 22, 16, this.env.players[i]?.color ?? C.gold, 'right');
    });
    g.restore();
  }
}

export const puzzleGames: GameDef[] = [
  {
    id: 'matchpair',
    name: 'Match the Same',
    blurb: 'Take turns and clear the memory board.',
    tags: ['BRAIN'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 55,
    instructions: ['Flip two cards on your turn.', 'A matching pair scores and keeps your turn.', 'A miss hands the turn to the next player.', 'Winner: whoever collects the most pairs.'],
    icon: 'card.back_red',
    create: () => new MatchPairGame(),
  },
  {
    id: 'timer',
    name: 'Time It Right',
    blurb: 'Freeze time as close to the target as you dare.',
    tags: ['REFLEX'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 30,
    instructions: ['Your clock starts counting up.', 'Tap once to stop it near the target time.', 'Closest stop wins; you cannot restart.', 'Winner: the stop closest to the target time.'],
    icon: 'badge.timer',
    create: () => new StopClock(),
  },
  {
    id: 'lightsout',
    name: 'Number Flash',
    blurb: 'Three rounds of pure reaction.',
    tags: ['REFLEX'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 35,
    instructions: ['Wait for every light to flash.', 'Tap as fast as you can for points.', 'Tapping early costs a point and your round.', 'Winner: the fastest clean taps over three rounds.'],
    icon: 'badge.burst',
    create: () => new ReflexLights(),
  },
  {
    id: 'shape',
    name: 'Shape Hunt',
    blurb: 'Spot the matching symbol in your zone.',
    tags: ['BRAIN'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 40,
    instructions: ['Study the large prompt shape.', 'Tap its twin among the four choices.', 'Correct choices score; misses lose a point.', 'Winner: the most correct shape matches at time-up.'],
    icon: 'prop.star_diamond',
    create: () => new ShapeMatch(),
  },
  {
    id: 'memory',
    name: 'Memory Sequence',
    blurb: 'Repeat the flashing pad pattern.',
    tags: ['BRAIN'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 50,
    instructions: ['Watch the pads flash in order.', 'Repeat the pattern by tapping the pads.', 'Each completed pattern grows the sequence.', 'Winner: the longest pad sequence repeated.'],
    icon: 'animal.frog',
    create: () => new SimonMemory(),
  },
  {
    id: 'pianomemory',
    name: 'Sound Echo',
    blurb: 'Play the melody back note for note.',
    tags: ['BRAIN'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 50,
    instructions: ['Listen to the five-key melody.', 'Tap the keys in the same order.', 'Longer echoes are worth more points.', 'Winner: the most melodies echoed note-perfect.'],
    icon: 'animal.parrot',
    create: () => new PianoMemory(),
  },
  {
    id: 'unicorn',
    name: 'Word Sparks',
    blurb: 'Stop the spark in the golden band.',
    tags: ['REFLEX'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 40,
    instructions: ['The spark races back and forth.', 'Tap inside the centre band for points.', 'Centre hits are worth three.', 'Winner: the most centre-band hits at time-up.'],
    icon: 'prop.star_diamond',
    create: () => new UnicornTiming(),
  },
  {
    id: 'knife',
    name: 'Angle Aim',
    blurb: 'Hit the drifting bullseye dead centre.',
    tags: ['PRECISION'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 40,
    instructions: ['The target drifts inside your zone.', 'Tap where you want the knife to land.', 'Centre hits score three points.', 'Winner: the most bullseyes hit dead centre.'],
    icon: 'badge.sword',
    create: () => new KnifeToss(),
  },
  {
    id: 'pinball',
    name: 'Number Pinball',
    blurb: 'Keep four balls alive and hit the bumpers.',
    tags: ['ARCADE'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 45,
    instructions: ['Tap to snap your flippers.', 'Bumpers award points on every hit.', 'A drained ball relaunches from the top.', 'Winner: the most bumper points with balls still alive.'],
    icon: 'badge.spinner',
    create: () => new MiniPinball(),
  },
  {
    id: 'minigolf',
    name: 'Counting Golf',
    blurb: 'One hole, four balls, fewest strokes.',
    tags: ['PRECISION'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'drag',
    duration: 55,
    instructions: ['Tap behind your ball, then release to putt.', 'Farther taps hit harder.', 'Fewest strokes into the hole wins.', 'Winner: the fewest strokes with the ball holed.'],
    icon: 'badge.flag',
    create: () => new MiniGolf(),
  },
  {
    id: 'orbit',
    name: 'Orbit Order',
    blurb: 'Swap rings to grab stars and dodge blocks.',
    tags: ['ARCADE'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 45,
    instructions: ['You rotate around the ring automatically.', 'Tap to swap between the two orbits.', 'Stars score; red blocks stun and cost a point.', 'Winner: the most stars grabbed with the fewest stuns.'],
    icon: 'prop.star_diamond',
    create: () => new OrbitRun(),
  },
  {
    id: 'aliranlistrik',
    name: 'Aliran Listrik',
    blurb: 'Close the switch as the current flows through.',
    tags: ['REFLEX'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 40,
    instructions: ['The spark travels along the wire.', 'Tap inside the switch band to close the circuit.', 'Centre hits are worth three points; misses short-circuit.', 'Winner: the most circuits closed at time-up.'],
    icon: 'badge.burst',
    create: () => new CircuitFlow(),
  },
  {
    id: 'timbangan',
    name: 'Timbangan',
    blurb: 'Tap the heavier pan to balance the scale.',
    tags: ['BRAIN'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 40,
    instructions: ['Two pans hold different amounts.', 'Tap the pan that holds more.', 'A correct tap scores two; a wrong tap costs two.', 'Winner: the most correct balances at time-up.'],
    icon: 'badge.hexagon',
    create: () => new BalanceScale(),
  },
  {
    id: 'urutangka',
    name: 'Urut Angka',
    blurb: 'Tap the numbers from smallest to largest.',
    tags: ['BRAIN'],
    minPlayers: 2,
    maxPlayers: 4,
    control: 'tap',
    duration: 40,
    instructions: ['Four numbers sit in your zone.', 'Tap them in order, smallest first.', 'A correct tap scores two; a wrong tap resets you.', 'Winner: the most numbers ordered at time-up.'],
    icon: 'badge.arrow_right',
    create: () => new NumberOrder(),
  },
];
