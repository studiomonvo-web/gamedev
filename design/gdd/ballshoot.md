# Ball Shoot

| | |
|---|---|
| Id | `ballshoot` |
| Source | `src/games/arcade.ts` |
| Genre tag | ARCADE |
| Players | 2 to 4 on one device |
| Round length | 40 s |
| Match | Series: first to 2 round wins, at most 3 rounds (solo is a single run) |
| Control kind | `tap`: TAP (one button) |

## Overview
Sweep a turret and pop targets.

## Rules (as shown on the cover)
1. Turrets sweep automatically.
2. Tap a side to steer.
3. Tap to fire at the rings.
4. Winner: the most ring hits at time-up.

## Win condition
Winner: the most ring hits at time-up.

## Feel / juice
- Per-touch ripple in the seat colour, comet trail behind a dragging thumb.
- Score beat: flash, shock ring, burst, screen shake, hit-stop (shared by every game).
- Last five seconds tick and punch.

## Known gaps
- None recorded.

## Tuning (to be filled)
Speeds, spawn rates, scoring weights and bot difficulty live in the source file above. Not yet extracted into data.
