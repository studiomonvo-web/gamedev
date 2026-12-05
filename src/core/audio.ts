type Wave = OscillatorType;
type Profile =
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
  | 'disco';

interface ToneOpts {
  freq: number;
  dur: number;
  type?: Wave;
  gain?: number;
  slideTo?: number;
  delay?: number;
  /** Low-pass cutoff sweep end point — gives a "whip" to the decay. */
  filterTo?: number;
}

/** A single scheduled 16th-note channel voice for the music engine. */
interface VoiceOpts {
  dest?: AudioNode;
  gain?: number;
  attack?: number;
  release?: number;
  /** Detune in cents; >0 stacks a second oscillator for width. */
  detune?: number;
  /** Optional low-pass applied at creation, swept to `filterTo`. */
  filterFrom?: number;
  filterTo?: number;
  /** Vibrato depth in cents and rate in Hz for lead lines. */
  vib?: number;
}

/**
 * Per-song definition. Every arena profile is a distinct arrangement with its
 * own tempo, harmony, drum feel and instrumentation so loops never feel like
 * one reused placeholder cue.
 */
interface Song {
  bpm: number;
  root: number;
  scale: number[];
  /** Four chord roots as scale degrees, one per bar (I - V - VI - IV style). */
  prog: number[];
  /** 16-step velocity grids (0 = silent, 1 = hit) for the drum bed. */
  kick: number[];
  snare: number[];
  hat: number[];
  /** Bass step grid; values are scale degrees offset from the chord root. */
  bass: (number | null)[];
  /** Lead step grid; values are scale degrees, or null to rest. */
  lead: (number | null)[];
  leadWave: Wave;
  bassWave: Wave;
  pad: boolean;
  arp: boolean;
  /** How loudly each layer sits in the mix. */
  leadGain: number;
  padGain: number;
  arpGain: number;
  swing: number;
}

