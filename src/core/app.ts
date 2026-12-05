import { Assets } from './assets';
import { Sfx } from './audio';
import { GAME_FONT } from './draw';
import { Fx } from './fx';
import { setHaptics } from './haptics';
import { Input } from './input';
import type { Scene } from './match';
import { PLAYER_COLORS, PLAYER_DEEP, PLAYER_NAMES, fitView, type GameMode, type PlayerSlot } from './types';
import { setView } from './viewport';

export interface Settings {
  sound: boolean;
  music: boolean;
}

const STORAGE_KEY = 'nookplay.settings.v1';

export class App {
  readonly canvas: HTMLCanvasElement;
  readonly g: CanvasRenderingContext2D;
  readonly assets = new Assets();
  readonly audio = new Sfx();
  readonly fx = new Fx();
  readonly input = new Input();
  scene: Scene | null = null;
  settings: Settings = { sound: true, music: true };
  playerCount = 2;

  private last = 0;
  private acc = 0;
  private raf = 0;
  private reported = new Set<string>();
  /** First scene exception, kept so the message stays on screen instead of flashing. */
  private crash: unknown = null;
  /** Total rendered time — drives ambient motion (bobbing, drifting) in scenes. */
  clock = 0;
  /** 1 right after a scene swap, fading to 0 as the new stage slides in. */
  private sceneIn = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const g = canvas.getContext('2d', { alpha: false });
    if (!g) throw new Error('Canvas 2D is unavailable in this browser');
    this.g = g;
    this.loadSettings();
    this.input.attach(canvas);
    window.addEventListener('resize', () => this.resize());
    window.visualViewport?.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.input.reset();
    });
    canvas.addEventListener('pointerdown', () => this.audio.resume(), { once: true });
    window.addEventListener('keydown', () => this.audio.resume(), { once: true });
    this.resize();
  }

  private loadSettings(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Settings>;
        this.settings = {
          sound: parsed.sound !== false,
          music: parsed.music !== false,
        };
      }
    } catch {
      /* storage unavailable: defaults are fine */
    }
    this.audio.setEnabled(this.settings.sound);
    this.audio.setMusic(this.settings.music);
    // A muted game stays still in the hand as well as silent in the ear.
    setHaptics(this.settings.sound);
  }

  saveSettings(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      /* ignore */
    }
  }

  players(): PlayerSlot[] {
    return Array.from({ length: this.playerCount }, (_, i) => this.slot(i, PLAYER_NAMES[i] ?? 'PLAYER'));
  }

  /**
   * Seats for one round. Local keeps the colour names; versus rounds name the
   * machine seats so the HUD never calls a CPU "Blue", and a solo challenge
   * is a single seat whatever the party size is set to.
   */
  playersFor(mode: GameMode, count = this.playerCount): PlayerSlot[] {
    const n = mode === 'solo' ? 1 : Math.max(1, Math.min(4, count));
    return Array.from({ length: n }, (_, i) => {
      if (mode === 'local') return this.slot(i, PLAYER_NAMES[i] ?? 'PLAYER');
      if (i === 0) return this.slot(0, 'You', 'YOU');
      return this.slot(i, `CPU ${i + 1}`, 'CPU');
    });
  }

  private slot(index: number, name: string, label?: string): PlayerSlot {
    return {
      index,
      name,
      label,
      color: PLAYER_COLORS[index] ?? '#fff',
      deep: PLAYER_DEEP[index] ?? '#000',
      team: index,
    };
  }

  setScene(scene: Scene): void {
    this.scene?.exit?.();
    this.input.reset();
    this.scene = scene;
    this.input.players = this.playerCount;
    this.sceneIn = 1;
    scene.enter?.();
    scene.resize?.();
  }

  private playerSize(): { w: number; h: number } {
    // clientWidth excludes any scrollbars; innerWidth is the fallback on the
    // very first frame before layout settles.
    return {
      w: Math.max(1, this.canvas.clientWidth || window.innerWidth),
      h: Math.max(1, this.canvas.clientHeight || window.innerHeight),
    };
  }

  /** Reads the notch / home-indicator insets reported by the platform. */
  private safeInsets(): { top: number; right: number; bottom: number; left: number } {
    const probe = document.getElementById('safe-probe');
    if (!probe) return { top: 0, right: 0, bottom: 0, left: 0 };
    const cs = getComputedStyle(probe);
    return {
      top: parseFloat(cs.paddingTop) || 0,
      right: parseFloat(cs.paddingRight) || 0,
      bottom: parseFloat(cs.paddingBottom) || 0,
      left: parseFloat(cs.paddingLeft) || 0,
    };
  }

  private resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const { w, h } = this.playerSize();
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    setView(w, h, this.safeInsets());
    this.g.imageSmoothingEnabled = true;
    this.scene?.resize?.();
  }

  async boot(onMenuReady?: () => void): Promise<void> {
    // Start the loop straight away so the menu paints on frame one instead of
    // leaving a black canvas behind the 1.5 MB of sprite sheets.
    this.start();
    try {
      await this.assets.loadAll(onMenuReady);
    } catch (err) {
      console.error('[nookplay] asset load failed', err);
    }
  }

  private start(): void {
    this.last = performance.now();
    const frame = (now: number): void => {
      const raw = (now - this.last) / 1000;
      this.last = now;
      const dt = Math.min(raw, 0.05);
      this.clock += dt;
      if (this.sceneIn > 0) this.sceneIn = Math.max(0, this.sceneIn - dt / 0.36);
      this.acc += dt;
      const step = 1 / 60;
      let guard = 0;
      // Hit-stop: a frozen frame keeps the party trick alive (big impact,
      // final countdown beat) without letting the simulation drift.
      if (this.fx.hitStopTimer > 0) {
        this.fx.update(dt);
        this.acc = 0;
      }
      try {
        while (this.acc >= step && guard < 4) {
          this.scene?.update(step);
          this.acc -= step;
          guard++;
        }
      } catch (err) {
        this.reportOnce('update', err);
      }
      if (this.acc > step) this.acc = 0;
      const g = this.g;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const { w, h } = this.playerSize();
      const { scale, ox, oy } = fitView(w, h);
      const shake = this.fx.getShake();
      const roll = this.fx.getTilt();

      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = '#000000';
      g.fillRect(0, 0, this.canvas.width, this.canvas.height);

      // Scene change: the new stage pushes in slightly oversized and settles,
      // which reads as a camera move instead of a web page swap.
      const zoomIn = this.sceneIn * this.sceneIn;
      // Impact punch and the scene-in push share one camera zoom, so a hit in
      // the first frames of a round does not fight the transition.
      const zoom = (1 + zoomIn * 0.06) * this.fx.getZoom();
      const cw = w / scale;
      const ch = h / scale;
      const k = scale * zoom;
      // A rolled camera would uncover the letterbox edge, so the frame takes a
      // hair of overscan for exactly as long as it is tipped.
      const over = roll !== 0 ? 1.014 : 1;
      const cos = Math.cos(roll) * over;
      const sin = Math.sin(roll) * over;
      const cx = cw / 2;
      const cy = ch / 2;
      const m11 = k * cos;
      const m12 = k * sin;
      const m21 = -k * sin;
      const m22 = k * cos;
      const originX = ox + shake.x + scale * cx;
      const originY = oy + shake.y + scale * cy;
      g.setTransform(
        dpr * m11,
        dpr * m12,
        dpr * m21,
        dpr * m22,
        dpr * (originX - (m11 * cx + m21 * cy)),
        dpr * (originY - (m12 * cx + m22 * cy)),
      );
      try {
        this.scene?.draw(g);
        this.fx.drawFlash(g, cw, ch);
        if (this.sceneIn > 0) {
          const k = zoomIn;
          // Slide the scene in from slightly below so it reads as a navigation
          // move rather than a plain dissolve.
          const slideY = this.sceneIn * this.sceneIn * ch * 0.04;
          g.save();
          g.translate(0, slideY);
          g.restore();
          g.fillStyle = `rgba(10,4,28,${k * 0.7})`;
          g.fillRect(-cw * 0.5, -ch * 0.5, cw * 2, ch * 2);
        }
      } catch (err) {
        if (!this.crash) this.crash = err;
        this.reportOnce('draw', err);
      }
      if (this.crash !== null) this.drawCrashScreen(g, this.crash);
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  /** Surfaces a scene failure instead of letting the loop die on a blank canvas. */
  private reportOnce(where: string, err: unknown): void {
    const key = `${where}:${err instanceof Error ? err.message : String(err)}`;
    if (this.reported.has(key)) return;
    this.reported.add(key);
    console.error(`[nookplay] ${where} failed`, err);
  }

  private drawCrashScreen(g: CanvasRenderingContext2D, err: unknown): void {
    const msg = err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err);
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#0d0a1c';
    g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    g.fillStyle = '#ffd24a';
    g.font = `800 28px ${GAME_FONT}`;
    g.textAlign = 'center';
    g.fillText('Scene error', this.canvas.width / 2, 80);
    g.font = `600 16px ${GAME_FONT}`;
    g.fillStyle = '#fff6e4';
    const lines = msg.split('\n').slice(0, 14);
    lines.forEach((line, i) => {
      g.fillText(line.slice(0, 120), this.canvas.width / 2, 130 + i * 22);
    });
    g.restore();
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.audio.stopMusic();
    this.input.detach();
  }
}
