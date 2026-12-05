# Tank Duel

| | |
|---|---|
| Id | `tank` |
| Source | `src/games/arena.ts` |
| Genre tag | ARENA |
| Players | 2 to 4 on one device |
| Round length | 50 s |
| Match | Series: first to 2 round wins, at most 3 rounds (solo is a single run) |
| Control kind | `stick`: MOVE (tap field: touch where you want to go) |

## Overview
One shell, one life, last tank wins.

## Rules (as shown on the cover)
1. Tap a side to drive; tap to fire.
2. One hit destroys a tank.
3. Be the last tank running.
4. Winner: the last tank still rolling.

## Win condition
Winner: the last tank still rolling.

## Feel / juice
- Per-touch ripple in the seat colour, comet trail behind a dragging thumb.
- Score beat: flash, shock ring, burst, screen shake, hit-stop (shared by every game).
- Last five seconds tick and punch.

## Known gaps
- None recorded.

## Tuning (to be filled)
Speeds, spawn rates, scoring weights and bot difficulty live in the source file above. Not yet extracted into data.
