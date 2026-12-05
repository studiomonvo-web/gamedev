import { Assets } from './assets';
import { CARD_ART, drawCardArt } from '../ui/card-art';
import { UI_COL, drawDisc } from './art';
import { Sfx } from './audio';
import { bestScore, recordBest } from './best';
import { C, GAME_FONT, roundRect, textOutline } from './draw';
import { gsapFlash, makePop, modalOpen, popFloat, popScale, staggerIn, unitySnap, type PopState } from './gsap-fx';
import { Fx } from './fx';
import { haptic } from './haptics';
import { Input } from './input';
import {
  Punch,
  easeOutBack,
  easeOutQuint,
  sparkle,
} from './juice';
import {
  P,
  PLAYER,
  TYPE_COLOR,
  TYPE_OF,
  button as chunkyButton,
  dark,
  backdrop,
  drawIcon,
  fitSize,
  glow,
  label,
  panel,
  roundButton,
  scrim,
  tileColor,
  title,
  typeBadge,
  type IconKind,
} from './ui234';
import { makeRng } from './rng';
import { zones as seatZones } from '../games/shared';
import { PLAYER_COLORS } from './types';
import { setVisualScale } from '../games/shared';
import { lessonGameTitle, setActiveLesson, type Lesson } from './lesson';
import type { BotIntent, GameDef, GameEnv, GameMode, MiniGame, PlayerSlot, Rect, RoundOutcome, Vec } from './types';
import { designArena, designH, designW, isPortrait, safe, view } from './viewport';

export interface Scene {
  enter?(): void;
  exit?(): void;
  resize?(): void;
  update(dt: number): void;
  draw(g: CanvasRenderingContext2D): void;
}

export interface MatchConfig {
  def: GameDef;
  players: PlayerSlot[];
  seed: number;
  /** Missing means a local party round, which is what tests and cups use. */
  mode?: GameMode;
  cupInfo?: { round: number; total: number };
  /** NookPlay Belajar: the curriculum level this round teaches, if any. */
  lesson?: Lesson | null;
  onDone(outcome: RoundOutcome): void;
  onQuit(): void;
}

const FRAME_COLORS = ['#5a3fc0', '#3b63c9', '#a63b6e', '#2f8f7a', '#b1662a', '#8a45b8', '#2d7f9b'];

/** Per-seat memory for the generic reflex rival (see MatchScene.reflexInput). */
interface ReflexState {
  /** Private clock, seconds since the seat was created. */
  t: number;
  /** Current wander heading, a unit vector (eased toward target). */
  dir: Vec;
  /** Where the heading wants to be; re-rolled on a beat. */
  target: Vec;
  nextDir: number;
  /** When the next tap / hold / flick cycle may begin. */
  nextAct: number;
  /** End of the gesture in flight (0 while idle). */
  actEnd: number;
  /** Swipe seats alternate their jab sides. */
  side: number;
  /** Flick seats: when the next wind-up may start. */
  wait: number;
  /** Flick seats: charge progress 0..1, 0 while resting. */
  charge: number;
  /** Flick seats: heading locked while charging. */
  aim: Vec;
  /** Landing spot of the gesture in flight, inside the seat's zone. */
  tapX: number;
  tapY: number;
}
/** How long the "3 2 1 GO" beat runs. */
const COUNTDOWN_LEN = 3.05;
const INTRO_MIN = 0.32;
/** How long the intro card sits before it auto-rolls on, unattended. */
const INTRO_AUTO = 2.4;
/** How long a number must sit still before it is announced as a point. */
const SETTLE_LEN = 0.14;
/** Beyond this a change is a meter recalibrating, not a scoring event. */
const MAX_EVENT_DELTA = 24;

class RoundEnv implements GameEnv {
  arena: Rect = designArena();
  elapsed = 0;
  timeLeft: number;
  private hint = '';
  private finished = false;
  private outcome: RoundOutcome | null = null;

  constructor(
    readonly input: Input,
    readonly players: PlayerSlot[],
    readonly rng: ReturnType<typeof makeRng>,
    readonly audio: Sfx,
    readonly assets: Assets,
    readonly fx: Fx,
    duration: number,
    private readonly onFinish: (o: RoundOutcome) => void,
  ) {
    this.timeLeft = duration;
  }

  get over(): boolean {
    return this.finished;
  }

  setHint(text: string): void {
    // Each minigame supplies its own short control/objective line. Keep it on
    // the HUD during play so the action remains understandable after intro.
    this.hint = text.trim();
  }

  get hintText(): string {
    return this.hint;
  }

  finish(outcome: RoundOutcome): void {
    if (this.finished) return;
    this.finished = true;
    this.outcome = outcome;
    this.onFinish(outcome);
  }

  getOutcome(): RoundOutcome | null {
    return this.outcome;
  }

  drawPlayerToken(g: CanvasRenderingContext2D, index: number, x: number, y: number, r: number, angle = 0): void {
    drawDisc(this.assets, g, index, x, y, r, angle, String(index + 1));
  }
}

/** A game is a short series: first to two round wins, never more than three rounds. */
const SERIES_WIN = 2;
const SERIES_MAX = 3;

/** Tap games that read where the thumb lands rather than just that it landed. */
const TARGET_GAMES = new Set([
  'handgrab',
  'matchpair',
  'memory',
  'pianomemory',
  'lightsout',
  'shape',
  'beecount',
  'croc',
  'knife',
  'paint',
]);

export class MatchScene implements Scene {
  private roundNo = 1;
  private wins = [0, 0, 0, 0];
  private game: MiniGame;
  private env: RoundEnv;
  private phase: 'intro' | 'countdown' | 'play' | 'timeup' | 'result' = 'intro';
  private timer = 0;
  private countdownT = 0;
  /** Beat between the final whistle and the result card. */
  private timeUpT = 0;
  private timeUpLabel = "TIME'S UP!";
  private lastCount = 9;
  private resultT = 0;
  private paused = false;
  /** Modal channels for the pause card: spring-in + per-button cascade. */
  private pauseT = 0;
  private pausePop: PopState = makePop();
  private pauseBtnK: { k: number }[] = [0, 1, 2].map(() => ({ k: 1 }));
  private outcome: RoundOutcome | null = null;
  private resultShown = false;
  /** True once the 10 s warning sound has played. */
  private warnedTime = false;
  private warnedBeat = -1;
  /** Drives the elastic pop of each countdown digit. */
  private digitPunch = new Punch();
  private resultPunch = new Punch();
  /** Rising edge of the score badge pokes. */
  private badgeFlash = [0, 0, 0, 0];
  private lastScores = [0, 0, 0, 0];
  /** When each badge last moved, so meter scores do not spam the popups. */
  private lastScoreAt = [-9, -9, -9, -9];
  /** Consecutive scoring beats per seat — turns a rally into a combo. */
  private streak = [0, 0, 0, 0];
  private streakAt = [-9, -9, -9, -9];
  /** True once the badge baseline has been taken from a live round. */
  private baselined = false;
  /**
   * Per-seat score tracking. `age` is how long the number has sat still and
   * `run` how many frames in a row it has been moving; a run of several is a
   * live meter (ring pressure, lap progress), which is mirrored quietly instead
   * of being announced as a point.
   */
  private settle = Array.from({ length: 4 }, () => ({ value: 0, age: 0, run: 0, meter: false }));
  private introPunch = new Punch();
  /** Floating +1 / -1 calls that rise off the score badges. */
  private scorePops: { player: number; text: string; t: number; color: string; rise: number; fade: number }[] = [];
  /** GSAP-driven per-badge springs: scale overshoot and colour flash. */
  private scoreFx = Array.from({ length: 4 }, () => ({ scale: 1, flash: 0 }));
  /** Paced confetti rain during the result card. */
  private confettiT = 0;
  /** How long the current goal hint has been on screen. */
  private hintT = 0;
  private lastHint = '';
  /** Four menu icons that peek in from the corners during the intro. */
  /** Solo challenge: the mark to beat, plus what this run scored against it. */
  private bestMark: number | null = null;
  private bestRun: { best: number; record: boolean; score: number; prev: number | null } | null = null;

  constructor(
    private cfg: MatchConfig,
    private input: Input,
    private audio: Sfx,
    private assets: Assets,
    private fx: Fx,
  ) {
    setVisualScale(cfg.def.id);
    setActiveLesson(cfg.lesson ?? null, cfg.def.id);
    this.game = cfg.def.create();
    this.env = this.makeEnv(cfg.seed);
  }

  private makeEnv(seed: number): RoundEnv {
    return new RoundEnv(
      this.input,
      this.cfg.players,
      makeRng(seed),
      this.audio,
      this.assets,
      this.fx,
      this.cfg.def.duration,
      (o) => {
        this.outcome = o;
      },
    );
  }

  enter(): void {
    // Versus and solo rounds hand the whole glass to one thumb, so the touch
    // zones must not be split four ways behind a single human.
    this.input.players = this.mode === 'local' ? this.cfg.players.length : 1;
    this.input.clearBots();
    this.bestMark = this.mode === 'solo' ? bestScore(this.cfg.def.id) : null;
    this.bestRun = null;
    this.resize();
    this.phase = 'intro';
    this.timer = 0;
    this.paused = false;
    this.timeUpT = 0;
    this.lastScoreAt = [-9, -9, -9, -9];
    this.baselined = false;
    this.introPunch.kick(0.5, 0.45);
    this.audio.startMusic(this.musicProfile());
  }

  resize(): void {
    this.env.arena = designArena();
    const scale = view().scale || 1;
    // The playfield is full-bleed now, so touch zones cover the whole glass
    // instead of starting below the HUD.
    this.input.topInset = isPortrait() ? 0 : safe().top / scale;
  }

  exit(): void {
    setActiveLesson(null);
    this.audio.stopMusic();
    this.input.reset();
  }

  // ---------------------------------------------------------------- control

  private get mode(): GameMode {
    return this.cfg.mode ?? 'local';
  }

