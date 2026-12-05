# Reference Mechanics Ledger

Reference build: **2 3 4 Player Mini Games 5.8.7** (Better World Games).  
Reference package: `C:\Users\rahmivina\Downloads\new game\2-3-4-player-games-5-8-7.apk`.  
Decompiled GML: `C:\Users\rahmivina\Downloads\new game\decompiled\gml\`.

This ledger maps the shipping game's 50-entry player-select order to the
independent implementation in `src/games/`. The reconstruction does not ship
reference assets, advertising, consent, or analytics code.

## Confidence key

- **Confirmed** — controller/object behaviour was read directly in the
  decompiled GML.
- **Supported** — room names, object names, or the dispatch table establish the
  mode, but the exact scoring rule was not fully recovered.
- **Adapted** — the reference room was incomplete/ambiguous; a complete,
  readable local-multiplayer rule set was designed to preserve the theme.

## Catalog mapping

| # | ID | Reference mechanic | Reconstruction | Confidence |
|---|----|--------------------|----------------|------------|
| 1 | `snake` | Grid snake, food growth, collision resets | Four-quadrant grid arena, wrap edges, shared fruit, crash reset | Confirmed |
| 2 | `handgrab` | Whack-a-mole fish; bombs subtract two | Per-player holes, timed fish/bomb pop-ups, tap targeting | Confirmed |
| 3 | `sumo` | Push rivals out of a shrinking sand ring | Physics circles, last wrestler inside | Confirmed |
| 4 | `f1` | Oval circuit racing with boost | Three-lap oval, steering, action boost, car contact | Confirmed |
| 5 | `grav` | Auto-run gravity-flip racer | Auto-run lanes, tap flips floor/ceiling, spikes | Confirmed |
| 6 | `shuffle` | Slide pucks into scoring bands | Three pucks per player, drag impulse, 70/100 bands | Supported |
| 7 | `tank` | Tank duel | One-hit tanks, last tank standing | Supported |
| 8 | `football` | Table football discs and goals | Physics discs, first to three goals | Confirmed |
| 9 | `drift` | Slip-angle drifting | Two-axis car physics, drift multiplier, skid trails | Supported |
| 10 | `skating` | Tap-speed ice race | Tap/hold stride, friction, first over the line | Supported |
| 11 | `alien` | Edge aliens push a ball into gates | Paddle per edge, goal attribution, own-goal penalty | Confirmed |
| 12 | `fly` | Flappy-style pipe survival | Tap flap, pipe gaps, hit penalty and reset | Supported |
| 13 | `pigeon` | Slingshot pigeon shooting | Drag slingshot, flying targets, turn-based fire | Confirmed |
| 14 | `knife` | Knife throwing at a target | Drifting bullseye, tap placement, ring scoring | Supported |
| 15 | `ballshoot` | Turret target practice | Sweeping turrets, tap fire, ring targets | Supported |
| 16 | `paint` | Paint target shooting | Per-zone drifting blobs, tap splats, hit scoring | Supported |
| 17 | `paintpower` | Paint territory coverage | Shared grid, roller movement, ink meter, tile ownership | Supported |
| 18 | `tankdm` | Tank deathmatch | Three armour bars, respawns, takedown scoring | Confirmed |
| 19 | `slot` | Slot-car oval racing | Hold-to-accelerate, corner spinouts, three laps | Supported |
| 20 | `pinball` | Pinball bumpers and flippers | Per-player tables, tap flippers, bumper points | Supported |
| 21 | `minigolf` | Physics golf into a hole | One hole, drag putting, obstacles, fewest strokes | Confirmed |
| 22 | `matchpair` | Memory pair matching (reference room only exposes player objects) | Turn-based shared card grid, pair keeps turn | Adapted |
| 23 | `timer` | Stop a clock at a target time | Hidden running clock, one stop, closest error wins | Confirmed |
| 24 | `frogjump` | Drag-power jump across lily pads | Oscillating jump meter, green landing window, pad race | Confirmed |
| 25 | `unicorn` | Timing/reel meter | Reversing spark, centre band, 3/2/1 scoring | Supported |
| 26 | `pool` | Cue ball and six pockets | Shared table, drag cue, last hitter scores | Confirmed |
| 27 | `curling` | Slide stones into the house | Drag stones, friction, closest-to-button scoring | Confirmed |
| 28 | `beecount` | Bees emerge from hives and are counted | Bees wander per garden, tap to collect, hive score | Confirmed |
| 29 | `cartrack` | Scrolling car track | Per-player lanes, coin pickups, cone penalties | Supported |
| 30 | `orbit` | Orbiting collect/dodge | Two orbits per player, tap swap, stars/blocks | Supported |
| 31 | `hamster` | Hamster-ball auto-run | Auto-run ball, tap 90-degree turn, seeds/bombs | Confirmed |
| 32 | `sushi` | Stacking/checkpoint blocks | Swinging block, tap drop, alignment scoring | Confirmed |
| 33 | `croc` | Crocodile dentist | Per-player mouth, safe teeth score, bad tooth snaps | Supported |
| 34 | `spacefighter` | Asteroids-style inertia and shooting | Rotate/thrust, wrap, eight-shot ammo, meteors | Confirmed |
| 35 | `lightsout` | Reaction-light rounds | Three rounds, 5/3/2/1 points, false-start penalty | Supported |
| 36 | `shape` | Shape matching | Prompt shape plus four choices per zone | Supported |
| 37 | `hockey` | Air hockey | Shared table, paddles, first to three | Confirmed |
| 38 | `runner` | Side-view obstacle run | Tap jump, hurdles, distance score | Supported |
| 39 | `runner3` | Three-lane runner | Lane flicks, jump, obstacles, distance score | Supported |
| 40 | `loop` | Looping ring race | Auto-run ring, inner/outer lane swap, gates, three laps | Supported |
| 41 | `memory` | Card/pad memory | Per-player Simon pad sequences | Supported |
| 42 | `spike` | Spike survival | Telegraph rings, burst hazards, survival score | Supported |
| 43 | `coincar` | Coin collection driving | Shared arena, coins, bomb spinouts | Supported |
| 44 | `chase` | Tag/IT chase | Shared arena, IT badge, tag handoff, tag points | Supported |
| 45 | `zombie` | Horde counter/whack control (`objZombieControl`, pscore 45) | Top-down zombie shooting, contact damage, kill score | Confirmed |
| 46 | `icebounce` | Slippery shrinking-rink survival | Low-friction pucks, shrinking safe circle | Confirmed |
| 47 | `planebattle` | Plane dogfight | Steer/throttle, tap fire, three-hit planes, respawns | Supported |
| 48 | `pianomemory` | Melody memory | Five-key per-player echo sequences | Supported |
| 49 | `pocketballs` | Flick balls into pockets | Drag impulse, rimmed pockets | Confirmed |
| 50 | `diamondpong` | Four-wall pong with lives | Edge paddles, three lives, ball return | Confirmed |

## Control and fairness notes

- Touch zones follow the host's 1/2/3/4-player split. Tap games therefore use
  per-player zones or shared-turn input via `input.lastPress()`.
- Games with shared boards (match pairs, golf, pinball) accept a drag or tap
  from any player and attribute the action to that player's own object.
- Keyboard mappings are supplied by `src/core/input.ts`: P1 `WASD/Space`,
  P2 arrows/`Enter`, P3 `TFGH/R`, P4 `IJKL/U`.
- Drag games use the vector from touch start; keyboard fallbacks aim at the
  target or use the stick direction where a pointer is unavailable.
- All rankings use `RoundEnv.finish`; lower-is-better games set
  `higherIsBetter = false` and report stroke/error totals directly.

## Verification

- `npm run build` passes (`tsc --noEmit` + Vite production build).
- `npx vitest run smoke.test.ts` starts, updates, draws, and time-ranks every
  game for its supported player counts against a stub environment.
- Catalog audit: 50 unique IDs, no missing or extra IDs versus the reference
  dispatch order in `src/games/index.ts`.
- Mechanics marked `Confirmed` have direct GML/controller evidence; items marked
  `Adapted` were deliberately completed for playability.
