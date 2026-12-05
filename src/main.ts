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

function goMenu(): void {
  cup = null;
  belajar = null;
  menu = new MenuScene(app, {
    startGame: (def, mode) => startGame(def, mode),
    startCup: (rounds) => startCup(rounds),
    onBelajar: () => openBelajar(),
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
    play: (gameId, lesson) => startBelajarGame(gameId, lesson),
  });
  app.setScene(belajar);
}

/** Plays the mini-game linked to a level, with the lesson's objects swapped in. */
function startBelajarGame(gameId: string, lesson: Lesson): void {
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