  /** Seat 0 is always the phone; every other seat is a rival with a brain. */
  private driveBots(dt: number): void {
    if (this.mode !== 'bot') return;
    // The opening beat: rivals settle into stance for a breath after GO, so a
    // round never opens with a blindside tackle nobody can react to.
    const engage = Math.min(1, 0.2 + this.env.elapsed / 0.9);
    const engaged = this.env.elapsed > 0.7;
    // Flick games need a thumb with a home: the middle of the seat's own
    // stretch of the field, so its pull starts where that player would sit.
    const flick = this.cfg.def.control === 'drag' || this.cfg.def.control === 'aim';
    const lanes = flick ? seatZones(this.env.arena, this.cfg.players.length) : [];
    for (let i = 1; i < this.cfg.players.length; i++) {
      let intent = this.game.bot?.(i) ?? this.reflexInput(i, dt);
      if (intent) {
        intent.x *= engage;
        intent.y *= engage;
        if (!engaged) intent = { ...intent, press: false, tap: false, drag: 0 };
        if (flick && !intent.point) {
          const lane = lanes[i] ?? this.env.arena;
          intent = { ...intent, point: { x: lane.x + lane.w / 2, y: lane.y + lane.h / 2 } };
        }
      }
      // setBot records the rising edge itself, so a held CPU press is not a
      // machine gun of pressed() events for every gameplay trigger.
      this.input.setBot(i, intent);
    }
  }

  // ------------------------------------------------------------ reflex seats

  /**
   * Generic opponent: a thumb with a beat. Games with an honest brain get
   * first call; everything else gets aheading that settles and adjusts, taps
   * that land on believable beats, and flicks that wind up before release —
   * enough that a CPU rival always moves, reacts and can lose honestly.
   */
  private reflexInput(i: number, dt: number): BotIntent {
    // Aim inside the seat's own stretch of the field: per-seat games split
    // the arena exactly this way, so the CPU taps its own board instead of a
    // random spot on someone else's half.
    const zone = seatZones(this.env.arena, this.cfg.players.length)[i] ?? this.input.zoneRect(i);
    let s = this.reflex.get(i);
    if (!s) {
      s = {
        t: 0,
        dir: { x: 0, y: 0 },
        target: { x: 0, y: 0 },
        nextDir: 0,
        nextAct: 0.5 + i * 0.23,
        actEnd: 0,
        side: i % 2 === 0 ? 1 : -1,
        wait: 0.9 + i * 0.31,
        charge: 0,
        aim: { x: 1, y: 0 },
        tapX: zone.x + zone.w / 2,
        tapY: zone.y + zone.h * 0.4,
      };
      this.reflex.set(i, s);
    }
    s.t += dt;
    const control = this.cfg.def.control;
    // Stable per-(time, channel) noise: decisions re-roll without rng state.
    const beat = (k: number): number => {
      const v = Math.sin(s!.t * 12.9898 + k * 78.233 + (i + 1) * 41.17 + this.cfg.seed * 0.73);
      return v - Math.floor(v);
    };

    // --- steering: settle on a heading for a while, then adjust. Idle windows
    // keep the rival from vibrating like a stuck machine, and the heading
    // eases toward its target instead of snapping frame to frame.
    if (s.t >= s.nextDir) {
      if (beat(1) < 0.14 && control !== 'swipe') {
        s.target = { x: 0, y: 0 };
      } else {
        const a = beat(2) * Math.PI * 2;
        // A seat on the left half leans right, and the reverse: rivals close
        // the gap instead of circling their own corner forever.
        const lean = zone.x + zone.w / 2 < designW() / 2 ? 0.4 : -0.4;
        const tx = Math.cos(a) + lean;
        const ty = Math.sin(a) * 0.85;
        const l = Math.hypot(tx, ty) || 1;
        s.target = { x: tx / l, y: ty / l };
      }
      s.nextDir = s.t + 0.7 + beat(3) * 1.1;
    }
    if (control === 'swipe') {
      s.dir = { ...s.target };
    } else {
      const ease = Math.min(1, dt * 5.5);
      let x = s.dir.x + (s.target.x - s.dir.x) * ease;
      let y = s.dir.y + (s.target.y - s.dir.y) * ease;
      const l = Math.hypot(x, y);
      if (l > 1) {
        x /= l;
        y /= l;
      }
      s.dir = { x, y };
    }

    let press = false;
    let tap = false;
    let point: Vec | undefined;
    let drag: number | undefined;

    if (control === 'drag' || control === 'aim') {
      // Flick games: rest, wind up while holding, then let go — much like a
      // real thumb playing pocket balls or a shuffle puck.
      if (s.charge > 0) {
        s.charge += dt / (0.55 + beat(4) * 0.45);
        s.aim = s.dir;
        drag = Math.min(0.9, 0.35 + Math.min(1, s.charge) * 0.55);
        press = s.charge < 1;
        if (s.charge >= 1) {
          s.charge = 0;
          s.wait = s.t + 0.5 + beat(5) * 0.9;
        }
      } else if (s.t >= s.wait) {
        s.charge = dt * 2;
        s.aim = s.dir;
      }
    } else if (s.actEnd > s.t) {
      // A gesture still in flight: the jab or the squeeze is being held.
      press = true;
      tap = control !== 'hold';
      point = { x: s.tapX, y: s.tapY };
    } else if (s.t >= s.nextAct) {
      // New gesture: tap games jab, hold games squeeze, swipes flip sides.
      // The landing spot stays inside the seat's own zone on purpose.
      if (control === 'swipe') {
        s.side = -s.side;
        s.dir = { x: s.side, y: 0 };
      }
      const dur = control === 'hold' ? 0.4 + beat(6) * 0.75 : 0.09;
      s.actEnd = s.t + dur;
      s.nextAct = s.t + dur + (control === 'hold' ? 0.5 : 0.34) + beat(7) * 0.6;
      s.tapX = zone.x + zone.w * (0.22 + beat(8) * 0.56);
      s.tapY = zone.y + zone.h * (0.2 + beat(9) * 0.6);
      press = true;
      tap = control !== 'hold';
      point = { x: s.tapX, y: s.tapY };
    }

    return { x: s.dir.x, y: s.dir.y, press, tap, point, drag };
  }

  private beginCountdown(): void {
    this.phase = 'countdown';
    this.countdownT = 0;
    this.lastCount = 9;
    this.warnedBeat = -1;
    this.reflex.clear();
    this.introPunch.kick(0.35, 0.3);
    this.audio.whoosh();
    this.game.start(this.env);
  }

  private restart(): void {
    this.input.reset();
    this.fx.clear();
    this.outcome = null;
    this.bestRun = null;
    this.resultShown = false;
    this.warnedTime = false;
    this.warnedBeat = -1;
    this.lastScores = [0, 0, 0, 0];
    this.lastScoreAt = [-9, -9, -9, -9];
    this.baselined = false;
    for (const s of this.settle) {
      s.value = 0;
      s.age = 0;
      s.run = 0;
      s.meter = false;
    }
    this.streak = [0, 0, 0, 0];
    this.streakAt = [-9, -9, -9, -9];
    this.scorePops = [];
    this.badgeFlash = [0, 0, 0, 0];
    for (const f of this.scoreFx) {
      f.scale = 1;
      f.flash = 0;
    }
    this.hintT = 0;
    this.lastHint = '';
    this.timeUpT = 0;
    this.game = this.cfg.def.create();
    this.env = this.makeEnv(this.cfg.seed + 7);
    this.beginCountdown();
  }

  /** Per-seat brain state for games without their own bot(): see reflexInput. */
  private reflex = new Map<number, ReflexState>();

  update(dt: number): void {
    // A background tab or Android resume can deliver a huge frame delta. Do
    // not let one late frame teleport bodies, burn the round timer, or skip a
    // tap window; the next frames will catch up safely.
    const frameDt = Math.min(0.05, Math.max(0, Number.isFinite(dt) ? dt : 0));
    this.input.beginFrame(frameDt);
    this.fx.update(frameDt);
    // A freeze must not swallow a thumb tap: hold the press edges until the next
    // live frame can consume them, then flush as usual.
    this.input.freezeEdges(this.phase === 'play' && this.fx.hitStopTimer > 0);
    this.digitPunch.update(frameDt);
    this.resultPunch.update(frameDt);
    this.introPunch.update(frameDt);
    for (let i = 0; i < 4; i++) this.badgeFlash[i] = Math.max(0, this.badgeFlash[i]! - frameDt * 2.6);

    if (this.phase === 'result') {
      this.updateResult(frameDt);
      this.input.endFrame();
      return;
    }

    // The final whistle gets its own beat: play is frozen, the banner lands,
    // and only then does the card slide in.
    if (this.phase === 'timeup') {
      this.timeUpT += frameDt;
      if (this.timeUpT >= 0.62) this.startResult();
      this.input.endFrame();
      return;
    }

    if (this.paused) {
      this.updatePaused(frameDt);
      this.input.endFrame();
      return;
    }

    const pauseRect = this.pauseButton();
    if (this.input.pressedIn(pauseRect) || this.input.escapePressed()) {
      this.paused = true;
      this.pauseT = 0;
      modalOpen(this.pausePop);
      staggerIn(this.pauseBtnK, { delay: 0.1 });
      this.audio.click();
      haptic('tap');
      this.input.reset();
      this.input.endFrame();
      return;
    }

    if (this.phase === 'intro') {
      this.timer += frameDt;
      const go = this.introButton();
      const hit = this.input.pressedIn(go);
      // A tap skips the card immediately. Unattended runs still roll on, but
      // only after the whole how-to panel has actually had time to be read.
      if (this.timer > INTRO_MIN && (hit || this.input.anyPressed() || this.timer > INTRO_AUTO)) {
        this.audio.click();
        if (hit) haptic('tap');
        // Ripple exactly where the thumb landed, so the tap feels physical.
        const at = this.input.firstTouch() ?? { x: go.x + go.w / 2, y: go.y + go.h / 2 };
        this.fx.shock(at.x, at.y, '#ffffff', 46);
        this.fx.sparkle(at.x, at.y, C.gold, 8, 190);
        haptic('medium');
        this.beginCountdown();
      }
      this.input.endFrame();
      return;
    }

    if (this.phase === 'countdown') {
      this.countdownT += frameDt;
      const n = 3 - Math.floor(this.countdownT);
      if (n !== this.lastCount) {
        this.lastCount = n;
        this.audio.countdown(n);
        this.digitPunch.kick(n === 0 ? 0.75 : 0.5, n === 0 ? 0.4 : 0.3);
        // Each beat pushes the camera, so the countdown is felt in the hand.
        this.fx.punch(n === 0 ? 0.05 : 0.016);
        if (n === 0) {
          this.fx.flash('#ffffff', 0.18);
          this.fx.shake(7);
          this.fx.shock(designW() / 2, designH() / 2, C.gold, 96);
          haptic('heavy');
        } else {
          haptic('light');
        }
      }
      if (this.countdownT >= COUNTDOWN_LEN) this.phase = 'play';
      this.input.endFrame();
      return;
    }

    if (this.phase === 'play') this.updatePlay(frameDt);
    this.input.endFrame();
  }

