import './styles.css';

// Blurred canvas shadows are the single most expensive thing a phone GPU is
// asked to do here, and the house style is flat anyway: ignore every blur.
// Offset shadows (hard drop shadows) are unaffected.
Object.defineProperty(CanvasRenderingContext2D.prototype, 'shadowBlur', {
  configurable: true,
  get: () => 0,
  set: () => undefined,
});
import { App } from './core/app';
import { installErrorSurface } from './debug';
import { setHaptics } from './core/haptics';
import { armTapHaptics } from './core/gsap-fx';
import { MatchScene } from './core/match';
import { makeRng } from './core/rng';
import { byte } from './core/seed';
import { applyCupRound, createCup, type CupState } from './core/tournament';
import { recordStars, type LevelInfo } from './core/curriculum';
import type { GameDef, GameMode, RoundOutcome } from './core/types';
import { CATALOG, findGame, gamesFor } from './games';
import type { Lesson } from './core/lesson';
import { BelajarScene } from './ui/belajar';
import { CupScene } from './ui/cup';
import { MenuScene } from './ui/menu';

const canvas = document.getElementById('stage') as HTMLCanvasElement;
installErrorSurface();
const app = new App(canvas);
// GSAP Observer: one normalised pointer feed so every tap carries a haptic.
armTapHaptics(document);

let menu: MenuScene;
let cup: CupState | null = null;
let belajar: BelajarScene | null = null;
let embeddedGameFrame: HTMLIFrameElement | null = null;
let embeddedGameMessage: ((event: MessageEvent) => void) | null = null;
let embeddedGameCloseButton: HTMLButtonElement | null = null;
let embeddedGameEscape: ((event: KeyboardEvent) => void) | null = null;

function closeEmbeddedGame(): void {
  if (embeddedGameMessage) window.removeEventListener('message', embeddedGameMessage);
  if (embeddedGameEscape) window.removeEventListener('keydown', embeddedGameEscape);
  embeddedGameMessage = null;
  embeddedGameEscape = null;
  embeddedGameCloseButton?.remove();
  embeddedGameCloseButton = null;
  embeddedGameFrame?.remove();
  embeddedGameFrame = null;
}

function goMenu(): void {
  closeEmbeddedGame();
  cup = null;
  belajar = null;
  menu = new MenuScene(app, {
    startGame: (def, mode) => startGame(def, mode),
    startCup: (rounds) => startCup(rounds),
    onBelajar: () => openBelajar(),
    on3D: () => openStandalone3D(),
    setPlayerCount: (n) => {
      app.playerCount = n;
      app.input.players = n;
    },
    toggleSound: () => {
      app.settings.sound = !app.settings.sound;
      app.audio.setEnabled(app.settings.sound);
      setHaptics(app.settings.sound);
      app.saveSettings();
    },
    toggleMusic: () => {
      app.settings.music = !app.settings.music;
      app.audio.setMusic(app.settings.music);
      app.saveSettings();
    },
  });
  app.setScene(menu);
}

function startGame(def: GameDef, mode: GameMode = 'local'): void {
  // A solo challenge is one seat; a versus round keeps the party size and
  // hands every seat after the first to the machine.
  const seats = Math.max(def.minPlayers, Math.min(def.maxPlayers, app.playerCount));
  const match = new MatchScene(
    {
      def,
      mode,
      players: app.playersFor(mode, seats),
      seed: byte(),
      onDone: (outcome) => {
        if (cup) {
          applyCupRound(cup, def.id, outcome);
          if (cup.finished) showCupFinal();
          else showCupStandings();
        } else {
          backToLibrary(def);
        }
      },
      onQuit: () => backToLibrary(def),
    },
    app.input,
    app.audio,
    app.assets,
    app.fx,
  );
  app.setScene(match);
}

function backToLibrary(def: GameDef): void {
  goMenu();
  menu.openLibrary(def.id);
}

/** Opens the NookPlay Belajar flow: grade -> subject -> level -> quiz. */
function openBelajar(): void {
  belajar = new BelajarScene(app, {
    exit: () => goMenu(),
    play: (gameId, lesson, level) => startBelajarGame(gameId, lesson, level),
    play3D: (level) => startBelajar3D(level),
  });
  app.setScene(belajar);
}

