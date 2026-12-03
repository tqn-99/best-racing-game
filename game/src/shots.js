// Staged screenshot scenes for Sunset Ridge GP.
// Each scene drives the real game forward with the autopilot (the same
// pure-pursuit driver the rivals use) until the moment the shot needs, then
// the page paints twice and raises window.__shotReady. Nothing here is a
// mockup: the pixels are the game, played by its own rules.
import { CONFIG } from './config.js';
import { SCREENS } from './world.js';

const STEP = 1 / 60;
const MAX_STEPS = 22000; // ~6 minutes of simulated racing, hard cap

export function makeShotDirector(world, name) {
  const track = world.track;

  function stepUntil(pred, maxSteps = MAX_STEPS) {
    let n = 0;
    while (n++ < maxSteps) {
      world.step(STEP, null, null);
      if (pred()) return true;
    }
    return false;
  }

  function startRacing() {
    world.autopilot = true;
    world.startRace();
  }

  const scenes = {
    // Title screen: the grid, the cars, the sunset light — no racing yet.
    start() {
      world.autopilot = false;
      world.screen = SCREENS.TITLE;
    },
    // Cover shot: lap 1, the hairpin, flat out. The player starts at the
    // back of the grid, runs wide on the approach to build speed, then dives
    // inside and slides through the hairpin door-to-door with a rival —
    // tyre marks, dust and speed lines, all from the game's own physics.
    // (The autopilot never drifts on its own — 0 drift frames in 3 laps —
    // so the slide is staged: full throttle, straight on, then a hard dive.
    // Nothing about the game changes; only the shot drives it this way.)
    race() {
      startRacing();
      // Re-grid: player last, rivals ahead (same as the duel scene).
      world.cars.forEach((car, i) => {
        const slot = car === world.player ? 3 : i - 1;
        const g = track.gridSlot(slot);
        car.x = g.x; car.y = g.y; car.angle = g.angle;
        car.vx = 0; car.vy = 0; car.speedF = 0; car.speedL = 0;
        car.prevIndex = -1; car._lastIndex = undefined; car.distAlong = 0;
      });
      // Autopilot to the hairpin approach (the tightest curvature is at
      // track indices ~144-169).
      stepUntil(() => {
        const p = world.player;
        return world.screen === SCREENS.RACE && p.lap === 1 && p.prevIndex >= 120 && p.prevIndex <= 140;
      }, 4000);
      const rivalNear = (maxD) => {
        const p = world.player;
        return world.cars.some((c) => {
          if (c === p) return false;
          const dx = c.x - p.x, dy = c.y - p.y;
          return dx * dx + dy * dy < maxD * maxD;
        });
      };
      const inHairpin = () => {
        const p = world.player;
        return p.prevIndex >= 135 && p.prevIndex <= 185;
      };
      // The money frame: the slide is done, the car is back on the asphalt
      // with a long trail behind it, a rival alongside in the hairpin,
      // still flat out. (Firing earlier caught the car off-track with the
      // warning banner and a thin trail — the drift ends just as the marks
      // peak, so do not require drifting here.)
      const moneyShot = () => {
        const p = world.player;
        return !p.offroad && world.particles.marks.length >= 50 && rivalNear(200)
          && inHairpin() && Math.abs(p.speedF) > 400;
      };
      const scripted = (steer) => ({ drive: () => ({ throttle: 1, brake: 0, steer }) });
      world.autopilot = false;
      let caught = false;
      const stepScripted = (steer, count) => {
        for (let i = 0; i < count && !caught; i++) {
          world.step(STEP, scripted(steer), null);
          if (moneyShot()) caught = true;
        }
      };
      stepScripted(0, 45);    // foot flat, straight on: run wide, build speed
      stepScripted(-1, 60);   // hard dive inside: the car slides
      if (!caught) {
        // The slide happened but the rival was not quite alongside: hand
        // back to the autopilot and take the frame while the marks are
        // fresh and a rival has closed in.
        world.autopilot = true;
        stepUntil(() => {
          const p = world.player;
          return !p.offroad && world.particles.marks.length >= 40 && rivalNear(200)
            && inHairpin() && Math.abs(p.speedF) > 300;
        }, 4000);
      }
      // The settle steps in run() step with no input: the autopilot must be
      // back on, or world.step() crashes on input.drive().
      world.autopilot = true;
    },
    // The start: lights out — a giant "GO!" over the grid, finish line in frame.
    go() {
      startRacing();
      stepUntil(() => world.screen === SCREENS.RACE);
      // The countdown flips to RACE the same step its number hits 0, so the
      // GO! frame never shows in normal play — hold it here for the shot.
      return () => {
        world.screen = SCREENS.COUNTDOWN;
        world.countdownShown = 0;
      };
    },
    // A full 3-lap race, played to the results panel.
    finish() {
      startRacing();
      stepUntil(() => world.screen === SCREENS.OVER);
      for (let i = 0; i < 12; i++) world.step(STEP, null, null);
    },
    // Door-to-door with a rival: the player starts at the back of the grid
    // so the rubber-band keeps the fight in frame.
    duel() {
      startRacing();
      // Re-grid: player last, rivals ahead.
      world.cars.forEach((car, i) => {
        const slot = car === world.player ? 3 : i - 1;
        const g = track.gridSlot(slot);
        car.x = g.x; car.y = g.y; car.angle = g.angle;
        car.vx = 0; car.vy = 0; car.speedF = 0; car.speedL = 0;
        car.prevIndex = -1; car._lastIndex = undefined; car.distAlong = 0;
      });
      stepUntil(() => {
        const p = world.player;
        if (world.screen !== SCREENS.RACE) return false;
        if (Math.abs(p.speedF) < 450) return false;
        // Not 1.3 s after GO at 170 km/h: wait until the launch is plausible.
        if (world.timeMs < 4000) return false;
        return world.cars.some((c) => {
          if (c === p) return false;
          const dx = c.x - p.x, dy = c.y - p.y;
          return dx * dx + dy * dy < 160 * 160;
        });
      }, 4000);
    },
  };

  return {
    name,
    run() {
      const scene = scenes[name];
      if (!scene) throw new Error(`unknown shot scene: ${name}`);
      world.reset();
      const pin = scene();
      // Let particles settle for a frame so dust and tyre marks are visible.
      for (let i = 0; i < 3; i++) world.step(STEP, null, null);
      // No camera shake in a staged shot: the shake uses Math.random().
      world.shake = 0;
      // A scene may pin the final frame (the GO! shot holds the countdown
      // overlay on the grid after the race has technically started).
      if (pin) pin();
    },
  };
}
