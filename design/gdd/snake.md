# Snake Snack

| | |
|---|---|
| Id | `snake` |
| Source | `src/games/arcade.ts` |
| Genre tag | ARCADE |
| Players | 2 to 4 on one device; solo run available |
| Round length | 55 s |
| Match | Series: first to 2 round wins, at most 3 rounds (solo is a single run) |
| Control kind | `stick`: MOVE (tap field: touch where you want to go) |

## Overview
Grow a long streak without crashing.

## Rules (as shown on the cover)
1. Tap left or right to steer.
2. Eat fruit to grow and score.
3. Crashing resets your snake.
4. Winner: the longest snake when the clock runs out.

## Win condition
Winner: the longest snake when the clock runs out.

## Feel / juice
- Per-touch ripple in the seat colour, comet trail behind a dragging thumb.
- Score beat: flash, shock ring, burst, screen shake, hit-stop (shared by every game).
- Last five seconds tick and punch.

## Known gaps
- Instruction text says tap left/right, but the shipped scheme is the whole-zone tap field. Reword the rules or give this game a left/right scheme.

## Tuning (to be filled)
Speeds, spawn rates, scoring weights and bot difficulty live in the source file above. Not yet extracted into data.
