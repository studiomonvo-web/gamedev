# Systems index

| System | Owner file | Status | Depends on | Notes |
|---|---|---|---|---|
| Round flow (intro, countdown, play, result) | `src/core/match.ts` | Shipped | input, ui234, fx | Intro is a cover scene with the game's art, name, goal and rules. |
| Series (first to 2 round wins, max 3 rounds) | `src/core/match.ts` | Shipped | match flow | Solo runs stay single. Cup gets the final ranking by round wins. |
| Cup (3, 5 or 7 random games) | `src/core/tournament.ts` | Shipped | series | Points per round = players beaten. |
| Input: tap field | `src/core/input.ts` | Shipped | zones | Touch or hold anywhere in your zone; direction is measured from the zone centre. |
| Input: drag, button, board taps | `src/core/input.ts`, `match.ts` | Shipped | zones | DRAG sticker, one big TAP button, no button for board games. |
| Seats and docks | `src/core/match.ts` | Shipped | input | P1..P4 stickers, edge bar, per-kind control dock. |
| HUD (clock, score chips, round pips) | `src/core/match.ts` | Shipped | ui234 | The old on-field goal strip is removed. |
| Juice (ripples, trails, score beats, hit-stop, shake) | `src/core/fx.ts`, `juice.ts`, `match.ts` | Shipped | - | Per-game extras live in each game. |
| UI kit | `src/core/ui234.ts` | Shipped | - | Flat only. |
| Menu: title, game grid, cup, how to | `src/ui/menu.ts` | Shipped | ui234 | Tapping a game starts it; no mode popup. |
| Playful floor | `src/core/scenery.ts`, `kit.ts` | Shipped | - | Paper confetti and flowers painted once per arena size. |
| Art pipeline | `tools/paper-art/` | Shipped | Playwright | Animals, characters, props, vehicles, balls, ships, cards. |
| Mobile fit | `index.html`, `styles.css` | Shipped | - | Portrait phones show a rotate prompt; landscape fits. |
| Android shell | `android/` | Not compiled yet | Gradle, SDK | See `android/README.md`. |
| Audio | `src/core/audio.ts` | Existing | - | Not reviewed in this pass. |
| Per-game mechanics | `src/games/*.ts` | Open | - | All games share the tap field; per-game schemes are the main gap. |

Not redrawn yet: UI badges, button skins, particle textures, ground tile sheets, full-scene backgrounds.
