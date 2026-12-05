# NookPlay: project guide

Local party games for 2 to 4 players on one phone. 50 mini-games, one canvas, touch only.

## Stack
- TypeScript + Vite, a single 2D canvas (design space 1280x720, scaled to the screen).
- No game engine. `src/core` is the shell, `src/games` holds the 50 games, `src/ui` the menu.
- Android shell in `android/` (WebView). APK + AAB via `scripts/build-android.sh` or the GitHub workflow.

## Layout
- `src/core/match.ts`: round flow (intro, countdown, play, result), series (first to 2), HUD, seat docks.
- `src/core/input.ts`: seats, zones, tap field, drag, button. Games read `stick`, `drag`, `down`, `tapPoint`.
- `src/core/ui234.ts`: the flat house UI kit. Solid fills, thick ink outline, hard offset shadow. No gradients.
- `src/core/scenery.ts`: paper-craft sprites for backdrops and the playful floor.
- `src/games/*.ts`: game definitions (`GameDef`) and their `MiniGame` classes.
- `design/`: systems index and one GDD per game. `tools/paper-art/`: regenerates every sprite.
- `docs/`: notes, including `revision-notes-2026-10-30.md` (running change log).

## Rules for changes
- Flat style only: no gradients, no blur (`shadowBlur` is disabled globally).
- Touch first. Anything a player does must work with a thumb on a phone held in landscape.
- Every game keeps its `GameDef` fields (`name`, `blurb`, `instructions`, `control`, `duration`) accurate: the cover and the GDD are generated from them.
- Run `tsc --noEmit` before shipping; `noUnusedLocals` is on and an unused declaration fails the build.
- Update the GDD in `design/gdd/` when a game's rules or controls change.

## Studio framework
This repo is laid out so the Claude Code Game Studios agents can work on it. See `docs/studio-framework.md`.
