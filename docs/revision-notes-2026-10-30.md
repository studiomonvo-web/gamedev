# NookPlay v3 update — 2026-10-30

This revision applies the requested GitHub-inspired input/UI guidance across the existing 50-game collection.

## Runtime changes

- Removed visible control tutorial copy from the game library, intro cards, pause cards, start gate, how-to screen, match HUD and direct game overlays. Legacy `setHint()` calls remain source-compatible but are intentionally suppressed at runtime so old action prompts cannot reappear in any minigame.
- Replaced the persistent score/status strip and timer progress bar with a compact safe-area-aware status row. The numeric timer and result screen remain available; oversized persistent player score plates are gone.
- Added explicit `actionDown`, `actionPressed` and `actionReleased` APIs in `src/core/input.ts`, while keeping the old `down/pressed/released` aliases for all existing game logic.
- Touch zones now account for safe-area insets on all edges and map touches in gesture-inset margins to the nearest playable zone. Virtual indicator geometry is smaller.
- Preserved the uploaded source structure, 50-game catalog, local 2–4 player flow, supplied assets, Vite build and Capacitor Android packaging.

## Verification

- `npm run typecheck` — passed.
- `npm test -- --reporter=dot` — passed: 6 test files, 22 tests.
- `npm run build` — passed: Vite production bundle generated in `dist/`.
- `npx cap sync android` — passed.
- `android/gradlew assembleDebug --no-daemon` — passed.
- Gameplay capture — 1280×720 H.264 MP4, 12 seconds, showing the library, Sumo local-party setup, countdown, two-player live round and touch-zone activity.

The Android deliverable is a debug APK because no signing keystore was supplied.

## Playful Kenney-ball update — 2026-10-30

- Added four selected Kenney Rolling Ball Assets (CC0-1.0) sprites to the manifest, preserving the catalog retrieval receipt and source note.
- Replaced flat drawn circles with ball sprites in pinball, mini-golf and diamond pong; pool balls use the four Kenney color/pattern variants. Football and pocket-balls keep their Kenney soccer/basketball designs and gain velocity-reactive rolling, stretch and brief afterimages.
- Pocket-balls now shows a moving flick trajectory with Kenney spark sprites while a player drags. Pinball bumpers are Kenney star sprites with a gentle idle pulse. Collision radii, hit-testing, target rings and game rules are unchanged.
- Added sprite wiring coverage for seat-to-skin selection and the fast-ball afterimage path.

## Visual refinement — 2026-10-30 (layout preserved)

- Kept the existing canvas layout, screen flow, hit areas, game catalog, gameplay logic and supplied artwork unchanged.
- Refined the shared UI drawing layer in `src/core/ui234.ts`: removed heavy extrusions, glossy plastic highlights, cabinet-like bevels and screw details; replaced them with cleaner surfaces, restrained outlines and softer shadows.
- Replaced the high-contrast diagonal carpet backdrop with a smoother violet ambient gradient and subtle motion details, retaining the NookPlay colour identity.
- Simplified heading and label rendering without changing their positions or sizing logic.
- Verification limitation: dependency installation did not complete in the available environment, so typecheck, tests and production build could not be run for this refinement.

## 234-style UI pass — 2026-10-31

- `src/core/ui234.ts`: panel, button, round button, badge fills, backdrop, scrim and screenShade are now flat: solid fills, thick ink outline, hard offset shadow, one darker bottom band. No gradients, gloss, blur or screws. Signatures unchanged, so every screen picks it up.
- `src/core/match.ts`: intro card is flat cream with an accent header, three chips (players / seconds / control), a GOAL strip and up to three numbered rules.
- `src/ui/menu.ts`: HOW TO PLAY now spells out the system: 1 PICK, 2 PLAY, 3 WIN (cup points = players beaten).
- Verification: `tsc --noEmit` clean for touched files (only the missing `vite/client` types, since dependencies were not installed offline). vitest and `npm run build` were not run.

## Intro + menu tile pass — 2026-10-31 (2)

- `match.ts` `drawIntro` / `introButton`: the intro is now a cover scene, not a modal card. Big tilted cover tile with the game's own art in its menu-tile colour, game name, one GOAL strip, up to two rule lines, seat dots, PLAY. Chips and numbered list removed. Portrait stacks the same pieces vertically.
- `menu.ts` `drawTile`: flat tile colour, hard ink block shadow, thick ink outline (yellow on hover). Game art stays.
- `card-art.ts`: removed the gradient wash behind the hero.

