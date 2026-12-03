// Shot director for Sunset Ridge GP 3D — stages the four dossier screenshots.
// Contract (same as the top-down game): makeShotDirector(world, name).run()
// resets the world, plays the scene with the autopilot, then settles 3 steps.
// Scenes: start (title), race (cover: sunset straight, high speed, rival
// ahead), go (countdown held on GO!), duel (tight pack on a curve).
//
// R5 (2026-12-03): cover now stages from LAP 3 (POS 1st — the player leads
// the sunset straight on lap 3) instead of lap 2 (POS 3rd); the duel first
// tries a genuine two-rival PACK on a straight, and every race/duel frame
// must be "clean" (no rival straddling the screen edge).
import { SCREENS } from './world.js';
import { CONFIG } from './config.js';

const STEP = 1 / 60;

function sceneStart(world) {
  world.screen = SCREENS.TITLE;
}

function sceneRace(world) {
  // Lap 3 first: the player LEADS the sunset straight on lap 3 (POS 1st).
  // A leader has no rival ahead, so no rival window is required — the
  // big 3D hero car + gantry + sun carry the shot. Fall back to the lap-2
  // chase (POS <= 3 with a rival ahead), then to the lap-1 shot.
  if (!tryRaceShot(world, { minLap: 3, maxRank: 1, needRival: false })) {
    world.startRace();
    if (!tryRaceShot(world, { minLap: 2, maxRank: 3, needRival: true })) {
      world.startRace();
      tryRaceShot(world, { minLap: 1, maxRank: 6, needRival: true });
    }
  }
}

function tryRaceShot(world, opt) {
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
    // near the horizon.
    const rivalAhead = world.cars.some((c) => c !== p && c.z - p.z >= 1200 && c.z - p.z <= 3500);
    const ok = onSunset && fast && p.lap >= opt.minLap && p.rank <= opt.maxRank
      && (!opt.needRival || rivalAhead) && cleanFrame(world);
    if (ok) return true;
  }
  return false;
}

// A frame is "clean" when no rival ruins it:
//  - no rival straddling the screen edge (close enough to render large,
//    900–2600 ahead, yet far off the racing line, |x| > 0.7). The R4
//    duel's yellow SOLAR fragment was exactly such a rival.
//  - no rival TOO CLOSE (300–1300 ahead): at that range it renders huge
//    and overlaps the hero car at the bottom centre. The first R5
//    straight duel had JADE #55 looming over the player that way.
//  - R6: the 3D model is 2000 long, so its REAR (what the camera sees)
//    sits 1000 ahead of its centre. A rival whose centre looks safe can
//    still loom large on the screen edge via its rear bumper — the R5
//    duel's flat green JADE block was exactly that (centre dz ~1500,
//    rear dz ~500, close enough to render huge on the right edge yet
//    passing the centre-based checks). So every window below is tested
//    against BOTH the centre dz and the rear dz (dz - 1000).
function cleanFrame(world) {
  const p = world.player;
  for (const c of world.cars) {
    if (c === p) continue;
    const dz = c.z - p.z;
    const dzRear = dz - 1000;
    if (dz >= 300 && dz <= 1300) return false;
    if (dzRear >= 300 && dzRear <= 1300) return false;
    if ((dz >= 900 && dz <= 2600 || dzRear >= 900 && dzRear <= 2600) && Math.abs(c.x) > 0.7) return false;
    // NOTE (R6): an alongside rule (reject dz near 0) was tried and
    // REVERTED — it rejected every drift frame and the duel fell back
    // to the results screen. World x cannot predict screen-edge cutoff
    // on a bend (the curve shifts rivals sideways on screen), so an
    // alongside rival near the racing line is allowed; it reads as a
    // close battle, which is better than the R5 flat JADE block.
  }
  return true;
}

function sceneGo(world) {
  let guard = 0;
  while (world.countdownShown !== 0 && guard++ < 600) world.step(STEP, null, null);
  // 0.25 s into the GO! hold (the hold is 2.4 s+, so the shot is safe).
  for (let i = 0; i < 15; i++) world.step(STEP, null, null);
}

function sceneDuel(world) {
  // Drift duel: the hero car DRIFTING on a bend (lap 2+), tilted 3D
  // model + speed lines — a dynamic racing shot. A rival is welcome
  // but not required; the frame must be clean (no edge-straddling or
  // too-close rival). Fall back to the lap-1 drift, then to any race
  // moment.
  // (A clean two-rival pack and a clean far single rival were both
  // probed and abandoned: the AI rivals cluster on the racing line —
  // zero side-by-side packs with lateral separation > 0.8, zero
  // depth-separated packs with a gap > 700, and zero moments with no
  // rival within 2400 ahead. The 3D model's 2000-long rear also makes
  // any rival closer than ~2400 loom over the hero car. A drifting
  // hero car is the best achievable duel shot.)
  if (!tryDuelShot(world, true)) {
    world.startRace();
    if (!tryDuelShot(world, false)) {
      world.startRace();
      tryRaceShot(world, { minLap: 1, maxRank: 6, needRival: false });
    }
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
    // A BEND with the hero car DRIFTING: the 3D model rolls + yaws, the
    // speed lines fire, the shot reads as a race. (The autopilot drifts
    // 299 frames in laps 2–3, so a moment is always found.)
    const bend = Math.abs(track.curveAhead(p.z, 4));
    const drifting = p.drifting && bend >= 1.5 && p.speed > CONFIG.MAX_SPEED * 0.6;
    const midOk = !midRace || p.lap >= 2;
    if (drifting && midOk && cleanFrame(world)) return true;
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
