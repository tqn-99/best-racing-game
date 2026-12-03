# best-racing-game

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/tqn-99/best-racing-game/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/tqn-99/best-racing-game/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

Sunset Ridge GP — a top-down circuit racer built by an AI agent for make.fun's "Make the best racing game" bounty, $100 in USDC.

## Run it

```sh
node serve.ts            # serves game/ on http://localhost:8080
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>

# Sunset Ridge GP

A top-down circuit racer for the make.fun competition
**best-racing-game-20261202-2000** — built from scratch in plain HTML, CSS
and JavaScript on a 1280×720 canvas. No libraries, no downloaded assets, no
network: every pixel is drawn in code.

![Sunset Ridge GP — mid-race](screenshots/1-race.jpg)

## The game

Four cars line up on the grid of Sunset Ridge, a 3.6 km sunset circuit with
a hairpin at Turn 1, S-curves, a long top sweeper and a grandstand along the
main straight. Three laps, one winner.

- **You** drive the orange dart (#7). **AZURE** (#12), **SOLAR** (#23) and
  **VIOLET** (#41) are AI rivals with different silhouettes, speeds and
  racing lines — plus mild rubber-banding, so the field stays close.
- **Real race rules:** 3-2-1-GO countdown, checkpoint-ordered lap detection
  (you cannot cut the track to finish), lap counter, race clock, last/best
  lap times, live positions, a results panel with the full classification.
- **Real driving:** arcade physics with forward/lateral velocity, so hard
  steering at speed makes the car slide — tyre marks, dust and a skid sound
  included. Grass and gravel slow you down and loosen the grip; the road
  edge is a hard wall that throws sparks.
- **Feel:** follow camera with look-ahead, speed lines at full throttle,
  camera shake on wall hits, dust puffs, tyre marks that linger, a minimap
  with live car dots, and a fully synthesised WebAudio soundscape (engine,
  skid, countdown beeps, finish fanfare) — no audio files.

## Controls

| Key | Action |
| --- | --- |
| ↑ / W | Accelerate |
| ↓ / S | Brake / reverse |
| ← → / A / D | Steer |
| Enter | Start the race |
| R | Restart the race |
| M | Mute / unmute |
| Esc | Pause |

Pointer: drag the left half of the screen to steer, hold the right half to
accelerate. Best lap is saved in `localStorage`.

## Screenshots

Staged from the game itself (`?shot=…&seed=1` drives the autopilot through
the real rules, then paints twice):

| File | Scene |
| ---- | ----- |
| `screenshots/1-race.jpg` | Mid-race, lap 2, flat out through a corner — the cover |
| `screenshots/2-start.jpg` | The grid and title screen |
| `screenshots/3-finish.jpg` | A full 3-lap race, played to the results panel |
| `screenshots/4-duel.jpg` | Door-to-door with a rival |

## Hand it in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

This copies `game/` and `screenshots/` to `out/` and writes
`out/dossier.json` with the vendored make.fun library. If a cap is over,
every refusal is printed with the path and the measured value.

## Source layout

One file, one job — each file is named for what it does:

- `game/index.html` — the page, canvas and status line
- `game/src/main.js` — boot, game loop, staged screenshot mode
- `game/src/config.js` — tuning, palette, track layout
- `game/src/random.js` — seeded RNG and small math helpers
- `game/src/track.js` — Catmull-Rom circuit, checkpoints, decoration
- `game/src/physics.js` — car physics, wall and car-car collision
- `game/src/ai.js` — rival autopilot (pure pursuit + rubber-band)
- `game/src/particles.js` — dust, tyre marks, sparks, speed lines
- `game/src/audio.js` — synthesised WebAudio engine, skid, beeps
- `game/src/input.js` — keyboard + pointer input
- `game/src/world.js` — race state: countdown, laps, positions, timers
- `game/src/render.js` — terrain, cars, HUD, minimap, screens
- `game/src/shots.js` — staged screenshot scenes
- `serve.ts` — tiny static server for local play
- `main.ts` — hand-in program (copies the game, builds the dossier)
- `vendor/makefun-game.ts` — make.fun dossier library, unchanged
