import { GAME_FONT, roundRect } from './draw';

/**
 * Feel primitives shared by every scene: easing, springs, scale punches,
 * squash & stretch, and the small pieces of "juice" that make a tap land —
 * hover lift, press-in, pop-in cards, orbiting sparkles and so on.
 */

export const TAU = Math.PI * 2;

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export const easeOutCubic = (t: number): number => 1 - Math.pow(1 - clamp01(t), 3);
export const easeOutQuint = (t: number): number => 1 - Math.pow(1 - clamp01(t), 5);
export const easeInCubic = (t: number): number => Math.pow(clamp01(t), 3);
export const easeInOutCubic = (t: number): number => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};

/** Overshoot then settle: the classic "pop". 0 -> 1 with a 10 % ballast. */
export function easeOutBack(t: number, amount = 1.70158): number {
  const x = clamp01(t) - 1;
  return 1 + (amount + 1) * x * x * x + amount * x * x;
}

/** Elastic settle used by the countdown digits and the result card. */
export function easeOutElastic(t: number): number {
  const x = clamp01(t);
  if (x === 0 || x === 1) return x;
  const p = 0.42;
  return Math.pow(2, -10 * x) * Math.sin(((x - p / 4) * TAU) / p) + 1;
}

/** Critically damped spring integrated with an explicit step. */
export class Spring {
  value: number;
  target: number;
  velocity = 0;

  constructor(value = 0, private stiffness = 220, private damping = 20) {
    this.value = value;
    this.target = value;
  }

  step(dt: number): number {
    const a = this.stiffness * (this.target - this.value) - this.damping * this.velocity;
    this.velocity += a * dt;
    this.value += this.velocity * dt;
    return this.value;
  }

  snap(v: number): void {
    this.value = v;
    this.target = v;
    this.velocity = 0;
  }
}

/**
 * A one-shot scale animation: `kick(strength)` throws the scale past 1 and it
 * springs back to rest. Cheap enough to call on every collected pickup.
 */
export class Punch {
  private t = 1;
  private amount = 0;
  private dur = 0.28;

  kick(amount = 0.25, dur = 0.28): void {
    this.t = 0;
    this.amount = Math.max(this.amount * 0.4, amount);
    this.dur = dur;
  }

  update(dt: number): void {
    if (this.t < 1) this.t = Math.min(1, this.t + dt / this.dur);
  }

  get scale(): number {
    if (this.t >= 1) return 1;
    const x = this.t;
    // Rise fast, settle with two bounces.
    return 1 + this.amount * Math.sin(x * Math.PI) * (1 - x) * 2.2;
  }
}

/** Squash & stretch for a body: returns x/y multipliers around 1. */
export function squash(velocity: number, axis: 'x' | 'y' = 'y', strength = 0.0022, max = 0.35): { sx: number; sy: number } {
  const k = Math.max(-max, Math.min(max, velocity * strength));
  return axis === 'y' ? { sx: 1 + k * 0.6, sy: 1 - k } : { sx: 1 - k, sy: 1 + k * 0.6 };
}

/** Hover lift + press dip for a tappable plate. */
export function pressOffset(highlighted: boolean, pressed: boolean, lift = -6, dip = 5): number {
  return pressed ? dip : highlighted ? lift : 0;
}

/** Interpolated 0..1 ramp driven by a timer (fades in or out). */
export function ramp(t: number, dur: number): number {
  return dur <= 0 ? 1 : clamp01(t / dur);
}

/** Draws a soft ellipse shadow under a floating element. */
export function groundShadow(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry = rx * 0.34,
  alpha = 0.28,
): void {
  g.save();
  g.fillStyle = `rgba(6,2,20,${alpha})`;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, TAU);
  g.fill();
  g.restore();
}

/**
 * Sticker-style card: hard offset shadow, cream body, chunky ink border, a
 * glossy top band and four corner dots. Used by menus, dialogs and results.
 */
export interface StickerOpts {
  radius?: number;
  fill?: string;
  rim?: string;
  rimWidth?: number;
  lift?: number;
  scale?: number;
  topBand?: string;
  shadow?: number;
  /** 0..1 draw progress for a pop-in animation. */
  reveal?: number;
}

export function sticker(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, opts: StickerOpts = {}): void {
  const radius = opts.radius ?? 20;
  const rim = opts.rim ?? '#1b1038';
  const rimWidth = opts.rimWidth ?? 5;
  const lift = opts.lift ?? 0;
  const shadow = opts.shadow ?? 9;
  const reveal = opts.reveal ?? 1;
  if (reveal <= 0) return;
  const s = opts.scale ?? 1;
  g.save();
  g.globalAlpha *= clamp01(reveal * 1.4);
  const cx = x + w / 2;
  const cy = y + h / 2;
  g.translate(cx, cy + lift);
  g.scale(s, s);
  g.translate(-cx, -cy);

  g.fillStyle = 'rgba(8,3,22,0.5)';
  roundRect(g, x + 2, y + shadow, w, h, radius);
  g.fill();

  g.fillStyle = opts.fill ?? '#fff6e4';
  roundRect(g, x, y, w, h, radius);
  g.fill();

  if (opts.topBand) {
    g.save();
    roundRect(g, x, y, w, h, radius);
    g.clip();
    g.globalAlpha *= 0.9;
    g.fillStyle = opts.topBand;
    g.fillRect(x, y, w, Math.min(h, 42));
    g.restore();
  }

  g.lineWidth = rimWidth;
  g.strokeStyle = rim;
  roundRect(g, x + rimWidth / 2, y + rimWidth / 2, w - rimWidth, h - rimWidth, radius);
  g.stroke();
  g.restore();
}

/** Chevron caret used by pagination and labels. */
export function chevron(g: CanvasRenderingContext2D, x: number, y: number, size: number, dir: 1 | -1, color: string, width = 4): void {
  g.save();
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(x - dir * size * 0.28, y - size * 0.5);
  g.lineTo(x + dir * size * 0.3, y);
  g.lineTo(x - dir * size * 0.28, y + size * 0.5);
  g.stroke();
  g.restore();
}

/** Four-point sparkle, the cheapest way to sell a "win" moment. */
export function sparkle(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, rot = 0): void {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.fillStyle = color;
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const rr = i % 2 === 0 ? r : r * 0.28;
    const a = (i * Math.PI) / 4;
    const px = Math.cos(a) * rr;
    const py = Math.sin(a) * rr;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
  g.fill();
  g.restore();
}

/** Diagonal "shine" sweep that runs across a plate once. */
export function shine(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, t: number, radius = 16): void {
  if (t <= 0 || t >= 1) return;
  g.save();
  roundRect(g, x, y, w, h, radius);
  g.clip();
  const sx = x - w * 0.6 + t * (w * 2.2);
  const grad = g.createLinearGradient(sx, y, sx + w * 0.35, y + h);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.42)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(x, y, w, h);
  g.restore();
}

/** Tiny text helper that renders a label letter-spaced for menu headings. */
export function spacedLabel(
  g: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  size: number,
  color: string,
  align: CanvasTextAlign = 'center',
  spacing = 3,
): void {
  g.save();
  g.font = `800 ${size}px ${GAME_FONT}`;
  g.fillStyle = color;
  g.textBaseline = 'middle';
  const chars = [...value];
  const widths = chars.map((c) => g.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1);
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  g.textAlign = 'left';
  chars.forEach((c, i) => {
    g.fillText(c, cx, y);
    cx += (widths[i] ?? 0) + spacing;
  });
  g.restore();
}
