import type { App } from '../core/app';
import { type HapticKind } from '../core/haptics';
import { gsap } from 'gsap';
import { modalClose, snapIn, uiPop, uiPress, type PopState } from '../core/gsap-fx';
import {
  FILTERS,
  P,
  PLAYER,
  TYPE_OF,
  alpha,
  backdrop,
  button,
  drawIcon,
  fitSize,
  label,
  mascot,
  orb,
  panel,
  roundButton,
  scrim,
  screenShade,
  tileColor,
  title,
  type FilterId,
  type IconKind,
} from '../core/ui234';
import { DISPLAY_FONT, GAME_FONT, roundRect } from '../core/draw';
import type { Scene } from '../core/match';
import { bestScore } from '../core/best';
import { CATALOG, gameModes, gamesFor } from '../games';
import { CUP_LENGTHS } from '../core/tournament';
import type { GameDef, GameMode, Rect } from '../core/types';
import { designH, designW, safe, view } from '../core/viewport';


import { CARD_ART, drawCardArt } from './card-art';

type Screen = 'title' | 'home' | 'roster' | 'games' | 'cup' | 'settings' | 'howto';

export interface MenuHooks {
  startGame(def: GameDef, mode: GameMode): void;
  startCup(rounds: number): void;
  setPlayerCount(n: number): void;
  toggleSound(): void;
  toggleMusic(): void;
  /** Opens the education flow (NookPlay Belajar). Optional so tests/embeds can omit it. */
  onBelajar?(): void;
  /** Opens the standalone 3D game. */
  on3D?(): void;
}

/** Short neutral control categories for the library cards. */
export const CONTROL_HINT: Record<string, string> = {
  stick: 'MOVE',
  tap: 'ACTION',
  hold: 'BOOST',
  drag: 'AIM',
  aim: 'AIM',
  swipe: 'DIRECTION',
};

const LOGO_ICON = 'animal.chicken';
const WORDMARK = 'NOOKPLAY';

interface HeaderLayout {
  portrait: boolean;
  w: number;
  h: number;
  pad: number;
  insetX: number;
  insetY: number;
  insetR: number;
  insetB: number;
  headerH: number;
  logo: Rect;
  /** Currency-style pills: [players, game count]. */
  chips: Rect[];
  tabs: Rect[];
  band: { y: number; h: number };
  sound: { x: number; y: number; d: number };
  gear: { x: number; y: number; d: number };
  back: Rect;
}

/** Centred shelf: every tile is fully on screen and carries its own name. */
interface LibraryLayout {
  grid: Rect;
  prev: Rect;
  next: Rect;
  cols: number;
  rows: number;
  tileW: number;
  tileH: number;
  gap: number;
  /** Suggested page size for the list feeding this grid. */
  per: number;
}

/**
 * The front end: a chunky, colour-blocked mobile-game shell. Everything is
 * drawn in design units, laid out from the live viewport, so the same screens
 * fill a phone in landscape, a tablet, or a desktop browser.
 */
/**
 * Menu soundtrack rotation: a different arrangement every visit, so returning
 * from a round never drops the player back into the same four bars.
 */
const MENU_SONGS = ['party', 'tropical', 'disco', 'funk', 'lofi'] as const;
let menuSong = Math.floor(Math.random() * MENU_SONGS.length);

export class MenuScene implements Scene {
  screen: Screen = 'title';
  private page = 0;
  private filter: FilterId = 'ALL';
  private hovered: string | null = null;
  private devStart: GameDef | null = null;
  private t = 0;
  private enterT = 0;
  /** 0..1 reveal for the hover-only PLAY pill and sparkles. */
  private hoverT = 0;
  /** GSAP-sprung press pop: id of the widget + its live scale channel. */
  private pop: { id: string; scale: number } | null = null;
  /** GSAP-driven per-glyph states so title text snaps in, not fades flat. */
  private titleChars: { off: number; a: number }[] = [];
  private titleKey = '';
  private wmChars = WORDMARK.split('').map(() => ({ off: 0, a: 1 }));
  private played = new Set<string>();
  /** Which game the mode sheet is asking about, if any. */
  private sheet: {
    def: GameDef;
    t: number;
    /** Modal card motion channels (scale/tilt/fade), tweened by GSAP. */
    pop: PopState;
    /** Per-row cascade reveal (0 -> 1), staggered by GSAP. */
    rowStates: { k: number }[];
    /** Scrim fade behind the modal (0 -> 1). */
    scrimK: number;
    /** True while the dismiss spring plays; input is ignored. */
    closing: boolean;
  } | null = null;

  constructor(
    private app: App,
    private hooks: MenuHooks,
  ) {
    const q = typeof window === 'undefined' ? new URLSearchParams() : new URLSearchParams(window.location.search);
    const screen = q.get('screen');
    if (screen === 'games' || screen === 'roster' || screen === 'cup' || screen === 'settings' || screen === 'howto') {
      this.screen = screen;
    }
    const game = q.get('game');
    if (game) this.devStart = CATALOG.find((g) => g.id === game) ?? null;
  }

  /** Opens the library on the page containing a given game id. */
  openLibrary(gameId?: string): void {
    this.screen = 'games';
    this.filter = 'ALL';
    if (gameId) {
      const idx = this.visibleGames().findIndex((g) => g.id === gameId);
      this.page = idx >= 0 ? Math.floor(idx / this.pageSize()) : 0;
    } else {
      this.page = 0;
    }
  }

  enter(): void {
    this.app.input.players = 1;
    this.app.input.topInset = 0;
    this.enterT = 0;
    this.hoverT = 0;
    this.sheet = null;
    menuSong = (menuSong + 1) % MENU_SONGS.length;
    this.app.audio.startMusic(MENU_SONGS[menuSong]);
    if (this.devStart) {
      const def = this.devStart;
      this.devStart = null;
      this.hooks.startGame(def, 'local');
    }
  }

  exit(): void {
    if (typeof document !== 'undefined') document.body.style.cursor = 'default';
  }

  update(dt: number): void {
    const input = this.app.input;
    input.beginFrame(dt);
    this.t += dt;
    this.enterT += dt;

    // The mode sheet is modal: it reads the frame before any screen does.
    if (this.sheet) {
      this.sheet.t += dt;
      this.updateSheet();
      input.endFrame();
      return;
    }

    if (input.escapePressed()) {
      if (this.screen === 'home') this.go('title');
      else if (this.screen !== 'title') this.go('home');
      else this.app.audio.back();
      input.endFrame();
      return;
    }

    if (this.screen === 'title') {
      this.updateTitle();
      input.endFrame();
      return;
    }

    const m = this.metrics();
    const prevHover = this.hovered;
    this.hovered = this.hoverAt(input.hover.x, input.hover.y);
    if (this.hovered !== prevHover) this.hoverT = 0;
    if (this.hovered) this.hoverT = Math.min(1, this.hoverT + dt * 7);
    // The whole menu is canvas: give the pointer a cursor cue over every hit.
    if (typeof document !== 'undefined') {
      const cursor = this.hovered ? 'pointer' : 'default';
      if (document.body.style.cursor !== cursor) document.body.style.cursor = cursor;
    }
    // Mouse players get a tiny confirmation when the pointer finds a target.
    if (this.hovered && this.hovered !== prevHover && !input.touch) this.app.audio.tick();

    // Header controls are shared by every screen.
    // Tab bar: the same chunky pills on every screen, like the reference shell.
    const TAB_TARGETS: Screen[] = ['home', 'cup', 'howto'];
    TAB_TARGETS.forEach((target, i) => {
      const r = m.tabs[i];
      if (!r) return;
      if (this.press(r)) {
        if (this.screen === target) this.app.audio.click();
        else this.go(target);
      }
    });
    // Filter pills sit in the divider band and work on every screen.
    this.filterRects(m).forEach((r, i) => {
      if (this.press(r)) {
        const next = FILTERS[i]?.id ?? 'ALL';
        if (next !== this.filter) {
          this.app.audio.click();
          this.filter = next;
          this.page = 0;
          this.bump(`f-${next}`);
        }
      }
    });
    if (this.pressCircle(m.sound)) {
      this.hooks.toggleSound();
      this.app.audio.click();
      uiPress('tap');
    }
    if (this.pressCircle(m.gear)) {
      this.go('settings');
    }
    if (this.press(m.back)) this.go(this.screen === 'home' ? 'title' : 'home');

    switch (this.screen) {
      case 'home':
        this.updateHome(m);
        break;
      case 'games':
        this.updateGames(m);
        break;
      case 'roster':
        this.updateRoster(m);
        break;
      case 'cup':
        this.updateCup(m);
        break;
      case 'settings':
        this.updateSettings(m);
        break;
      case 'howto':
        this.updateHowTo(m);
        break;
    }
    input.endFrame();
  }

  // ------------------------------------------------------------------ input

  /** Hit boxes of the title screen, shared by drawing and input. */
  private titleLayout(): {
    play: Rect;
    cup: Rect;
    threeD: Rect;
    how: Rect;
    seats: Rect[];
    gear: { x: number; y: number; d: number };
    sound: { x: number; y: number; d: number };
    markY: number;
    markSize: number;
  } {
    const w = designW();
    const h = designH();
    const sf = safe();
    const bw = Math.min(w * 0.42, 520);
    const cx = w / 2;
    const playH = Math.min(h * 0.17, 118);
    const playY = h * 0.43;
    const rowH = Math.min(h * 0.12, 84);
    const rowY = playY + playH + h * 0.035;
    const thirdGap = 10;
    const third = (bw - thirdGap * 2) / 3;
    const seatH = Math.min(h * 0.1, 70);
    const seatY = rowY + rowH + h * 0.05;
    const sw = Math.min(110, bw / 3 - 10);
    const d = Math.min(64, h * 0.1);
    return {
      play: { x: cx - bw / 2, y: playY, w: bw, h: playH },
      cup: { x: cx - bw / 2, y: rowY, w: third, h: rowH },
      threeD: { x: cx - third / 2, y: rowY, w: third, h: rowH },
      how: { x: cx + bw / 2 - third, y: rowY, w: third, h: rowH },
      seats: [2, 3, 4].map((_, i) => ({ x: cx - (sw * 3 + 24) / 2 + i * (sw + 12), y: seatY, w: sw, h: seatH })),
      gear: { x: w - sf.right - 20 - d * 1.9, y: sf.top + 18 + d / 2, d },
      sound: { x: w - sf.right - 14 - d / 2, y: sf.top + 18 + d / 2, d },
      markY: h * 0.24,
      markSize: Math.min(w * 0.115, h * 0.22),
    };
  }