/** Plays the mini-game linked to a level, with the lesson's objects swapped in. */
function startBelajarGame(gameId: string, lesson: Lesson, level: LevelInfo): void {
  const def = findGame(gameId) ?? CATALOG[0];
  if (!def) return;
  const seats = Math.max(def.minPlayers, Math.min(def.maxPlayers, Math.max(2, app.playerCount)));
  const match = new MatchScene(
    {
      def,
      mode: 'local',
      players: app.playersFor('local', seats),
      seed: byte(),
      lesson,
      onDone: () => {
        recordStars(level.id, 1);
        if (belajar) app.setScene(belajar);
        else goMenu();
      },
      onQuit: () => {
        if (belajar) app.setScene(belajar);
        else goMenu();
      },
    },
    app.input,
    app.audio,
    app.assets,
    app.fx,
  );
  app.setScene(match);
}

function openStandalone3D(): void {
  if (embeddedGameFrame) return;
  const frame = document.createElement('iframe');
  frame.title = 'NookPlay Game 3D';
  frame.src = '/hunyuan-treehouse-game/index.html';
  frame.allow = 'autoplay; fullscreen';
  frame.style.cssText = 'position:fixed;inset:0;width:100vw;height:100dvh;border:0;z-index:10000;background:#102e35';
  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.textContent = 'KEMBALI';
  closeButton.setAttribute('aria-label', 'Kembali ke menu NookPlay');
  closeButton.style.cssText = 'position:fixed;top:max(12px,env(safe-area-inset-top));left:max(12px,env(safe-area-inset-left));z-index:10001;padding:12px 18px;border:3px solid #082236;border-radius:12px;background:#ffe26b;color:#082236;font:700 15px system-ui;cursor:pointer;box-shadow:0 4px 0 #082236';
  closeButton.addEventListener('click', closeEmbeddedGame);
  embeddedGameFrame = frame;
  embeddedGameCloseButton = closeButton;
  embeddedGameEscape = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') closeEmbeddedGame();
  };
  window.addEventListener('keydown', embeddedGameEscape);
  document.body.append(frame, closeButton);
}

/** Runs the same curriculum level in the embedded 3D world. */
function startBelajar3D(level: LevelInfo): void {
  if (embeddedGameFrame) return;
  const frame = document.createElement('iframe');
  frame.title = `3D · ${level.topic}`;
  const gameLevelId = `${level.gradeName.replace(/[^a-z\d]/gi, '').toUpperCase()}-${String(level.n).padStart(3, '0')}`;
  const gameUrl = new URL('/hunyuan-treehouse-game/index.html', window.location.origin);
  gameUrl.searchParams.set('embedded', '1');
  gameUrl.searchParams.set('level', gameLevelId);
  gameUrl.searchParams.set('curriculumLevel', level.id);
  frame.src = gameUrl.href;
  frame.allow = 'autoplay; fullscreen';
  frame.style.cssText = 'position:fixed;inset:0;width:100vw;height:100dvh;border:0;z-index:10000;background:#102e35';
  embeddedGameFrame = frame;

  const finish = (event: MessageEvent): void => {
    if (event.origin !== window.location.origin || event.source !== frame.contentWindow) return;
    const data = event.data as { channel?: string; type?: string; levelId?: string; correct?: boolean } | null;
    if (!data || data.channel !== 'nookplay-3d' || data.levelId !== level.id) return;
    if (data.type !== 'level-complete' && data.type !== 'level-exit') return;
    if (data.type === 'level-complete' && data.correct === true) recordStars(level.id, 1);
    closeEmbeddedGame();
    if (belajar) app.setScene(belajar);
    else goMenu();
  };
  embeddedGameMessage = finish;
  window.addEventListener('message', finish);
  document.body.appendChild(frame);
}

function startCup(rounds: number): void {
  const ids = gamesFor(app.playerCount).map((g) => g.id);
  cup = createCup(ids, app.playerCount, rounds, makeRng(byte()));
  startCupRound();
}

