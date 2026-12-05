# NookPlay — Full Game Inventory

Inventory ini dibuat dari source of truth di `src/games/`, bukan dari asumsi katalog.

## Arcade — 10

1. Snake Snack — movement / collect / avoid
2. Hand Grab — tap target / hazard
3. Gravity Dash — gravity flip / reach finish
4. Fly By — flap / gap timing
5. Pigeon Sling — aim / release projectile
6. Ball Shoot — fire / moving targets
7. Frog Jump — timing / meter
8. Zombie Yard — movement / shoot / survival
9. Bee Count — target selection / collect
10. Shuffle Puck — aim / release / scoring zones

## Arena — 11

1. Tank Duel — movement / fire / elimination
2. Tank Deathmatch — movement / fire / respawn
3. Alien Gates — movement / ball gate scoring
4. Paint Pop — tap drifting targets
5. Paint Power — hold paint / territory capture
6. Hamster Ball — tap timing / stack timing
7. Sushi Stack — timing / stack alignment
8. Croc Chomp — pull teeth / risk-reward
9. Spike Floor — movement / survival
10. Dogfight — steer / thrust / fire
11. Asteroid Run — steer / thrust / collect / dodge

## Court — 8

1. Sumo Shove — push / ring-out
2. Ice Bounce — safe-zone survival
3. Air Hockey — paddle / goal
4. Table Football — goal scoring
5. Curling Club — aim / release / scoring zones
6. Pocket Pool — cue aim / physics
7. Pocket Balls — flick / pocket scoring
8. Diamond Pong — defend wall / lives

## Puzzle — 11

1. Match Pairs — memory / turn-taking
2. Stop Clock — timing precision
3. Reflex Lights — reaction timing
4. Shape Match — visual matching
5. Copycat Pads — sequence memory
6. Piano Echo — audio memory / sequence
7. Spark Timing — timing band
8. Knife Throw — target precision
9. Pocket Pinball — flippers / bumpers
10. Mini Golf — aim / release / strokes
11. Orbit Run — orbit swap / collect / dodge

## Racing — 10

1. Grand Prix — steering / laps
2. Drift Lot — drift / combo
3. Speed Skate — tap acceleration / race
4. Slot Circuit — hold acceleration / corners
5. Coast Run — steer / coins / hazards
6. Hurdle Dash — jump timing
7. Lane Runner — lane switching / jump
8. Loop Rush — line switching / gates
9. Coin Rush — collect / bomb penalty
10. Tag Chase — chase / tag scoring

## Shared coverage

- Shared design tokens: `src/core/draw.ts`, `src/core/ui234.ts`, `src/styles.css`
- Shared arena composition: `src/core/arena-surface.ts`
- Shared input and tap zones: `src/core/input.ts`
- Shared gameplay HUD, intro, countdown, pause, results: `src/core/match.ts`
- Shared feedback and particles: `src/core/fx.ts`, `src/core/juice.ts`
- Shared procedural audio profiles: `src/core/audio.ts`
- Menu and catalog: `src/ui/menu.ts`
- Tournament/cup progression: `src/ui/cup.ts`, `src/core/tournament.ts`

## Current refinement status

The global art direction, palette, shared HUD, tap affordance, audio profiles, frame safety, and input cardinal snap are implemented across the collection. Individual mechanics and collision systems remain preserved. The two legacy paint tests still expect the former Kenney turf draw calls and are documented separately in the QA report.
