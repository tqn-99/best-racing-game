// Shot director for Sunset Ridge GP 3D — stages the four dossier screenshots.
// Contract (same as the top-down game): makeShotDirector(world, name).run()
// resets the world, plays the scene with the autopilot, then settles 3 steps.
// Scenes: start (title), race (cover: sunset straight, high speed, rival
// ahead), go (countdown held on GO!), duel (tight pack on a curve).
import { SCREENS } from './world.js';
import { CONFIG } from './config.js';

const STEP = 1 / 60;

function sceneStart(world) {
  world.screen = SCREENS.TITLE;
}

function sceneRace(world) {
  const track = world.track;
  let guard = 0;
  while (guard++ < 30000) {
    world.step(STEP, null, null);
    const p = world.player;
    if (world.screen !== SCREENS.RACE) continue;
    const z = ((p.z % track.length) + track.length) % track.length;
    const onSunset = z >= track.sunsetStart && z <= track.sunsetEnd;
    const fast = p.speed > CONFIG.MAX_SPEED * 0.72;
    // A rival only reads on camera 1200–3500 units ahead: closer than that
    // it projects below the screen bottom, further than that it is a speck
    // near the horizon. (The old <4200 check fired on a rival 860 ahead —
    // invisible — and the cover came out with no rival in it.)
    const rivalAhead = world.cars.some((c) => c !== p && c.z - p.z >= 1200 && c.z - p.z <= 3500);
    if (onSunset && fast && rivalAhead) break;
  }
}

function sceneGo(world) {
  let guard = 0;
  while (world.countdownShown !== 0 && guard++ < 600) world.step(STEP, null, null);
  // 0.25 s into the GO! hold (the hold is 2.4 s+, so the shot is safe).
  for (let i = 0; i < 15; i++) world.step(STEP, null, null);
}

function sceneDuel(world) {
  const track = world.track;
  let guard = 0;
  while (guard++ < 30000) {
    world.step(STEP, null, null);
    const p = world.player;
    if (world.screen !== SCREENS.RACE) continue;
    // A MILD bend (curve 1.5–2.5): on a sharp bend the road ahead exits
    // the frame and the rival around the bend is off-screen. The climb
    // right (curve +2) early in the lap bends gently and the pack is
    // still tight there.
    const bend = Math.abs(track.curveAhead(p.z, 4));
    const curvy = bend >= 1.5 && bend <= 2.5;
    const pack = world.cars.some((c) => c !== p && c.z - p.z >= 1100 && c.z - p.z <= 2000);
    if (curvy && pack) break;
  }
}

const SCENES = { start: sceneStart, race: sceneRace, go: sceneGo, duel: sceneDuel };

export function makeShotDirector(world, name) {
  return {
    run() {
      world.autopilot = true;
      const scene = SCENES[name];
      if (!scene) throw new Error(`unknown shot: ${name}`);
      // reset() alone leaves the screen on TITLE (step() then does nothing),
      // so staged race scenes must go through startRace() → COUNTDOWN.
      if (name === 'start') {
        world.reset();
        world.screen = SCREENS.TITLE;
      } else {
        world.startRace();
      }
      scene(world);
      for (let i = 0; i < 3; i++) world.step(STEP, null, null);
    },
  };
}
