# Using Claude Code Game Studios with NookPlay

[Donchitos/Claude-Code-Game-Studios](https://github.com/Donchitos/Claude-Code-Game-Studios) is a drop-in
`.claude/` configuration for Claude Code: specialist agents, slash-command skills, hooks, path-scoped rules
and document templates. It does not add runtime code to the game; it changes how a Claude Code session
works on it. Its README describes a project layout of `design/`, `docs/`, `src/`, `assets/`, `tests/`,
`tools/` and `prototypes/`. NookPlay already follows that layout.

## What is in this repo for it
- `CLAUDE.md` at the root (project guide, rules for changes).
- `design/systems-index.md` and `design/gdd/` (one GDD per game, 50 files).
- `docs/` change log and this note.

## What is not
The framework's own files (`.claude/agents`, `skills`, `hooks`, `rules`, templates) are not copied here;
they were not available offline when this was prepared. To add them, from the project root:

```bash
git clone --depth=1 https://github.com/Donchitos/Claude-Code-Game-Studios.git _studio_tmp
cp -r _studio_tmp/.claude .
rm -rf _studio_tmp
claude          # start Claude Code at the project root
```

Then use the framework's `/adopt` (existing project) or `/start` flow. Its README says Claude Code only
loads `.claude/settings.json` from the folder it starts in, so start it at the repo root. Keep this
`CLAUDE.md` or merge it with the one the framework ships.
