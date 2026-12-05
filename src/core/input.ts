import type { BotIntent, Rect, Vec } from './types';
import { designH, designW, isPortrait, safe, view } from './viewport';

const KEYMAP: Record<number, { up: string[]; down: string[]; left: string[]; right: string[]; act: string[] }> = {
  0: { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], act: ['Space', 'KeyQ'] },
  1: { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], act: ['Enter', 'ShiftRight'] },
  2: { up: ['KeyT'], down: ['KeyG'], left: ['KeyF'], right: ['KeyH'], act: ['KeyR'] },
  3: { up: ['KeyI'], down: ['KeyK'], left: ['KeyJ'], right: ['KeyL'], act: ['KeyU'] },
};
/** Tap D-pad geometry in design units (1280x720 grid): reach and dead centre. */
export const DPAD_REACH = 150;
export const DPAD_DEAD = 22;
export const STICK_RADIUS = 64;
export const STICK_DEAD = 9;
const ACTION_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4'];

interface Pointer {
  id: number;
  player: number;
  /** Current position */
  x: number;
  y: number;
  /** Origin (where the finger first landed — joystick base) */
  sx: number;
  sy: number;
  downAt: number;
  tapped: boolean;
}

/** Per-player virtual joystick render data (read by match.ts draw). */
export interface VirtualPad {
  /** Base circle center (where finger landed) */
  bx: number;
  by: number;
  /** Knob center (current finger position, clamped to base radius) */
  kx: number;
  ky: number;
  /** Base radius in canvas units */
  radius: number;
  /** True while the action button is held */
  actDown: boolean;
  /** True on the frame the action button was pressed */
  actPressed: boolean;
  /** Zone rect for this player */
  zone: Rect;
  /** Whether the player has an active touch at all */
  active: boolean;
}

/** Stable gameplay actions; physical keys and touch gestures stay behind this contract. */
export type InputAction = 'move' | 'action';

/** Splits the play area into per-player touch zones and merges them with keyboard input. */
export class Input {
  private canvas: HTMLCanvasElement | null = null;
  private pointers = new Map<number, Pointer>();
  private active = new Map<number, Pointer>();
  private keys = new Set<string>();
  private keyPressed = new Set<string>();
  private keyReleased = new Set<string>();
  /** Wall clock of the moment each key went down, so keyboard can charge. */
  private keyDownAt = new Map<string, number>();
  private pointerPressed = new Set<number>();
  private pointerReleased = new Set<number>();
  private lastTap: Vec[] = [];
  private lastTapAt: number[] = [];
  /** CPU seats: an intent per seat, written every frame by the host. */
  private bots = new Map<number, BotIntent>();
  private botPress = new Set<number>();
  /** Seats whose action just lifted, so bots can trigger release reactions. */
  private botRelease = new Set<number>();
  /** Wall clock each bot seat's press began, feeding holdTime(). */
  private botPressAt = new Map<number, number>();
  private pressPoints: Vec[] = [];
  private touches: Vec[] = [];
  private lastTouch: Vec = { x: -1, y: -1 };
  hover: Vec = { x: -1, y: -1 };
  players = 2;
  /** Arena inset used to keep touch zones off the HUD strip. */
  topInset = 84;
  /** Set as soon as a real finger is seen; hybrid laptops start mouse-first. */
  private sawTouch = false;
  private now = 0;
  /** Set by the host while a hit-stop freezes the simulation. @see freezeEdges */
  private edgesFrozen = false;

  /**
   * True when the person is actually playing on glass: a finger has touched
   * the canvas, or the primary pointer is coarse (phone/tablet). The match HUD
   * uses this so a mouse player never gets ghost joysticks over the field.
   */
  get touch(): boolean {
    if (this.sawTouch) return true;
    return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  }

