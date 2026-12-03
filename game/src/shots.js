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
  // Mid-race first: lap 2, top 3, on the sunset straight, fast, with a
  // rival in the visible window. That fills LAST/BEST + LAP TIMES and
  // reads as a race in progress, not a start from last place. Fall back
  // to the lap-1 shot if the race ends before the window is hit.
  if (!tryRaceShot(world, true)) {
    world.startRace();
    tryRaceShot(world, false);
  }
}

function tryRaceShot(world, midRace) {
  const track = world.track;
  let guard = 0;
  while (guard++ < 30000) {
    world.step(STEP, null, null);
    if (world.screen === SCREENS.OVER) return false;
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
    const midOk = !midRace || (p.lap >= 2 && p.rank <= 3);
    if (onSunset && fast && rivalAhead && midOk) return true;
  }
  return false;
}

function sceneGo(world) {
  let guard = 0;
  while (world.countdownShown !== 0 && guard++ < 600) world.step(STEP, null, null);
  // 0.25 s into the GO! hold (the hold is 2.4 s+, so the shot is safe).
  for (let i = 0; i < 15; i++) world.step(STEP, null, null);
}

function sceneDuel(world) {
  // Mid-race first: lap 2, a mild bend, and a pack car in the tight
  // window (1400–2000, near the racing line) so no spoiler is cut off
  // at the screen edge. That fills LAST/BEST and reads as a real duel,
  // not a start. Fall back to the lap-1 shot (original looser window)
  // if the race ends before the window is hit.
  // (A "pack" variant — gentle bend, 2+ rivals in the wide window —
  // was tried and dropped: on a bend the road itself carries the
  // nearest rival to the screen edge, so a third car ended up cut off
  // even though the two counted rivals were centred. One clean rival
  // beats a pack with a defect.)
  if (!tryDuelShot(world, true)) {
    world.startRace();
    tryDuelShot(world, false);
  }
}

function tryDuelShot(world, midRace) {
  const track = world.track;
  let guard = 0;
  while (guard++ < 30000) {
    world.step(STEP, null, null);
    if (world.screen === SCREENS.OVER) return false;
    const p = world.player;
    if (world.screen !== SCREENS.RACE) continue;
    // A MILD bend (curve 1.5–2.5): on a sharp bend the road ahead exits
    // the frame and the rival around the bend is off-screen. The climb
    // right (curve +2) early in the lap bends gently and the pack is
    // still tight there.
    const bend = Math.abs(track.curveAhead(p.z, 4));
    const curvy = bend >= 1.5 && bend <= 2.5;
    // Tight window + near the racing line: a rival at 1100 with a wide
    // lateral offset renders huge with its spoiler cut off at the edge
    // (the old duel's ROSE #88). At 1400+ it fits the frame.
    const pack = midRace
      ? world.cars.some((c) => c !== p && c.z - p.z >= 1400 && c.z - p.z <= 2000 && Math.abs(c.x) < 0.6)
      : world.cars.some((c) => c !== p && c.z - p.z >= 1100 && c.z - p.z <= 2000);
    const midOk = !midRace || p.lap >= 2;
    if (curvy && pack && midOk) return true;
  }
  return false;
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
