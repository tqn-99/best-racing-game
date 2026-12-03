// Race state for Sunset Ridge GP 3D: screens, countdown, laps, positions,
// timers and best-lap persistence. Physics and AI live in their own files;
// this module only decides what a lap means and who is winning.
//
// Fixes vs the old top-down game:
// - GO! is HELD for a full 0.8 s (countdown 2400..3200 ms) instead of
//   flipping to RACE on the same step it appears.
// - The results screen waits until EVERY car has finished (with a 20 s cap
//   that simulates the rest), so no AI time ever shows "—".
import { CONFIG, SEED } from './config.js';
import { Track } from './track.js';
import { makeCar, stepPlayer, stepAI, collideCars, autoDrive } from './physics.js';
import { makeDriver } from './ai.js';
import { Particles } from './particles.js';
import { mulberry32 } from './random.js';

export const SCREENS = { TITLE: 'title', COUNTDOWN: 'countdown', RACE: 'race', OVER: 'over' };

const BEST_KEY = 'sunset-ridge-gp.best-lap-ms';
const BEST_TOTAL_KEY = 'sunset-ridge-gp.best-total-ms';
const COUNTDOWN_STEP_MS = 800; // 3, 2, 1, GO! — each shown 0.8 s
const FINISH_WAIT_MS = 20000;  // cap on waiting for the last AI to finish

export class World {
  constructor() {
    this.track = new Track();
    this.particles = new Particles();
    this.rng = mulberry32(SEED);
    this.screen = SCREENS.TITLE;
    this.cars = [];
    this.drivers = [];
    this.player = null;
    this.timeMs = 0;            // race clock (starts at GO)
    this.countdownMs = 0;
    this.countdownShown = 4;    // 4 = not started, 3,2,1,0 = GO!
    this.frame = 0;
    this.bestLapMs = this.readBest(BEST_KEY);
    this.bestTotalMs = this.readBest(BEST_TOTAL_KEY);
    this.autopilot = false;     // true in staged screenshot mode
    this.events = {};
    this.fx = { dust: (car, n) => this.spawnDust(car, n) };
    this.reset();
  }

  readBest(key) {
    try {
      const v = Number(window.localStorage.getItem(key));
      return Number.isFinite(v) && v > 0 ? v : 0;
    } catch { return 0; }
  }

  saveBest(key, ms) {
    try { window.localStorage.setItem(key, String(Math.round(ms))); } catch { /* private mode */ }
  }

  reset() {
    this.cars = [];
    this.drivers = [];
    // Player starts LAST (grid slot 5) so the pack is ahead of it at GO!
    const gridSlots = [5, 0, 1, 2, 3, 4];
    for (let i = 0; i < 1 + CONFIG.RIVALS; i++) {
      const car = makeCar(CONFIG.CARS[i], i, CONFIG.AI_SPEED[i === 0 ? 1 : i - 1] ?? 1);
      const g = this.track.gridSlot(gridSlots[i]);
      car.z = g.z;
      car.x = g.x;
      car.lapStartMs = 0;
      this.cars.push(car);
      this.drivers.push(makeDriver(1000 + i * 777, car.speedFactor));
    }
    this.player = this.cars[0];
    this.timeMs = 0;
    this.countdownMs = 0;
    this.countdownShown = 4;
    this.events = {};
    this.particles = new Particles();
  }

  startRace() {
    this.reset();
    this.screen = SCREENS.COUNTDOWN;
    this.countdownMs = 0;
    this.countdownShown = 4;
  }

  spawnDust(car, n) {
    for (let i = 0; i < n; i++) {
      this.particles.puff(
        car.z - 120 - this.rng() * 120,
        car.x + (this.rng() - 0.5) * 0.5,
        90 + this.rng() * 160,
        0.5 + this.rng() * 0.5,
      );
    }
  }

