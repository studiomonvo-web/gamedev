import { gsap } from 'gsap';
import { CustomEase } from 'gsap/CustomEase';
import { Observer } from 'gsap/Observer';
import { haptic, type HapticKind } from './haptics';

/**
 * GSAP + its official plugins drive every UI motion and input cue. Canvas has
 * no DOM to tween, so each animated element owns a small state object that
 * GSAP chews on; the draw pass just reads. Plugins in use:
 *  - CustomEase: one shared "unity" curve bank so pops settle like DOTween,
 *    not like hand-rolled sine math;
 *  - Observer: one normalised pointer feed across mouse/touch/pen, used as
 *    the global tap-haptic backstop.
 */
gsap.ticker.lagSmoothing(0);
gsap.registerPlugin(CustomEase, Observer);

// DOTween-style OutBack: hard snap, one overshoot, dead stop. Reused by the
// menu entrances and every spring so the whole app shares one motion accent.
CustomEase.create('unity.snap', 'M0,0 C0.2,0 0.14,1 0.34,1.14 C0.56,1.3 0.78,1.02 1,1');
CustomEase.create('unity.back', 'M0,0 C0.15,0 0.1,1.35 0.45,1.12 C0.7,0.96 0.85,1.01 1,1');

/** Evaluate the shared unity.snap curve at t (0..1) for frame-driven pops. */
const snapEase = gsap.parseEase('unity.snap');
export function unitySnap(t: number): number {
  return snapEase(Math.max(0, Math.min(1, t)));
}

/** Scale spring for a number that just landed: overshoot, then settle. */
export function popScale(target: { scale: number }, strength = 1): void {
  gsap.killTweensOf(target);
  target.scale = 1 + 0.22 * strength;
  gsap.to(target, { scale: 1, duration: 0.75, ease: 'elastic.out(1.1,0.42)' });
}

/** One-shot press spring for any {scale} state: duck, snap back, settle. */
export function uiPop(target: { scale: number }, depth = 0.9, duration = 0.45): void {
  gsap.killTweensOf(target);
  target.scale = depth;
  gsap.to(target, { scale: 1, duration, ease: 'unity.back' });
}

/** Rise + fade channels for a floating "+1" callout, eased independently. */
export function popFloat(target: { rise: number; fade: number }, distance = 30): void {
  target.rise = 0;
  target.fade = 1;
  gsap.to(target, { rise: distance, duration: 0.85, ease: 'power2.out' });
  gsap.to(target, { fade: 0, duration: 0.55, delay: 0.3, ease: 'power2.in' });
}

/** Colour flash channel for a score badge: snaps to white, eases back. */
export function gsapFlash(target: { flash: number }): void {
  gsap.killTweensOf(target, 'flash');
  target.flash = 1;
  gsap.to(target, { flash: 0, duration: 0.45, ease: 'power2.out' });
}

/** Blend two #rrggbb colours by k (0 = a, 1 = b). */
export function mixHex(a: string, b: string, k: number): string {
  const t = Math.max(0, Math.min(1, k));
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (sh: number): number => Math.round(((pa >> sh) & 255) + (((pb >> sh) & 255) - ((pa >> sh) & 255)) * t);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

/** Snap a batch of per-glyph (or per-panel) states back in, staggered. */
export function snapIn(
  targets: { off: number; a: number }[],
  opts: { stagger?: number; distance?: number; delay?: number } = {},
): void {
  const distance = opts.distance ?? 18;
  for (const t of targets) {
    gsap.killTweensOf(t);
    t.off = distance;
    t.a = 0;
  }
  gsap.to(targets, {
    off: 0,
    a: 1,
    duration: 0.55,
    ease: 'unity.snap',
    stagger: opts.stagger ?? 0.03,
    delay: opts.delay ?? 0,
  });
}

/** A modal card's live motion channels: scale, tilt and fade. */
export interface PopState {
  scale: number;
  rot: number;
  a: number;
}

export function makePop(): PopState {
  return { scale: 1, rot: 0, a: 1 };
}

/**
 * Unity-style modal entrance: the card throws in small and slightly tilted,
 * overshoots past rest on the shared back curve, then settles square. Kick
 * this the instant a popup is created; the draw pass just reads the channels.
 */
export function modalOpen(s: PopState): void {
  gsap.killTweensOf(s);
  s.scale = 0.68;
  s.rot = -0.055;
  s.a = 0;
  gsap.to(s, { scale: 1, duration: 0.5, ease: 'unity.back' });
  gsap.to(s, { rot: 0, duration: 0.56, ease: 'power3.out' });
  gsap.to(s, { a: 1, duration: 0.24, ease: 'power2.out' });
}

/** Springy dismiss: shrink, tip the other way and drop out fast. */
export function modalClose(s: PopState, onDone: () => void): void {
  gsap.killTweensOf(s);
  gsap.to(s, { scale: 0.82, duration: 0.16, ease: 'power2.in' });
  gsap.to(s, { rot: 0.03, duration: 0.16, ease: 'power2.in' });
  gsap.to(s, { a: 0, duration: 0.16, ease: 'power2.in', onComplete: onDone });
}

/** Cascade rows / buttons in: each `{k}` runs 0 -> 1 on the shared snap. */
export function staggerIn(
  targets: { k: number }[],
  opts: { stagger?: number; delay?: number } = {},
): void {
  for (const t of targets) {
    gsap.killTweensOf(t);
    t.k = 0;
  }
  gsap.to(targets, {
    k: 1,
    duration: 0.46,
    ease: 'unity.snap',
    stagger: opts.stagger ?? 0.06,
    delay: opts.delay ?? 0,
  });
}

/** Last haptic we fired, so the global feed and a button never double-buzz. */
let lastHapticAt = 0;

function fireHaptic(kind: HapticKind): void {
  lastHapticAt = performance.now();
  haptic(kind);
}

/**
 * A button press routed through GSAP land: fires the cue AND records the
 * timestamp, so Observer's global backstop knows to stay quiet this gesture.
 */
export function uiPress(strength: HapticKind = 'tap'): void {
  fireHaptic(strength);
}

/**
 * Observer-powered safety net: any pointer-down anywhere gets a tick even if
 * the widget forgot its own cue. Widgets that fire within the same gesture
 * suppress it via the timestamp guard.
 */
export function armTapHaptics(target: Element | Document = document): void {
  Observer.create({
    target,
    type: 'pointer,touch',
    tolerance: 0,
    preventDefault: false,
    onDown: () => {
      if (performance.now() - lastHapticAt < 250) return;
      fireHaptic('tap');
    },
  });
}