  private updateTitle(): void {
    const L = this.titleLayout();
    if (this.press(L.play, 'medium')) {
      this.go('home');
      return;
    }
    if (this.press(L.cup)) {
      if (this.hooks.onBelajar) this.hooks.onBelajar();
      else this.go('cup');
      return;
    }
    if (this.press(L.threeD)) {
      this.hooks.on3D?.();
      return;
    }
    if (this.press(L.how)) {
      this.go('howto');
      return;
    }
    L.seats.forEach((r, i) => {
      if (this.press(r, 'medium')) {
        this.hooks.setPlayerCount(i + 2);
        this.app.audio.click();
        this.bump(`seat${i + 2}`);
      }
    });
    if (this.pressCircle(L.sound)) {
      this.hooks.toggleSound();
      this.app.audio.click();
    }
    if (this.pressCircle(L.gear)) this.go('settings');
  }

  private drawTitleScreen(g: CanvasRenderingContext2D): void {
    const L = this.titleLayout();
    const w = designW();
    const h = designH();
    const t = this.t;
    const intro = Math.min(1, this.enterT / 0.5);
    // Two cover tiles flank the logo, bobbing like a cabinet attract screen.
    const ids = ['snake', 'sumo'];
    ids.forEach((id, i) => {
      const def = CATALOG.find((d) => d.id === id);
      if (!def) return;
      const ts = Math.min(h * 0.42, w * 0.22);
      const side = i === 0 ? -1 : 1;
      const x = w / 2 + side * Math.min(w * 0.34, w / 2 - ts * 0.6);
      const y = h * 0.55 + Math.sin(t * 1.6 + i * 2) * 8;
      g.save();
      g.translate(x, y);
      g.rotate(side * 0.1 + Math.sin(t * 1.2 + i) * 0.03);
      g.scale(intro, intro);
      const r = { x: -ts / 2, y: -ts / 2, w: ts, h: ts };
      panel(g, r.x, r.y, r.w, r.h, { fill: tileColor(id), rimWidth: 6, radius: 30, shadow: 12, gloss: false });
      drawCardArt(g, this.app.assets, def, CARD_ART[def.id], r, t, true, 1, { x, y });
      g.restore();
    });
    // The cast: the game's animals line up along the bottom, each one hopping
    // on its own beat, three either side of the seat picker.
    const cast = ['panda', 'penguin', 'rabbit', 'bear', 'frog', 'monkey', 'duck', 'owl'];
    const csz = Math.min(h * 0.16, w * 0.082);
    cast.forEach((k, i) => {
      const side = i < 4 ? 0 : 1;
      const slot = i % 4;
      const x = side === 0 ? w * (0.05 + slot * 0.085) : w * (0.95 - (3 - slot) * 0.085 - 0.255 + 0.255);
      const px = side === 0 ? w * (0.06 + slot * 0.085) : w * (0.94 - slot * 0.085);
      const hop = Math.abs(Math.sin(t * 2.6 + i * 0.9));
      const y = h - csz * 0.5 - 6 - hop * csz * 0.22;
      g.save();
      g.fillStyle = 'rgba(8,34,54,0.55)';
      g.beginPath();
      g.ellipse(px, h - 8, csz * 0.34 * (1 - hop * 0.3), csz * 0.07, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
      this.app.assets.draw(g, `animal.${k}`, px, y, csz * (0.9 + (1 - hop) * 0.06), Math.sin(t * 2.6 + i * 0.9) * 0.08, 1, side === 1);
      void x;
    });
    // Wordmark: every letter bounces on its own beat.
    const word = 'NOOKPLAY';
    const size = L.markSize;
    g.save();
    g.font = `400 ${size}px ${DISPLAY_FONT}`;
    const widths = word.split('').map((c) => g.measureText(c).width);
    const total = widths.reduce((a, b) => a + b, 0);
    let x = w / 2 - total / 2;
    word.split('').forEach((c, i) => {
      const bob = Math.sin(t * 3 + i * 0.6) * size * 0.05;
      const pop = Math.min(1, Math.max(0, intro * 2 - i * 0.08));
      title(g, c, x + widths[i]! / 2, L.markY + bob - (1 - pop) * 60, size, i % 2 ? P.yellow : '#ffffff', 'center', Math.max(6, size * 0.14), P.ink);
      x += widths[i]!;
    });
    g.restore();
    label(g, 'BELAJAR SAMBIL BERMAIN', w / 2, L.markY + size * 0.78, Math.max(14, size * 0.17), '#ffffff', 'center', 5, P.ink);

    const hot = (r: Rect): boolean => {
      const p = this.app.input.pointerAt(0);
      return !!p && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
    };
    button(g, L.play.x, L.play.y, L.play.w, L.play.h, 'PLAY', {
      fill: P.green,
      textColor: '#ffffff',
      size: L.play.h * 0.46,
      icon: 'play',
      pressed: hot(L.play),
    });
    button(g, L.cup.x, L.cup.y, L.cup.w, L.cup.h, this.hooks.onBelajar ? 'BELAJAR' : 'CUP', { fill: P.yellow, size: L.cup.h * 0.4, icon: this.hooks.onBelajar ? 'book' : 'trophy', pressed: hot(L.cup) });
    button(g, L.threeD.x, L.threeD.y, L.threeD.w, L.threeD.h, 'GAME 3D', { fill: P.cyan, textColor: P.ink, size: L.threeD.h * 0.36, pressed: hot(L.threeD) });
    button(g, L.how.x, L.how.y, L.how.w, L.how.h, 'HOW TO', { fill: P.cyan, textColor: P.ink, size: L.how.h * 0.36, pressed: hot(L.how) });
    L.seats.forEach((r, i) => {
      const on = this.app.playerCount === i + 2;
      button(g, r.x, on ? r.y - 6 : r.y, r.w, r.h, `${i + 2}P`, {
        fill: on ? PLAYER[i] : '#6b4fa3',
        textColor: '#ffffff',
        size: r.h * 0.46,
        pressed: false,
      });
    });
    roundButton(g, L.gear.x, L.gear.y, L.gear.d, 'gear', { fill: P.nightLite, iconColor: P.cream });
    roundButton(g, L.sound.x, L.sound.y, L.sound.d, this.app.settings.sound ? 'sound' : 'mute', {
      fill: this.app.settings.sound ? P.nightLite : P.nightDeep,
      iconColor: this.app.settings.sound ? P.yellow : P.cream,
    });
  }

  private go(screen: Screen): void {
    this.screen = screen;
    this.enterT = 0;
    this.hoverT = 0;
    this.page = 0;
    // Re-spring the wordmark on every screen change: menus should feel alive.
    snapIn(this.wmChars, { stagger: 0.025, distance: 10 });
    if (screen === 'home') this.app.audio.back();
    else this.app.audio.click();
  }

  private updateHome(m: HeaderLayout): void {
    const { defs, G } = this.listFor(m);
    this.pageTiles(G, defs).forEach(({ def, rect }) => {
      if (this.press(rect, 'medium')) this.openGame(def);
    });
  }

  private updateGames(m: HeaderLayout): void {
    const { defs, G } = this.listFor(m);
    this.pageTiles(G, defs).forEach(({ def, rect }) => {
      if (this.press(rect, 'medium')) this.openGame(def);
    });
    const pages = this.pageCount(G);
    if (this.press(G.prev) && this.page > 0) {
      this.app.audio.tick();
      this.page--;
      this.bump('prev');
    }
    if (this.press(G.next) && this.page < pages - 1) {
      this.app.audio.tick();
      this.page++;
      this.bump('next');
    }
  }

  private updateRoster(m: HeaderLayout): void {
    for (const n of [2, 3, 4]) {
      if (this.press(this.rosterRect(m, n), 'medium')) {
        this.hooks.setPlayerCount(n);
        this.bump(`roster-${n}`);
        this.go('games');
        return;
      }
    }
  }

  private updateCup(m: HeaderLayout): void {
    CUP_LENGTHS.forEach((len, i) => {
      if (this.press(this.cupRect(m, i), 'medium')) {
        this.app.audio.click();
        this.bump(`cup-${len}`);
        this.hooks.startCup(len);
      }
    });
  }

  private updateSettings(m: HeaderLayout): void {
    const rows = this.settingRects(m);
    if (this.press(rows[0]!)) {
      this.hooks.toggleSound();
      this.app.audio.click();
    } else if (this.press(rows[1]!)) {
      this.hooks.toggleMusic();
      this.app.audio.click();
    } else if (this.press(rows[2]!)) {
      this.go('howto');
    } else if (this.press(rows[3]!)) {
      this.go('home');
    }
  }

  private updateHowTo(m: HeaderLayout): void {
    if (this.press(this.howToBack(m))) this.go('home');
  }

  private bump(id: string): void {
    // Release: duck out of the way, then GSAP springs it back past 1.
    this.pop = { id, scale: 1 };
    uiPop(this.pop, 0.9, 0.42);
  }

  /** Pop scale for a tapped element. */
  private popScale(id: string): number {
    return this.pop && this.pop.id === id ? this.pop.scale : 1;
  }

  private press(r: Rect, strength: HapticKind = 'tap'): boolean {
    const hit = this.app.input.pressedIn(r);
    if (hit) uiPress(strength);
    return hit;
  }

  private pressCircle(c: { x: number; y: number; d: number }): boolean {
    return this.press({ x: c.x - c.d / 2, y: c.y - c.d / 2, w: c.d, h: c.d });
  }

  // ------------------------------------------------------------- mode sheet

  /**
   * Tapping a game starts it. The old mode sheet is gone.
   */
  private openGame(def: GameDef): void {
    this.bump(def.id);
    this.played.add(def.id);
    // No mode popup: a tap on a game goes straight into the party round with
    // the seats already chosen on the menu.
    const modes = gameModes(def);
    const mode: GameMode = modes.includes('local') ? 'local' : modes[0] ?? 'local';
    this.app.audio.click();
    this.hooks.startGame(def, mode);
  }

  /** Springy dismiss: fade the scrim, shrink/tip the card, then drop state. */
  private closeSheet(): void {
    const sh = this.sheet;
    if (!sh || sh.closing) return;
    sh.closing = true;
    this.app.audio.uiClose();
    gsap.to(sh, { scrimK: 0, duration: 0.2, ease: 'power2.in' });
    modalClose(sh.pop, () => {
      if (this.sheet === sh) this.sheet = null;
    });
  }

  private sheetLayout(m: HeaderLayout): { card: Rect; rows: { mode: GameMode; r: Rect }[]; close: Rect; goal: Rect } {
    const modes = this.sheet ? gameModes(this.sheet.def) : [];
    const compact = m.portrait || m.h < 620;
    const rowH = Math.min(compact ? 68 : 78, m.h * (compact ? 0.105 : 0.13));
    const gap = Math.max(8, rowH * 0.12);
    const inset = Math.max(16, Math.min(30, m.w * 0.032));
    const titleH = compact ? 76 : 84;
    const goalH = Math.max(48, Math.min(64, m.h * 0.085));
    const goalGap = 12;
    const rowsTop = titleH + goalH + 18;
    const rowsH = modes.length * rowH + Math.max(0, modes.length - 1) * gap;
    const w = Math.min(700, m.w - m.pad * 2);
    const h = Math.min(m.h - 24, rowsTop + rowsH + 20);
    const card: Rect = { x: (m.w - w) / 2, y: (m.h - h) / 2, w, h };
    const cd = Math.min(48, Math.max(36, w * 0.06));
    return {
      card,
      close: { x: card.x + card.w - cd - 12, y: card.y + 10, w: cd, h: cd },
      goal: { x: card.x + inset, y: card.y + titleH + goalGap, w: w - inset * 2, h: goalH },
      rows: modes.map((mode, i) => ({
        mode,
        r: { x: card.x + inset, y: card.y + rowsTop + i * (rowH + gap), w: w - inset * 2, h: rowH },
      })),
    };
  }

  /**
   * Copy for each row, so the sheet says exactly what the seat count means.
   * Seats are clamped here the same way startGame clamps them, otherwise a
   * 2-player-only game would advertise the header's 4-player setting.
   */
  private modeInfo(def: GameDef): Record<GameMode, { text: string; sub: string; fill: string; textColor: string }> {
    const n = Math.max(def.minPlayers, Math.min(def.maxPlayers, this.app.playerCount));
    const bots = Math.max(1, n - 1);
    const best = bestScore(def.id);
    // Who moves what, spelled out: the old copy left players unsure whether
    // one thumb had to drive every seat.
    const zone = n <= 1 ? 'FULL SCREEN' : n === 2 ? 'LEFT / RIGHT ZONES' : 'FOUR CORNER ZONES';
    return {
      local: {
        text: 'LOCAL PARTY',
        sub: `${n} HUMAN${n > 1 ? 'S' : ''} · ${zone}`,
        fill: P.yellow,
        textColor: P.ink,
      },
      bot: {
        text: 'VS CPU',
        sub: `YOU + ${bots} CPU · CPU PLAYS ITSELF`,
        fill: P.cyan,
        textColor: P.ink,
      },
      solo: {
        text: 'SOLO CHALLENGE',
        sub: best === null ? 'ONE PLAYER · SET A SCORE' : `ONE PLAYER · BEAT YOUR BEST ${best}`,
        fill: P.orange,
        textColor: P.ink,
      },
    };
  }

  private updateSheet(): void {
    const input = this.app.input;
    const sh = this.sheet;
    const def = sh?.def;
    if (!def || !sh) {
      this.sheet = null;
      return;
    }
    // While the dismiss spring plays, the sheet is inert.
    if (sh.closing) return;
    if (input.escapePressed()) {
      this.closeSheet();
      return;
    }
    const L = this.sheetLayout(this.metrics());
    // The sheet swallows input before the screen's own hover pass runs, so it
    // tracks its own highlight or mouse players get dead buttons.
    this.hovered = null;
    if (input.pressedIn(L.close)) {
      uiPress('medium');
      this.closeSheet();
      return;
    }
    if (input.hover.x >= L.close.x && input.hover.x <= L.close.x + L.close.w && input.hover.y >= L.close.y && input.hover.y <= L.close.y + L.close.h) {
      this.hovered = 'sheetClose';
    }
    for (const row of L.rows) {
      const r = row.r;
      if (input.hover.x >= r.x && input.hover.x <= r.x + r.w && input.hover.y >= r.y && input.hover.y <= r.y + r.h) {
        this.hovered = `mode-${row.mode}`;
      }
    }
    for (const row of L.rows) {
      if (this.press(row.r, 'medium')) {
        this.app.audio.click();
        this.sheet = null;
        this.hooks.startGame(def, row.mode);
        return;
      }
    }
    // Anywhere off the card dismisses it, the way a native sheet does.
    const at = input.lastPress();
    const c = L.card;
    if (at && (at.x < c.x || at.x > c.x + c.w || at.y < c.y || at.y > c.y + c.h)) {
      this.closeSheet();
    }
  }

  private drawSheet(g: CanvasRenderingContext2D, m: HeaderLayout): void {
    const sh = this.sheet;
    const def = sh?.def;
    if (!def || !sh) return;
    const L = this.sheetLayout(m);
    const c = L.card;
    const info = this.modeInfo(def);
    const name = def.name.toUpperCase();
    const pop = sh.pop;
    // Focus-darkening scrim sits behind the modal so the card reads as a real
    // overlay dropped over the world, not a panel painted on the page.
    scrim(g, m.w, m.h, sh.scrimK);
    if (pop.a <= 0.004) return;
    const cx = c.x + c.w / 2;
    const cy = c.y + c.h / 2;
    g.save();
    g.globalAlpha = pop.a;
    g.translate(cx, cy);
    g.rotate(pop.rot);
    g.scale(pop.scale, pop.scale);
    g.translate(-cx, -cy);
    this.drawSheetPanel(g, c);
    // Close affordance: a real control rather than an unstated "tap outside".
    this.drawSheetClose(g, L.close, this.hovered === 'sheetClose');
    this.drawSheetHeading(
      g,
      c,
      L.goal,
      name,
      `${TYPE_OF[def.tags[0] ?? 'ARCADE'] ?? 'PARTY'} · ${def.duration}S · ${CONTROL_HINT[def.control] ?? ''}`,
      def.blurb,
    );
    L.rows.forEach((row, i) => {
      const style = info[row.mode];
      const k = sh.rowStates[i]?.k ?? 1;
      if (k <= 0.002) return;
      const r = row.r;
      const hot = this.hovered === `mode-${row.mode}`;
      // Held over the key: the face sinks onto its side wall.
      const held = hot && this.app.input.primary(0) !== undefined;
      g.save();
      g.globalAlpha = pop.a * Math.min(1, k * 1.3);
      // Cascade: each row rises a hair and snaps to full scale on the shared
      // unity curve, so the list assembles instead of appearing all at once.
      const rcx = r.x + r.w / 2;
      const rcy = r.y + r.h / 2;
      const sc = 0.82 + 0.18 * k;
      g.translate(rcx, rcy + (1 - k) * 16);
      g.scale(sc, sc);
      g.translate(-rcx, -rcy);
      this.drawModeKey(g, r, style, hot, held);
      g.restore();
    });
    g.restore();
  }

  // ------------------------------------------------------- mode sheet drawing

  /**
   * Simplified Unity-style panel.
   */
  private drawSheetPanel(g: CanvasRenderingContext2D, c: Rect): void {
    const rad = Math.min(26, c.w * 0.04);
    g.save();
    g.shadowColor = 'rgba(30, 4, 70, 0.55)';
    g.shadowBlur = 30;
    g.shadowOffsetY = 16;
    g.fillStyle = '#4a0c98';
    roundRect(g, c.x, c.y, c.w, c.h, rad);
    g.fill();
    g.shadowColor = 'transparent';
    g.shadowBlur = 0;
    g.shadowOffsetY = 0;
    g.save();
    roundRect(g, c.x + 4, c.y + 4, c.w - 8, c.h - 8, rad - 4);
    g.clip();
    g.fillStyle = '#7117d7';
    g.fillRect(c.x + 4, c.y + 4, c.w - 8, c.h - 8);
    g.restore();
    g.strokeStyle = 'rgba(255,255,255,0.22)';
    g.lineWidth = 2;
    roundRect(g, c.x + 1, c.y + 1, c.w - 2, c.h - 2, rad - 1);
    g.stroke();
    g.restore();
  }

  /**
   * Simple heading.
   */
  private drawSheetHeading(
    g: CanvasRenderingContext2D,
    c: Rect,
    goal: Rect,
    name: string,
    meta: string,
    blurb: string,
  ): void {
    const cx = c.x + c.w / 2;
    const size = fitSize(g, name, Math.min(30, c.w * 0.055), c.w - 120);
    g.save();
    label(g, name, cx, c.y + 40, size, '#ffffff');
    g.font = `800 11px ${GAME_FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#eadbff';
    g.fillText(meta.toUpperCase(), cx, c.y + 72);
    g.restore();
    this.drawGoalStrip(g, goal, blurb);
  }

  /**
   * Simple goal strip.
   */
  private drawGoalStrip(g: CanvasRenderingContext2D, r: Rect, blurb: string): void {
    if (r.w <= 0 || r.h <= 0) return;
    g.save();
    g.save();
    roundRect(g, r.x, r.y, r.w, r.h, 13);
    g.clip();
    g.fillStyle = '#f7f0ff';
    g.fillRect(r.x, r.y, r.w, r.h);
    g.restore();
    g.fillStyle = '#20cbe9';
    roundRect(g, r.x + 8, r.y + 8, 6, r.h - 16, 3);
    g.fill();
    const fitted = this.fitBlurb(g, blurb.toUpperCase(), r.w - 20, r.h - 10);
    g.font = `700 ${fitted.size}px ${GAME_FONT}`;
    g.textAlign = 'center';
    g.fillStyle = '#ffffff';
    const lineH = fitted.size + 3;
    const top = r.y + r.h / 2 - ((fitted.lines.length - 1) * lineH) / 2;
    fitted.lines.forEach((line, i) => g.fillText(line, r.x + r.w / 2, top + i * lineH));
    g.restore();
  }

  /** Largest size at which the blurb wraps into at most two lines. */
  private fitBlurb(
    g: CanvasRenderingContext2D,
    text: string,
    maxWidth: number,
    maxHeight: number,
  ): { size: number; lines: string[] } {
    for (let size = Math.min(17, Math.round(maxHeight * 0.42)); size >= 10; size--) {
      g.font = `700 ${size}px ${GAME_FONT}`;
      const lines: string[] = [];
      let line = '';
      for (const word of text.split(/\s+/)) {
        const next = line ? `${line} ${word}` : word;
        if (line && g.measureText(next).width > maxWidth) {
          lines.push(line);
          line = word;
        } else {
          line = next;
        }
      }
      if (line) lines.push(line);
      if (lines.length <= 2 && (lines.length * (size + 3) <= maxHeight || size <= 10)) return { size, lines };
    }
    return { size: 10, lines: [text] };
  }

  /**
   * Simple mode key.
   */
  private drawModeKey(
    g: CanvasRenderingContext2D,
    r: Rect,
    style: { text: string; sub: string; fill: string; textColor: string },
    hot: boolean,
    _held: boolean,
  ): void {
    const rad = 15;
    g.save();
    g.shadowColor = hot ? 'rgba(255, 218, 64, 0.5)' : 'rgba(40, 5, 92, 0.42)';
    g.shadowBlur = hot ? 18 : 10;
    g.shadowOffsetY = 6;
    g.fillStyle = '#4a0c98';
    roundRect(g, r.x, r.y, r.w, r.h, rad);
    g.fill();
    g.shadowColor = 'transparent';
    g.shadowBlur = 0;
    g.shadowOffsetY = 0;
    g.save();
    roundRect(g, r.x + 3, r.y + 3, r.w - 6, r.h - 9, rad - 3);
    g.clip();
    g.fillStyle = hot ? '#7820de' : '#6815c7';
    g.fillRect(r.x + 3, r.y + 3, r.w - 6, r.h - 9);
    g.restore();
    g.fillStyle = style.fill;
    roundRect(g, r.x + 13, r.y + 12, 7, r.h - 24, 4);
    g.fill();
    g.strokeStyle = hot ? '#ffe477' : 'rgba(255,255,255,0.24)';
    g.lineWidth = hot ? 3 : 2;
    roundRect(g, r.x + 1, r.y + 1, r.w - 2, r.h - 2, rad - 1);
    g.stroke();
    const size = Math.min(r.h * 0.29, 20);
    const midX = r.x + r.w / 2;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `900 ${size}px ${DISPLAY_FONT}`;
    g.fillStyle = '#ffffff';
    g.fillText(style.text, midX, r.y + r.h * 0.39);
    g.font = `800 ${Math.max(10, Math.min(12, r.h * 0.17))}px ${GAME_FONT}`;
    g.fillStyle = '#f1dfff';
    g.fillText(style.sub, midX, r.y + r.h * 0.73);
    g.restore();
  }

  /** Simple close button. */
  private drawSheetClose(g: CanvasRenderingContext2D, r: Rect, hot: boolean): void {
    const rad = 12;
    g.save();
    roundRect(g, r.x, r.y, r.w, r.h, rad);
    g.clip();
    g.fillStyle = hot ? '#b849ff' : '#9228eb';
    g.fillRect(r.x, r.y, r.w, r.h);
    g.restore();
    g.strokeStyle = hot ? '#ffe28a' : 'rgba(220, 190, 255, 0.3)';
    g.lineWidth = hot ? 2 : 1;
    roundRect(g, r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1, rad);
    g.stroke();
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const a = Math.max(5, r.w * 0.22);
    g.strokeStyle = '#ffffff';
    g.lineWidth = 2;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx - a, cy - a);
    g.lineTo(cx + a, cy + a);
    g.moveTo(cx + a, cy - a);
    g.lineTo(cx - a, cy + a);
    g.stroke();
    g.restore();
  }

  // private spacing(g: CanvasRenderingContext2D, value: string): void {
  //   const loose = g as unknown as { letterSpacing?: string };
  //   if (loose.letterSpacing !== undefined) loose.letterSpacing = value;
  // }

  private hoverAt(x: number, y: number): string | null {
    const m = this.metrics();
    const inside = (r: Rect): boolean => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
    // A local hit keeps the old highlight from sticking when the pointer leaves.
    let hit: string | null = null;
    if (this.pressCircleAt(m.sound, x, y)) hit = 'sound';
    if (this.pressCircleAt(m.gear, x, y)) hit = 'gear';
    if (inside(m.back)) hit = 'back';
    m.tabs.forEach((r, i) => {
      if (inside(r)) hit = `tab-${(['home', 'cup', 'howto'] as Screen[])[i] ?? 'home'}`;
    });
    this.filterRects(m).forEach((r, i) => {
      if (inside(r)) hit = `f-${FILTERS[i]?.id ?? 'ALL'}`;
    });
    if (this.screen === 'home' || this.screen === 'games') {
      const { defs, G } = this.listFor(m);
      this.pageTiles(G, defs).forEach(({ def, rect }) => {
        if (inside(rect)) hit = def.id;
      });
      if (inside(G.prev)) hit = 'prev';
      if (inside(G.next)) hit = 'next';
    } else if (this.screen === 'roster') {
      for (const n of [2, 3, 4]) if (inside(this.rosterRect(m, n))) hit = `roster-${n}`;
    } else if (this.screen === 'cup') {
      CUP_LENGTHS.forEach((_len, i) => {
        if (inside(this.cupRect(m, i))) hit = `cup-${i}`;
      });
    } else if (this.screen === 'settings') {
      this.settingRects(m).forEach((r, i) => {
        if (inside(r)) hit = `row-${i}`;
      });
    } else if (this.screen === 'howto') {
      if (inside(this.howToBack(m))) hit = 'howtoBack';
    }
    return hit;
  }

  private pressCircleAt(c: { x: number; y: number; d: number }, x: number, y: number): boolean {
    return Math.hypot(x - c.x, y - c.y) <= c.d / 2;
  }

  // ----------------------------------------------------------------- layout

  private metrics(): HeaderLayout {
    const w = designW();
    const h = designH();
    const s = safe();
    const scale = view().scale || 1;
    const portrait = h >= w;
    const pad = Math.max(16, Math.min(34, Math.min(w, h) * (portrait ? 0.034 : 0.042)));
    const insetX = s.left / scale;
    const insetY = s.top / scale;
    const insetR = s.right / scale;
    const insetB = s.bottom / scale;
    const headerH = portrait ? 66 : 76;
    const y0 = Math.max(pad * 0.5, insetY + 8);

    const logo = { x: pad + insetX, y: y0 + (headerH - headerH * 0.72) / 2, w: headerH * 0.72, h: headerH * 0.72 };
    const back = { x: pad + insetX, y: y0 + (headerH - headerH * 0.62) / 2, w: headerH * 0.62, h: headerH * 0.62 };

    const iconD = headerH * 0.62;
    const sound = { x: w - pad - insetR - iconD / 2, y: y0 + headerH / 2, d: iconD };
    const gear = { x: sound.x - iconD - Math.max(8, pad * 0.4), y: sound.y, d: iconD };

    // Two compact pills, ending just before the gear. Widths are tight so the
    // pills hug their number instead of stretching across the header.
    const chipH = Math.max(28, headerH * 0.42);
    const chipCy = y0 + headerH / 2;
    const playersW = portrait ? 88 : 100;
    const gamesW = portrait ? 72 : 82;
    const chipGap = 7;
    const rightEdge = gear.x - gear.d / 2 - 16;
    const chips: Rect[] = portrait
      ? [
          { x: pad + insetX, y: y0 + headerH + 6, w: playersW, h: chipH },
          { x: pad + insetX + playersW + chipGap, y: y0 + headerH + 6, w: gamesW, h: chipH },
        ]
      : [
          { x: rightEdge - gamesW - chipGap - playersW, y: chipCy - chipH / 2, w: playersW, h: chipH },
          { x: rightEdge - gamesW, y: chipCy - chipH / 2, w: gamesW, h: chipH },
        ];

    // Chunky tab pills, left aligned like the reference shell.
    const tabH = portrait ? 46 : 52;
    const tabW = portrait ? 104 : Math.max(118, Math.min(152, w * 0.085));
    const tabGap = 10;
    const tabsY = portrait ? chips[0]!.y + chips[0]!.h + 6 : y0 + headerH + 8;
    const tabs: Rect[] = ['home', 'cup', 'howto'].map((_s, i) => ({
      x: pad + insetX + i * (tabW + tabGap),
      y: tabsY,
      w: tabW,
      h: tabH,
    }));

    const band = portrait ? { y: tabsY + tabH + 6, h: 68 } : { y: tabsY + tabH + 6, h: 40 };

    return {
      portrait,
      w,
      h,
      pad,
      insetX,
      insetY,
      insetR,
      insetB,
      headerH,
      logo,
      chips,
      tabs,
      band,
      sound,
      gear,
      back,
    };
  }

  /** Top of the content area, under the tab row and the filter band. */
  private bodyTop(m: HeaderLayout): number {
    return m.band.y + m.band.h + 10;
  }

  private bottom(m: HeaderLayout): number {
    return m.h - m.pad - m.insetB;
  }

  /**
   * A centred shelf: every card is fully on screen, two rows deep in landscape
   * so there is room for the name plate under the art.
   */
  private libraryLayout(m: HeaderLayout): LibraryLayout {
    const top = this.bodyTop(m) + 4;
    const pagerH = m.portrait ? 76 : 72;
    const bottom = this.bottom(m) - pagerH;
    const visibleW = m.w - m.pad * 2 - m.insetX - m.insetR;
    const cols = m.portrait ? 2 : m.w >= 1500 ? 5 : 4;
    const gap = Math.max(12, Math.min(20, m.w * 0.014));
    const tileW = (visibleW - gap * (cols - 1)) / cols;
    const maxH = bottom - top;
    // Landscape always shows two rows. A tall phone can fit more shelves.
    const rows = m.portrait
      ? Math.max(2, Math.min(5, Math.floor((maxH + gap) / (tileW * 0.86 + gap))))
      : 2;
    const tileH = Math.min(tileW * 0.9, (maxH - gap * (rows - 1)) / rows);
    const per = cols * rows;
    const gridW = cols * tileW + gap * (cols - 1);
    const gridH = tileH * rows + gap * (rows - 1);
    const grid = {
      x: (m.w - gridW) / 2,
      y: top + Math.max(0, (maxH - gridH) / 2),
      w: gridW,
      h: gridH,
    };
    const d = m.portrait ? 56 : 58;
    const cy = m.h - m.insetB - m.pad - (pagerH / 2 - 2);
    const prev = { x: m.w / 2 - 128 - d / 2, y: cy - d / 2, w: d, h: d };
    const next = { x: m.w / 2 + 128 - d / 2, y: cy - d / 2, w: d, h: d };
    return { grid, prev, next, cols, rows, tileW, tileH, gap, per };
  }

  /**
   * A curated shelf that never shows the same category twice while it has a
   * choice: five tiles, five different TYPES, so the front page reads as a
   * party lineup instead of one genre repeated.
   */
  private featuredGames(limit: number): GameDef[] {
    const pool = this.visibleGames();
    const wanted = ['snake', 'sumo', 'hockey', 'drift', 'minigolf', 'paint', 'spacefighter', 'timer', 'pinball', 'handgrab'];
    const out: GameDef[] = [];
    const tags = new Set<string>();
    for (const id of wanted) {
      if (out.length >= limit) break;
      const def = pool.find((g) => g.id === id);
      if (!def) continue;
      const tag = def.tags[0] ?? 'ARCADE';
      if (tags.has(tag)) continue;
      out.push(def);
      tags.add(tag);
    }
    for (const def of pool) {
      if (out.length >= limit) break;
      const tag = def.tags[0] ?? 'ARCADE';
      if (out.includes(def) || tags.has(tag)) continue;
      out.push(def);
      tags.add(tag);
    }
    for (const def of pool) {
      if (out.length >= limit) break;
      if (!out.includes(def)) out.push(def);
    }
    return out;
  }

  private pageTiles(G: LibraryLayout, defs: GameDef[]): { def: GameDef; rect: Rect }[] {
    return defs.slice(0, G.per).map((def, i) => {
      const col = i % G.cols;
      const row = Math.floor(i / G.cols);
      return {
        def,
        rect: {
          x: G.grid.x + col * (G.tileW + G.gap),
          y: G.grid.y + row * (G.tileH + G.gap),
          w: G.tileW,
          h: G.tileH,
        },
      };
    });
  }

  private listFor(m: HeaderLayout): { defs: GameDef[]; G: LibraryLayout } {
    const G = this.libraryLayout(m);
    if (this.screen === 'home') {
      // One curated page per tap-through: featured tiles never paginate.
      return { defs: this.featuredGames(G.per), G };
    }
    const per = G.per;
    const games = this.visibleGames();
    const pages = Math.max(1, Math.ceil(games.length / per));
    this.page = Math.min(this.page, pages - 1);
    return { defs: games.slice(this.page * per, this.page * per + per), G };
  }

  private pageCount(G?: LibraryLayout): number {
    if (this.screen === 'home') return 1;
    if (G) return Math.max(1, Math.ceil(this.visibleGames().length / (G.cols * G.rows)));
    return Math.max(1, Math.ceil(this.visibleGames().length / this.libraryLayout(this.metrics()).per));
  }

  private filterRects(m: HeaderLayout): Rect[] {
    const band = m.band;
    if (m.portrait) {
      // Two tidy rows inside the band, four per row.
      const cols = 4;
      const w = Math.min(96, (m.w - m.pad * 2 - m.insetX - m.insetR - 8 * (cols - 1)) / cols);
      const total = w * cols + 8 * (cols - 1);
      const startX = (m.w - total) / 2;
      return FILTERS.map((_f, i) => ({
        x: startX + (i % cols) * (w + 8),
        y: band.y + 6 + Math.floor(i / cols) * 37,
        w,
        h: 31,
      }));
    }
    const w = Math.min(128, (m.w - m.pad * 2 - m.insetX - m.insetR - 8 * (FILTERS.length - 1)) / FILTERS.length);
    const total = FILTERS.length * w + 8 * (FILTERS.length - 1);
    return FILTERS.map((_f, i) => ({
      x: (m.w - total) / 2 + i * (w + 8),
      y: band.y + 7,
      w,
      h: 30,
    }));
  }

  private rosterRect(m: HeaderLayout, n: number): Rect {
    const top = this.bodyTop(m) + 40;
    const bottom = this.bottom(m) - 20;
    if (m.portrait) {
      const gap = 14;
      const h = Math.min(300, (bottom - top - gap * 2) / 3);
      return {
        x: m.pad + m.insetX,
        y: top + (n - 2) * (h + gap),
        w: m.w - m.pad * 2 - m.insetX - m.insetR,
        h,
      };
    }
    const gap = 18;
    const w = Math.min(340, (m.w - m.pad * 2 - m.insetX - m.insetR - gap * 2) / 3);
    const h = Math.min(420, bottom - top);
    const total = w * 3 + gap * 2;
    return {
      x: (m.w - total) / 2 + (n - 2) * (w + gap),
      y: top + (bottom - top - h) / 2,
      w,
      h,
    };
  }

  private cupRect(m: HeaderLayout, i: number): Rect {
    const top = this.bodyTop(m) + (m.portrait ? 60 : 70);
    const bottom = this.bottom(m) - 30;
    if (m.portrait) {
      const gap = 14;
      const h = Math.min(240, (bottom - top - gap * 2) / 3);
      return { x: m.pad + m.insetX, y: top + i * (h + gap), w: m.w - m.pad * 2 - m.insetX - m.insetR, h };
    }
    const gap = 20;
    const w = Math.min(330, (m.w - m.pad * 2 - m.insetX - m.insetR - gap * 2) / 3);
    const h = Math.min(420, bottom - top);
    const total = w * 3 + gap * 2;
    return {
      x: (m.w - total) / 2 + i * (w + gap),
      y: top + (bottom - top - h) / 2,
      w,
      h,
    };
  }

  private settingRects(m: HeaderLayout): Rect[] {
    const top = this.bodyTop(m) + (m.portrait ? 40 : 50);
    const bottom = this.bottom(m);
    const gap = m.portrait ? 14 : 16;
    const h = Math.max(56, Math.min(m.portrait ? 104 : 78, (bottom - top - gap * 3) / 4));
    const w = m.portrait ? m.w - m.pad * 2 - m.insetX - m.insetR : Math.min(760, m.w - m.pad * 2);
    const x = (m.w - w) / 2;
    return [0, 1, 2, 3].map((i) => ({ x, y: top + i * (h + gap), w, h }));
  }

  private howToBack(m: HeaderLayout): Rect {
    return {
      x: m.w / 2 - 160,
      y: this.bottom(m) - 70,
      w: 320,
      h: 62,
    };
  }

  // ------------------------------------------------------------------- data

  private visibleGames(): GameDef[] {
    const games = gamesFor(this.app.playerCount);
    const f = FILTERS.find((x) => x.id === this.filter);
    if (!f || !f.tag) return games;
    return games.filter((g) => g.tags.includes(f.tag!));
  }

  private pageSize(): number {
    const m = this.metrics();
    return this.libraryLayout(m).per;
  }

  // ------------------------------------------------------------------- draw

  draw(g: CanvasRenderingContext2D): void {
    const m = this.metrics();
    backdrop(g, m.w, m.h, this.t);
    if (this.screen === 'title') {
      this.drawTitleScreen(g);
      screenShade(g, m.w, m.h);
      return;
    }
    this.drawHeader(g, m);
    if (this.screen === 'home' || this.screen === 'games') this.drawLibrary(g, m);
    if (this.screen === 'roster') this.drawRoster(g, m);
    if (this.screen === 'cup') this.drawCup(g, m);
    if (this.screen === 'settings') this.drawSettings(g, m);
    if (this.screen === 'howto') this.drawHowTo(g, m);
    if (this.sheet) this.drawSheet(g, m);
    screenShade(g, m.w, m.h);
  }

  /**
   * Shell chrome, straight from the mobile-game reference: brand and
   * currency-style chips on the top row, chunky tab pills under it, then a
   * dark divider band holding the filter pills. Every screen shares it.
   */
  private drawHeader(g: CanvasRenderingContext2D, m: HeaderLayout): void {
    const brandSize = m.logo.w;
    let brandX = m.logo.x;
    {
      roundButton(g, m.back.x + m.back.w / 2, m.back.y + m.back.h / 2, m.back.h, 'back', {
        fill: P.nightLite,
        iconColor: P.cream,
        pressed: this.hovered === 'back',
      });
      brandX = m.back.x + m.back.w + Math.max(8, m.pad * 0.3);
    }
    const brandCy = m.logo.y + m.logo.h / 2;
    mascot(this.app.assets, g, brandX + brandSize / 2, brandCy, brandSize, LOGO_ICON, {
      fill: P.paper,
      angle: Math.sin(this.t * 1.4) * 0.05,
    });
    this.drawWordmark(g, brandX + brandSize + Math.max(10, m.pad * 0.3), brandCy, m);


    roundButton(g, m.gear.x, m.gear.y, m.gear.d, 'gear', {
      fill: P.nightLite,
      iconColor: P.cream,
      pressed: this.hovered === 'gear',
    });
    roundButton(g, m.sound.x, m.sound.y, m.sound.d, this.app.settings.sound ? 'sound' : 'mute', {
      fill: this.app.settings.sound ? P.nightLite : P.nightDeep,
      iconColor: this.app.settings.sound ? P.yellow : P.cream,
      pressed: this.hovered === 'sound',
    });

    this.drawTabs(g, m);
    this.drawBand(g, m);
  }


  /** Chunky tab pills: dark violet idle, gold when active, shared by all screens. */
  private drawTabs(g: CanvasRenderingContext2D, m: HeaderLayout): void {
    const defs: [Screen, string, IconKind][] = [
      ['home', 'GAMES', 'home'],
      ['cup', 'CUP', 'trophy'],
      ['howto', 'HOW TO', 'book'],
    ];
    m.tabs.forEach((r, i) => {
      const [target, text, kind] = defs[i]!;
      const on = this.screen === target;
      const hot = this.hovered === `tab-${target}`;
      const rad = r.h / 2;
      g.save();
      g.fillStyle = alpha(P.ink, 0.32);
      roundRect(g, r.x + 2, r.y + Math.max(3, r.h * 0.13), r.w, r.h, rad);
      g.fill();
      // Body: gold plastic when active, deep violet when not.
      g.save();
      roundRect(g, r.x, r.y, r.w, r.h, rad);
      g.clip();
      const fill = on ? P.yellow : P.night;
      g.fillStyle = fill;
      g.fillRect(r.x, r.y, r.w, r.h);
      g.restore();
      g.strokeStyle = P.ink;
      g.lineWidth = 3;
      roundRect(g, r.x + 1.5, r.y + 1.5, r.w - 3, r.h - 3, Math.max(2, rad - 1.5));
      g.stroke();
      if (hot) {
        g.save();
        g.shadowColor = alpha('#ffffff', 0.9);
        g.shadowBlur = 10;
        g.strokeStyle = '#ffffff';
        g.lineWidth = 2.5;
        roundRect(g, r.x + 3.5, r.y + 3.5, r.w - 7, r.h - 7, Math.max(2, rad - 3.5));
        g.stroke();
        g.restore();
      }
      // Icon + caps, centred as one group.
      const fg = on ? P.ink : P.paper;
      const size = Math.min(r.h * 0.4, 21);
      g.save();
      g.font = `800 ${size}px ${GAME_FONT}`;
      const tw = g.measureText(text).width;
      g.restore();
      const iconSize = r.h * 0.46;
      const lead = iconSize + 9 + tw;
      const startX = r.x + (r.w - lead) / 2;
      drawIcon(g, kind, startX + iconSize / 2, r.y + r.h / 2 + iconSize * 0.08, iconSize, 'rgba(4,2,10,0.4)', 3);
      drawIcon(g, kind, startX + iconSize / 2, r.y + r.h / 2, iconSize, fg, 3);
      label(g, text, startX + iconSize + 9 + tw / 2, r.y + r.h / 2 + 1, size, fg);
      g.restore();
    });
  }

  /** Dark divider band: the shell's second anchor row, holding filter pills. */
  private drawBand(g: CanvasRenderingContext2D, m: HeaderLayout): void {
    const b = m.band;
    // Soft fall-off shadow under the band.
    // Band body.
    g.fillStyle = P.nightDeep;
    g.fillRect(0, b.y, m.w, b.h);
    g.fillStyle = alpha('#ffffff', 0.09);
    g.fillRect(0, b.y, m.w, 2);
    g.fillStyle = alpha(P.ink, 0.55);
    g.fillRect(0, b.y + b.h - 3, m.w, 3);
    // Filter pills.
    this.filterRects(m).forEach((r, i) => {
      const f = FILTERS[i]!;
      const on = this.filter === f.id;
      button(g, r.x, r.y, r.w, r.h, f.label, {
        fill: on ? P.yellow : P.night,
        textColor: on ? P.ink : P.cream,
        rim: on ? P.orangeDeep : P.nightLite,
        radius: 6,
        size: Math.min(r.h * 0.46, 16),
        pressed: this.hovered === `f-${f.id}`,
      });
    });
  }

  /** Wordmark drawn glyph by glyph so GSAP can spring each letter in. */
  private drawPerCharWordmark(g: CanvasRenderingContext2D, x: number, y: number, size: number): void {
    g.save();
    g.font = `400 ${size}px ${DISPLAY_FONT}`;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    let cx = x;
    WORDMARK.split('').forEach((c, i) => {
      const st = this.wmChars[i]!;
      title(g, c, cx, y + st.off, size, alpha(P.paper, st.a), 'left', Math.max(4, size * 0.2), P.ink);
      cx += g.measureText(c).width;
    });
    g.restore();
  }

  /** Arcade wordmark: extruded display face with an orange sub-line. */
  private drawWordmark(g: CanvasRenderingContext2D, x: number, cy: number, m: HeaderLayout): void {
    const size = m.portrait
      ? Math.max(26, Math.min(48, m.w * 0.042))
      : Math.max(19, Math.min(28, m.headerH * 0.3));
    this.drawPerCharWordmark(g, x, cy - size * 0.2, size);
    g.save();
    g.font = `800 ${size * 0.32}px ${GAME_FONT}`;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillStyle = 'rgba(4,2,10,0.5)';
    g.fillText('LOCAL ARCADE', x, cy + size * 0.54 + 1);
    g.fillStyle = P.orange;
    g.fillText('LOCAL ARCADE', x, cy + size * 0.54);
    g.restore();
  }

  private drawTitle(
    g: CanvasRenderingContext2D,
    value: string,
    x: number,
    y: number,
    size: number,
    color: string,
  ): void {
    // A new heading re-springs per glyph with GSAP's back ease; re-tweening
    // every frame would stall at the start, so only key changes kick it off.
    if (this.titleKey !== value) {
      this.titleKey = value;
      this.titleChars = value.split('').map(() => ({ off: 18, a: 0 }));
      snapIn(this.titleChars, { stagger: 0.03, distance: 18 });
    }
    g.save();
    g.font = `400 ${size}px ${DISPLAY_FONT}`;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    const chars = value.split('');
    const widths = chars.map((c) => g.measureText(c).width);
    const total = widths.reduce((a, b) => a + b, 0);
    let cx = x - total / 2;
    chars.forEach((c, i) => {
      const st = this.titleChars[i] ?? { off: 0, a: 1 };
      if (st.a > 0.02) {
        g.save();
        g.globalAlpha *= st.a;
        title(g, c, cx + widths[i]! / 2, y + st.off, size, color, 'center', Math.max(3, size * 0.12), P.ink);
        g.restore();
      }
      cx += widths[i]!;
    });
    g.restore();
  }

  private drawLibrary(g: CanvasRenderingContext2D, m: HeaderLayout): void {
    const { defs, G } = this.listFor(m);
    if (defs.length === 0) {
      const w = Math.min(420, m.w - m.pad * 2);
      panel(g, m.w / 2 - w / 2, G.grid.y + G.tileH / 2, w, 96, { fill: P.paper, rim: P.ink, radius: 10, shadow: 8 });
      label(g, 'NO GAMES HERE YET', m.w / 2, G.grid.y + G.tileH / 2 + 49, 22, P.text);
      return;
    }
    this.pageTiles(G, defs).forEach(({ def, rect }, i) => {
      const pop = gsap.parseEase('unity.snap')(Math.min(1, Math.max(0, (this.enterT - i * 0.03) / 0.32)));
      g.save();
      g.globalAlpha *= Math.min(1, pop * 1.15);
      // Unity-style entrance: a quick scale pop from the card centre, not a
      // vertical slide. Nothing in the idle state drifts up or down.
      const enter = 0.92 + pop * 0.08;
      const ecx = rect.x + rect.w / 2;
      const ecy = rect.y + rect.h / 2;
      g.translate(ecx, ecy);
      g.scale(enter, enter);
      g.translate(-ecx, -ecy);
      this.drawTile(g, def, rect, this.hovered === def.id);
      g.restore();
    });
    const pages = this.pageCount(G);
    if (pages <= 1) return;
    const cy = G.prev.y + G.prev.h / 2;
    if (this.page > 0) {
      roundButton(g, G.prev.x + G.prev.w / 2, cy, G.prev.h, 'left', {
        fill: P.paper,
        iconColor: P.ink,
        pressed: this.hovered === 'prev',
      });
    }
    if (this.page < pages - 1) {
      roundButton(g, G.next.x + G.next.w / 2, cy, G.next.h, 'right', {
        fill: P.paper,
        iconColor: P.ink,
        pressed: this.hovered === 'next',
      });
    }
    // Pager counter chip, only once more than one page exists.
    const pw = Math.max(120, G.next.x - (G.prev.x + G.prev.w) - 40);
    const ph = Math.min(52, G.prev.h * 0.9);
    panel(g, m.w / 2 - pw / 2, cy - ph / 2, pw, ph, { fill: P.paper, rim: P.ink, radius: 10, shadow: 6 });
    label(g, `${this.page + 1} / ${pages}`, m.w / 2, cy + 1, Math.min(22, m.h * 0.03, ph * 0.5), P.ink);
  }

  /**
   * Library card: a painted cabinet body with the game art on the upper deck
   * and a name plate along the bottom, so a player never has to guess what an
   * icon means. The plate also carries the one-line objective from the catalog.
   */
  private drawTile(g: CanvasRenderingContext2D, def: GameDef, r: Rect, hot: boolean): void {
    const color = tileColor(def.id);
    const press = this.popScale(def.id);
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const rad = Math.max(10, Math.min(24, Math.min(r.w, r.h) * 0.17));
    const base = g.globalAlpha;
    const capH = Math.min(78, Math.max(54, r.h * 0.34));
    const artH = r.h - capH;
    const artCy = r.y + artH * 0.54;
    const plateY = r.y + r.h - capH + 2;
    const hover = this.app.input.hover;
    const hx = Math.max(-1, Math.min(1, (hover.x - cx) / Math.max(1, r.w * 0.5)));
    const reveal = hot ? this.hoverT : 0;
    // Hover is scale + lean only; the card never leaves its grid cell.
    const tilt = hx * 0.014 * reveal;
    const hoverScale = 1 + reveal * 0.035;

    g.save();
    g.translate(cx, cy);
    g.rotate(tilt);
    g.scale(press * hoverScale, press * hoverScale);
    g.translate(-cx, -cy);

    // Soft shadow under the tile; no border.
    g.globalAlpha = base;
    g.fillStyle = 'rgba(20,8,44,0.34)';
    roundRect(g, r.x, r.y + 7, r.w, r.h, rad);
    g.fill();

    // Bright game-art card, matching the reference's clean, bold selection tiles.
    g.save();
    roundRect(g, r.x, r.y, r.w, r.h, rad);
    g.clip();
    g.fillStyle = color;
    g.fillRect(r.x, r.y, r.w, r.h);
    g.restore();

    // The upper deck is a little stage: hero, supporting prop, ground shadow
    // and a corner pictogram, not one oversized ball floating in space.
    const ok = drawCardArt(
      g,
      this.app.assets,
      def,
      CARD_ART[def.id],
      { x: r.x, y: r.y, w: r.w, h: artH },
      this.t,
      hot,
      reveal,
      hover,
    );
    if (!ok) drawIcon(g, 'star', cx, artCy, Math.min(r.w * 0.28, artH * 0.48), '#ffffff', Math.max(3, r.w * 0.025));

    // Hover shine sweeps across the cabinet, clipped to its rounded body.
    if (hot && reveal > 0.01) {
      g.save();
      roundRect(g, r.x, r.y, r.w, r.h, rad);
      g.clip();
      const sweep = ((this.t * 0.55) % 1.7) - 0.35;
      g.globalAlpha = base * reveal * 0.16;
      g.fillStyle = '#ffffff';
      g.translate(r.x + r.w * sweep, r.y);
      g.rotate(-0.35);
      g.fillRect(0, -r.h, Math.max(10, r.w * 0.14), r.h * 3);
      g.restore();
    }

    // Unboxed title over the art keeps cards closer to a console/mobile game
    // select screen instead of a web tile with a separate footer panel.
    const name = def.name.toUpperCase();
    const nameSize = fitSize(g, name, Math.min(23, r.w * 0.09), r.w - 24);
    g.save();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `900 ${nameSize}px ${DISPLAY_FONT}`;
    g.lineJoin = 'round';
    g.lineWidth = Math.max(3, nameSize * 0.22);
    g.strokeStyle = 'rgba(38, 8, 67, 0.92)';
    g.strokeText(name, cx, plateY + capH * 0.38, r.w - 24);
    g.fillStyle = '#ffffff';
    g.fillText(name, cx, plateY + capH * 0.38, r.w - 24);
    g.restore();

    // Hover reward: a chunky PLAY tag pops out over the art.
    if (hot && reveal > 0.01) {
      const pw = Math.min(78, r.w * 0.42);
      const ph = Math.min(28, Math.max(19, r.h * 0.15));
      const px = r.x + 10;
      const py = r.y + 10;
      const pop = 0.7 + 0.3 * reveal;
      g.save();
      g.globalAlpha = base * Math.min(1, reveal * 1.6);
      g.translate(px + pw / 2, py + ph / 2);
      g.scale(pop, pop);
      g.fillStyle = alpha(P.ink, 0.42);
      roundRect(g, -pw / 2 + 2, -ph / 2 + 3, pw, ph, ph / 2);
      g.fill();
      g.fillStyle = P.yellow;
      roundRect(g, -pw / 2, -ph / 2, pw, ph, ph / 2);
      g.fill();
      g.strokeStyle = P.ink;
      g.lineWidth = 2.5;
      roundRect(g, -pw / 2 + 1.25, -ph / 2 + 1.25, pw - 2.5, ph - 2.5, ph / 2 - 1.25);
      g.stroke();
      const ts = ph * 0.3;
      g.fillStyle = P.ink;
      g.beginPath();
      g.moveTo(-pw * 0.26, -ts);
      g.lineTo(-pw * 0.26, ts);
      g.lineTo(-pw * 0.26 + ts * 1.35, 0);
      g.closePath();
      g.fill();
      g.font = `800 ${Math.round(ph * 0.43)}px ${GAME_FONT}`;
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText('PLAY', -pw * 0.26 + ts * 1.8, 1);
      g.restore();
    }
    g.restore();
  }

  private drawRoster(g: CanvasRenderingContext2D, m: HeaderLayout): void {
    this.drawTitle(g, 'HOW MANY PLAYERS?', m.w / 2, this.bodyTop(m) - 6, Math.min(m.portrait ? 36 : 30, m.h * 0.05), P.yellow);
    const spots: Record<number, { x: number; y: number }[]> = {
      2: [
        { x: -46, y: 0 },
        { x: 46, y: 0 },
      ],
      3: [
        { x: 0, y: -38 },
        { x: -46, y: 32 },
        { x: 46, y: 32 },
      ],
      4: [
        { x: -40, y: -32 },
        { x: 40, y: -32 },
        { x: -40, y: 38 },
        { x: 40, y: 38 },
      ],
    };
    for (const n of [2, 3, 4]) {
      const r = this.rosterRect(m, n);
      const on = this.app.playerCount === n;
      const pop = this.popScale(`roster-${n}`);
      g.save();
      g.translate(r.x + r.w / 2, r.y + r.h / 2);
      g.scale(pop, pop);
      g.translate(-(r.x + r.w / 2), -(r.y + r.h / 2));
      panel(g, r.x, r.y, r.w, r.h, {
        fill: on ? P.yellow : P.night,
        rim: on ? P.orangeDeep : P.nightLite,
        radius: 8,
        rimWidth: 2,
        shadow: 5,
      });
      const fg = on ? P.ink : P.paper;
      const sub = on ? P.inkSoft : P.cream;
      if (m.portrait) {
        label(g, `${n}`, r.x + r.h * 0.42, r.y + r.h / 2, r.h * 0.6, fg, 'center');
        label(g, 'PLAYERS', r.x + r.h * 0.42, r.y + r.h * 0.82, r.h * 0.16, sub);
        label(g, n === 2 ? 'HEAD TO HEAD' : n === 3 ? 'FREE FOR ALL' : 'FULL PARTY', r.x + r.w * 0.42, r.y + r.h * 0.4, r.h * 0.2, fg, 'left');
        label(g, 'Everyone takes a corner.', r.x + r.w * 0.42, r.y + r.h * 0.62, r.h * 0.13, sub, 'left');
      } else {
        label(g, `${n}`, r.x + r.w / 2, r.y + r.h * 0.33, r.h * 0.28, fg, 'center');
        label(g, 'PLAYERS', r.x + r.w / 2, r.y + r.h * 0.46, r.h * 0.075, sub);
        (spots[n] ?? []).forEach((sp, k) => {
          const d = r.h * 0.11;
          orb(g, r.x + r.w / 2 + sp.x * (r.w / 300), r.y + r.h * 0.64 + sp.y * (r.h / 300), d / 2, PLAYER[k]!);
        });
        label(g, n === 2 ? 'HEAD TO HEAD' : n === 3 ? 'FREE FOR ALL' : 'FULL PARTY', r.x + r.w / 2, r.y + r.h * 0.9, r.h * 0.06, sub);
      }
      if (on) {
        drawIcon(g, 'check', r.x + r.w - r.h * 0.16, r.y + r.h * 0.16, r.h * 0.12, P.ink, 3);
      }
      g.restore();
    }
    label(g, 'EACH PLAYER GETS THEIR OWN ZONE ON THE SCREEN', m.w / 2, this.bottom(m) - 10, Math.min(15, m.h * 0.024), P.cream);
  }

  private drawCup(g: CanvasRenderingContext2D, m: HeaderLayout): void {
    this.drawTitle(g, 'CUP', m.w / 2, this.bodyTop(m) - 4, Math.min(m.portrait ? 44 : 36, m.h * 0.058), P.yellow);
    label(
      g,
      'RANDOM GAMES · PLACEMENT POINTS · ONE CHAMPION',
      m.w / 2,
      this.bodyTop(m) + (m.portrait ? 38 : 30),
      Math.min(15, m.h * 0.024),
      P.cream,
    );
    CUP_LENGTHS.forEach((len, i) => {
      const r = this.cupRect(m, i);
      const hot = this.hovered === `cup-${i}`;
      const pop = this.popScale(`cup-${len}`);
      g.save();
      g.translate(r.x + r.w / 2, r.y + r.h / 2);
      g.scale(pop, pop);
      g.translate(-(r.x + r.w / 2), -(r.y + r.h / 2));
      panel(g, r.x, r.y, r.w, r.h, {
        fill: P.night,
        rim: hot ? P.yellow : P.nightLite,
        radius: 8,
        rimWidth: 2,
        shadow: hot ? 6 : 4,
      });
      g.fillStyle = hot ? P.yellow : P.orange;
      g.fillRect(r.x + 3, r.y + 8, 4, r.h - 16);
      if (m.portrait) {
        label(g, `${len}`, r.x + 90, r.y + r.h / 2, r.h * 0.5, P.yellow, 'center', 3, P.ink);
        label(g, 'ROUNDS', r.x + 200, r.y + r.h * 0.4, r.h * 0.22, P.paper, 'left');
        label(g, `+${len - 1} POINTS FOR A WIN`, r.x + 200, r.y + r.h * 0.64, r.h * 0.14, P.cream, 'left');
      } else {
        label(g, `${len}`, r.x + r.w / 2, r.y + r.h * 0.35, r.h * 0.24, P.yellow, 'center', 3, P.ink);
        label(g, 'ROUNDS', r.x + r.w / 2, r.y + r.h * 0.52, r.h * 0.075, P.paper);
        label(g, `+${len - 1} PTS PER WIN`, r.x + r.w / 2, r.y + r.h * 0.63, r.h * 0.055, P.cream);
      }
      drawIcon(g, 'trophy', r.x + r.w - r.h * 0.18, r.y + r.h * 0.82, r.h * 0.13, P.orange);
      g.restore();
    });
  }

  private drawSettings(g: CanvasRenderingContext2D, m: HeaderLayout): void {
    this.drawTitle(g, 'SETTINGS', m.w / 2, this.bodyTop(m) - 4, Math.min(m.portrait ? 38 : 32, m.h * 0.05), P.yellow);
    const rows = this.settingRects(m);
    const items: [string, string | null, string][] = [
      ['SOUND EFFECTS', this.app.settings.sound ? 'ON' : 'OFF', 'sound'],
      ['MUSIC', this.app.settings.music ? 'ON' : 'OFF', 'music'],
      ['HOW TO PLAY', null, 'book'],
      ['BACK TO MENU', null, 'home'],
    ];
    rows.forEach((r, i) => {
      const [text, value] = items[i]!;
      button(g, r.x, r.y, r.w, r.h, '', {
        fill: P.night,
        rim: this.hovered === `row-${i}` ? P.orange : P.nightLite,
        pressed: this.hovered === `row-${i}`,
      });
      if (value)
        roundButton(g, r.x + r.h * 0.46, r.y + r.h / 2, r.h * 0.62, text === 'MUSIC' ? 'star' : 'sound', {
          fill: value === 'ON' ? P.orange : P.nightLite,
          iconColor: value === 'ON' ? P.ink : P.cream,
        });
      else
        roundButton(g, r.x + r.h * 0.46, r.y + r.h / 2, r.h * 0.62, i === 2 ? 'book' : 'home', {
          fill: P.yellow,
          iconColor: P.ink,
        });
      label(g, text, r.x + r.h * 0.86, r.y + r.h / 2, Math.min(r.h * 0.32, m.portrait ? 26 : 22), P.paper, 'left');
      if (value) {
        const w = Math.min(r.h * 1.5, 150);
        panel(g, r.x + r.w - w - 14, r.y + r.h * 0.18, w, r.h * 0.64, {
          fill: value === 'ON' ? P.orange : P.nightDeep,
          rim: value === 'ON' ? P.ink : P.nightLite,
          radius: 6,
          rimWidth: 2,
          shadow: 3,
        });
        label(g, value, r.x + r.w - w / 2 - 14, r.y + r.h / 2, Math.min(r.h * 0.28, 22), value === 'ON' ? P.ink : P.cream);
      }
    });
    label(
      g,
      'ONE PHONE · NO ACCOUNTS · EVERYTHING OFFLINE',
      m.w / 2,
      this.bottom(m) - 8,
      Math.min(14, m.h * 0.022),
      P.cream,
    );
  }

  private drawHowTo(g: CanvasRenderingContext2D, m: HeaderLayout): void {
    this.drawTitle(g, 'HOW TO PLAY', m.w / 2, this.bodyTop(m) - 4, Math.min(m.portrait ? 38 : 32, m.h * 0.05), P.yellow);
    const n = this.app.playerCount;
    const steps = [
      ['1  PICK', `Choose a game and ${n} players, or start a CUP of 3, 5 or 7 random games.`],
      ['2  PLAY', `One phone, ${n} coloured zones. Everyone plays at once until the timer ends.`],
      ['3  WIN', `Best result wins the round. Cup points = players you beat. Most points wins.`],
    ];
    const top = this.bodyTop(m) + (m.portrait ? 40 : 44);
    const rowW = m.portrait ? m.w - m.pad * 2 - m.insetX - m.insetR : Math.min(760, m.w * 0.62);
    const x = m.portrait ? m.pad + m.insetX : (m.w - rowW) / 2;
    const rowGap = m.portrait ? 9 : 10;

    // Space is allocated bottom-up and nothing may overflow it: the back
    // button and the zone diagram own the lower strip, the three step cards
    // split what is left, and if even that runs out the diagram shrinks
    // before a single card is ever allowed to touch another panel.
    const back = this.howToBack(m);
    const zones = this.app.input.zones();
    const build = (zH: number, singleRow: boolean): { cols: number; diagramY: number; rowH: number; zH: number } => {
      const cols = singleRow ? zones.length : 2;
      const zoneRows = Math.max(1, Math.ceil(zones.length / cols));
      const diagramY = back.y - 26 - zoneRows * (zH + 6);
      // The raw share for the cards is whatever the diagram left behind; the
      // 46px comfort floor only applies while the math still has the room.
      const raw = (diagramY - 30 - top - rowGap * 2) / 3;
      const rowH = raw < 34 ? raw : Math.max(46, Math.min(m.portrait ? 110 : 118, raw));
      return { cols, diagramY, rowH, zH };
    };
    let plan = build(62, false);
    if (plan.rowH < 48) plan = build(48, false);
    if (plan.rowH < 46) plan = build(40, true);
    if (plan.rowH < 46) {
      // Even the maximally-shrunk diagram left too little: the cards drop the
      // comfort floor and go thin, because riding the caption or the zones is
      // exactly the "nabrak-nabrak" this page must never do.
      plan.rowH = Math.max(12, (plan.diagramY - 30 - top - rowGap * 2) / 3);
    }
    const { cols, diagramY, rowH, zH } = plan;

    steps.forEach(([title, body], i) => {
      const y = top + i * (rowH + rowGap);
      panel(g, x, y, rowW, rowH, { fill: P.night, radius: 14, rimWidth: 4, gloss: false });
      orb(g, x + rowH * 0.42, y + rowH / 2, rowH * 0.25, [P.yellow, P.cyan, P.pink][i] ?? P.orange);
      label(g, String(i + 1), x + rowH * 0.42, y + rowH / 2 + 2, rowH * 0.28, P.ink);
      label(g, title.replace(/^\d\s+/, ''), x + rowH * 0.8, y + rowH * 0.38, Math.min(rowH * 0.26, 24), P.paper, 'left', 3);
      label(
        g,
        body,
        x + rowH * 0.8,
        y + rowH * 0.66,
        fitSize(g, body, Math.min(rowH * 0.17, 15), rowW - rowH * 0.9 - 24),
        P.cream,
        'left',
      );
    });

    // Tap-zone diagram: cells sit on the exact grid build() sized, so no row
    // can ever step on the next one and the caption stays clear above.
    const dw = Math.min(m.w * 0.6, 700);
    const dx = (m.w - dw) / 2;
    const zW = (dw - (cols - 1) * 6) / cols;
    label(g, `YOUR ZONES WITH ${this.app.playerCount} PLAYERS`, m.w / 2, diagramY - 14, Math.min(15, m.h * 0.024), P.cream);
    zones.forEach((_z, i) => {
      const vx = dx + (i % cols) * (zW + 6);
      const vy = diagramY + 4 + Math.floor(i / cols) * (zH + 6);
      g.fillStyle = PLAYER[i] ?? P.paper;
      roundRectLocal(g, vx, vy, zW, zH, 6);
      g.fill();
      g.strokeStyle = P.ink;
      g.lineWidth = 4;
      g.stroke();
      label(g, this.app.players()[i]?.name ?? '', vx + zW / 2, vy + zH / 2, Math.min(22, zH * 0.42), P.paper, 'center', 4);
    });

    button(g, back.x, back.y, back.w, back.h, 'BACK TO MENU', {
      fill: P.yellow,
      size: 22,
      pressed: this.hovered === 'howtoBack',
    });
  }
}

function roundRectLocal(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  g.beginPath();
  g.moveTo(x + rr, y);
  g.lineTo(x + w - rr, y);
  g.quadraticCurveTo(x + w, y, x + w, y + rr);
  g.lineTo(x + w, y + h - rr);
  g.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  g.lineTo(x + rr, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - rr);
  g.lineTo(x, y + rr);
  g.quadraticCurveTo(x, y, x + rr, y);
  g.closePath();
}
