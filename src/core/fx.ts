import { GAME_FONT } from './draw';
import { hapticImpact } from './haptics';

interface Particle {
  life: number;
  max: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  kind: 'dot' | 'star' | 'ring' | 'confetti' | 'spark' | 'trail' | 'shock';
  rot: number;
  spin: number;
}

interface FloatText {
  x: number;
  y: number;
  vy: number;
  life: number;
  max: number;
  text: string;
  color: string;
  size: number;
  /** Extra kick: pop-in then float. */
  pop: boolean;
}

const MAX_PARTICLES = 1400;

export class Fx {
  private pool: Particle[] = [];
  private count = 0;
  private floats: FloatText[] = [];

  // ── Screen shake ──────────────────────────────────────────────────────────
  private shakeIntensity = 0;
  private shakeDecay = 24;
  private shakeX = 0;
  private shakeY = 0;
  /** Directional lean added to the shake, so a hit pushes the frame one way. */
  private shakeBiasX = 0;
  private shakeBiasY = 0;
  /** Continuous clock driving the tremble, so the shake is smooth, not noise. */
  private shakeT = 0;

  // ── Camera punch ──────────────────────────────────────────────────────────
  /** Extra zoom above 1 — kicked by an impact, eased back to rest. */
  private zoomPunch = 0;
  /** Camera roll in radians. A heavy hit tips the world and it springs back. */
  private roll = 0;
  private rollVel = 0;

  // ── Hit-stop ──────────────────────────────────────────────────────────────
  /** Remaining seconds of time freeze. */
  hitStopTimer = 0;

  // ── Flash ─────────────────────────────────────────────────────────────────
  private flashAlpha = 0;
  private flashColor = '#ffffff';

  // ── Radial burst (speed lines thrown from an impact) ─────────────────────
  private burstT = 1;
  private burstDur = 0.3;
  private burstX = 0;
  private burstY = 0;
  private burstColor = '#ffffff';
  private burstPower = 0;

  // ── Impact vignette (edges darken/colour away from the hit) ──────────────
  private vigT = 1;
  private vigX = 0;
  private vigY = 0;
  private vigColor = '#ffffff';
  private vigPower = 0;

  /** Returns the current shake offset to be applied by the renderer. */
  getShake(): { x: number; y: number } {
    return { x: this.shakeX, y: this.shakeY };
  }

  /** Camera scale multiplier applied by the renderer (1 at rest). */
  getZoom(): number {
    return 1 + this.zoomPunch;
  }

  /** Camera roll in radians (0 when level). */
  getTilt(): number {
    return this.roll;
  }

  // ── Tiered impact feedback (game-feel skill: small/medium/large) ──────────

  /**
   * Small feedback: tap/collect/footstep level.
   * Ring + sparkle + minimal camera nudge. No freeze.
   */
  feedbackSmall(x: number, y: number, color = '#ffd56f'): void {
    this.ring(x, y, color, 18);
    this.sparkle(x, y, color, 4, 100);
    this.punch(0.006);
  }

  /**
   * Medium feedback: scored a point, got hit, landed a jump.
   * Shock + sparks + camera punch + mild shake + optional freeze tick.
   */
  feedbackMedium(x: number, y: number, color = '#ffd56f'): void {
    this.shock(x, y, color, 32);
    this.sparks(x, y, Math.random() * Math.PI * 2, Math.PI * 2, color, 8, 240);
    this.punch(0.012);
    this.shake(5);
    this.vignette(x, y, color, 0.8);
  }

  /**
   * Large feedback: goal / KO / explosion / round-end level.
   * Full impact: speed lines, screen flash, freeze, heavy shake.
   */
  feedbackLarge(x: number, y: number, color = '#ffd56f'): void {
    this.shock(x, y, color, 64);
    this.sparks(x, y, Math.random() * Math.PI * 2, Math.PI * 2, color, 20, 380);
    this.speedLines(x, y, color, 1.8, 0.32);
    this.vignette(x, y, color, 1.8);
    this.punch(0.032);
    this.shake(12);
    this.hitStop(0.07);
    this.flash('#ffffff', 0.55);
    hapticImpact(2.5);
  }

