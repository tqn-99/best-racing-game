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
    // Cover shot: lap 2, mid-corner, flat out, dust on the tyres.
    race() {
      startRacing();
      stepUntil(() => {
        const p = world.player;
        if (world.screen !== SCREENS.RACE) return false;
        const inCorner = track.curv[p.prevIndex] > 0.0016;
        return p.lap === 2 && inCorner && Math.abs(p.speedF) > 300;
      }, 6000);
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
      scene();
      // Let particles settle for a frame so dust and tyre marks are visible.
      for (let i = 0; i < 3; i++) world.step(STEP, null, null);
    },
  };
}
