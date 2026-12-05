# Treehouse Quest — Cambridge Primary English

Web-based 3D learning game. **Every 3D object is a Polyfork model** from
[github.com/lucas-martinic/polyfork-catalog](https://github.com/lucas-martinic/polyfork-catalog)
(32 GLB files in `models/`, credits in `CREDITS.md`). The player character is
`public/Character_Rigged_PBR.glb` (textured) with real Idle/Walk/Run/Jump animations.

The learning content follows the **Cambridge Primary English** curriculum
(stage 3 strands: Reading, Writing, Grammar, Vocabulary, Spelling,
Speaking & Listening). Questions are served locally from `/api/curriculum`
(`curriculum.json`) — original practice questions, not official Cambridge papers.

## Run

```bash
cd hunyuan-treehouse-game
npm start
```

Open **http://localhost:3000** (server is already running).

## Controls

- `WASD` / arrows — move (with Idle/Walk/Run/Jump animations)
- `SPACE` — jump
- `SHIFT` — run
- Drag — orbit camera
- Scroll — zoom
- Click / tap a deck — optional auto-move

Move through the treehouse to collect the glowing book stacks and answer the
curriculum question in the pop-up. Correct answers earn +15 stars. No characters
are rendered; movement uses an invisible anchor.

## Level environments

Each lesson selects a hand-authored world layout within its grade band. A
subject-specific station name and a curated color palette change with the
lesson. Decorative layouts are deterministic and staged around clear
landmarks, rather than randomly scattered.

## Files

- `index.html`, `style.css` — UI/HUD
- `game.js` — Three.js scene assembly, movement, collection, quiz UI
- `environments.js` — deterministic grade-band layouts, subject stations, and palettes
- `server.js` — zero-dependency static server + `/api/curriculum`
- `curriculum.json` — question bank by strand
- `models/` — Polyfork GLB assets (CC BY 4.0)
- `vendor/` — local Three.js + GLTFLoader (works offline)