  /** Trigger a camera shake of a given intensity (pixels, decays naturally). */
  shake(intensity: number): void {
    // Below the feeling floor a nudge is invisible tremble, not feedback:
    // pokes only ever add up into the twitchy rumble players hate.
    if (intensity < 1.4) return;
    // Game-feel ceiling: one hit throws the frame by at most ~12 px and settles
    // in about half a second. Past that it reads as a broken camera, not impact,
    // and stacked shakes turn the field into an unplayable rumble.
    this.shakeIntensity = Math.min(this.shakeIntensity + intensity, 12);
    // Only a genuinely heavy blow tips the camera, and only by a few degrees.
    if (intensity >= 8) {
      this.rollVel += (Math.random() < 0.5 ? -1 : 1) * Math.min(0.5, intensity * 0.02);
    }
  }

  /**
   * Shake that leans away from the impact point: a body thrown left pushes the
   * whole frame left, which is what sells the mass behind it.
   */
  shakeDir(dirX: number, dirY: number, intensity: number): void {
    const len = Math.hypot(dirX, dirY) || 1;
    const lean = Math.min(8, intensity * 0.6);
    this.shakeBiasX = (dirX / len) * lean;
    this.shakeBiasY = (dirY / len) * lean;
    this.shake(intensity);
  }

  /** Punch the camera in briefly: the cheapest way to say "that landed". */
  punch(amount = 0.02): void {
    // 5 % is plenty; anything larger reads as the whole screen breathing.
    this.zoomPunch = Math.min(0.055, this.zoomPunch + amount);
  }

  /** Trigger a full-screen flash (white by default). */
  flash(color = '#ffffff', alpha = 0.62): void {
    this.flashColor = color;
    this.flashAlpha = Math.max(this.flashAlpha, alpha);
  }

  /** Radial speed lines blasting out of a point: the anime-impact streak. */
  speedLines(x: number, y: number, color = '#ffffff', strength = 1, dur = 0.28): void {
    this.burstX = x;
    this.burstY = y;
    this.burstColor = color;
    this.burstPower = Math.min(2.4, strength);
    this.burstDur = dur;
    this.burstT = 0;
  }

  /** Edge vignette that pulses away from an impact point. */
  vignette(x: number, y: number, color = '#ffffff', strength = 1): void {
    this.vigX = x;
    this.vigY = y;
    this.vigColor = color;
    this.vigPower = Math.min(2.2, strength);
    this.vigT = 0;
  }

  /** Trigger a hit-stop (time freeze) for `seconds`. */
  hitStop(seconds: number): void {
    this.hitStopTimer = Math.max(this.hitStopTimer, Math.min(0.32, seconds));
  }

  /**
   * The one call a game needs for a hit: shake, punch, shockwave, sparks,
   * optional freeze and flash. Every argument is scaled by `strength` (1 = the
   * weight of a solid bump, 3 = a car wreck).
   */
  impact(
    x: number,
    y: number,
    opts: { strength?: number; color?: string; dirX?: number; dirY?: number; freeze?: number; flash?: number } = {},
  ): void {
    const s = Math.max(0.2, opts.strength ?? 1);
    const color = opts.color ?? '#ffd56f';
    if (opts.dirX !== undefined || opts.dirY !== undefined) this.shakeDir(opts.dirX ?? 0, opts.dirY ?? 0, 7.5 * s);
    else this.shake(7.5 * s);
    this.punch(0.017 * s);
    this.shock(x, y, color, 34 + 30 * s);
    this.sparks(x, y, Math.random() * Math.PI * 2, Math.PI * 2, color, Math.round(8 + 5 * s), 280 + 150 * s);
    // Speed lines + edge vignette scale with weight, so a kiss stays clean and
    // a wreck streaks the whole frame.
    if (s >= 0.8) this.speedLines(x, y, color, 0.7 + s * 0.6, 0.26 + s * 0.05);
    this.vignette(x, y, color, s * 1.3);
    // Heavy hits get the punctuation a game engine leans on: a short freeze
    // and a white-invert micro-flash so the impact reads as a full-frame beat.
    if (s >= 2) {
      this.hitStop(0.05 + s * 0.018);
      this.flash('#ffffff', Math.min(0.9, 0.4 + s * 0.12));
    }
    // Every impact that the camera reacts to should also be felt; the
    // haptics cooldown makes a duplicate call from a game harmless.
    hapticImpact(s);
    if (opts.freeze) this.hitStop(opts.freeze);
    if (opts.flash) this.flash('#ffffff', opts.flash);
  }