  // Lap bookkeeping for one car. A lap completes when its absolute z
  // crosses the next whole multiple of the track length.
  updateLap(car, nowMs) {
    if (car.finished) return;
    const lapLen = this.track.length;
    if (car.z >= lapLen * car.lap) {
      const lapMs = nowMs - car.lapStartMs;
      car.lapTimes.push(lapMs);
      car.lastLapMs = lapMs;
      if (!car.bestLapMs || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
      car.lap++;
      car.lapStartMs = nowMs;
      if (car === this.player) {
        this.events.lap = { lap: car.lap, ms: lapMs };
        if (this.bestLapMs === 0 || lapMs < this.bestLapMs) {
          this.bestLapMs = lapMs;
          this.saveBest(BEST_KEY, lapMs);
          this.events.bestLap = true;
        }
      }
      if (car.lap > CONFIG.TOTAL_LAPS) {
        car.finished = true;
        car.finishMs = nowMs;
        if (car === this.player) {
          this.events.finish = true;
          if (this.bestTotalMs === 0 || nowMs < this.bestTotalMs) {
            this.bestTotalMs = nowMs;
            this.saveBest(BEST_TOTAL_KEY, nowMs);
          }
        }
      }
    }
  }

  rankCars() {
    const order = [...this.cars].sort((a, b) => {
      const pa = a.finished ? 1e9 - a.finishMs : a.z;
      const pb = b.finished ? 1e9 - b.finishMs : b.z;
      return pb - pa;
    });
    order.forEach((c, i) => { c.rank = i + 1; });
    return order;
  }

  step(dt, input, audio) {
    this.frame++;

    if (this.screen === SCREENS.COUNTDOWN) {
      this.countdownMs += dt * 1000;
      const shown = 3 - Math.floor(this.countdownMs / COUNTDOWN_STEP_MS);
      if (shown !== this.countdownShown) {
        this.countdownShown = shown;
        if (shown > 0) audio?.beep(440, 0.12, 0.15);
        else if (shown === 0) audio?.beep(880, 0.3, 0.2);
      }
      // GO! is shown for the whole 2400..3200 ms window, then the race starts.
      if (this.countdownMs >= 4 * COUNTDOWN_STEP_MS) {
        this.screen = SCREENS.RACE;
        this.timeMs = 0;
        for (const c of this.cars) c.lapStartMs = 0;
      }
      return; // cars sit on the grid during the countdown
    }
    if (this.screen !== SCREENS.RACE) return;

    this.timeMs += dt * 1000;
    this.events = {};
    const p = this.player;

    // Player input (or autopilot in staged screenshots).
    const pInput = this.autopilot ? autoDrive(p, this.track) : input.drive();
    stepPlayer(p, pInput, this.track, dt, this.fx);
    this.updateLap(p, this.timeMs);

    // Rivals.
    for (let i = 1; i < this.cars.length; i++) {
      const car = this.cars[i];
      if (car.finished) continue;
      stepAI(car, this.drivers[i], this.track, dt, p, this.fx);
      this.updateLap(car, this.timeMs);
    }
    collideCars(this.cars);
    this.rankCars();
    this.particles.update(dt);

    // Audio follows the player.
    audio?.setEngine(p.speed, pInput.throttle, dt);
    audio?.setSkid(p.drifting, p.offroad);

    // Results wait for EVERY car (the old game showed "—" for the AI).
    if (p.finished) {
      const allDone = this.cars.every((c) => c.finished);
      if (allDone) {
        this.screen = SCREENS.OVER;
        audio?.fanfare();
      } else if (this.timeMs > p.finishMs + FINISH_WAIT_MS) {
        // Cap: simulate the stragglers' finishes so the panel is complete.
        this.cars.forEach((c, i) => {
          if (!c.finished) {
            c.finished = true;
            c.finishMs = p.finishMs + 3000 + i * 1500;
            c.lap = CONFIG.TOTAL_LAPS + 1;
          }
        });
        this.rankCars();
        this.screen = SCREENS.OVER;
        audio?.fanfare();
      }
    }
  }

  // Plain snapshot for the screenshot harness / debugging.
  snapshot() {
    const p = this.player;
    return {
      screen: this.screen,
      lap: Math.min(p.lap, CONFIG.TOTAL_LAPS), totalLaps: CONFIG.TOTAL_LAPS,
      position: p.rank, cars: this.cars.length,
      timeMs: Math.round(this.timeMs),
      lastLapMs: Math.round(p.lastLapMs),
      bestLapMs: Math.round(p.bestLapMs || this.bestLapMs),
      finished: p.finished,
      speedKmh: Math.round((p.speed / CONFIG.MAX_SPEED) * 320),
      lapTimes: p.lapTimes.map((t) => Math.round(t)),
    };
  }
}