/**
 * Procedural sound + music engine. No audio files are shipped: every cue and
 * every note is synthesised at runtime, which keeps the build tiny and means
 * the soundtrack carries no third-party copyright — safe for a Play Store
 * upload with no attribution to track.
 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  enabled = true;
  musicEnabled = true;
  private lastInputAt = -Infinity;
  /** Per-cue cooldown stamps, so per-frame game calls cannot machine-gun. */
  private cueAt: Record<string, number> = {};
  private profile: Profile = 'party';

  // ── Music bus + generative sequencer ──────────────────────────────────────
  private musicInput: GainNode | null = null;
  private duck: GainNode | null = null;
  private reverb: ConvolverNode | null = null;
  private wet: GainNode | null = null;
  private delay: DelayNode | null = null;
  private delayGain: GainNode | null = null;
  private schedulerTimer: number | null = null;
  private musicStep = 0;
  private nextNoteTime = 0;
  /**
   * Per-round arrangement offset (0-3). Shifts the chord cycle, the 8-bar
   * form and the melody answer, so the same theme never sounds identical in
   * two rounds. Rolled once when the soundtrack starts.
   */
  private variant = 0;
  private readonly lookahead = 0.14;

  ensure(): void {
    if (this.ctx) return;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    // Gentle limiter so stacked juice cues never clip.
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.ratio.value = 6;
    this.master.connect(comp).connect(this.ctx.destination);

    // Music chain: voices -> input -> duck -> gain -> master, with a parallel
    // generated reverb send so the soundtrack has a room to sit in.
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.16;
    this.musicGain.connect(this.master);

    this.duck = this.ctx.createGain();
    this.duck.gain.value = 1;
    this.duck.connect(this.musicGain);

    this.musicInput = this.ctx.createGain();
    this.musicInput.gain.value = 1;
    this.musicInput.connect(this.duck);

    this.reverb = this.ctx.createConvolver();
    this.reverb.buffer = this.makeReverbIR(2.2, 2.6);
    this.wet = this.ctx.createGain();
    this.wet.gain.value = 0.32;
    this.musicInput.connect(this.reverb).connect(this.wet).connect(this.duck);

    // A feedback delay owned by the lead voice — cheap stereo space.
    this.delay = this.ctx.createDelay(1);
    this.delay.delayTime.value = 0.28;
    const fb = this.ctx.createGain();
    fb.gain.value = 0.32;
    this.delayGain = this.ctx.createGain();
    this.delayGain.gain.value = 0.22;
    this.delay.connect(fb).connect(this.delay);
    this.delay.connect(this.delayGain).connect(this.duck);
  }

  /** A short generated impulse response: decaying noise, no sample file. */
  private makeReverbIR(seconds: number, decay: number): AudioBuffer {
    const ctx = this.ctx!;
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay);
      }
    }
    return buf;
  }

  resume(): void {
    this.ensure();
    if (this.ctx?.state === 'suspended') void this.ctx.resume();
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (this.master) this.master.gain.value = on ? 0.5 : 0;
  }

  setMusic(on: boolean): void {
    this.musicEnabled = on;
    if (this.musicGain) this.musicGain.gain.value = on ? 0.16 : 0;
  }

  /** True when `key` has not fired inside `gap` seconds; stamps it when it has. */
  private ready(key: string, gap: number): boolean {
    const now = this.ctx?.currentTime ?? 0;
    if (now - (this.cueAt[key] ?? -9) < gap) return false;
    this.cueAt[key] = now;
    return true;
  }

  /**
   * Continuous engine bed for driving games: call every frame, it rate-limits
   * itself and pitches with `power` (0 idle .. 1 flat out).
   */
  engine(power = 0.5, pitch = 1): void {
    if (!this.enabled) return;
    this.ensure();
    if (!this.ready('engine', 0.11)) return;
    const p = Math.max(0, Math.min(1, power));
    const base = (68 + 74 * p) * pitch;
    this.tone({ freq: base, dur: 0.13, type: 'sawtooth', gain: 0.035 + 0.055 * p, slideTo: base * 1.22, filterTo: 320 + 260 * p });
  }

  /** Tyre squeal while a car is sliding sideways. */
  skid(intensity = 1): void {
    if (!this.enabled) return;
    this.ensure();
    if (!this.ready('skid', 0.13)) return;
    const k = Math.max(0, Math.min(1, intensity));
    this.noise(0.15, 0.05 + 0.11 * k, 0, 2200 + 900 * k);
  }

  /** Boost kick: air rush plus a rising whine. */
  boost(): void {
    this.noise(0.26, 0.15, 0, 1700);
    this.tone({ freq: 240, dur: 0.26, type: 'sawtooth', gain: 0.12, slideTo: 760, filterTo: 1100 });
    this.tone({ freq: 1180, dur: 0.18, type: 'sine', gain: 0.07, delay: 0.05, slideTo: 1620 });
  }

  /** Lap chime — climbs a little with each lap so the count can be heard. */
  lap(n = 1): void {
    const lift = Math.pow(1.12, Math.min(Math.max(1, n), 5));
    this.tone({ freq: 660 * lift, dur: 0.1, type: 'triangle', gain: 0.18 });
    this.tone({ freq: 990 * lift, dur: 0.13, type: 'square', gain: 0.1, delay: 0.08 });
    this.tone({ freq: 1320 * lift, dur: 0.16, type: 'triangle', gain: 0.09, delay: 0.15 });
  }

  /** Whistle of something passing close by — rewards a tight dodge. */
  nearMiss(): void {
    this.noise(0.12, 0.1, 0, 3000);
    this.tone({ freq: 1400, dur: 0.1, type: 'sine', gain: 0.07, slideTo: 620 });
  }

  /** Heavier crash than `hit()`: metal, weight, and a low tail. */
  crash(): void {
    this.noise(0.3, 0.42, 0, 640);
    this.tone({ freq: 118, dur: 0.24, type: 'sawtooth', gain: 0.2, slideTo: 42, filterTo: 150 });
  }

  private tone(opts: ToneOpts): void {
    if (!this.enabled) return;
    this.ensure();
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const { freq, dur, type = 'square', gain = 0.3, slideTo = 0, delay = 0, filterTo } = opts;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo > 0) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + Math.min(0.012, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let tail: AudioNode = g;
    if (filterTo) {
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(Math.max(400, freq * 6), t0);
      filt.frequency.exponentialRampToValueAtTime(filterTo, t0 + dur);
      g.connect(filt);
      tail = filt;
    }
    tail.connect(master);
    osc.connect(g);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, gain = 0.25, delay = 0, band = 1400): void {
    if (!this.enabled) return;
    this.ensure();
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const frames = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / frames, 1.6);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = gain;
    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = band;
    filt.Q.value = 0.8;
    src.connect(filt).connect(g).connect(master);
    src.start(ctx.currentTime + delay);
  }

  // ── UI ───────────────────────────────────────────────────────────────────

  click(): void {
    this.tone({ freq: 720 + Math.random() * 30, dur: 0.055, type: 'square', gain: 0.16, slideTo: 1080 });
    this.tone({ freq: 1440, dur: 0.05, type: 'sine', gain: 0.08, delay: 0.02 });
  }
  back(): void {
    this.tone({ freq: 420, dur: 0.09, type: 'square', gain: 0.14, slideTo: 240 });
  }
  /** Soft tick for hover / highlight — quieter than click. */
  tick(): void {
    this.tone({ freq: 1180 + Math.random() * 120, dur: 0.028, type: 'sine', gain: 0.06 });
  }
  swipe(): void {
    this.noise(0.12, 0.12, 0, 900);
    this.tone({ freq: 300, dur: 0.12, type: 'triangle', gain: 0.1, slideTo: 620 });
  }

  /** Airy rising whoosh when a modal / sheet springs open. */
  uiOpen(): void {
    this.noise(0.16, 0.09, 0, 2400);
    this.tone({ freq: 420, dur: 0.16, type: 'sine', gain: 0.09, slideTo: 900, filterTo: 2600 });
  }
  /** Shorter, downward air cue when a modal dismisses. */
  uiClose(): void {
    this.noise(0.12, 0.07, 0, 1500);
    this.tone({ freq: 760, dur: 0.13, type: 'sine', gain: 0.08, slideTo: 340 });
  }
  /** Page / tab flip: a crisp filtered noise chirp. */
  pageFlip(): void {
    this.noise(0.08, 0.11, 0, 2800);
    this.tone({ freq: 900, dur: 0.05, type: 'triangle', gain: 0.05, slideTo: 1500 });
  }

  /** Very short tactile cue for a gameplay tap; rate-limited for multi-touch. */
  tap(): void {
    this.ensure();
    const now = this.ctx?.currentTime ?? 0;
    if (now - this.lastInputAt < 0.045) return;
    this.lastInputAt = now;
    const tones = ({
      forest: [520, 700, 'triangle' as Wave], ice: [620, 920, 'sine' as Wave],
      road: [380, 560, 'square' as Wave], sand: [460, 640, 'triangle' as Wave],
      space: [700, 1040, 'sine' as Wave], party: [560, 760, 'triangle' as Wave],
      battle: [420, 620, 'sawtooth' as Wave], chiptune: [900, 1320, 'square' as Wave],
      funk: [480, 660, 'triangle' as Wave], lofi: [440, 600, 'sine' as Wave],
      tropical: [600, 880, 'square' as Wave], disco: [660, 990, 'sawtooth' as Wave],
    } as const)[this.profile];
    this.tone({ freq: tones[0], dur: 0.035, type: tones[2], gain: 0.085, slideTo: tones[1] });
  }

  /** Soft release tick, useful for charge/hold interactions. */
  release(): void {
    this.tone({ freq: 360, dur: 0.045, type: 'sine', gain: 0.07, slideTo: 250 });
  }

  /** Clear, slightly brighter confirmation for a meaningful player action. */
  action(): void {
    this.tone({ freq: 680, dur: 0.055, type: 'square', gain: 0.11, slideTo: 980 });
    this.tone({ freq: 1360, dur: 0.045, type: 'sine', gain: 0.05, delay: 0.025 });
  }

  // ── Round flow ───────────────────────────────────────────────────────────

  countdown(n: number): void {
    if (n > 0) {
      this.tone({ freq: 520, dur: 0.12, type: 'triangle', gain: 0.26, slideTo: 520 });
      this.tone({ freq: 1040, dur: 0.08, type: 'sine', gain: 0.1 });
    } else {
      // GO! — bright rising fanfare with a noise crack.
      [660, 880, 1320].forEach((f, i) => this.tone({ freq: f, dur: 0.2, type: 'triangle', gain: 0.24, delay: i * 0.05 }));
      this.noise(0.14, 0.16, 0, 2600);
    }
  }
  timeWarn(): void {
    this.tone({ freq: 880, dur: 0.07, type: 'square', gain: 0.18 });
    this.tone({ freq: 880, dur: 0.07, type: 'square', gain: 0.12, delay: 0.14 });
  }
  /** Last-3-seconds heartbeat. */
  heartbeat(pitch = 1): void {
    this.tone({ freq: 120 * pitch, dur: 0.12, type: 'sine', gain: 0.3, slideTo: 70 });
  }
  win(): void {
    [523, 659, 784, 1047, 1319].forEach((f, i) =>
      this.tone({ freq: f, dur: 0.24, type: 'triangle', gain: 0.22, delay: i * 0.09 }),
    );
    this.noise(0.3, 0.12, 0.18, 1800);
  }
  lose(): void {
    [440, 370, 294, 220].forEach((f, i) => this.tone({ freq: f, dur: 0.24, type: 'triangle', gain: 0.18, delay: i * 0.11 }));
  }
  cupWin(): void {
    [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => this.tone({ freq: f, dur: 0.3, type: 'square', gain: 0.18, delay: i * 0.1 }));
    [261, 329, 392].forEach((f) => this.tone({ freq: f, dur: 0.9, type: 'triangle', gain: 0.12, delay: 0.4 }));
    this.noise(0.5, 0.16, 0.1, 2200);
  }

  // ── Gameplay ─────────────────────────────────────────────────────────────

  hit(): void {
    this.noise(0.12, 0.32, 0, 900);
    this.tone({ freq: 190, dur: 0.1, type: 'sawtooth', gain: 0.18, slideTo: 80 });
  }
  bounce(): void {
    this.tone({ freq: 520, dur: 0.05, type: 'triangle', gain: 0.12, slideTo: 720 });
  }
  pop(): void {
    this.tone({ freq: 880, dur: 0.07, type: 'sine', gain: 0.2, slideTo: 1420 });
  }
  point(): void {
    const base = {
      forest: 660, ice: 740, road: 520, sand: 590, space: 880, party: 780,
      battle: 560, chiptune: 990, funk: 630, lofi: 560, tropical: 700, disco: 830,
    }[this.profile];
    this.tone({ freq: base, dur: 0.08, type: 'square', gain: 0.15, slideTo: base * 1.25 });
    this.tone({ freq: base * 1.5, dur: 0.12, type: 'square', gain: 0.12, delay: 0.065 });
  }
  err(): void {
    this.tone({ freq: 240, dur: 0.16, type: 'sawtooth', gain: 0.16, slideTo: 120, filterTo: 300 });
  }
  shoot(): void {
    this.noise(0.05, 0.26, 0, 2200);
    this.tone({ freq: 360, dur: 0.07, type: 'sawtooth', gain: 0.13, slideTo: 110 });
  }
  thud(): void {
    this.noise(0.06, 0.18, 0, 500);
    this.tone({ freq: 150, dur: 0.08, type: 'triangle', gain: 0.12, slideTo: 70 });
  }
  powerup(): void {
    this.tone({ freq: 660, dur: 0.06, type: 'sine', gain: 0.18, slideTo: 990 });
    this.tone({ freq: 990, dur: 0.1, type: 'sine', gain: 0.14, slideTo: 1480, delay: 0.05 });
    this.tone({ freq: 1480, dur: 0.12, type: 'triangle', gain: 0.1, delay: 0.1 });
  }
  /** Coin / pickup sparkle: a bright two-tone blip. */
  coin(): void {
    this.tone({ freq: 1046, dur: 0.05, type: 'square', gain: 0.12 });
    this.tone({ freq: 1568, dur: 0.09, type: 'square', gain: 0.12, delay: 0.045 });
  }
  /** Star pickup: rising shimmer. */
  starPickup(): void {
    [880, 1174, 1568].forEach((f, i) => this.tone({ freq: f, dur: 0.08, type: 'triangle', gain: 0.11, delay: i * 0.04 }));
  }
  /** Level up: short triumphant arpeggio. */
  levelUp(): void {
    [523, 659, 784, 1047].forEach((f, i) => this.tone({ freq: f, dur: 0.14, type: 'square', gain: 0.13, delay: i * 0.06 }));
  }
  /** Achievement fanfare: bright chord stab. */
  achievement(): void {
    [659, 784, 988, 1319].forEach((f) => this.tone({ freq: f, dur: 0.42, type: 'triangle', gain: 0.14 }));
    this.noise(0.3, 0.1, 0.05, 2400);
  }
  /** Rising combo chime — pitch climbs with the streak. */
  combo(level: number): void {
    const base = 440 * Math.pow(1.16, Math.min(level - 1, 9));
    this.tone({ freq: base, dur: 0.08, type: 'square', gain: 0.18, slideTo: base * 1.5 });
    this.tone({ freq: base * 1.25, dur: 0.14, type: 'triangle', gain: 0.13, slideTo: base * 2, delay: 0.055 });
  }
  explosion(): void {
    this.noise(0.24, 0.5, 0, 700);
    this.tone({ freq: 90, dur: 0.22, type: 'sawtooth', gain: 0.22, slideTo: 38, filterTo: 120 });
  }
  /** Whoosh used for transitions / camera-free "zoom" feelings. */
  whoosh(): void {
    this.noise(0.22, 0.1, 0, 1600);
    this.tone({ freq: 180, dur: 0.22, type: 'triangle', gain: 0.08, slideTo: 640 });
  }

  // ── Music ────────────────────────────────────────────────────────────────

  /** midi note number -> frequency in Hz. */
  private static nf(midi: number): number {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  /** Build a full-song table. Values are compact grids read per 16th step. */
  private static song(profile: Profile): Song {
    const MAJ = [0, 2, 4, 5, 7, 9, 11];
    const MIN = [0, 2, 3, 5, 7, 8, 10];
    const DOR = [0, 2, 3, 5, 7, 9, 10];
    const K = { drive: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0], four: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0] };
    const SN = [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0];
    const HT8 = [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0];
    const HT16 = new Array(16).fill(1);
    switch (profile) {
      case 'forest':
        return { bpm: 100, root: 57, scale: MAJ, prog: [0, 3, 4, 3], kick: K.four, snare: [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0], hat: HT8,
          bass: [0, null, null, 0, null, null, 4, null, 0, null, null, 2, null, null, 4, null], lead: [4, null, null, 6, null, 5, null, null, 4, null, 2, null, null, 4, null, null],
          leadWave: 'triangle', bassWave: 'sine', pad: true, arp: true, leadGain: 0.17, padGain: 0.12, arpGain: 0.09, swing: 0.08 };
      case 'ice':
        return { bpm: 120, root: 60, scale: MAJ, prog: [0, 5, 3, 4], kick: K.drive, snare: SN, hat: HT8,
          bass: [0, null, 0, null, 7, null, 0, null, 5, null, 5, null, 0, null, 4, null], lead: [7, null, null, 5, null, 4, null, null, 2, null, 4, null, 5, null, null, null],
          leadWave: 'sine', bassWave: 'triangle', pad: true, arp: true, leadGain: 0.18, padGain: 0.1, arpGain: 0.11, swing: 0 };
      case 'road':
        return { bpm: 132, root: 45, scale: MIN, prog: [0, 5, 6, 4], kick: K.drive, snare: SN, hat: HT16,
          bass: [0, 0, null, 0, 0, null, 0, 0, 0, 0, null, 3, null, 3, 0, 0], lead: [null, null, 7, null, null, 5, null, 7, null, null, 4, null, null, 2, null, 4],
          leadWave: 'sawtooth', bassWave: 'sawtooth', pad: false, arp: true, leadGain: 0.14, padGain: 0, arpGain: 0.1, swing: 0 };
      case 'sand':
        return { bpm: 96, root: 50, scale: DOR, prog: [0, 6, 3, 4], kick: [1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1], hat: HT8,
          bass: [0, null, null, null, 4, null, null, 0, null, null, 5, null, null, 4, null, null], lead: [4, null, null, null, 2, null, 4, null, null, 7, null, null, 5, null, null, null],
          leadWave: 'triangle', bassWave: 'sine', pad: true, arp: false, leadGain: 0.16, padGain: 0.13, arpGain: 0, swing: 0.12 };
      case 'space':
        return { bpm: 110, root: 57, scale: MIN, prog: [0, 3, 5, 4], kick: K.four, snare: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], hat: [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0],
          bass: [0, null, null, null, null, null, null, 0, null, null, 3, null, null, null, null, null], lead: [7, null, null, null, 9, null, null, 7, null, null, 5, null, null, null, 4, null],
          leadWave: 'sine', bassWave: 'sawtooth', pad: true, arp: true, leadGain: 0.15, padGain: 0.14, arpGain: 0.08, swing: 0 };
      case 'party':
        return { bpm: 124, root: 60, scale: MAJ, prog: [0, 4, 5, 3], kick: K.drive, snare: SN, hat: HT8,
          bass: [0, null, 0, null, 4, null, 0, null, 5, null, 5, null, 0, null, 2, null], lead: [4, null, 5, null, 7, null, null, 4, null, 2, null, 4, null, 7, null, null],
          leadWave: 'triangle', bassWave: 'sawtooth', pad: true, arp: true, leadGain: 0.18, padGain: 0.11, arpGain: 0.1, swing: 0.06 };
      // ── Three new profiles for extra variety ───────────────────────────────
      case 'battle':
        // Hard-driving action: minor key, aggressive 16th hats, punchy sawtooth lead.
        return { bpm: 140, root: 45, scale: MIN, prog: [0, 6, 3, 5], kick: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 0, 0], snare: SN, hat: HT16,
          bass: [0, 0, null, 0, null, 0, 0, null, 3, null, 0, null, 5, null, 3, 0], lead: [null, 7, null, null, 5, null, 7, null, null, 9, null, 7, null, 5, null, null],
          leadWave: 'sawtooth', bassWave: 'sawtooth', pad: false, arp: true, leadGain: 0.16, padGain: 0, arpGain: 0.12, swing: 0 };
      case 'chiptune':
        // Retro 8-bit arcade feel: square wave everything, fast tempo, bright major.
        return { bpm: 148, root: 62, scale: MAJ, prog: [0, 4, 5, 3], kick: K.drive, snare: [0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0], hat: HT16,
          bass: [0, null, 4, null, 0, null, 5, null, 0, null, 4, null, 7, null, 5, null], lead: [7, null, 9, null, 7, null, null, 5, null, 4, null, 5, 7, null, null, 9],
          leadWave: 'square', bassWave: 'square', pad: false, arp: true, leadGain: 0.16, padGain: 0, arpGain: 0.14, swing: 0 };
      case 'funk':
        // Groovy syncopated funk: Dorian, heavy swing, slap-style bass, wah lead.
        return { bpm: 104, root: 53, scale: DOR, prog: [0, 4, 6, 3], kick: [1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], snare: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0], hat: HT8,
          bass: [0, null, null, 0, null, 0, null, null, 3, null, 0, null, null, 5, null, 3], lead: [7, null, null, null, 5, null, null, 7, null, null, 4, null, 5, null, null, null],
          leadWave: 'triangle', bassWave: 'sawtooth', pad: true, arp: false, leadGain: 0.19, padGain: 0.09, arpGain: 0, swing: 0.16 };
      case 'lofi':
        // Slow, warm study beat: soft kick, brushed snare, long pad, lazy lead.
        return { bpm: 84, root: 53, scale: DOR, prog: [0, 3, 4, 5], kick: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0], snare: [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1], hat: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
          bass: [0, null, null, null, null, null, 4, null, 0, null, null, null, 5, null, null, null], lead: [4, null, null, 5, null, null, 7, null, null, 4, null, null, 2, null, null, null],
          leadWave: 'triangle', bassWave: 'sine', pad: true, arp: false, leadGain: 0.15, padGain: 0.15, arpGain: 0, swing: 0.14 };
      case 'tropical':
        // Island party: bright major, offbeat kick, marimba-ish square arp.
        return { bpm: 108, root: 55, scale: MAJ, prog: [0, 5, 3, 4], kick: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0], snare: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0], hat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0],
          bass: [0, null, 0, null, null, 4, null, null, 0, null, 0, null, 5, null, null, 4], lead: [7, null, null, 4, null, 7, null, null, 9, null, 7, null, null, 4, null, null],
          leadWave: 'square', bassWave: 'triangle', pad: false, arp: true, leadGain: 0.15, padGain: 0, arpGain: 0.12, swing: 0.04 };
      case 'disco':
        // Four-on-the-floor disco: minor groove, octave-bounce bass, wide arp.
        return { bpm: 122, root: 57, scale: MIN, prog: [0, 5, 6, 4], kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0], hat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0],
          bass: [0, null, null, 7, 0, null, null, 7, 0, null, null, 5, 0, null, 7, null], lead: [7, null, null, null, 9, null, 7, null, null, 5, null, null, 4, null, 5, null],
          leadWave: 'sawtooth', bassWave: 'sawtooth', pad: true, arp: true, leadGain: 0.14, padGain: 0.1, arpGain: 0.13, swing: 0 };
    }
  }

  /** Resolve a scale degree (may exceed the octave) to a midi note. */
  private static degree(root: number, scale: number[], degree: number, octave = 0): number {
    const len = scale.length;
    const oct = Math.floor(degree / len);
    const idx = ((degree % len) + len) % len;
    return root + 12 * (oct + octave) + (scale[idx] ?? 0);
  }

  /** Triad stacked in thirds on a scale degree. */
  private static triad(root: number, scale: number[], degree: number): number[] {
    return [0, 2, 4].map((s) => Sfx.degree(root, scale, degree + s));
  }

  /**
   * Schedule a single note into the music bus. Uses short envelopes so many
   * voices can stack without smearing, and optional filter/vibrato/detune to
   * give each layer its own colour.
   */
  private note(midi: number, t0: number, dur: number, wave: Wave, gain: number, opts: VoiceOpts = {}): void {
    const ctx = this.ctx;
    const dest = opts.dest ?? this.musicInput;
    if (!ctx || !dest) return;
    const freq = Sfx.nf(midi);
    const a = opts.attack ?? 0.008;
    const r = opts.release ?? Math.max(0.06, dur * 0.9);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + r);

    const make = (detune: number): OscillatorNode => {
      const osc = ctx.createOscillator();
      osc.type = wave;
      osc.frequency.value = freq;
      if (detune) osc.detune.value = detune;
      osc.connect(g);
      osc.start(t0);
      osc.stop(t0 + dur + r + 0.02);
      return osc;
    };
    const primary = make(0);
    if (opts.detune) {
      make(-opts.detune);
      make(opts.detune);
    }
    if (opts.vib) {
      // Singing lead: a slow LFO wobbles the primary oscillator's detune.
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 5.5;
      const lg = ctx.createGain();
      lg.gain.value = opts.vib;
      lfo.connect(lg).connect(primary.detune);
      lfo.start(t0);
      lfo.stop(t0 + dur + r + 0.02);
    }
    let tail: AudioNode = g;
    if (opts.filterFrom && opts.filterTo) {
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(opts.filterFrom, t0);
      filt.frequency.exponentialRampToValueAtTime(Math.max(120, opts.filterTo), t0 + dur + r);
      g.connect(filt);
      tail = filt;
    }
    tail.connect(dest);
  }

  private kick(t0: number, gain = 0.6): void {
    const ctx = this.ctx;
    const dest = this.musicInput;
    if (!ctx || !dest) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, t0);
    osc.frequency.exponentialRampToValueAtTime(48, t0 + 0.12);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
    osc.connect(g).connect(dest);
    osc.start(t0);
    osc.stop(t0 + 0.24);
    // Sidechain dip: the pad/bass duck a hair under every kick for pump.
    if (this.duck) {
      const d = this.duck.gain;
      d.cancelScheduledValues(t0);
      d.setValueAtTime(1, t0);
      d.linearRampToValueAtTime(0.72, t0 + 0.02);
      d.linearRampToValueAtTime(1, t0 + 0.18);
    }
  }

  private percussion(t0: number, kind: 'snare' | 'hat', gain: number): void {
    const ctx = this.ctx;
    const dest = this.musicInput;
    if (!ctx || !dest) return;
    const dur = kind === 'snare' ? 0.16 : 0.05;
    const frames = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / frames, kind === 'snare' ? 1.2 : 3.2);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filt = ctx.createBiquadFilter();
    filt.type = 'highpass';
    filt.frequency.value = kind === 'snare' ? 1400 : 7000;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(filt).connect(g).connect(dest);
    src.start(t0);
  }

  /** Queue every layer that fires on one 16th step of the current song. */
  private scheduleStep(step: number, t0: number): void {
    const song = Sfx.song(this.profile);
    const spb = 60 / song.bpm;
    const s16 = step % 16;
    const bar = Math.floor(step / 16);
    const inBar = s16;
    // Light swing pushes off-8th notes slightly late.
    const swing = song.swing && s16 % 2 === 1 ? song.swing * spb * 0.5 : 0;
    const time = t0 + swing;
    // The per-round variant rotates the chord cycle and the 8-bar form, so
    // two rounds of the same theme never line up note for note.
    const v = this.variant;
    const chordDeg = song.prog[(bar + v) % song.prog.length] ?? 0;
    const chord = Sfx.triad(song.root, song.scale, chordDeg);
    // Arrangement: which bars carry which layers, evolving every 8-bar phrase.
    const phrase = (bar + v) % 8;
    const drumsOn = phrase !== 3; // drop a bar for a break every 8
    const fullOn = phrase >= 2; // first two bars are an intro build
    const arpOn = song.arp && phrase % 4 >= 1;
    // Call and response: every second 4-bar block displaces the riff and lifts
    // it an octave, giving the loop two distinct faces instead of one riff.
    const answer = ((bar + v) >> 2) % 2 === 1;
    const leadShift = answer ? 3 : 0;
    const leadOct = answer ? 2 : 1;
    // Breakdown bar every 32: drums out, pad and lead hold the room.
    const breakdown = (bar + v) % 32 === 30;
    const beat = drumsOn && !breakdown;
    // Turnaround fill on the last bar of each phrase.
    const fill = beat && phrase === 7 && (s16 === 13 || s16 === 15);

    if (beat && song.kick[s16]) this.kick(time, 0.55);
    if (beat && song.snare[s16]) this.percussion(time, 'snare', 0.22);
    if (beat && song.hat[s16]) this.percussion(time, 'hat', s16 % 4 === 2 ? 0.09 : 0.06);
    if (fill) this.percussion(time, 'snare', s16 === 15 ? 0.27 : 0.15);

    // Pad: hold the triad from the bar down, with a slow lowpassed swell.
    if (song.pad && inBar === 0) {
      const dur = spb * 4;
      chord.forEach((m) => this.note(m - 12, time, dur * 0.92, 'triangle', song.padGain, { detune: 6, attack: 0.25, release: dur * 0.5, filterFrom: 1400, filterTo: 700 }));
    }

    // Bass line; the answer phrase pushes it two steps late for lift.
    const bd = song.bass[(s16 + (answer && s16 >= 2 ? 2 : 0)) % 16];
    if (fullOn && bd !== null && bd !== undefined) {
      const midi = Sfx.degree(song.root, song.scale, chordDeg + bd, -1);
      this.note(midi, time, spb * 0.22, song.bassWave, 0.26, { attack: 0.004, release: 0.06, filterFrom: 900, filterTo: 260 });
    }

    // Lead melody.
    const ld = song.lead[(s16 + leadShift) % 16];
    if (fullOn && ld !== null && ld !== undefined) {
      const midi = Sfx.degree(song.root, song.scale, chordDeg + ld, leadOct);
      this.note(midi, time, spb * 0.3, song.leadWave, song.leadGain, { vib: 9 });
      // Answer phrases stack a third above on the downbeat: instant harmony.
      if (answer && s16 === 0) {
        const harm = Sfx.degree(song.root, song.scale, chordDeg + ld + 2, leadOct);
        this.note(harm, time, spb * 0.32, 'triangle', song.leadGain * 0.5, { detune: 5 });
      }
      // Send the lead a touch to the delay so its tail blooms into the room.
      if (this.delay && this.ctx) {
        const actx = this.ctx;
        const og = actx.createGain();
        og.gain.value = 0.5;
        this.connectTo(actx.currentTime, midi, time, spb * 0.3, song.leadWave, song.leadGain * 0.4, og);
        og.connect(this.delay);
      }
    }

    // Arpeggio sparkle: run chord tones on the 16ths.
    if (arpOn && !breakdown) {
      const seq = [0, 1, 2, 1];
      const tone = chord[seq[s16 % 4]!]! + 12;
      if (s16 % 2 === 0) this.note(tone, time, spb * 0.12, 'square', song.arpGain, { attack: 0.002, release: 0.03 });
    }
  }

  /** Route a lead copy into the delay send node. */
  private connectTo(_now: number, midi: number, t0: number, dur: number, wave: Wave, gain: number, send: GainNode): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.value = Sfx.nf(midi);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + 0.05);
    osc.connect(g);
    g.connect(send);
    osc.start(t0);
    osc.stop(t0 + dur + 0.07);
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const song = Sfx.song(this.profile);
    const seconds16 = 60 / song.bpm / 4;
    while (this.nextNoteTime < ctx.currentTime + this.lookahead) {
      if (this.musicEnabled && this.enabled) this.scheduleStep(this.musicStep, this.nextNoteTime);
      this.nextNoteTime += seconds16;
      this.musicStep++;
    }
  }

  /**
   * Start a generative soundtrack bed for a profile. Each arena gets its own
   * tempo, harmony and instrumentation; the 8-bar arrangement and swing make
   * the loop evolve instead of repeating a single flat riff.
   * Calling with a new profile restarts the sequencer so the new feel kicks in immediately.
   */
  startMusic(profile: Profile = 'party'): void {
    this.ensure();
    const changed = profile !== this.profile;
    this.profile = profile;
    if (this.schedulerTimer !== null && !changed) return;
    // Stop the old sequencer timer before starting a fresh one.
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    const ctx = this.ctx;
    if (!ctx) return;
    this.musicStep = 0;
    // Fresh arrangement offset per round: chord cycle, form and answer phrase.
    this.variant = Math.floor(Math.random() * 4);
    this.nextNoteTime = ctx.currentTime + 0.1;
    this.schedule();
    this.schedulerTimer = window.setInterval(() => this.schedule(), 25);
  }

  stopMusic(): void {
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }
}