  // ── Score / combo popup ───────────────────────────────────────────────────
  scorePopup(x: number, y: number, label: string, color = '#ffd24a', size = 28): void {
    this.floats.push({ x, y, vy: -104, life: 0, max: 0.9, text: label, color, size, pop: true });
    // Big numbers deserve a louder entrance: punch the camera and glitter.
    if (size >= 30) {
      this.punch(0.014);
      this.sparkle(x, y, color, 7, 170);
      this.ring(x, y, color, 20);
    }
  }

  comboPopup(x: number, y: number, combo: number): void {
    const colors = ['#ffffff', '#aaffcc', '#ffd24a', '#ff8844', '#ff44ff'];
    const color = colors[Math.min(combo - 1, colors.length - 1)] ?? '#ffffff';
    this.scorePopup(x, y, combo > 1 ? `x${combo} COMBO!` : '+1', color, combo > 2 ? 34 : 26);
  }

  private spawn(): Particle {
    if (this.count < MAX_PARTICLES) {
      const p: Particle = {
        life: 0,
        max: 1,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 4,
        color: '#fff',
        kind: 'dot',
        rot: 0,
        spin: 0,
      };
      this.pool.push(p);
      this.count++;
      return p;
    }
    return this.pool[Math.floor(Math.random() * this.pool.length)] as Particle;
  }

