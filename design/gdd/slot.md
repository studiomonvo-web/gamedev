# Slot Circuit

| | |
|---|---|
| Id | `slot` |
| Source | `src/games/racing.ts` |
| Genre tag | RACE |
| Players | 2 to 4 on one device; solo run available |
| Round length | 50 s |
| Match | Series: first to 2 round wins, at most 3 rounds (solo is a single run) |
| Control kind | `hold`: HOLD (press and hold) |

## Overview
Pin the throttle without spinning out.

## Rules (as shown on the cover)
1. Hold to accelerate around the oval.
2. Ease off before the two corners.
3. Too fast in a corner causes a spin.
4. Winner: the fastest clean lap count at time-up.

## Win condition
Winner: the fastest clean lap count at time-up.

## Feel / juice
- Per-touch ripple in the seat colour, comet trail behind a dragging thumb.
- Score beat: flash, shock ring, burst, screen shake, hit-stop (shared by every game).
- Last five seconds tick and punch.

## Known gaps
- None recorded.

## Tuning (to be filled)
Speeds, spawn rates, scoring weights and bot difficulty live in the source file above. Not yet extracted into data.