  private updatePlay(dt: number): void {
    // The shared input layer owns pointer capture and zone mapping. Keeping
    // the feedback here avoids duplicate touch/mouse listeners and makes every
    // minigame feel responsive even when its own mechanic is quiet.
    const live = this.fx.hitStopTimer <= 0;
    if (live && this.input.anyPressed()) {
      this.audio.tap();
      // Every touch answers in the hand, not just on the glass.
      haptic('tap');
      // One loud ripple per finger, in the colour of the seat it landed in.
      const zs = this.input.zones();
      for (const at of this.input.touchesThisFrame()) {
        let col = '#fff6c7';
        for (let zi = 0; zi < zs.length; zi++) {
          const z = zs[zi]!;
          if (at.x >= z.x && at.x <= z.x + z.w && at.y >= z.y && at.y <= z.y + z.h) {
            col = this.cfg.players[zi]?.color ?? col;
            break;
          }
        }
        this.fx.ring(at.x, at.y, col, 34);
        this.fx.ring(at.x, at.y, '#ffffff', 16);
        this.fx.burst(at.x, at.y, col, 7, 170);
        this.fx.punch(0.004);
      }
    }
    // A thumb dragging leaves a coloured comet behind the knob.
    if (live && this.mode !== 'solo' || live) {
      for (const tp of this.input.touchPads()) {
        const moved = Math.hypot(tp.x - tp.ox, tp.y - tp.oy);
        if (moved > 10) this.fx.trail(tp.x, tp.y, this.cfg.players[tp.player]?.color ?? '#ffffff', 7, 0.28);
      }
    }
    for (let i = 0; i < this.cfg.players.length; i++) {
      if (live && this.input.released(i)) this.audio.release();
    }
    this.env.elapsed += dt;
    this.env.timeLeft = Math.max(0, this.cfg.def.duration - this.env.elapsed);
    const secs = Math.ceil(this.env.timeLeft);
    if (this.env.timeLeft <= 10 && !this.warnedTime) {
      this.warnedTime = true;
      this.audio.timeWarn();
      // The clock edge colours instead of the camera kicking: a periodic shake
      // every second makes the dying seconds unplayable, and the timer already
      // pulses on its own.
      this.fx.vignette(designW() / 2, designH() / 2, '#ff5a4a', 0.7);
    }
    // Heartbeat pulse in the dying seconds — tells players the clock is real.
    if (this.env.timeLeft <= 5 && secs !== this.warnedBeat) {
      this.warnedBeat = secs;
      this.audio.heartbeat(0.9 + (5 - secs) * 0.12);
      this.fx.vignette(designW() / 2, designH() / 2, '#ff5a4a', 0.5 + (5 - secs) * 0.18);
    }
    try {
      // A short hit-stop freezes play for a few frames. Running the simulation
      // through it is what makes an explosion or a goal feel like it connected.
      if (this.fx.hitStopTimer <= 0) {
        this.driveBots(dt);
        this.game.update(dt);
      }
    } catch (err) {
      console.error(`[nookplay] ${this.cfg.def.id} update`, err);
    }
    // Score-badge pops give instant feedback that a point landed. A minigame's
    // score entry is very often a live meter (ring pressure, lap progress,
    // credits), so a change is only announced once the number has settled, and
    // the baseline is taken on the first play frame — a meter opens at its own
    // value, not at zero, otherwise every round starts by shouting "+1000".
    if (!this.baselined) {
      this.baselined = true;
      // A game that declares its score as a meter is never announced at all;
      // the rest are guarded by the settle window and the moving-run tell.
      const declared = this.game.scoreMeter === true;
      for (let i = 0; i < this.cfg.players.length; i++) {
        const s = Math.round(this.game.scores[i] ?? 0);
        this.lastScores[i] = s;
        const st = this.settle[i]!;
        st.value = s;
        st.age = 0;
        st.run = 0;
        st.meter = declared;
      }
    }
    const now = this.env.elapsed;
    for (let i = 0; i < this.cfg.players.length; i++) {
      const st = this.settle[i]!;
      const s = Math.round(this.game.scores[i] ?? 0);
      if (s !== st.value) {
        st.value = s;
        st.age = 0;
        // Moving on several frames in a row is the tell of a live meter: keep
        // mirroring the number on the badge, but never treat it as a point.
        if (++st.run >= 4) st.meter = true;
        if (st.meter) this.lastScores[i] = s;
        continue;
      }
      st.run = 0;
      if (st.meter) {
        this.lastScores[i] = s;
        continue;
      }
      const prev = this.lastScores[i] ?? 0;
      if (s === prev) continue;
      st.age += dt;
      if (st.age < SETTLE_LEN) continue;
      const delta = s - prev;
      this.lastScores[i] = s;
      if (Math.abs(delta) > MAX_EVENT_DELTA) continue;
      const quiet = now - (this.lastScoreAt[i] ?? -9);
      this.lastScoreAt[i] = now;
      if (quiet < 0.2) continue;
      // Whether a swing helps or hurts belongs to the game, not to the sign of
      // the number: in golf an extra stroke is a loss dressed up as +1.
      const better = this.game.higherIsBetter ? delta > 0 : delta < 0;
      const tint = better ? C.gold : '#ff9a9a';
      this.badgeFlash[i] = 1;
      // GSAP owns the badge spring and colour flash; the draw pass just reads.
      popScale(this.scoreFx[i]!, Math.min(2, Math.abs(delta)));
      gsapFlash(this.scoreFx[i]!);
      // Streaks: points landing inside the same beat chain into a callout, so
      // a rally reads as escalation instead of a stream of identical +1s.
      const chained = better && quiet < 1.5;
      const streak = better ? (chained ? Math.min(9, (this.streak[i] ?? 0) + 1) : 1) : 0;
      this.streak[i] = streak;
      this.streakAt[i] = now;
      this.scorePops.push({
        player: i,
        text: streak >= 2 ? `+${delta} x${streak}` : `${delta > 0 ? '+' : ''}${delta}`,
        t: 0,
        color: streak >= 4 ? '#ff9ae0' : better ? '#ffe37a' : '#ff9a9a',
        rise: 0,
        fade: 1,
      });
      popFloat(this.scorePops[this.scorePops.length - 1]!);
      if (this.scorePops.length > 10) this.scorePops.shift();
      const r = this.scoreRect(i);
      const bx = r.x + r.w / 2;
      const by = r.y + r.h / 2;
      // Scoring is the loudest beat a party game has — amplify it centrally so
      // every minigame lands a goal with real weight, escalating with the streak.
      this.fx.sparkle(bx, by, tint, 6 + streak * 2, 110 + streak * 18);
      this.fx.ring(bx, by, tint, 16 + streak * 3);
      this.fx.punch(0.01 + Math.min(0.03, Math.abs(delta) * 0.006) + streak * 0.004);
      this.fx.flash(tint, Math.min(0.4, 0.12 + streak * 0.05));
      this.fx.shock(bx, by, tint, 46 + streak * 6);
      this.fx.burst(bx, by, tint, 10 + streak * 2, 240);
      this.fx.shake((better ? 4 : 6) + streak);
      this.fx.hitStop(better ? 0.035 : 0.05);
      if (streak >= 5) this.fx.confetti(designW() / 2, designH() * 0.3, 30);
      if (streak >= 3) {
        this.audio.combo(streak);
        this.fx.shake(3 + streak);
      } else if (better) {
        this.audio.point();
      } else {
        this.audio.err();
      }
      // A rally of 3+ or a swing big enough to change the round gets a freeze
      // tick, so the hit has a punctuation beat instead of blurring past.
      if (streak >= 3) this.fx.hitStop(0.04);
      if (Math.abs(delta) >= 3 && quiet > 0.8) {
        this.fx.impact(bx, by, { strength: 1.7 + streak * 0.1, color: tint, freeze: 0.06, flash: 0.32 });
      }
      haptic(better ? (streak >= 3 ? 'medium' : 'light') : 'warning');
    }
    for (const pop of this.scorePops) pop.t += dt;
    this.scorePops = this.scorePops.filter((pop) => pop.t < 0.9);
    // A streak that goes quiet expires, so the tag never lies about the rally.
    for (let i = 0; i < 4; i++) {
      if ((this.streak[i] ?? 0) > 0 && now - (this.streakAt[i] ?? -9) > 1.6) this.streak[i] = 0;
    }
    // A new goal line gets a fresh few seconds on screen, then steps back.
    const hintNow = this.env.hintText;
    if (hintNow !== this.lastHint) {
      this.lastHint = hintNow;
      this.hintT = 0;
    } else {
      this.hintT += dt;
    }
    if (!this.env.over && this.env.timeLeft <= 0) this.game.onTimeUp();
    if (this.env.over) this.beginTimeUp();
  }

  /** Freeze the field and let the "time" banner land before the result card. */
  private beginTimeUp(): void {
    this.phase = 'timeup';
    this.timeUpT = 0;
    // The clock running out and somebody winning outright want different words.
    this.timeUpLabel = this.env.timeLeft <= 0 ? "TIME'S UP!" : 'FINISH!';
    this.audio.timeWarn();
    this.fx.hitStop(0.1);
    this.fx.shake(7);
    this.fx.punch(0.05);
    this.fx.flash('#ffffff', 0.14);
    this.fx.shock(designW() / 2, designH() / 2, C.gold, 120);
    haptic('heavy');
  }