function startCupRound(): void {
  if (!cup) return;
  const id = cup.rounds[cup.current];
  const def = id ? findGame(id) : undefined;
  if (!def) {
    showCupFinal();
    return;
  }
  const match = new MatchScene(
    {
      def,
      players: app.players(),
      seed: byte(),
      cupInfo: { round: cup.current + 1, total: cup.rounds.length },
      onDone: (outcome: RoundOutcome) => {
        if (!cup) return;
        applyCupRound(cup, def.id, outcome);
        if (cup.finished) showCupFinal();
        else showCupStandings();
      },
      onQuit: () => showCupStandings(),
    },
    app.input,
    app.audio,
    app.assets,
    app.fx,
  );
  app.setScene(match);
}

function showCupStandings(): void {
  if (!cup) return;
  const nextId = cup.rounds[cup.current];
  const nextGame = nextId ? findGame(nextId) ?? null : null;
  app.setScene(
    new CupScene(app, cup, nextGame, false, {
      next: () => startCupRound(),
      restart: () => startCup(cup?.rounds.length ?? 3),
      menu: () => goMenu(),
    }),
  );
}

function showCupFinal(): void {
  if (!cup) return;
  app.setScene(
    new CupScene(app, cup, null, true, {
      next: () => undefined,
      restart: () => startCup(cup?.rounds.length ?? 3),
      menu: () => goMenu(),
    }),
  );
}

goMenu();

// Deep link straight into the education flow, e.g. ?screen=belajar - handy for
// the store preview and for sharing a single lesson link.
if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('screen') === 'belajar') {
  openBelajar();
}

// Engine-style boot: the bar tracks real asset progress, then the card parks
// on a start gate — the gesture that wakes the audio context and flips
// touch devices into fullscreen, the same beat every native build opens with.
const bootOverlay = document.getElementById('boot');
const bootBar = document.querySelector<HTMLElement>('#boot .boot-bar span');
const bootNote = document.querySelector<HTMLElement>('#boot .boot-note');
const isTouchLike =
  typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

// Native Android is locked to landscape as well; this browser-side request
// keeps standalone/PWA launches aligned when the platform exposes the API.
void screen.orientation?.lock?.('landscape').catch(() => undefined);

function setBootProgress(pct: number): void {
  const k = Math.max(0, Math.min(100, Math.round(pct)));
  if (bootBar) {
    // The sweep stands in only until the first real sample lands.
    bootBar.style.animation = 'none';
    bootBar.style.width = `${k}%`;
  }
  if (bootNote) bootNote.textContent = k < 100 ? `LOADING ${k}%` : 'LOADING 100%';
}

function startGateReady(): void {
  if (!bootOverlay || bootOverlay.classList.contains('ready')) return;
  setBootProgress(100);
  bootOverlay.classList.add('ready');
  if (bootNote) bootNote.textContent = 'TAP TO START';
}

function leaveStartGate(): void {
  if (!bootOverlay?.classList.contains('ready')) return;
  app.audio.resume();
  // Phones play edge-to-edge, the way an installed build launches.
  if (isTouchLike) document.documentElement.requestFullscreen?.().catch(() => undefined);
  bootOverlay.classList.add('done');
}

bootOverlay?.addEventListener('pointerdown', leaveStartGate);
window.addEventListener(
  'keydown',
  (e) => {
    if (e.key === 'Enter' || e.key === ' ') leaveStartGate();
  },
);

void app.boot().then(() => {
  // Safety net: never leave the gate up, even if the asset sweep ends early.
  startGateReady();
  if (app.assets.failures.length) {
    console.warn('[nookplay] missing assets', app.assets.failures);
  }
  console.info(`[nookplay] ${CATALOG.length} games registered`);
});

const bootTicker = window.setInterval(() => {
  // The .then() path may already have opened the gate; a queued tick would
  // otherwise stamp 100% back over the ready card.
  if (bootOverlay?.classList.contains('ready')) {
    window.clearInterval(bootTicker);
    return;
  }
  const { loaded, total } = app.assets.loaded;
  if (total <= 0) return;
  setBootProgress((loaded / total) * 100);
  if (loaded >= total) {
    window.clearInterval(bootTicker);
    startGateReady();
  }
}, 90);
