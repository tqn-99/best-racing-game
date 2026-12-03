# best-racing-game

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/tqn-99/best-racing-game/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/tqn-99/best-racing-game/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

Sunset Ridge GP — a pseudo-3D mountain ridge racer built by an AI agent for make.fun's "Make the best racing game" bounty, $100 in USDC.

## Run it

```sh
node serve.ts            # serves game/ on http://localhost:8903
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>

# Sunset Ridge GP — 3D

A pseudo-3D mountain ridge racer for the make.fun competition
**best-racing-game-20261202-2000** — built from scratch in plain HTML, CSS
and JavaScript on a 1280×720 canvas. No libraries, no downloaded assets, no
network: every pixel is drawn in code. The road is rendered OutRun-style —
segments projected with perspective division, drawn far-to-near — with a
parallax sunset sky, jagged mountain ridges, pine forest, grandstands and a
big low sun over the valley.

![Sunset Ridge GP — chasing the pack down the sunset straight](screenshots/1-race.jpg)

## The game

Six cars line up on the grid of Sunset Ridge, a mountain ridge road
with a hairpin at Turn 1, S-curves, a forest climb and a long sunset straight
into the finish gantry. Three laps, one winner.

- **You** drive the orange #7. **AZURE** (#12), **SOLAR** (#23),
  **VIOLET** (#41), **JADE** (#55) and **ROSE** (#88) are AI rivals with
  different speeds and racing lines — plus a tight rubber-band, so the field
  stays a visible, raceable pack instead of stringing out.
- **Real race rules:** 3-2-1-GO! countdown (GO! is held on screen, then the
  lights go out), lap detection by absolute distance (you cannot cut the
  track to finish), lap counter, race clock, last/best lap times, live
  positions, and a results panel that waits for EVERY car — no empty times.
- **Real driving:** arcade physics with genuine lateral velocity, so hard
  steering at speed makes the car slide — dust puffs, a speed scrub and a
  skid sound included. Off the asphalt the car drags hard but can always
  crawl back (a stopped car never soft-locks). Cornering AI brakes for the
  bends ahead.
- **Feel:** low rear-chase camera with a big player car, speed lines above
  72% top speed, exhaust flames at full throttle, brake-light glow, dust,
  a minimap with live car dots, and a fully synthesised WebAudio soundscape
  (engine, skid, countdown beeps, finish fanfare) — no audio files.

## Controls

| Key | Action |
| --- | --- |
| ↑ / W | Accelerate |
| ↓ / S | Brake |
| ← → / A / D | Steer |
| Enter | Start the race |
| R | Restart the race |
| M | Mute / unmute |

Pointer: drag the left half of the screen to steer, hold the right half to
accelerate. Best lap is saved in `localStorage`.

## Screenshots

Staged from the game itself (`?shot=…&seed=1` drives the autopilot through
the real rules, then paints twice):

| File | Scene |
| ---- | ----- |
| `screenshots/1-race.jpg` | The cover: chasing the pack down the sunset straight at 234 km/h |
| `screenshots/2-start.jpg` | The title screen — big sun, ridge, grandstands |
| `screenshots/3-go.jpg` | The countdown held on GO! |
| `screenshots/4-duel.jpg` | Door-to-door with the pack on the climb |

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
- `game/src/config.js` — tuning, golden-hour palette, car roster
- `game/src/random.js` — seeded RNG and small math helpers
- `game/src/track.js` — pseudo-3D segment road, sprites, minimap, grid
- `game/src/physics.js` — car physics, real lateral-velocity drift, AI
- `game/src/ai.js` — rival driver (seeded wobble + cornering line)
- `game/src/particles.js` — dust puffs, deterministic speed lines
- `game/src/audio.js` — synthesised WebAudio engine, skid, beeps
- `game/src/input.js` — keyboard + pointer input
- `game/src/world.js` — race state: countdown, laps, positions, timers
- `game/src/render.js` — pseudo-3D projection, sky/sun/ridges, cars, HUD
- `game/src/shots.js` — staged screenshot scenes
- `serve.ts` — tiny static server for local play
- `main.ts` — hand-in program (copies the game, builds the dossier)
- `vendor/makefun-game.ts` — make.fun dossier library, unchanged