  private startResult(): void {
    this.input.reset();
    this.phase = 'result';
    this.resultT = 0;
    this.confettiT = 0;
    this.resultPunch.kick(0.6, 0.5);
    this.audio.stopMusic();
    const o = this.outcome ?? { ranking: [0] };
    if (this.mode === 'solo') {
      // A challenge has one number that matters: this run against your record.
      const score = Math.round(o.scores?.[0] ?? this.game.scores[0] ?? 0);
      const prev = this.bestMark;
      const filed = recordBest(this.cfg.def.id, score, this.game.higherIsBetter);
      this.bestRun = { ...filed, score, prev };
      this.bestMark = filed.best;
      if (filed.record) {
        this.audio.win();
        this.fx.hitStop(0.12);
        this.fx.confetti(designW() / 2, designH() * 0.26, 54);
        this.fx.flash('#ffffff', 0.5);
        this.fx.shake(9);
        haptic('success');
      } else {
        this.audio.pop();
        this.fx.shake(3);
        haptic('medium');
      }
      return;
    }
    const winner = o.ranking[0] ?? 0;
    const second = o.ranking[1];
    const tie = second !== undefined && (o.scores?.[winner] ?? 0) === (o.scores?.[second] ?? -1);
    // Losing to the machine is not a party win: it gets its own sound, no confetti.
    const lostToBot = this.mode === 'bot' && winner !== 0;
    if (lostToBot) {
      this.audio.lose();
      this.fx.shake(4);
      haptic('warning');
    } else if (!tie) {
      this.audio.win();
      this.fx.hitStop(0.12);
      this.fx.confetti(designW() / 2, designH() * 0.26, 54);
      this.fx.flash('#ffffff', 0.5);
      this.fx.shake(9);
      haptic('success');
    } else {
      this.audio.pop();
      this.fx.shake(4);
      haptic('medium');
    }
  }

  private updateResult(dt: number): void {
    this.resultT += dt;
    // Keep a light shower alive for the first beats of the banner, then let it
    // settle so the winner line reads clearly.
    this.confettiT += dt;
    if (this.resultT < 2.5 && this.confettiT > 0.16) {
      this.confettiT = 0;
      this.fx.rain(designW() * (0.1 + Math.random() * 0.8), designH() * 0.03, 8, 180);
    }
    // No dialog, no continue button: the banner is part of the arena and the
    // party moves on by itself. A tap in the first half-beat is ignored so the
    // last in-round swipe does not skip the result.
    if (this.resultT > 0.55 && this.input.anyPressed()) this.finishRound();
    else if (this.resultT > 3.6) this.finishRound();
  }

  /** Series play for every party and CPU match; solo challenges stay one run. */
  private seriesOn(): boolean {
    return this.mode !== 'solo' && this.cfg.players.length >= 2;
  }

  /** Who took this round, or -1 for a dead heat. */
  private roundWinner(o: RoundOutcome): number {
    const w = o.ranking[0];
    if (w === undefined) return -1;
    const second = o.ranking[1];
    const best = o.scores?.[w];
    if (second !== undefined && best !== undefined && (o.scores?.[second] ?? -2) === best) return -1;
    return w;
  }

  private seriesAfter(o: RoundOutcome): { over: boolean; wins: number[] } {
    const wins = [...this.wins];
    const w = this.roundWinner(o);
    if (w >= 0) wins[w] = (wins[w] ?? 0) + 1;
    const over = Math.max(...wins) >= SERIES_WIN || this.roundNo >= SERIES_MAX;
    return { over, wins };
  }

  private finishRound(): void {
    if (this.resultShown) return;
    this.resultShown = true;
    const o = this.outcome ?? { ranking: this.cfg.players.map((p) => p.index) };
    this.audio.back();
    if (this.seriesOn()) {
      const st = this.seriesAfter(o);
      this.wins = st.wins;
      if (!st.over) {
        this.roundNo++;
        this.restart();
        return;
      }
      const order = [...o.ranking].sort(
        (a, b) => (st.wins[b] ?? 0) - (st.wins[a] ?? 0) || o.ranking.indexOf(a) - o.ranking.indexOf(b),
      );
      this.cfg.onDone({ ...o, ranking: order });
      return;
    }
    this.cfg.onDone(o);
  }

  private updatePaused(dt: number): void {
    this.pauseT += dt;
    const items = this.pauseItems();
    if (this.input.pressedIn(items[0]!.r)) {
      this.paused = false;
      this.audio.click();
      haptic('tap');
    } else if (this.input.pressedIn(items[1]!.r)) {
      this.audio.click();
      haptic('tap');
      this.paused = false;
      this.restart();
    } else if (this.input.pressedIn(items[2]!.r)) {
      this.audio.back();
      haptic('medium');
      this.cfg.onQuit();
    } else if (this.input.escapePressed()) {
      this.paused = false;
    }
  }

  // ------------------------------------------------------------------ layout

  private pauseButton(): Rect {
    const d = this.pauseSize();
    const pad = this.hudPad();
    return { x: designW() - pad - d, y: this.hudY(), w: d, h: d };
  }


  private introButton(): Rect {
    const w = designW(), h = designH();
    const land = w >= h * 1.1;
    const bw = Math.min(320, w * 0.8), bh = 72;
    const colW = land ? w * 0.4 : w * 0.84;
    const colX = land ? w * 0.52 : w * 0.08;
    return { x: colX + (land ? 0 : (colW - bw) / 2), y: h - bh - 44, w: bw, h: bh };
  }

  private pauseRect(): Rect {
    const w = Math.min(540, designW() - 48);
    const h = 400;
    return { x: (designW() - w) / 2, y: (designH() - h) / 2, w, h };
  }

  private pauseItems(): { r: Rect; label: string; style: keyof typeof UI_COL }[] {
    const card = this.pauseRect();
    const x = card.x + card.w / 2 - 170;
    return [
      { r: { x, y: card.y + 176, w: 340, h: 58 }, label: 'RESUME', style: 'yellow' },
      { r: { x, y: card.y + 246, w: 340, h: 58 }, label: 'RESTART', style: 'green' },
      { r: { x, y: card.y + 316, w: 340, h: 58 }, label: 'QUIT', style: 'red' },
    ];
  }

  private accentColor(): string {
    let hash = 0;
    for (let i = 0; i < this.cfg.def.id.length; i++) hash = (hash * 31 + this.cfg.def.id.charCodeAt(i)) | 0;
    return FRAME_COLORS[Math.abs(hash) % FRAME_COLORS.length]!;
  }

  // -------------------------------------------------------------------- draw

  draw(g: CanvasRenderingContext2D): void {
    this.drawBackdrop(g);
    const portrait = isPortrait();
    if (!portrait || this.phase !== 'intro') {
      this.drawArenaFrame(g, portrait);
    }
    if (this.phase !== 'intro') {
      try {
        this.game.draw(g);
      } catch (err) {
        console.error(`[nookplay] ${this.cfg.def.id} draw`, err);
      }
      this.fx.draw(g);
    }
    // The intro card names the game itself; showing the HUD behind it only
    // creates clipped text around the popup.
    if (this.phase !== 'intro') {
      this.steady(g, () => {
        if (portrait) this.drawPortraitHud(g, false);
        else this.drawLandscapeHud(g, true);
      });
    }

    if (this.phase === 'intro') this.drawIntro(g);
    // No on-field goal strip: the objective lives on the intro cover only.
    if (this.phase === 'play' || this.phase === 'countdown') this.steady(g, () => {
        this.drawSeries(g);
      });
    if (this.phase === 'play' || this.phase === 'countdown') this.steady(g, () => this.drawTouchOverlay(g));
    if (this.phase === 'countdown') this.steady(g, () => this.drawCountdown(g));
    if (this.phase === 'timeup') this.steady(g, () => this.drawTimeUp(g));
    if (this.phase === 'result') this.steady(g, () => this.drawResultBanner(g));
    if (this.phase === 'play') this.drawUrgency(g);
    if (this.paused) this.steady(g, () => this.drawPause(g));
  }

