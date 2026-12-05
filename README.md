# NookPlay — 2 3 4 player mini games

A local same-screen party game for 2–4 players on one phone. TypeScript + Canvas 2D,
Vite for the web build, Capacitor for Android.

## Run

```bash
npm install
npm run dev          # http://127.0.0.1:5199
npm run typecheck
npm test             # vitest: catalog lifecycle, sprites, menus
npm run build        # tsc --noEmit + vite build -> dist/
```

## Build the Android APK (no Android Studio)

Requirements: JDK 21 and the Android SDK (`ANDROID_HOME`, compile SDK 36).

```bash
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```

The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`.
For a release build, configure a keystore and run `./gradlew assembleRelease`.

The checked-in Android project was generated with Capacitor 8.
`android/app/src/main/assets/public` is a synced copy of `dist/`; `npx cap sync android`
rewrites it after every web build.

## What is where

| Path | Contents |
| --- | --- |
| `src/core/` | engine: app loop, input, match flow, FX, audio, assets, viewport |
| `src/core/ui234.ts` | chunky arcade UI kit used by menus, popups and HUD |
| `src/ui/menu.ts` | home, library, player select, cup, settings, how-to screens |
| `src/ui/cup.ts` | cup standings / champion screen |
| `src/games/` | 50 minigames, grouped by theme |
| `public/assets/` | Kenney CC0 art, font, fields, icons |
| `docs/reference-mechanics.md` | catalog mapping and design notes |
| `*.test.ts` | vitest suites (run from the repo root) |

## Current design rules

- 1280×720 design grid, scaled to fill the device; gameplay is landscape-only.
- Menus and popups use the flat, chunky "234 games" language: solid fills, thick
  ink outlines, hard offset shadows, sticker icon badges. No translucent glass.
- Every player owns a safe-area-aware coloured touch zone. Touch and keyboard
  input are routed through named move/action states with separate pressed,
  held and released edges. `src/core/input.ts` maps the device gesture to the
  existing stick/drag vectors without showing control tutorial copy during play.
- Game types are shown with plain labels (`RACE`, `BATTLE`, `PARTY`, `REFLEX`,
  `AIM`, `PUZZLE`) instead of the old cryptic filter names.

## Known constraints

- Portrait gameplay shows a rotate prompt; menus still render in portrait for
  previewing, but the phone experience is designed for landscape.
- The Android manifest is stock Capacitor: lock `screenOrientation` to
  `sensorLandscape` for a release build if the device should never rotate.

## Gameplay polish

The live match HUD uses a compact safe-area-aware status row. Persistent score/status bars and oversized round indicators are removed from gameplay; result screens remain the source of truth for standings. No emoji glyphs are used in the interface.

Sumo keeps its shrinking dohyo, recovery window, directional knockback and impact feedback. The same action-based edge/held input contract is shared by every mode, including racing, puzzle, arena and court games.

The linked [game-feel skill](https://github.com/gamedev-skills/awesome-gamedev-agent-skills/tree/main/skills/disciplines/game-feel) and [game-ui-ux skill](https://github.com/gamedev-skills/awesome-gamedev-agent-skills/tree/main/skills/disciplines/game-ui-ux) are design/implementation guidance, not a ready-made Sumo game. The gameplay rules above are original changes implemented in this project; the skills informed impact tiers, temporary feedback, contrast, and safe/readable HUD surfaces.

## Rolling-ball visuals

The pool, pocket-ball, football, pong, pinball and mini-golf modes use Kenney CC0 ball sprites instead of plain drawn circles. Fast-moving balls roll, stretch slightly along their velocity and leave brief sprite afterimages; the physics radii, target rings, holes and collision geometry are unchanged. Pocket-ball flicks now preview their direction with a moving dashed guide and Kenney spark sprites. The extra sprites and their CC0 source metadata live under `public/assets/kenney-rolling-ball-assets/`.
