# Paint Pop

| | |
|---|---|
| Id | `paint` |
| Source | `src/games/arena.ts` |
| Genre tag | PRECISION |
| Players | 2 to 4 on one device |
| Round length | 40 s |
| Match | Series: first to 2 round wins, at most 3 rounds (solo is a single run) |
| Control kind | `tap`: TAP (one button) |

## Overview
Tag the drifting paint blobs.

## Rules (as shown on the cover)
1. Targets drift inside your zone.
2. Tap a blob to score a hit.
3. Every hit relocates the target.
4. Winner: the most blobs tagged before the clock dies.

## Win condition
Winner: the most blobs tagged before the clock dies.

## Feel / juice
- Per-touch ripple in the seat colour, comet trail behind a dragging thumb.
- Score beat: flash, shock ring, burst, screen shake, hit-stop (shared by every game).
- Last five seconds tick and punch.

## Known gaps
- Board/target game: touches pick a spot, so the seat shows no action button.

## Tuning (to be filled)
Speeds, spawn rates, scoring weights and bot difficulty live in the source file above. Not yet extracted into data.