  /**
   * Seat overlay, kept deliberately quiet: gameplay is the star. Each human
   * seat gets a small P-sticker and a thin edge bar for identity, a short
   * "how to" hint during the first seconds of a round, and a small ring under
   * the thumb while touching. Button and pull games keep one modest control in
   * the outer bottom corner of the seat so the middle of the arena stays clear.
   */
  private drawTouchOverlay(g: CanvasRenderingContext2D): void {
    const input = this.input;
    const kind = this.cfg.def.control;
    const onTargets = TARGET_GAMES.has(this.cfg.def.id);
    const isButton = (kind === 'tap' || kind === 'hold') && !onTargets;
    const pull = kind === 'drag' || kind === 'aim' || kind === 'swipe';
    const word = isButton ? (kind === 'hold' ? 'HOLD' : 'TAP') : pull ? 'DRAG' : 'TOUCH TO MOVE';
    const ink = '#0c2740';
    const live = this.phase === 'play' ? this.env.elapsed : 0;
    const hintA = this.phase === 'countdown' ? 1 : Math.max(0, Math.min(1, (5 - live) / 1.2));
    const pads = input.touchPads();
    const zs = input.zones();
    zs.forEach((z, i) => {
      const col = PLAYER_COLORS[i % 4]!;
      const bot = input.isBot(i);
      // Seat sticker: small, outer top corner, below the HUD bar.
      const tw = bot ? 54 : 44;
      const rightSide = z.x + z.w / 2 > designW() * 0.6;
      const tx = rightSide ? z.x + z.w - tw - 12 : z.x + 12;
      const ty = Math.max(z.y, this.hudY() + 58) + 6;
      g.save();
      g.fillStyle = 'rgba(20,8,44,0.32)';
      roundRect(g, tx, ty + 3, tw, 24, 9);
      g.fill();
      g.fillStyle = col;
      roundRect(g, tx, ty, tw, 24, 9);
      g.fill();
      g.font = `900 14px ${GAME_FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      g.lineWidth = 4;
      g.strokeStyle = ink;
      const tag = bot ? 'CPU' : (this.cfg.players[i]?.name ?? '');
      g.strokeText(tag, tx + tw / 2, ty + 13);
      g.fillStyle = '#ffffff';
      g.fillText(tag, tx + tw / 2, ty + 13);
      g.restore();
      if (bot) return;

      // Thin colour bar along the bottom edge of the seat.
      if (z.y + z.h >= designH() - 24) {
        g.save();
        const bw = Math.min(z.w * 0.5, 300);
        g.fillStyle = ink;
        roundRect(g, z.x + (z.w - bw) / 2, z.y + z.h - 9, bw, 8, 4);
        g.fill();
        g.fillStyle = col;
        roundRect(g, z.x + (z.w - bw) / 2 + 1.5, z.y + z.h - 7.5, bw - 3, 5, 2.5);
        g.fill();
        g.restore();
      }

      const mine = pads.filter((q) => q.player === i);
      const down = input.down(i);
      const cornerX = rightSide ? z.x + z.w - 64 : z.x + 64;
      const cornerY = z.y + z.h - 58;

      if (onTargets) return;

      if (isButton || pull) {
        const r = 32;
        g.save();
        g.translate(cornerX, cornerY);
        const sq = down ? 0.9 : 1;
        g.scale(sq, sq);
        g.globalAlpha = down ? 0.95 : 0.5;
        g.fillStyle = ink;
        g.beginPath();
        g.arc(0, down ? 2 : 5, r, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = col;
        g.beginPath();
        g.arc(0, down ? 2 : 0, r, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = ink;
        g.lineWidth = 4;
        g.stroke();
        g.font = `900 ${word.length > 4 ? 13 : 16}px ${GAME_FONT}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.lineJoin = 'round';
        g.lineWidth = 4;
        g.strokeStyle = ink;
        g.strokeText(word, 0, down ? 2 : 0);
        g.fillStyle = '#ffffff';
        g.fillText(word, 0, down ? 2 : 0);
        g.restore();
        // Pull: a slim band from where the thumb landed to where it is now.
        const q = mine[0];
        if (pull && q) {
          const dl = Math.hypot(q.x - q.ox, q.y - q.oy);
          if (dl > 8) {
            g.save();
            g.lineCap = 'round';
            g.globalAlpha = 0.85;
            g.strokeStyle = ink;
            g.lineWidth = 9;
            g.beginPath();
            g.moveTo(q.ox, q.oy);
            g.lineTo(q.x, q.y);
            g.stroke();
            g.strokeStyle = col;
            g.lineWidth = 5;
            g.stroke();
            g.restore();
          }
        }
        return;
      }

      // Tap field: no idle arrows. A short hint, then only a ring under the thumb.
      if (hintA > 0.02) {
        g.save();
        g.globalAlpha = hintA * 0.9;
        g.font = `900 13px ${GAME_FONT}`;
        const hw = g.measureText(word).width + 26;
        const hx = z.x + z.w / 2 - hw / 2;
        const hy = z.y + z.h - 46;
        g.fillStyle = ink;
        roundRect(g, hx, hy + 3, hw, 24, 12);
        g.fill();
        g.fillStyle = col;
        roundRect(g, hx, hy, hw, 24, 12);
        g.fill();
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.lineJoin = 'round';
        g.lineWidth = 4;
        g.strokeStyle = ink;
        g.strokeText(word, hx + hw / 2, hy + 13);
        g.fillStyle = '#ffffff';
        g.fillText(word, hx + hw / 2, hy + 13);
        g.restore();
      }
      for (const q of mine) {
        g.save();
        g.globalAlpha = 0.6;
        g.fillStyle = col;
        g.strokeStyle = ink;
        g.lineWidth = 4;
        g.beginPath();
        g.arc(q.x, q.y, 22, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        g.restore();
      }
    });
  }


  /**
   * Screen-space pass that cancels the camera kick. The arena takes the impact,
   * but HUD plates, banners and modals stay put — a shaking timer or score chip
   * reads as a broken display, and the text stops being legible mid-hit.
   */
  private steady(g: CanvasRenderingContext2D, fn: () => void): void {
    // The suites drive MatchScene with a no-op Fx double, so read the camera
    // state defensively rather than assuming a live rig.
    const s = this.fx.getShake() ?? { x: 0, y: 0 };
    const roll = this.fx.getTilt() ?? 0;
    const zoom = this.fx.getZoom() ?? 1;
    const cx = designW() / 2;
    const cy = designH() / 2;
    g.save();
    if (zoom !== 1) {
      g.translate(cx, cy);
      g.scale(1 / zoom, 1 / zoom);
      g.translate(-cx, -cy);
    }
    if (roll !== 0) {
      g.translate(cx, cy);
      g.rotate(-roll);
      g.translate(-cx, -cy);
    }
    if (s.x !== 0 || s.y !== 0) {
      // The renderer adds the kick in CSS pixels, so undo it in design units.
      const k = Math.max(0.0001, view().scale * zoom);
      g.translate(-s.x / k, -s.y / k);
    }
    fn();
    g.restore();
  }