  attach(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;
    canvas.addEventListener('pointerdown', this.onDown, { passive: false });
    canvas.addEventListener('pointermove', this.onMove, { passive: false });
    canvas.addEventListener('pointerup', this.onUp, { passive: false });
    canvas.addEventListener('pointercancel', this.onCancel, { passive: false });
    canvas.addEventListener('lostpointercapture', this.onCancel, { passive: false });
    canvas.addEventListener('pointerleave', this.onLeave, { passive: false });
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  detach(): void {
    const canvas = this.canvas;
    if (!canvas) return;
    canvas.removeEventListener('pointerdown', this.onDown);
    canvas.removeEventListener('pointermove', this.onMove);
    canvas.removeEventListener('pointerup', this.onUp);
    canvas.removeEventListener('pointercancel', this.onCancel);
    canvas.removeEventListener('lostpointercapture', this.onCancel);
    canvas.removeEventListener('pointerleave', this.onLeave);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.canvas = null;
  }

  private toLocal(e: PointerEvent): Vec {
    const el = this.canvas!;
    const r = el.getBoundingClientRect();
    const v = view();
    return {
      x: (e.clientX - r.left) / v.scale,
      y: (e.clientY - r.top) / v.scale,
    };
  }

  /**
   * Tap pads, not joysticks: a tap's position around the zone centre is the
   * direction, and any tap is also the action. A drag from the touch point
   * still refines aim/steer for players who prefer it.
   */
  private zoneAt(x: number, y: number): number {
    const zones = this.zones();
    const hit = zones.findIndex((z) => x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h);
    if (hit >= 0) return hit;
    // A notch/gesture inset is not playable, so assign an edge touch to the
    // nearest zone instead of dropping the action on mobile devices.
    let nearest = 0;
    let distance = Number.POSITIVE_INFINITY;
    zones.forEach((z, i) => {
      const cx = Math.max(z.x, Math.min(z.x + z.w, x));
      const cy = Math.max(z.y, Math.min(z.y + z.h, y));
      const d = Math.hypot(x - cx, y - cy);
      if (d < distance) {
        distance = d;
        nearest = i;
      }
    });
    return nearest;
  }

  /** Returns the zone rect for a given player index. */
  zoneRect(player: number): Rect {
    return this.zones()[player] ?? this.zones()[0]!;
  }

  private onDown = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') this.sawTouch = true;
    e.preventDefault();
    try {
      this.canvas?.setPointerCapture?.(e.pointerId);
    } catch {
      /* synthetic pointer — ok */
    }
    const p = this.toLocal(e);
    this.hover = p;
    this.touches.push({ x: p.x, y: p.y });
    this.lastTouch = { x: p.x, y: p.y };
    const player = this.zoneAt(p.x, p.y);
    const ptr: Pointer = {
      id: e.pointerId,
      player,
      x: p.x,
      y: p.y,
      sx: p.x,
      sy: p.y,
      downAt: this.now,
      tapped: true,
    };
    this.pointers.set(e.pointerId, ptr);
    if (!this.active.has(player)) this.active.set(player, ptr);
    this.pointerPressed.add(player);
    this.pressPoints.push({ x: p.x, y: p.y });
    this.lastTap[player] = { x: p.x, y: p.y };
    this.lastTapAt[player] = this.now;
  };

  private onMove = (e: PointerEvent): void => {
    const local = this.toLocal(e);
    this.hover = local;
    if (e.pointerType === 'mouse') return;
    const ptr = this.pointers.get(e.pointerId);
    if (!ptr) return;
    e.preventDefault();
    ptr.x = local.x;
    ptr.y = local.y;
    if (Math.hypot(local.x - ptr.sx, local.y - ptr.sy) > 14) ptr.tapped = false;
    const act = this.active.get(ptr.player);
    if (act && act.id !== ptr.id) {
      if (![...this.pointers.values()].some((q) => q.id === act.id)) this.active.set(ptr.player, ptr);
    }
  };

  private onUp = (e: PointerEvent): void => {
    e.preventDefault();
    // A finger that lifts is no longer hovering: menus must drop their lift.
    if (e.pointerType !== 'mouse') this.hover = { x: -1, y: -1 };
    const ptr = this.pointers.get(e.pointerId);
    if (!ptr) return;
    this.pointers.delete(e.pointerId);
    if (this.active.get(ptr.player)?.id === ptr.id) this.active.delete(ptr.player);
    this.pointerReleased.add(ptr.player);
    try {
      this.canvas?.releasePointerCapture?.(e.pointerId);
    } catch {
      /* ok */
    }
  };

