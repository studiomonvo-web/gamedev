# AGENTS.md — NookPlay

## Rule #0: search the logic, then patch the smallest thing

- The user wants a **fix**, not a redesign. Never rewrite whole files, never re-architect the game, and never answer that a full redesign is required. If a request is big, propose the smallest viable patch and name the exact files.
- **Search first.** Before editing, use `grep`, `glob`, and `read` to find the exact file, function, and test that own the behavior. Do not read all 50 minigames or scan `node_modules`, `dist`, or `android`.
- **Never read a whole game file top-to-bottom.** Files in `src/games/` and `src/core/` are 20–70 KB. `grep` for the symbol/string first, then `read` only a small range around the match (`offset`/`limit`).
- **Do not repeat setup.** Dependencies are already installed. Do not run `npm install` again unless `package.json` changed. The dev server is usually already on `127.0.0.1:5199`; check it before starting another one. Never run the same `read` twice in a row.
- For a minigame bug, start at `src/games/<game>.ts`. For engine/input/match-flow behavior, look in `src/core/`. For menus/HUD, look in `src/ui/` and `src/core/ui234.ts`. Check the matching `*.test.ts` in the repo root.
- State the file + function you found in one short line, then make the minimal diff that changes that behavior.
- Touch only files required by the bug. No drive-by reformatting, no deleting unrelated code, no new abstraction for a one-file fix.
- Reuse existing helpers and patterns already in the repo. Indonesian search terms are fine (e.g. `skor`, `nyawa`, `menang`, `kalah`, `tombol`, `giliran`).
- **Do not spawn subagents or parallel explorers for a single-file fix.** One targeted search + one small edit is faster on free models.
- Do not re-read a file whose content is already in this thread. Skip image/asset files; they are excluded by `.codebuffignore`/`.kilocodeignore`.
- **If the user says "langsung edit", "cepet", "jangan riset", "malas", "lama", or similar: stop all research immediately.** Do not web-search, do not download assets, do not spawn subagents. Make the edit with files already in the repo.
- **Never download external asset packs or files over 5 MB.** Use the existing `public/assets/` files or ask the user.
- On a quick-fix request, allow at most 2 exploratory tool calls before the first edit. Then edit and verify.
- Do not create temporary probe tests/screenshots unless the bug cannot be reproduced; max one temp file, and delete it before finishing.
- Reply in the user's language (Indonesian is fine). Keep explanations short.
- After patching, run `npm run typecheck` and the relevant test (`npx vitest run <name>.test.ts` or `npm test`). Report files changed and the exact test result.
- If a detail is missing, ask **one** precise question instead of guessing or rewriting.

## Project map

| Path | Contents |
| --- | --- |
| `src/core/` | engine: loop, input, match flow, FX, audio, assets, viewport |
| `src/core/ui234.ts` | shared chunky UI kit |
| `src/ui/` | home, library, player select, cup, settings, HUD |
| `src/games/` | 50 minigames, grouped by theme |
| `public/assets/` | art, font, fields, icons |
| `docs/reference-mechanics.md` | catalog mapping and design notes |
| `*.test.ts` (repo root) | vitest suites: logic, modes, paint, sprites, smoke |

## Commands

```bash
npm run local        # vite on 127.0.0.1:5199
npm run typecheck
npm test             # vitest run
npm run build        # tsc --noEmit + vite build
```
