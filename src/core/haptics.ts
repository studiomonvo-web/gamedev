/**
 * Tiny vibration wrapper. Android WebView exposes the Vibration API, so the
 * APK gets physical feedback without another native plugin.
 *
 * Two rules keep it feeling like a controller rather than a bug:
 *  - a cooldown stops a stream of taps from turning into one long buzz, and
 *  - a bigger cue always wins over the tail of a smaller one, so a wreck is
 *    never swallowed by the coin that was picked up a frame earlier.
 */
export type HapticKind = 'tap' | 'light' | 'medium' | 'heavy' | 'bump' | 'success' | 'warning';

const PATTERNS: Record<HapticKind, number | number[]> = {
  tap: 8,
  light: 12,
  medium: 22,
  heavy: [0, 34, 26, 44],
  bump: [0, 18, 14, 22],
  success: [0, 24, 32, 24, 32, 60],
  warning: [0, 18, 42, 18],
};

/** How hard each cue hits — used to decide which one survives a collision. */
const WEIGHT: Record<HapticKind, number> = {
  tap: 0,
  light: 1,
  bump: 1,
  medium: 2,
  warning: 2,
  heavy: 3,
  success: 3,
};

/** Minimum gap between two cues of the same weight. */
const GAP_MS = 45;

let enabled = true;
let lastAt = -Infinity;
let lastWeight = -1;

/** Haptics follow the sound switch: a silent game should also be a still one. */
export function setHaptics(on: boolean): void {
  enabled = on;
  if (!on) lastAt = -Infinity;
}

export function haptic(kind: HapticKind = 'tap'): void {
  if (!enabled) return;
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const weight = WEIGHT[kind];
  if (now - lastAt < GAP_MS && weight <= lastWeight) return;
  lastAt = now;
  lastWeight = weight;
  try {
    navigator.vibrate(PATTERNS[kind]);
  } catch {
    /* vibration unsupported or blocked — silent no-op */
  }
}

/** Impact-sized cue: 1 = a solid bump, 3 = a car wreck. */
export function hapticImpact(strength = 1): void {
  haptic(strength >= 2.5 ? 'heavy' : strength >= 1.4 ? 'medium' : 'bump');
}