  /**
   * Objective pill pinned inside the top of the arena. Always visible while
   * playing, so a round never runs without saying what to do.
   */
  /** Round tag plus one pair of win pips per player, bottom centre. */
  private drawSeries(g: CanvasRenderingContext2D): void {
    if (!this.seriesOn()) return;
    const ink = '#0c2740';
    const n = this.cfg.players.length;
    const cx = designW() / 2;
    const y = designH() - 40;
    const tag = `ROUND ${this.roundNo}`;
    g.save();
    g.font = `900 20px ${GAME_FONT}`;
    const tw = g.measureText(tag).width + 28;
    const groupW = 48;
    const total = tw + n * (groupW + 10);
    let x = cx - total / 2;
    g.fillStyle = ink;
    roundRect(g, x, y - 16 + 4, tw, 32, 12);
    g.fill();
    g.fillStyle = '#ffd23f';
    roundRect(g, x, y - 16, tw, 32, 12);
    g.fill();
    label(g, tag, x + tw / 2, y + 1, 18, ink, 'center');
    x += tw + 10;
    for (let i = 0; i < n; i++) {
      const col = this.cfg.players[i]?.color ?? '#fff';
      for (let k = 0; k < SERIES_WIN; k++) {
        const px = x + 14 + k * 24;
        const won = (this.wins[i] ?? 0) > k;
        g.fillStyle = ink;
        g.beginPath();
        g.arc(px, y + 3, 11, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = won ? col : '#5b4585';
        g.beginPath();
        g.arc(px, y, 11, 0, Math.PI * 2);
        g.fill();
        g.lineWidth = 3.5;
        g.strokeStyle = ink;
        g.stroke();
      }
      x += groupW + 10;
    }
    g.restore();
  }


  /** Red pulse around the glass for the last five seconds. */
  private drawUrgency(g: CanvasRenderingContext2D): void {
    if (this.env.timeLeft > 5) return;
    const beat = 1 - Math.min(1, this.env.timeLeft % 1);
    const pulse = 1 - beat;
    g.save();
    g.strokeStyle = `rgba(232,69,60,${0.28 + pulse * 0.5})`;
    g.lineWidth = 14;
    g.strokeRect(7, 7, designW() - 14, designH() - 14);
    g.restore();
  }

  private drawBackdrop(g: CanvasRenderingContext2D): void {
    const w = designW();
    const h = designH();
    g.save();
    g.fillStyle = '#241a4d';
    g.fillRect(0, 0, w, h);

    // Flat corner shapes in the round's accent colour: same sticker language as
    // the menus, pushed back so the arena stays the brightest thing on screen.
    const accent = this.accentColor();
    // Accent orbs breathe slowly — they make the screen feel alive even when
    // the minigame itself is quiet.
    const t = this.env.elapsed;
    g.globalAlpha = 0.18 + 0.06 * Math.sin(t * 0.6);
    g.fillStyle = accent;
    g.beginPath();
    g.arc(0, 0, Math.max(w, h) * (0.26 + 0.02 * Math.sin(t * 0.5)), 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 0.22 + 0.06 * Math.cos(t * 0.4);
    g.beginPath();
    g.arc(w, h, Math.max(w, h) * (0.3 + 0.02 * Math.cos(t * 0.35)), 0, Math.PI * 2);
    g.fill();

    g.globalAlpha = 0.13;
    g.fillStyle = '#120b2c';
    const step = Math.max(46, Math.min(w, h) * 0.07);
    for (let y = step * 0.5; y < h; y += step) {
      const off = Math.round(y / step) % 2 === 0 ? 0 : step / 2;
      for (let x = step * 0.5 + off; x < w; x += step) {
        g.beginPath();
        g.arc(x, y, step * 0.085, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.restore();
  }

  private drawArenaFrame(g: CanvasRenderingContext2D, _portrait: boolean): void {
    const a = this.env.arena;
    g.save();
    g.fillStyle = P.ink;
    g.fillRect(a.x - 8, a.y - 8, a.w + 16, a.h + 20);
    g.fillStyle = P.nightDeep;
    g.fillRect(a.x - 8, a.y - 8, a.w + 16, a.h + 16);
    g.restore();
  }

  private hudPad(): number {
    return Math.max(12, Math.min(26, designW() * 0.018));
  }

  private roundTitle(): string {
    return lessonGameTitle(this.cfg.lesson, this.cfg.def.name);
  }

  private hudY(): number {
    const scale = view().scale || 1;
    return Math.max(8, safe().top / scale + 8);
  }

  private pauseSize(): number {
    return Math.max(36, Math.min(44, designH() * 0.06));
  }

  /** Compact status row shared by every round: name, clock, pause. */
  private drawLandscapeHud(g: CanvasRenderingContext2D, withScores = true): void {
    const pad = this.hudPad();
    const y = this.hudY();
    const accent = this.accentColor();
    const barH = 56;
    g.save();
    g.fillStyle = P.nightDeep;
    g.fillRect(0, 0, designW(), y + barH);
    g.fillStyle = accent;
    g.fillRect(0, y + barH - 3, designW(), 3);
    g.restore();

    const name = this.roundTitle().toUpperCase();
    const size = Math.min(28, Math.max(16, designH() * 0.04));
    g.save();
    const nameSize = fitSize(g, name, size, designW() * 0.28);
    g.font = `800 ${nameSize}px ${GAME_FONT}`;
    const nw = g.measureText(name).width;
    g.restore();
    const nameW = Math.min(designW() * 0.3, Math.max(120, nw + 20));
    label(g, name, pad + 4, y + 4 + (barH - 8) / 2, Math.min(nameSize, 20), P.paper, 'left');

    const tag = this.cfg.def.tags[0] ?? 'ARCADE';
    typeBadge(g, pad + nameW + 8, y + 6, TYPE_OF[tag] ?? 'PARTY', TYPE_COLOR[tag] ?? P.grape, 11);
    const sub = this.cfg.cupInfo
      ? `CUP ${this.cfg.cupInfo.round}/${this.cfg.cupInfo.total}`
      : this.mode === 'bot'
        ? 'VS CPU'
        : this.mode === 'solo'
          ? 'SOLO CHALLENGE'
          : '';
    if (sub) {
      label(g, sub, pad + nameW + 10, y + 38, 11, this.cfg.cupInfo ? P.yellow : P.cream, 'left');
    }

    this.drawClock(g, designW() / 2, y + barH / 2, Math.min(160, designW() * 0.13));
    if (this.mode === 'solo') {
      const mark = this.bestMark === null ? 'NO BEST YET' : `BEST ${this.bestMark}`;
      label(g, mark, designW() / 2, y + barH + 12, 11, P.cyan);
    }
    const pauseD = this.pauseSize();
    // The pause plate answers to a thumb: it squashes while a pointer sits on it.
    const pr = this.pauseButton();
    const hv = this.input.hover;
    const pauseHot = hv.x >= pr.x && hv.x <= pr.x + pr.w && hv.y >= pr.y && hv.y <= pr.y + pr.h;
    roundButton(g, designW() - pad - pauseD / 2, y + pauseD / 2 + 4, pauseD, 'pause', {
      fill: P.night,
      iconColor: P.paper,
      pressed: pauseHot,
    });

    // ── Per-player score chips — chunky, color-coded, super readable ──────
    if (withScores && this.cfg.players.length > 0) {
      this.drawScoreChips(g);
    }
    void withScores;
  }

  /**
   * Draw big, clear score chips — one per player, right of center, color coded.
   * These are the "health bars / score readouts" of the party game.
   */
  private drawScoreChips(g: CanvasRenderingContext2D): void {
    const n = this.cfg.players.length;
    const pad = this.hudPad();
    const y = this.hudY() + 4;
    const h = this.pauseSize() - 4;
    const gap = 6;
    const pauseD = this.pauseSize();
    const rightEdge = designW() - pad - pauseD - 12;
    const clockRight = designW() / 2 + Math.min(160, designW() * 0.13) / 2 + 12;
    let chipW = Math.min(114, Math.max(72, (designW() * 0.32) / n));
    const maxW = (rightEdge - clockRight - gap * (n - 1)) / n;
    chipW = Math.max(60, Math.min(chipW, maxW));
    const totalW = n * chipW + (n - 1) * gap;
    const x0 = rightEdge - totalW;

    for (let i = 0; i < n; i++) {
      const chipX = x0 + i * (chipW + gap);
      const pColor = this.cfg.players[i]?.color ?? PLAYER[i] ?? P.paper;
      const pDeep = this.cfg.players[i]?.deep ?? (PLAYER[i] ? dark(PLAYER[i]!) : P.ink);
      const score = Math.round(this.game.scores[i] ?? 0);
      const fx = this.scoreFx[i] ?? { scale: 1, flash: 0 };
      const chipScale = fx.scale;
      const flash = fx.flash;

      const cx = chipX + chipW / 2;
      const cy = y + h / 2;

      g.save();
      g.translate(cx, cy);
      g.scale(chipScale, chipScale);
      g.translate(-cx, -cy);

      // Flat sticker chip: hard ink block, solid player colour, ink outline.
      g.fillStyle = P.ink;
      roundRect(g, chipX, y + 4, chipW, h, 10);
      g.fill();
      g.fillStyle = flash > 0 ? '#ffffff' : pColor;
      roundRect(g, chipX, y, chipW, h, 10);
      g.fill();

      // Player name label (top-left of chip)
      const pName = this.cfg.players[i]?.label ?? this.cfg.players[i]?.name ?? '';
      g.font = `900 ${Math.min(11, chipW * 0.13)}px ${GAME_FONT}`;
      g.fillStyle = flash > 0 ? pDeep : P.ink;
      g.textAlign = 'left';
      g.textBaseline = 'top';
      g.fillText(pName.slice(0, 6), chipX + 6, y + 4);

      // Score value — big and bold
      const scoreStr = this.game.scoreMeter ? String(score) : String(score);
      const scoreSize = Math.min(h * 0.6, chipW * 0.42);
      g.font = `900 ${scoreSize}px ${GAME_FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      g.strokeStyle = P.ink;
      g.lineWidth = 6;
      g.strokeText(scoreStr, cx, cy + 3);
      g.fillStyle = '#fff';
      g.fillText(scoreStr, cx, cy + 3);

      g.restore();

      // Floating score pops for this player
      for (const pop of this.scorePops) {
        if (pop.player !== i) continue;
        g.save();
        g.globalAlpha = pop.fade;
        g.font = `900 20px ${GAME_FONT}`;
        g.textAlign = 'center';
        g.fillStyle = pop.color;
        g.strokeStyle = 'rgba(0,0,0,0.6)';
        g.lineWidth = 4;
        const px = cx;
        const py = y - pop.rise - 6;
        g.strokeText(pop.text, px, py);
        g.fillText(pop.text, px, py);
        g.restore();
      }
    }
  }

  /** Portrait is gated behind the rotate screen, kept for parity of calls. */
  private drawPortraitHud(g: CanvasRenderingContext2D, withScores = true): void {
    void g;
    void withScores;
  }

  private drawClock(g: CanvasRenderingContext2D, cx: number, cy: number, w = 150): void {
    const secs = Math.ceil(Math.max(0, this.env.timeLeft));
    const warn = secs <= 10;
    const danger = secs <= 5;
    const frac = 1 - (this.env.timeLeft % 1);
    const pulse = warn ? 1 + (danger ? 0.12 : 0.05) * Math.max(0, 1 - frac * 3) : 1;
    const h = Math.max(44, w * 0.32);
    const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    const left = Math.max(0, Math.min(1, this.env.timeLeft / Math.max(1, this.cfg.def.duration)));
    g.save();
    g.translate(cx, cy);
    g.scale(pulse, pulse);
    // The halo breathes with the last seconds, so the panic reads before the
    // number does.
    if (danger) glow(g, 0, 0, h * 1.5, P.red, 0.2 + 0.3 * frac);
    panel(g, -w / 2, -h / 2, w, h, {
      fill: warn ? dark(P.red, danger ? 0.08 : 0.25) : P.night,
      rim: danger ? P.yellow : warn ? P.red : P.nightLite,
      rimWidth: danger ? 6 : 4,
      radius: 16,
      gloss: false,
      shadow: 6,
    });
    if (warn) {
      g.strokeStyle = danger ? P.yellow : P.red;
      g.lineWidth = 4;
      roundRect(g, -w / 2 + 2, -h / 2 + 2, w - 4, h - 4, 14);
      g.stroke();
    }
    // Cabinet display face plus an ink outline: this is the one number a player
    // glances at from across the room, so it gets the loudest treatment.
    title(g, clock, 0, 1, h * (danger ? 0.6 : 0.54), warn ? P.paper : P.yellow, 'center', Math.max(5, h * 0.11), P.ink);
    // Keep the timer readable without another progress bar competing with the
    // game field. The numeric clock is the only persistent time indicator.
    void left;
    g.restore();
  }

  private scoreLayout(): { x0: number; w: number; h: number; gap: number; y: number } {
    const n = this.cfg.players.length;
    const pad = this.hudPad();
    const y = this.hudY() + 6;
    const h = 44;
    const gap = 6;
    const pauseD = this.pauseSize();
    const rightEdge = designW() - pad - pauseD - 10;
    const clockRight = designW() / 2 + Math.min(150, designW() * 0.12) / 2 + 10;
    let w = Math.min(112, Math.max(76, (designW() * 0.3) / n));
    const maxW = (rightEdge - clockRight - gap * (n - 1)) / n;
    w = Math.max(58, Math.min(w, maxW));
    const total = n * w + (n - 1) * gap;
    return { x0: rightEdge - total, w, h, gap, y };
  }

  private scoreRect(i: number, _portrait = isPortrait()): Rect {
    const L = this.scoreLayout();
    return { x: L.x0 + i * (L.w + L.gap), y: L.y, w: L.w, h: L.h };
  }

  // ------------------------------------------------------------------ intro

  /** Audio identity is tied to the arena/game family, not a single generic loop. */
  private musicProfile():
    | 'forest'
    | 'ice'
    | 'road'
    | 'sand'
    | 'space'
    | 'party'
    | 'battle'
    | 'chiptune'
    | 'funk'
    | 'lofi'
    | 'tropical'
    | 'disco' {
    const id = this.cfg.def.id.toLowerCase();
    const tags = this.cfg.def.tags.join(' ').toLowerCase();
    // Newly added arrangements get first pick, so these games never fall back
    // to a theme that already plays for a dozen others.
    if (/croc|sushi|frogjump|minigolf|pool|hamster|cartrack/.test(id)) return 'tropical';
    if (/matchpair|memory|lightsout|shape|timer|knife/.test(id)) return 'lofi';
    if (/shuffle|pinball|ballshoot|pocketballs|diamondpong/.test(id)) return 'disco';
    if (/space|alien|asteroid|dogfight|orbit|plane/.test(id)) return 'space';
    if (/race|drift|speed|lane|loop|coin|tag|slot|f1/.test(id) || tags.includes('race')) return 'road';
    if (/ice|hockey|curl|pool|puck|sumo|football/.test(id) || tags.includes('arena')) return 'ice';
    if (/golf|sand|desert|pocket|snake|frog|croc|hamster|sushi/.test(id)) return 'sand';
    if (/match|clock|light|shape|copy|piano|spark|knife|pinball|memory|unicorn/.test(id) || tags.includes('brain')) return 'forest';
    if (/tank|fight|battle|shoot|zombie|spike|paint/.test(id) || tags.includes('battle')) return 'battle';
    if (/chase|runner|jump|fly|grav|beecount|handgrab/.test(id) || tags.includes('reflex')) return 'chiptune';
    if (/shuffle|disco|ball|pigeon/.test(id)) return 'funk';
    return 'party';
  }


  /**
   * Games open on the purple backdrop art. Four crisp menu icons peek in from
   * the corners — the same slots the mascot artwork used — and settle once.
   */
  private drawIntro(g: CanvasRenderingContext2D): void {
    const w = designW();
    const h = designH();
    const land = w >= h * 1.1;
    const def = this.cfg.def;
    // Same colour as the game's menu tile, so the card visibly 'opens up'.
    const accent = tileColor(def.id);
    // Same flat violet shell as the menu; only the cover tile carries the game colour.
    backdrop(g, w, h, this.timer);
    const cp = unitySnap(Math.min(1, Math.max(0, (this.timer - 0.05) / 0.5)));
    // Big cover tile with the game's own art, tilted like a sticker.
    const ts = land ? Math.min(h * 0.64, w * 0.4) : Math.min(w * 0.62, h * 0.36);
    const tcx = land ? w * 0.27 : w / 2;
    const tcy = land ? h * 0.47 : h * 0.27;
    g.save();
    g.translate(tcx, tcy);
    g.rotate(-0.05 * cp);
    g.scale(cp, cp);
    const tile = { x: -ts / 2, y: -ts / 2, w: ts, h: ts };
    panel(g, tile.x, tile.y, tile.w, tile.h, { fill: accent, rimWidth: 6, radius: 34, shadow: 12, gloss: false });
    const ok = drawCardArt(g, this.assets, def, CARD_ART[def.id], tile, this.timer, true, 1, { x: tcx, y: tcy });
    if (!ok) drawIcon(g, 'star', 0, 0, ts * 0.4, P.paper, 8);
    g.restore();

    // Text column: name, goal, how to win, seats, PLAY.
    const colW = land ? w * 0.4 : w * 0.84;
    const colX = land ? w * 0.52 : w * 0.08;
    const align: CanvasTextAlign = land ? 'left' : 'center';
    const tx = land ? colX : w / 2;
    const ny = land ? h * 0.27 : h * 0.54;
    const name = this.roundTitle().toUpperCase();
    const nameSize = fitSize(g, name, land ? 52 : 40, colW - 20);
    g.save();
    g.globalAlpha = Math.min(1, cp * 1.5);
    title(g, name, tx, ny, nameSize, P.paper, align, 10, P.ink);
    const gy = ny + nameSize * 0.8;
    const gh = 64;
    panel(g, colX, gy, colW, gh, { fill: P.paper, rimWidth: 5, radius: 18, shadow: 6, gloss: false });
    const blurb = (this.cfg.lesson?.subject ?? def.blurb).toUpperCase();
    const bs = fitSize(g, blurb, Math.min(22, colW * 0.05), colW - 36);
    label(g, blurb, colX + colW / 2, gy + gh / 2 + 2, bs, P.ink, 'center');
    def.instructions.slice(0, 2).forEach((line, i) => {
      label(g, line.toUpperCase(), tx, gy + gh + 34 + i * 30, fitSize(g, line.toUpperCase(), 17, colW), P.paper, align, 5, P.ink);
    });
    // Seat dots: who is playing, in their own colour.
    const seats = this.cfg.players.length;
    const sy = gy + gh + 34 + 2 * 30 + 26;
    const sr = 22;
    const sw = seats * sr * 2 + (seats - 1) * 12;
    const sx0 = land ? colX + sr : w / 2 - sw / 2 + sr;
    this.cfg.players.forEach((pl, i) => {
      const cx = sx0 + i * (sr * 2 + 12);
      g.fillStyle = P.ink;
      g.beginPath();
      g.arc(cx, sy + 4, sr, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = pl.color ?? PLAYER[i] ?? P.paper;
      g.beginPath();
      g.arc(cx, sy, sr, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = P.ink;
      g.lineWidth = 4;
      g.stroke();
      label(g, (pl.name[0] ?? ''), cx, sy + 1, 14, P.paper, 'center', 4);
    });
    g.restore();

    const go = this.introButton();
    const breathe = cp >= 1 ? 1 + Math.sin(this.timer * 4.2) * 0.03 : 1;
    g.save();
    g.translate(go.x + go.w / 2, go.y + go.h / 2);
    g.scale(cp * breathe, cp * breathe);
    chunkyButton(g, -go.w / 2, -go.h / 2, go.w, go.h, 'PLAY', { fill: P.green, textColor: P.paper, size: 30, icon: 'play' as IconKind });
    g.restore();
  }

  // -------------------------------------------------------------- countdown

  private drawCountdown(g: CanvasRenderingContext2D): void {
    const t = this.countdownT;
    const n = Math.max(0, 3 - Math.floor(t));
    const value = n <= 0 ? 'GO!' : String(n);
    const scale = this.digitPunch.scale;
    g.save();
    g.fillStyle = 'rgba(20,8,44,0.38)';
    g.fillRect(0, 0, designW(), designH());

    // ── Player zone tint: show each player their colored corner ─────────────
    const numPlayers = this.cfg.players.length;
    if (numPlayers >= 2) {
      const zones = seatZones(this.env.arena, numPlayers);
      const zoneAlpha = Math.max(0, 0.22 - t * 0.07); // fade as countdown progresses
      if (zoneAlpha > 0) {
        for (let zi = 0; zi < zones.length; zi++) {
          const z = zones[zi];
          const pColor = this.cfg.players[zi]?.color ?? PLAYER[zi] ?? '#fff';
          if (!z) continue;
          g.save();
          g.globalAlpha = zoneAlpha;
          g.fillStyle = pColor;
          g.fillRect(z.x, z.y, z.w, z.h);
          // Player name tag at zone center
          g.globalAlpha = Math.min(1, zoneAlpha * 5);
          const px = z.x + z.w / 2;
          const py = z.y + z.h / 2;
          g.font = `900 ${Math.min(64, z.w * 0.22)}px ${GAME_FONT}`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.strokeStyle = 'rgba(0,0,0,0.7)';
          g.lineWidth = 8;
          g.strokeText(this.cfg.players[zi]?.name ?? '', px, py);
          g.fillStyle = '#ffffff';
          g.fillText(this.cfg.players[zi]?.name ?? '', px, py);
          g.restore();
        }
        // Zone dividers — bright lines separating each player area
        g.save();
        g.strokeStyle = 'rgba(255,255,255,0.5)';
        g.lineWidth = 3;
        g.setLineDash([12, 8]);
        for (let zi = 0; zi < zones.length - 1; zi++) {
          const z = zones[zi];
          const zn = zones[zi + 1];
          if (!z || !zn) continue;
          if (Math.abs(z.x + z.w - zn.x) < 2) {
            // Vertical divider
            g.beginPath();
            g.moveTo(z.x + z.w, z.y);
            g.lineTo(z.x + z.w, z.y + z.h);
            g.stroke();
          } else if (Math.abs(z.y + z.h - zn.y) < 2) {
            // Horizontal divider
            g.beginPath();
            g.moveTo(z.x, z.y + z.h);
            g.lineTo(z.x + z.w, z.y + z.h);
            g.stroke();
          }
        }
        g.setLineDash([]);
        g.restore();
      }
    }

    const cx = designW() / 2;
    const cy = designH() / 2;

    // Flat sticker circle: ink body, candy rim, no blur.
    g.globalAlpha = 0.95;
    g.fillStyle = P.ink;
    g.beginPath();
    g.arc(cx, cy, 122 * scale, 0, Math.PI * 2);
    g.fill();

    // Ring track, then the sweeping hand that eats the second away.
    g.globalAlpha = 0.2;
    g.strokeStyle = P.paper;
    g.lineWidth = 9;
    g.beginPath();
    g.arc(cx, cy, 138 * scale, 0, Math.PI * 2);
    g.stroke();
    const frac = n <= 0 ? Math.min(1, Math.max(0, (t - 3) / 0.35)) : Math.min(1, t % 1);
    g.globalAlpha = 0.95;
    g.strokeStyle = n <= 0 ? P.yellow : P.paper;
    g.lineWidth = 9;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(cx, cy, 138 * scale, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - frac));
    g.stroke();
    // A shockwave leaves the ring on every beat so the beat reads at a glance.
    if (frac < 1) {
      g.globalAlpha = (1 - frac) * 0.45;
      g.lineWidth = 7;
      g.beginPath();
      g.arc(cx, cy, (138 + frac * 86) * scale, 0, Math.PI * 2);
      g.stroke();
    }
    // Four suit dots around the ring, one per player with their color.
    for (let i = 0; i < this.cfg.players.length; i++) {
      const a = -Math.PI / 2 + (i / this.cfg.players.length) * Math.PI * 2;
      const dotR = 170 * scale;
      const dotX = cx + Math.cos(a) * dotR;
      const dotY = cy + Math.sin(a) * dotR;
      g.globalAlpha = 0.95;
      g.fillStyle = PLAYER[i] ?? P.paper;
      g.beginPath();
      g.arc(dotX, dotY, 16, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = P.ink;
      g.lineWidth = 3;
      g.stroke();
      // Player initial inside each dot
      g.fillStyle = '#fff';
      g.font = `900 13px ${GAME_FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText((this.cfg.players[i]?.name ?? '')[0] ?? '', dotX, dotY + 1);
    }
    g.restore();

    const bounce = easeOutBack(Math.min(1, (t % 1) / 0.22), 3.4);
    g.save();
    g.translate(cx, cy);
    g.scale(scale * (0.7 + bounce * 0.3), scale * (0.7 + bounce * 0.3));
    textOutline(g, value, 0, 2, n <= 0 ? 120 : 144, n <= 0 ? P.yellow : P.paper, P.ink, 14);
    g.restore();

    label(g, n <= 0 ? 'GO!' : 'GET READY', cx, cy + 214, 22, P.paper, 'center', 6);

    if (n <= 0) {
      for (let i = 0; i < 6; i++) {
        const a = t * 2.4 + (i / 6) * Math.PI * 2;
        sparkle(g, cx + Math.cos(a) * 196, cy + Math.sin(a) * 196, 12, P.yellow, a);
      }
    }
  }

  // ----------------------------------------------------------------- result

  /** Big elastic "TIME!" stamp that lands on the frozen field. */
  private drawTimeUp(g: CanvasRenderingContext2D): void {
    const w = designW();
    const h = designH();
    const t = this.timeUpT;
    const fade = Math.min(1, t / 0.16);
    const pop = easeOutBack(Math.min(1, t / 0.26), 2.4);
    const cx = w / 2;
    const cy = h / 2;
    g.save();
    g.fillStyle = `rgba(18,7,40,${0.3 * fade})`;
    g.fillRect(0, 0, w, h);
    // One ring tears outward from the stamp.
    const ring = Math.min(1, t / 0.42);
    if (ring < 1) {
      g.globalAlpha = (1 - ring) * 0.6;
      g.strokeStyle = C.gold;
      g.lineWidth = 10 * (1 - ring) + 2;
      g.beginPath();
      g.arc(cx, cy, 90 + ring * 300, 0, Math.PI * 2);
      g.stroke();
    }
    g.globalAlpha = fade;
    const wobble = Math.sin(t * 34) * 6 * Math.max(0, 1 - t / 0.32);
    g.translate(cx, cy);
    g.rotate(wobble * 0.004);
    g.scale(pop, pop);
    // Size to the field, but never shrink a longer banner below the short one.
    const size = Math.min(136, w * 0.14, (w * 0.82) / (this.timeUpLabel.length * 0.62));
    textOutline(g, this.timeUpLabel, 0, 2, size, P.yellow, P.ink, Math.max(10, size * 0.1));
    g.restore();
  }

  /**
   * Round result as an in-world banner, not a modal. The field stays visible,
   * the HUD keeps its scores, and the party rolls on by itself after a beat.
   */
  private drawResultBanner(g: CanvasRenderingContext2D): void {
    const o = this.outcome;
    if (!o) return;
    const w = designW();
    const h = designH();
    const k = easeOutQuint(Math.min(1, this.resultT / 0.3));
    const cx = w / 2;
    const bandW = Math.min(w * 0.78, 1040);
    const bandX = cx - bandW / 2;
    const bandH = Math.min(214, h * 0.32);
    const bandY = h * 0.4 + (1 - k) * 34;
    const solo = this.mode === 'solo';
    const winner = o.ranking[0] ?? 0;
    const second = o.ranking[1];
    const best = o.scores?.[winner];
    const tied =
      !solo && second !== undefined && best !== undefined && (o.scores?.[second] ?? -2) === best;
    const winnerColor = solo
      ? this.bestRun?.record
        ? P.yellow
        : P.cyan
      : tied
        ? P.grape
        : this.cfg.players[winner]?.color ?? P.yellow;
    const record = this.bestRun?.record ?? false;
    const score = this.bestRun?.score ?? Math.round(o.scores?.[0] ?? 0);

    g.save();
    g.translate(cx, bandY + bandH / 2);
    g.scale(this.resultPunch.scale, this.resultPunch.scale);
    g.translate(-cx, -(bandY + bandH / 2));

    // Flat slab: hard ink block, deep violet face, outline in the winner's colour.
    g.fillStyle = P.ink;
    roundRect(g, bandX, bandY + 8, bandW, bandH, 22);
    g.fill();
    g.fillStyle = P.night;
    roundRect(g, bandX, bandY, bandW, bandH, 22);
    g.fill();

    const nm = (this.cfg.players[winner]?.name ?? '').toUpperCase();
    const st = this.seriesOn() ? this.seriesAfter(o) : null;
    let headline: string;
    if (solo) headline = record ? 'NEW BEST!' : 'RUN COMPLETE';
    else if (st && st.over) {
      const champ = st.wins.indexOf(Math.max(...st.wins));
      const clear = st.wins.filter((x) => x === Math.max(...st.wins)).length === 1;
      headline = clear ? `${(this.cfg.players[champ]?.name ?? '').toUpperCase()} WINS THE MATCH!` : 'DEAD HEAT';
    } else if (st) headline = tied ? 'DRAW ROUND' : `${nm} TAKES ROUND ${this.roundNo}`;
    else headline = tied ? 'DEAD HEAT' : `${nm} WINS!`;
    const size = Math.min(bandH * 0.4, solo ? 52 : headline.length > 14 ? 40 : 62);
    title(g, headline, cx, bandY + bandH * 0.27, size, solo && !record ? P.paper : winnerColor, 'center', 8, P.ink);

    const prev = this.bestRun?.prev ?? null;
    const sub = solo
      ? record
        ? prev === null
          ? `${score} PTS · FIRST MARK SET`
          : `${score} PTS · BEAT ${prev}`
        : `${score} PTS · BEST ${this.bestRun?.best ?? score}`
      : o.detail
        ? o.detail.toUpperCase()
        : this.scoreLine(o);
    label(g, sub, cx, bandY + bandH * 0.5, Math.min(22, bandH * 0.11), P.cream, 'center', 0);
    // Placings, best first: rank, player colour, and the number that decided it.
    if (!solo) {
      const rn = Math.min(4, o.ranking.length);
      const cw = Math.min(180, (bandW - 60 - (rn - 1) * 10) / Math.max(1, rn));
      const ch = 40;
      const rx0 = cx - (rn * cw + (rn - 1) * 10) / 2;
      const ry = bandY + bandH * 0.62;
      const ord = ['1ST', '2ND', '3RD', '4TH'];
      o.ranking.slice(0, rn).forEach((pi, k) => {
        const x = rx0 + k * (cw + 10);
        const col = this.cfg.players[pi]?.color ?? PLAYER[pi] ?? P.paper;
        g.fillStyle = P.ink;
        roundRect(g, x, ry + 3, cw, ch, 12);
        g.fill();
        g.fillStyle = col;
        roundRect(g, x, ry, cw, ch, 12);
        g.fill();
        const nm = (this.cfg.players[pi]?.name ?? '').toUpperCase();
        const val = o.labels?.[pi] ?? (o.scores?.[pi] !== undefined ? String(Math.round(o.scores[pi]!)) : '');
        label(g, `${ord[k]}  ${nm}${val ? '  ' + val : ''}`, x + cw / 2, ry + ch / 2 + 1, fitSize(g, `${ord[k]}  ${nm}  ${val}`, 15, cw - 14), P.paper, 'center', 4);
      });
    }

    // A thin auto-advance rail: the round visibly walks itself off stage.
    const railW = bandW * 0.52;
    const railY = bandY + bandH - 16;
    g.fillStyle = 'rgba(255,246,228,0.14)';
    g.fillRect(cx - railW / 2, railY, railW, 5);
    g.fillStyle = winnerColor;
    g.fillRect(cx - railW / 2, railY, railW * Math.min(1, this.resultT / 3.6), 5);

    if (this.resultT < 0.6) {
      g.globalAlpha = 1 - this.resultT / 0.6;
      g.fillStyle = winnerColor;
      g.fillRect(0, 0, w, 6);
      g.fillRect(0, h - 6, w, 6);
    }
    g.restore();
  }

  /** One compact line for a ranking with more than a headline. */
  private scoreLine(o: RoundOutcome): string {
    const parts = o.ranking.slice(0, 4).map((pi) => {
      const n = this.cfg.players[pi]?.name?.toUpperCase() ?? '';
      const s = o.labels?.[pi] ?? (o.scores?.[pi] !== undefined ? String(Math.round(o.scores[pi]!)) : '');
      return s ? `${n} ${s}` : n;
    });
    return parts.join('   ·   ');
  }

  // ------------------------------------------------------------------ pause

  private drawPause(g: CanvasRenderingContext2D): void {
    // Fade the dimmer in with the card so the world does not blink dark.
    scrim(g, designW(), designH(), Math.min(1, this.pauseT / 0.16));
    const card = this.pauseRect();
    const cx = card.x + card.w / 2;
    const cy = card.y + card.h / 2;
    g.save();
    g.globalAlpha = this.pausePop.a;
    g.translate(cx, cy);
    g.rotate(this.pausePop.rot);
    g.scale(this.pausePop.scale, this.pausePop.scale);
    g.translate(-cx, -cy);
    panel(g, card.x, card.y, card.w, card.h, { fill: P.night, rim: P.nightLite, rimWidth: 4, radius: 12, shadow: 14, gloss: false });
    g.save();
    beginRound(g, card.x, card.y, card.w, 62, 8);
    g.clip();
    g.fillStyle = P.orange;
    g.fillRect(card.x, card.y, card.w, 62);
    g.restore();
    title(g, 'PAUSED', designW() / 2, card.y + 33, 30, P.paper, 'center', 5, P.ink);
    label(g, this.roundTitle().toUpperCase(), designW() / 2, card.y + 82, fitSize(g, this.roundTitle().toUpperCase(), 18, card.w - 28), P.paper);
    label(g, 'ROUND STATUS', designW() / 2, card.y + 112, 14, P.cream, 'center');
    const items = this.pauseItems();
    for (let i = 0; i < items.length; i++) {
      const item = items[i]!;
      const k = Math.max(0, this.pauseBtnK[i]?.k ?? 1);
      if (k <= 0.001) continue;
      const bx = item.r.x + item.r.w / 2;
      const by = item.r.y + item.r.h / 2;
      g.save();
      g.translate(bx, by);
      g.scale(k, k);
      g.translate(-bx, -by);
      chunkyButton(g, item.r.x, item.r.y, item.r.w, item.r.h, item.label, {
        fill: item.style === 'yellow' ? P.yellow : item.style === 'green' ? P.green : P.red,
        textColor: item.style === 'yellow' ? P.ink : P.paper,
        size: 21,
      });
      g.restore();
    }
    label(g, 'ESC ALSO RESUMES', designW() / 2, card.y + card.h - 22, 12, P.cream);
    g.restore();
  }
}

/** Rounded top/bottom path used by ribbons. */
function beginRound(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  g.beginPath();
  g.moveTo(x + rr, y);
  g.lineTo(x + w - rr, y);
  g.quadraticCurveTo(x + w, y, x + w, y + rr);
  g.lineTo(x + w, y + h);
  g.lineTo(x, y + h);
  g.lineTo(x, y + rr);
  g.quadraticCurveTo(x, y, x + rr, y);
  g.closePath();
}