## Gameplay clarity pass — 2026-10-31 (3)

- Live per-player score chips are back in the top bar during play (flat player-colour chips, big white number with ink outline). Reverts the earlier "no persistent score plates" choice; to undo, pass `false` to `drawLandscapeHud` in `draw()`.
- GOAL strip is white with dark, larger text; top bar is solid; arena frame is flat.
- Clock turns red under 10 s and gets a yellow outline under 5 s.
- Round result: headline, one detail line, and a 1ST/2ND/3RD/4TH row in player colours with the deciding number.

## Touch input + readability pass — 2026-10-31 (4)

- `src/core/input.ts` `stick()`: replaced the "finger position relative to zone centre" + cardinal-snap hybrid with one floating stick. The origin is where the finger lands (`STICK_RADIUS` 64, `STICK_DEAD` 9 design units); tilt is proportional to travel. Quick taps still give a short cardinal impulse after release. Two or more seats stay fully independent (multi-touch verified).
- `src/core/input.ts` `touchPads()` + `src/core/match.ts` `drawTouchOverlay()`: ring + knob in the seat colour while a thumb is down, and a P1..P4 seat tag in every human zone for the first ~3 s. Previously no pad was drawn at all.
- `src/games/racing.ts` Coin Rush: hazard was the green alien sprite (read as friendly); now an unmistakable bomb with fuse and flickering spark.
- Verification (sandbox, no npm registry): `tsc --noEmit` clean apart from the uninstalled `gsap`/`vite/client` types; headless Chromium run of all 50 games, 2 players, scripted CDP touch drags, zero page/console errors; CDP probe: drag 60 px -> tilt 0.93, release -> 0. vitest and the real gsap build were NOT run here; run `npm install && npm test && npm run build` once on a networked machine.

## v5 pass — 2026-10-31 (4)

- Mode popup removed: tapping a game tile starts it at once (party mode, seats from the menu).
- No joystick anywhere. MOVE games use a per-seat tap D-pad (four arrow buttons, diagonals with two thumbs); DRAG/AIM games use a DRAG button plus a slingshot band; TAP games use one big button; board/target games show no button. Seat names are P1..P4 with always-on P-stickers.
- Per-touch ripples, drag comets, harder score beats (flash, shock, shake, hit-stop).
- `src/core/scenery.ts`: 12 code-drawn ink-outlined sprites drifting behind menu/intro/result screens through `backdrop()`.
- Not done: per-game in-arena backgrounds were left as they were. vitest and `npm run build` were not run (no network); a headless Chromium build with a gsap stand-in was used instead.

## v6 pass — 2026-10-31 (5)

- Movement is now a whole-zone tap field: touch or hold anywhere in your zone and you move toward that spot, measured from the zone centre. The corner D-pad is gone. Four faint chevrons, a centre dot and a band to each thumb show it; the chevron you point at lights up.
- DRAG games keep the drag sticker + slingshot band, TAP games keep one big button, board games show no button.

## v7 pass — 2026-10-31 (6)

- New title screen (`menu.ts` `drawTitleScreen`): bouncing NOOKPLAY wordmark, two cover tiles, big PLAY / CUP / HOW TO buttons, 2P / 3P / 4P seat picker, sound + settings. PLAY opens the game grid; back arrows return to the title.
- Boot gate now says TAP TO START (pulsing) instead of a loading note.
- Touch path re-checked with real touch events (title, grid, intro, in-game).

## v8 pass — 2026-10-31 (7)

- Header chips (player count "2", game count "50") removed from the game grid.
- Every gradient in `menu.ts` and the `ui234.ts` helpers is now a flat colour; no gloss/sheen/fade layers in the shell.
- Series play: every party/CPU match is first to 2 round wins (max 3 rounds). Round tag + win pips bottom centre, per-round banner ("P1 TAKES ROUND 2", "DRAW ROUND", "P1 WINS THE MATCH!"). Cup receives the final ranking by round wins.
- Not done: per-game mechanics were not redesigned. Gradients inside game art (`gfx.ts`, `games/*`) are untouched.

## v9 — 2026-11-01

- Removed the GOAL strip from every game's play field. The objective now shows only on the intro cover.