  burst(x: number, y: number, color: string, amount = 14, speed = 220, kind: Particle['kind'] = 'dot'): void {
    for (let i = 0; i < amount; i++) {
      const p = this.spawn();
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.9);
      p.x = x;
      p.y = y;
      p.vx = Math.cos(a) * s;
      p.vy = Math.sin(a) * s;
      p.life = 0;
      p.max = 0.42 + Math.random() * 0.45;
      p.size = 3 + Math.random() * 5;
      p.color = color;
      p.kind = kind;
      p.rot = Math.random() * 6.28;
      p.spin = (Math.random() - 0.5) * 12;
    }
  }

  /** Directional sparks — e.g. muzzle flash, surface impact. */
  sparks(x: number, y: number, angle: number, spread: number, color: string, amount = 11, speed = 320): void {
    for (let i = 0; i < amount; i++) {
      const p = this.spawn();
      const a = angle + (Math.random() - 0.5) * spread;
      const s = speed * (0.4 + Math.random() * 0.8);
      p.x = x;
      p.y = y;
      p.vx = Math.cos(a) * s;
      p.vy = Math.sin(a) * s;
      p.life = 0;
      p.max = 0.18 + Math.random() * 0.22;
      p.size = 2 + Math.random() * 3;
      p.color = color;
      p.kind = 'spark';
      p.rot = a;
      p.spin = 0;
    }
  }

  /** Leave a single trail dot at a position. */
  trail(x: number, y: number, color: string, size = 4, life = 0.22): void {
    const p = this.spawn();
    p.x = x;
    p.y = y;
    p.vx = 0;
    p.vy = 0;
    p.life = 0;
    p.max = life;
    p.size = size;
    p.color = color;
    p.kind = 'trail';
    p.rot = 0;
    p.spin = 0;
  }

  ring(x: number, y: number, color: string, radius = 26): void {
    const p = this.spawn();
    p.x = x;
    p.y = y;
    p.vx = 0;
    p.vy = 0;
    p.life = 0;
    p.max = 0.36;
    p.size = radius;
    p.color = color;
    p.kind = 'ring';
  }

  /** Flat white-hot shockwave: the punctuation mark after a big hit. */
  shock(x: number, y: number, color = '#ffffff', radius = 40): void {
    const p = this.spawn();
    p.x = x;
    p.y = y;
    p.vx = 0;
    p.vy = 0;
    p.life = 0;
    p.max = 0.26;
    p.size = radius;
    p.color = color;
    p.kind = 'shock';
  }

  /**
   * Water splash: a surface ring plus droplets that arc up and fall back.
   * Droplets read as mass because gravity owns them, not a sine loop.
   */
  splash(x: number, y: number, color = '#cbefff', amount = 9, power = 150): void {
    this.ring(x, y, color, 18);
    for (let i = 0; i < amount; i++) {
      const p = this.spawn();
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
      const s = power * (0.4 + Math.random() * 0.8);
      p.x = x + (Math.random() - 0.5) * 14;
      p.y = y;
      p.vx = Math.cos(a) * s * 0.55;
      p.vy = Math.sin(a) * s;
      p.life = 0;
      p.max = 0.36 + Math.random() * 0.3;
      p.size = 2 + Math.random() * 3;
      p.color = color;
      p.kind = 'dot';
      p.rot = 0;
      p.spin = 0;
    }
  }

  /** Glitter shower used for pickups and perfect taps. */
  sparkle(x: number, y: number, color: string, amount = 9, speed = 180): void {
    for (let i = 0; i < amount; i++) {
      const p = this.spawn();
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.9);
      p.x = x + Math.cos(a) * 6;
      p.y = y + Math.sin(a) * 6;
      p.vx = Math.cos(a) * s;
      p.vy = Math.sin(a) * s - 40;
      p.life = 0;
      p.max = 0.34 + Math.random() * 0.3;
      p.size = 4 + Math.random() * 6;
      p.color = color;
      p.kind = 'star';
      p.rot = Math.random() * 6.28;
      p.spin = (Math.random() - 0.5) * 9;
    }
  }

  confetti(x: number, y: number, amount = 60): void {
    const colors = ['#ffcc33', '#e84c4c', '#3d7dff', '#36c46a', '#ffffff'];
    for (let i = 0; i < amount; i++) {
      const p = this.spawn();
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
      const s = 220 + Math.random() * 320;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(a) * s;
      p.vy = Math.sin(a) * s;
      p.life = 0;
      p.max = 1.1 + Math.random() * 0.9;
      p.size = 5 + Math.random() * 7;
      p.color = colors[i % colors.length] as string;
      p.kind = 'confetti';
      p.rot = Math.random() * 6.28;
      p.spin = (Math.random() - 0.5) * 16;
    }
  }

  /** Confetti drifting down from the top edge — results and champion screens. */
  rain(x: number, y: number, amount = 12, spread = 90): void {
    const colors = ['#ffcc33', '#e84c4c', '#3d7dff', '#36c46a', '#ff5fa2', '#ffffff'];
    for (let i = 0; i < amount; i++) {
      const p = this.spawn();
      p.x = x + (Math.random() - 0.5) * spread;
      p.y = y - Math.random() * 40;
      p.vx = (Math.random() - 0.5) * 90;
      p.vy = 40 + Math.random() * 110;
      p.life = 0;
      p.max = 1.6 + Math.random() * 1.1;
      p.size = 5 + Math.random() * 6;
      p.color = colors[Math.floor(Math.random() * colors.length)] as string;
      p.kind = 'confetti';
      p.rot = Math.random() * 6.28;
      p.spin = (Math.random() - 0.5) * 14;
    }
  }

  clear(): void {
    for (const p of this.pool) p.life = p.max;
    this.floats = [];
    this.shakeIntensity = 0;
    this.shakeBiasX = 0;
    this.shakeBiasY = 0;
    this.zoomPunch = 0;
    this.roll = 0;
    this.rollVel = 0;
    this.hitStopTimer = 0;
    this.flashAlpha = 0;
    this.burstT = 1;
    this.vigT = 1;
    this.burstPower = 0;
    this.vigPower = 0;
  }

  update(dt: number): void {
    // Hit-stop: skip particle motion while frozen.
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      // Still decay flash/shake so the screen doesn't freeze ugly.
    }
    this.shakeT += dt;

    // Shake: two smooth sines per axis instead of per-frame random — the frame
    // is thrown by an impact and settles, it never scuffs. White noise reads
    // as a webcam feeling bad; a directed tremble reads as the engine kicking.
    if (this.shakeIntensity > 0) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - this.shakeDecay * dt);
      const nx = Math.sin(this.shakeT * 29.4) * 0.62 + Math.sin(this.shakeT * 47.1 + 1.7) * 0.38;
      const ny = Math.cos(this.shakeT * 34.8 + 0.9) * 0.62 + Math.cos(this.shakeT * 53.3 + 2.3) * 0.38;
      this.shakeX = this.shakeBiasX + nx * this.shakeIntensity;
      // Less travel vertically: a frame bouncing up-down is far more nauseating
      // than one sliding sideways, so the y axis keeps 70 % of the offset.
      this.shakeY = this.shakeBiasY + ny * this.shakeIntensity * 0.7;
      this.shakeBiasX *= Math.max(0, 1 - 9 * dt);
      this.shakeBiasY *= Math.max(0, 1 - 9 * dt);
    } else {
      this.shakeX = 0;
      this.shakeY = 0;
      this.shakeBiasX = 0;
      this.shakeBiasY = 0;
    }

    // Camera punch: instant in, exponential out. Clamped so a stack of hits
    // never turns into a permanent zoom.
    if (this.zoomPunch > 0) {
      this.zoomPunch = Math.max(0, this.zoomPunch - this.zoomPunch * Math.min(1, 10.5 * dt) - 0.0006);
      if (this.zoomPunch < 0.0006) this.zoomPunch = 0;
    }

    // Camera roll: a damped spring, so a wreck tips the frame and settles level.
    if (this.roll !== 0 || this.rollVel !== 0) {
      this.rollVel += (-240 * this.roll - 21 * this.rollVel) * dt;
      this.roll += this.rollVel * dt;
      // ~6 degrees: enough to feel the blow, never enough to tilt the horizon.
      this.roll = Math.max(-0.1, Math.min(0.1, this.roll));
      if (Math.abs(this.roll) < 0.0004 && Math.abs(this.rollVel) < 0.002) {
        this.roll = 0;
        this.rollVel = 0;
      }
    }

    // Flash decay
    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 4.5);
    }

    if (this.burstT < 1) this.burstT = Math.min(1, this.burstT + dt / this.burstDur);
    if (this.vigT < 1) this.vigT = Math.min(1, this.vigT + dt / 0.34);

    if (this.hitStopTimer > 0) return; // Freeze particle physics during hit-stop

    for (const p of this.pool) {
      if (p.life >= p.max) continue;
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'spark') {
        p.vy += 120 * dt;
        p.vx *= 1 - 4 * dt;
        p.vy *= 1 - 2 * dt;
      } else if (p.kind !== 'ring' && p.kind !== 'trail' && p.kind !== 'shock') {
        p.vy += (p.kind === 'confetti' ? 620 : p.kind === 'star' ? 120 : 260) * dt;
        p.vx *= 1 - 2.2 * dt;
      }
      p.rot += p.spin * dt;
    }

    for (const f of this.floats) {
      f.life += dt;
      f.y += f.vy * dt;
      f.vy *= 1 - 4 * dt; // slow down as it rises
    }
    this.floats = this.floats.filter((f) => f.life < f.max);
  }

  draw(g: CanvasRenderingContext2D): void {
    for (const p of this.pool) {
      if (p.life >= p.max) continue;
      const t = p.life / p.max;
      const alpha = p.kind === 'trail' ? (1 - t) * 0.6 : 1 - t;
      const additive = p.kind === 'ring' || p.kind === 'shock' || p.kind === 'spark' || p.kind === 'star';
      g.save();
      if (additive) g.globalCompositeOperation = 'lighter';
      g.globalAlpha = alpha;
      g.translate(p.x, p.y);
      if (p.kind === 'ring') {
        // Soft bloom under the crisp arc: a ring lifts out of the arena the
        // way a compositor-blended sprite does instead of stamped vector line.
        g.fillStyle = p.color;
        g.globalAlpha = alpha * 0.16;
        g.beginPath();
        g.arc(0, 0, p.size * (0.4 + t * 1.9), 0, Math.PI * 2);
        g.fill();
        g.globalAlpha = alpha;
        g.strokeStyle = p.color;
        g.lineWidth = Math.max(1, 5 * (1 - t));
        g.beginPath();
        g.arc(0, 0, p.size * (0.4 + t * 1.6), 0, Math.PI * 2);
        g.stroke();
      } else if (p.kind === 'shock') {
        // White-hot core plus a wide colour bloom: expand fast, thin out,
        // read as a flash of energy rather than a circle on the field.
        const e = 1 - Math.pow(1 - t, 2);
        const r = p.size * (0.25 + e * 1.5);
        g.fillStyle = p.color;
        g.globalAlpha = alpha * 0.2;
        g.beginPath();
        g.arc(0, 0, r * 1.16, 0, Math.PI * 2);
        g.fill();
        g.globalAlpha = alpha;
        g.strokeStyle = p.color;
        g.lineWidth = Math.max(1, 9 * Math.pow(1 - t, 1.35));
        g.beginPath();
        g.arc(0, 0, r, 0, Math.PI * 2);
        g.stroke();
        g.globalAlpha = alpha * 0.85;
        g.strokeStyle = '#ffffff';
        g.lineWidth = Math.max(1, 4.5 * Math.pow(1 - t, 1.6));
        g.beginPath();
        g.arc(0, 0, r * 0.82, 0, Math.PI * 2);
        g.stroke();
      } else if (p.kind === 'confetti') {
        g.rotate(p.rot);
        // Flutter: the ribbon narrows and widens as it tumbles.
        g.scale(1, 0.4 + 0.6 * Math.abs(Math.sin(p.rot * 1.5 + p.life * 20)));
        g.fillStyle = p.color;
        g.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      } else if (p.kind === 'star') {
        g.rotate(p.rot);
        g.fillStyle = p.color;
        g.beginPath();
        for (let i = 0; i < 10; i++) {
          const r = i % 2 === 0 ? p.size : p.size * 0.45;
          const a = (i * Math.PI) / 5;
          const px = Math.cos(a) * r;
          const py = Math.sin(a) * r;
          if (i === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.closePath();
        g.fill();
      } else if (p.kind === 'spark') {
        // Additive energy streak whose tail stretches with speed, so a heavy
        // hit throws long needles and a kiss throws dust.
        const sp = Math.hypot(p.vx, p.vy);
        const len = p.size * 1.6 + sp * 0.016;
        g.rotate(p.rot);
        g.fillStyle = p.color;
        g.fillRect(-len, -p.size * 0.4, len, p.size * 0.8);
      } else if (p.kind === 'trail') {
        g.fillStyle = p.color;
        const r = p.size * (1 - t * 0.5);
        g.beginPath();
        g.arc(0, 0, r, 0, Math.PI * 2);
        g.fill();
      } else {
        g.fillStyle = p.color;
        g.beginPath();
        g.arc(0, 0, p.size * (1 - t * 0.6), 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    }

    // Floating score texts
    if (this.floats.length > 0) {
      g.save();
      for (const f of this.floats) {
        const t = f.life / f.max;
        const a = t < 0.1 ? t / 0.1 : 1 - Math.pow((t - 0.1) / 0.9, 2);
        // Pop in with a back-ease so the number "lands" instead of fading in.
        const popT = Math.min(1, t / 0.22);
        const pop = f.pop ? 0.55 + 0.45 * (1 + 1.9 * Math.pow(popT - 1, 3) + 0.9 * Math.pow(popT - 1, 2)) : 1;
        const scale = pop * (1 + Math.max(0, t - 0.6) * 0.15);
        // A hair of tilt while it rises, so the number feels thrown, not stamped.
        const wobble = Math.sin(f.life * 14 + f.x * 0.05) * 0.04 * (1 - t);
        g.save();
        g.globalAlpha = Math.max(0, a);
        g.translate(f.x, f.y);
        g.rotate(wobble);
        g.scale(scale, scale);
        g.font = `800 ${f.size}px ${GAME_FONT}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.lineWidth = 6;
        g.strokeStyle = 'rgba(10,4,28,0.8)';
        g.lineJoin = 'round';
        g.strokeText(f.text, 0, 0);
        g.fillStyle = f.color;
        g.fillText(f.text, 0, 0);
        g.restore();
      }
      g.restore();
    }
  }

  /**
   * Draw the full-screen overlays: flash, impact speed lines and edge
   * vignette. Call this AFTER all game content.
   */
  drawFlash(g: CanvasRenderingContext2D, w: number, h: number): void {
    if (this.flashAlpha > 0) {
      g.save();
      g.globalAlpha = this.flashAlpha;
      g.fillStyle = this.flashColor;
      g.fillRect(-w * 0.5, -h * 0.5, w * 2, h * 2);
      g.restore();
    }

    // Radial speed lines: wedges fling outward from the hit, thinning and
    // fading — the frame itself seems to recoil.
    if (this.burstT < 1 && this.burstPower > 0) {
      const t = this.burstT;
      const e = 1 - Math.pow(1 - t, 3);
      const alpha = (1 - t) * 0.72 * this.burstPower;
      const inner = Math.max(w, h) * (0.12 + e * 0.85);
      const outer = inner + Math.max(w, h) * (0.34 * (1 - t * 0.55));
      const n = 18;
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.translate(this.burstX, this.burstY);
      g.rotate(t * 0.5);
      g.fillStyle = this.burstColor;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + 0.13;
        const half = 0.05 * (1 - t * 0.4);
        g.globalAlpha = Math.max(0, alpha * (0.55 + 0.45 * Math.sin(i * 2.7)));
        g.beginPath();
        g.moveTo(Math.cos(a - half) * inner, Math.sin(a - half) * inner);
        g.lineTo(Math.cos(a + half) * inner, Math.sin(a + half) * inner);
        g.lineTo(Math.cos(a + half * 0.3) * outer, Math.sin(a + half * 0.3) * outer);
        g.lineTo(Math.cos(a - half * 0.3) * outer, Math.sin(a - half * 0.3) * outer);
        g.closePath();
        g.fill();
      }
      g.restore();
    }

    // Impact vignette: the far edge of the frame presses in, tinted by the
    // hit colour, strongest opposite the impact point.
    if (this.vigT < 1 && this.vigPower > 0) {
      const t = this.vigT;
      const a = Math.sin(Math.PI * t) * 0.46 * this.vigPower;
      const far = Math.hypot(w, h);
      const grad = g.createRadialGradient(this.vigX, this.vigY, far * 0.24, this.vigX, this.vigY, far * 0.72);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, this.vigColor);
      g.save();
      g.globalAlpha = Math.max(0, a);
      g.fillStyle = grad;
      g.fillRect(-w * 0.5, -h * 0.5, w * 2, h * 2);
      g.restore();
    }
  }
}