  /** Cancellation ends a pointer without creating a gameplay release action. */
  private onCancel = (e: PointerEvent): void => {
    e.preventDefault();
    const ptr = this.pointers.get(e.pointerId);
    if (!ptr) return;
    this.pointers.delete(e.pointerId);
    if (this.active.get(ptr.player)?.id === ptr.id) this.active.delete(ptr.player);
    try {
      this.canvas?.releasePointerCapture?.(e.pointerId);
    } catch {
      /* browser may already have released it */
    }
  };

  /** Mouse leaving is not a touch release; keep touch pointers captured. */
  private onLeave = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') this.hover = { x: -1, y: -1 };
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.repeat) return;
    if (
      ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Tab'].includes(e.code) ||
      e.code.startsWith('Digit')
    ) {
      e.preventDefault();
    }
    this.keys.add(e.code);
    this.keyPressed.add(e.code);
    if (!this.keyDownAt.has(e.code)) this.keyDownAt.set(e.code, this.now);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (this.keys.delete(e.code)) this.keyReleased.add(e.code);
    this.keyDownAt.delete(e.code);
  };

  private onBlur = (): void => {
    this.reset();
  };

  /** Clears transient input when a modal, scene switch, or app interruption occurs. */
  reset(): void {
    this.keys.clear();
    this.keyPressed.clear();
    this.keyReleased.clear();
    this.keyDownAt.clear();
    this.pointers.clear();
    this.active.clear();
    this.pointerPressed.clear();
    this.pointerReleased.clear();
    this.pressPoints.length = 0;
    this.touches.length = 0;
    this.lastTapAt.fill(-Infinity);
    this.hover = { x: -1, y: -1 };
    this.bots.clear();
    this.botPress.clear();
    this.botRelease.clear();
    this.botPressAt.clear();
  }

  /**
   * A CPU seat steers through the same accessors as a thumb, so minigames
   * never need a second code path. `null` hands the seat back. A press that
   * lifts between frames records a release edge, the way a thumb leaves glass.
   */
  setBot(player: number, intent: BotIntent | null): void {
    const prev = this.bots.get(player);
    if (prev?.press && (!intent?.press || !intent)) this.botRelease.add(player);
    if (intent?.press && !prev?.press) {
      // A CPU button is a thumb, not a held flag: pressed() must fire once on
      // the rising edge, exactly like pointerPressed for a human tap.
      this.botPress.add(player);
      this.botPressAt.set(player, this.now);
    }
    if (!intent?.press) this.botPressAt.delete(player);
    if (intent) this.bots.set(player, intent);
    else this.bots.delete(player);
  }

  /**
   * Edge-triggered action for a CPU seat, cleared with the rest of the frame.
   * The host no longer needs to call this: setBot records the rising edge.
   */
  pressBot(player: number): void {
    this.botPress.add(player);
  }

  clearBots(): void {
    this.bots.clear();
    this.botPress.clear();
    this.botRelease.clear();
    this.botPressAt.clear();
  }

  private smoothed: Vec[] = [0, 1, 2, 3].map(() => ({ x: 0, y: 0 }));

  beginFrame(dt: number): void {
    this.now += dt;
    const step = Math.min(0.05, Math.max(0, dt));
    for (let i = 0; i < 4; i++) {
      const raw = this.rawStick(i);
      const cur = this.smoothed[i]!;
      const on = raw.x !== 0 || raw.y !== 0;
      // Quick to get going, a touch slower to settle.
      const k = 1 - Math.exp(-step * (on ? 15 : 10));
      cur.x += (raw.x - cur.x) * k;
      cur.y += (raw.y - cur.y) * k;
      if (!on && Math.abs(cur.x) < 0.02 && Math.abs(cur.y) < 0.02) {
        cur.x = 0;
        cur.y = 0;
      }
    }
  }

  /**
   * While the simulation is frozen for a hit-stop the host skips the game's
   * update, so a tap landing in those frames would be flushed before anything
   * could read it. Holding the edges keeps the press alive until the next live
   * frame instead of silently eating the input at the most dramatic moment.
   */
  freezeEdges(hold: boolean): void {
    this.edgesFrozen = hold;
  }

  endFrame(): void {
    if (this.edgesFrozen) return;
    this.keyPressed.clear();
    this.keyReleased.clear();
    this.pointerPressed.clear();
    this.pointerReleased.clear();
    this.pressPoints.length = 0;
    this.touches.length = 0;
    this.botPress.clear();
    this.botRelease.clear();
  }

  /** True once the host has handed this seat to a CPU brain. */
  isBot(player: number): boolean {
    return this.bots.has(player);
  }

  /**
   * A CPU seat's thumb. While its press is held the seat owns a synthetic
   * pointer, so pull-and-release games (pool, curling, shuffleboard, slings)
   * read the same API a real finger uses. It lands where the intent's point
   * says — the middle of that seat's stretch of the field — and drags out
   * along the stick, which is exactly what a flick looks like.
   */
  private botPointer(player: number): Pointer | undefined {
    const brain = this.bots.get(player);
    if (!brain || !brain.press) return undefined;
    const z = this.zoneRect(player);
    const reach = Math.max(30, Math.min(z.w, z.h) * 0.34);
    const anchor = brain.point ?? { x: z.x + z.w / 2, y: z.y + z.h / 2 };
    const pull = brain.drag ?? 0;
    return {
      id: -1 - player,
      player,
      x: anchor.x + brain.x * reach * pull,
      y: anchor.y + brain.y * reach * pull,
      sx: anchor.x,
      sy: anchor.y,
      downAt: this.botPressAt.get(player) ?? this.now,
      tapped: brain.tap === true,
    };
  }

  primary(player: number): Pointer | undefined {
    const cpu = this.botPointer(player);
    if (cpu) return cpu;
    const all = [...this.pointers.values()].filter((p) => p.player === player);
    return this.active.get(player) ?? all[0];
  }

  /**
   * Smoothed movement vector. The raw tap field is on/off, which makes every
   * character start and stop like a switch; easing it gives a short
   * acceleration and a soft stop so movement reads as weight, not teleporting.
   */
  stick(player: number): Vec {
    if (this.bots.get(player)) return this.rawStick(player);
    const s = this.smoothed[player];
    return s ? { x: s.x, y: s.y } : { x: 0, y: 0 };
  }

  /** Tap position relative to the zone centre gives a movement vector. */
  private rawStick(player: number): Vec {
    const brain = this.bots.get(player);
    if (brain) {
      const l = Math.hypot(brain.x, brain.y);
      return l > 1 ? { x: brain.x / l, y: brain.y / l } : { x: brain.x, y: brain.y };
    }
    let x = 0;
    let y = 0;
    // Tap field: touch (or hold) anywhere in your own zone and the game moves
    // toward that spot, measured from the zone's centre. Left of centre is
    // left, above is up. No stick, no dragging, no tiny buttons.
    const z = this.zoneRect(player);
    const cx = z.x + z.w / 2;
    const cy = z.y + z.h / 2;
    const dead = Math.min(z.w, z.h) * 0.07;
    for (const p of this.pointers.values()) {
      if (p.player !== player) continue;
      const dx = p.x - cx;
      const dy = p.y - cy;
      const d = Math.hypot(dx, dy);
      if (d < dead) continue;
      x += dx / d;
      y += dy / d;
    }
    x = Math.max(-1, Math.min(1, x));
    y = Math.max(-1, Math.min(1, y));
    if (x !== 0 && y !== 0) {
      x *= Math.SQRT1_2;
      y *= Math.SQRT1_2;
    }
    const km = KEYMAP[player];
    if (km) {
      if (km.left.some((k) => this.keys.has(k))) x -= 1;
      if (km.right.some((k) => this.keys.has(k))) x += 1;
      if (km.up.some((k) => this.keys.has(k))) y -= 1;
      if (km.down.some((k) => this.keys.has(k))) y += 1;
    }
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x, y };
  }

  drag(player: number): Vec {
    const brain = this.bots.get(player);
    if (brain) {
      // A reflex seat flicks by charging its intent: the stick direction is
      // the aim, the drag number is the pulled-back fraction of a thumb's
      // reach, so games reading raw displacement see believable numbers.
      const z = this.zoneRect(player);
      const reach = Math.hypot(z.w, z.h) * 0.45;
      const k = (brain.drag ?? 0) * reach;
      return { x: brain.x * k, y: brain.y * k };
    }
    const p = this.primary(player);
    if (!p) return { x: 0, y: 0 };
    const dx = p.x - p.sx;
    const dy = p.y - p.sy;
    if (Math.hypot(dx, dy) > 16) return { x: dx, y: dy };
    // A quick tap still aims: use the offset from the pad centre.
    const z = this.zoneRect(player);
    const ox = p.x - (z.x + z.w / 2);
    const oy = p.y - (z.y + z.h / 2);
    if (Math.hypot(ox, oy) < Math.min(z.w, z.h) * 0.06) return { x: 0, y: 0 };
    return { x: ox * 0.55, y: oy * 0.55 };
  }

  aim(player: number): Vec {
    const d = this.drag(player);
    if (Math.hypot(d.x, d.y) > 10) {
      const l = Math.hypot(d.x, d.y);
      return { x: d.x / l, y: d.y / l };
    }
    return this.stick(player);
  }

  /** Held state for a continuous action. */
  actionDown(player: number, action: InputAction = 'action'): boolean {
    if (action === 'move') return Math.hypot(this.stick(player).x, this.stick(player).y) > 0.001;
    const brain = this.bots.get(player);
    if (brain) return brain.press === true;
    // Any finger in the zone is the action.
    if (this.primary(player)) return true;
    const km = KEYMAP[player];
    if (km && km.act.some((k) => this.keys.has(k))) return true;
    return this.keys.has(ACTION_KEYS[player] ?? 'F15');
  }

  /** Rising edge for a discrete action; never repeats while held. */
  actionPressed(player: number, action: InputAction = 'action'): boolean {
    if (action === 'move') return false;
    if (this.botPress.has(player)) return true;
    if (this.pointerPressed.has(player)) return true;
    return this.keyActPressed(player);
  }

  /** Falling edge for a released action. */
  actionReleased(player: number, action: InputAction = 'action'): boolean {
    if (action === 'move') return false;
    if (this.botRelease.has(player)) return true;
    if (this.pointerReleased.has(player)) return true;
    const km = KEYMAP[player];
    if (km && km.act.some((k) => this.keyReleased.has(k))) return true;
    return this.keyReleased.has(ACTION_KEYS[player] ?? 'F15');
  }

  /** Backward-compatible aliases used by the existing minigames. */
  down(player: number): boolean {
    return this.actionDown(player);
  }

  pressed(player: number): boolean {
    return this.actionPressed(player);
  }

  /** Keyboard action for one seat, with no CPU and no pointer involved. */
  private keyActPressed(player: number): boolean {
    const km = KEYMAP[player];
    if (km && km.act.some((k) => this.keyPressed.has(k))) return true;
    return this.keyPressed.has(ACTION_KEYS[player] ?? 'F15');
  }

  released(player: number): boolean {
    return this.actionReleased(player);
  }

  holdTime(player: number): number {
    // CPU seats charge from the frame their driver pushed the button down.
    const brain = this.bots.get(player);
    if (brain) {
      if (!brain.press) return 0;
      const at = this.botPressAt.get(player);
      return at !== undefined ? this.now - at : 0;
    }
    const p = this.primary(player);
    if (p) return this.now - p.downAt;
    // Keyboard players charge the same way a thumb does: measured from the
    // frame the key went down, not a constant "already held" sentinel.
    const km = KEYMAP[player];
    const codes = [...(km ? km.act : []), ACTION_KEYS[player] ?? 'F15'];
    let held = 0;
    for (const code of codes) {
      const at = this.keyDownAt.get(code);
      if (at !== undefined) held = Math.max(held, this.now - at);
    }
    return held;
  }

  isTap(player: number): boolean {
    const brain = this.bots.get(player);
    if (brain) return brain.tap === true;
    const p = this.primary(player);
    return !!p && p.tapped && Math.hypot(p.x - p.sx, p.y - p.sy) < 14;
  }

  tapPoint(player: number): Vec {
    const brain = this.bots.get(player);
    if (brain?.point) return brain.point;
    const p = this.primary(player);
    if (p) return { x: p.x, y: p.y };
    return this.lastTap[player] ?? { x: designW() / 2, y: designH() / 2 };
  }

  pointerAt(player: number): Pointer | undefined {
    return this.primary(player);
  }

  allPointers(): { x: number; y: number }[] {
    return [...this.pointers.values()].map((p) => ({ x: p.x, y: p.y }));
  }

  /** Pointers that touched the glass this frame, in local coordinates. */
  touchesThisFrame(): Vec[] {
    return this.touches;
  }

  /** Where the last finger landed this run of the app — used for tap ripples. */
  get lastTouchPoint(): Vec {
    return this.lastTouch;
  }

  /** Earliest press point this frame, wherever it landed. */
  firstTouch(): Vec | undefined {
    return this.pressPoints[0];
  }

  pressedIn(r: Rect): boolean {
    return this.pressPoints.some((p) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
  }

  lastPress(): Vec | undefined {
    return this.pressPoints[this.pressPoints.length - 1];
  }

  /** Human input only: a CPU tapping must never skip a screen or a card. */
  anyPressed(): boolean {
    if (this.pointerPressed.size > 0) return true;
    if (this.keyPressed.has('Enter') || this.keyPressed.has('Space') || this.keyPressed.has('Escape')) return true;
    for (let i = 0; i < 4; i++) if (this.keyActPressed(i)) return true;
    return false;
  }

  escapePressed(): boolean {
    return this.keyPressed.has('Escape');
  }

  /** Region used by the current player count for on-screen pad hints. */
  zones(): Rect[] {
    const n = this.players;
    const scale = view().scale || 1;
    const inset = safe();
    const left = inset.left / scale;
    const right = inset.right / scale;
    const top = isPortrait() ? inset.top / scale : this.topInset;
    const bottom = inset.bottom / scale;
    const w = Math.max(1, designW() - left - right);
    const h = Math.max(1, designH() - top - bottom);
    if (n <= 1) return [{ x: 0, y: top, w, h }];
    if (n === 2) {
      return [
        { x: left, y: top, w: w / 2, h },
        { x: left + w / 2, y: top, w: w / 2, h },
      ];
    }
    if (n === 3) {
      return [
        { x: left, y: top, w, h: h / 2 },
        { x: left, y: top + h / 2, w: w / 2, h: h / 2 },
        { x: left + w / 2, y: top + h / 2, w: w / 2, h: h / 2 },
      ];
    }
    return [
      { x: left, y: top, w: w / 2, h: h / 2 },
      { x: left + w / 2, y: top, w: w / 2, h: h / 2 },
      { x: left, y: top + h / 2, w: w / 2, h: h / 2 },
      { x: left + w / 2, y: top + h / 2, w: w / 2, h: h / 2 },
    ];
  }

  /**
   * Returns the touch-zone geometry for each player. No pad is drawn on screen
   * any more — the zone itself is the control.
   */
  virtualPads(): VirtualPad[] {
    const result: VirtualPad[] = [];
    for (let i = 0; i < this.players; i++) {
      const zone = this.zoneRect(i);
      const ptr = this.primary(i);
      const actPressed = this.pointerPressed.has(i);
      const radius = Math.max(18, Math.min(zone.w * 0.12, zone.h * 0.2, 48));
      const bx = zone.x + zone.w / 2;
      const by = zone.y + zone.h / 2;
      const kx = ptr ? Math.max(zone.x, Math.min(zone.x + zone.w, ptr.x)) : bx;
      const ky = ptr ? Math.max(zone.y, Math.min(zone.y + zone.h, ptr.y)) : by;
      result.push({
        bx,
        by,
        kx,
        ky,
        radius,
        actDown: this.down(i),
        actPressed,
        zone,
        active: !!ptr,
      });
    }
    return result;
  }

  /** Where a seat's tap D-pad (or action button) sits, shared with the drawing code. */
  dockCenter(player: number): Vec {
    const z = this.zoneRect(player);
    return {
      x: z.x + Math.min(Math.max(z.w * 0.24, 110), 170),
      y: z.y + z.h - Math.min(Math.max(z.h * 0.26, 110), 150),
    };
  }

  /** Live finger state per human seat, used to draw the floating stick. */
  touchPads(): { player: number; ox: number; oy: number; x: number; y: number; held: number }[] {
    const out: { player: number; ox: number; oy: number; x: number; y: number; held: number }[] = [];
    for (const p of this.pointers.values()) {
      if (this.bots.has(p.player)) continue;
      out.push({ player: p.player, ox: p.sx, oy: p.sy, x: p.x, y: p.y, held: this.now - p.downAt });
    }
    return out;
  }
}