## v10 — 2026-11-01 (mobile fit, lag, cast)

- Portrait phones (coarse pointer) get a full-screen "PUTAR HP KAMU" overlay instead of a 0.3x scaled landscape game. Landscape phones checked at 844x390: title, grid, intro, play all fit.
- Perf: `shadowBlur` is ignored globally (`main.ts`), scenery sprites are cached to an offscreen canvas and blitted once per frame.
- Title screen shows eight animal characters hopping along the bottom (panda, penguin, rabbit, bear, owl, duck, monkey, frog).

## v11 — 2026-11-05

- Snake Snack: lawn + checkerboard replaced with the packed-dirt ground (`ground.gravel`) used by the other arenas.

## v12 — 2026-11-06

- Characters redrawn as paper cut-outs: all 13 animals (`public/assets/animals`) and the four player characters with idle/walk frames (`public/assets/characters`). White die-cut edge, layered paper with thickness, fold highlights, grain.
- Playful floors: `drawPlayfulFloor` (scenery.ts) paints paper confetti and pale flowers once per arena size and blits it over every `drawArena` / `drawArenaArt` floor.
- Snake Snack ground is packed dirt.
- Title screen hot-state crash fixed (`pointerIn` did not exist).
- Removed all unused declarations so `tsc` passes under `noUnusedLocals` (they would have failed `npm run build`).
- Android: `android/` WebView shell, `scripts/build-android.sh`, `.github/workflows/android.yml` (APK + AAB). Not compiled here: no Android SDK or network in this environment.

## v13 — 2026-11-07

- 73 more sprites redrawn as paper cut-outs with the same names, sizes and facing: cars, tanks (+ turrets, barricade, crate), sports balls and puck, tokens, chips, dice, props (coins, stars, cactus, rock, tree, crates...), ships, enemies, lasers, meteors, cards, puzzle balls and coin. Generators are in `tools/paper-art/` (`generate.py --install`).
- Not redrawn: `badges/`, `ui/` button skins, `fx/` particle textures, `grounds/` tile sheets, full-scene backgrounds (`*.jpg`).
- Added `CLAUDE.md`, `design/systems-index.md`, 50 GDDs in `design/gdd/`, and `docs/studio-framework.md` (how to add the Claude Code Game Studios `.claude/` folder).

## v14 — 2026-11-08 (hierarchy + movement)

- Controls no longer compete with play: no idle arrows, no centre dot, no "TAP WHERE TO GO". Seats show a small P-sticker, a thin edge bar, a short hint pill for the first seconds of a round, and a small ring under the thumb. Tap/pull games keep one modest button in the outer bottom corner.
- Movement: `Input.stick` is eased (quick ramp up, soft stop). `drawChar` adds start stretch, stop squash, run wobble, a paper-turn when changing direction, lean from both axes and footstep dust.
- Snake Snack: bigger cells, bigger head and body, larger bobbing food.
- Playful floor dialled down (confetti and flowers fainter) so characters read first.

## v15 — second polish pass

- Render-only entity scale (`setVisualScale` in `games/shared.ts`): characters, vehicles, balls and pickups draw 1.25x to 1.7x per game; hitboxes and physics are untouched. Board and card games stay at 1x. Backdrop pieces over 140 px are not scaled.
- Snake Snack: food is a paper apple (red, ringed, bobbing), distinct from any decoration; stronger eat feedback.
- Piano Echo: keys keep their colour, lit key gets a white halo, bright face and a rising note; WATCH / YOUR TURN label and progress dots.
- Checked: all 50 games start, take two-thumb input and run without console errors (headless Chromium, gsap stand-in).

## v16 — hand-drawn floors, borderless UI

- `drawPlayfulFloor` (scenery.ts) is now a hand-drawn layer: uneven two-tone pencil hatching, ground-specific pencil doodles (grass tufts and flowers, pebbles and cracks, ice scratches and snow crosses, sand waves, asphalt specks) and paper grain. Painted once per arena size and blitted. The confetti and flowers are gone.
- UI kit has no outlines: `panel`, `button`, `roundButton`, `typeBadge`, menu tiles and the HUD stickers, chips, pips and result banner lost their dark/colour borders. Shape comes from a soft offset shadow, a lighter top lip and a darker bottom band.
- Not changed: arenas that draw their own backgrounds (Grand Prix track, space) and large text outlines on the title wordmark.
