// Race state for Sunset Ridge GP: screens, countdown, laps, positions,
// timers and best-lap persistence. Physics and AI live in their own files;
// this module only decides what a lap means and who is winning.
import { CONFIG } from './config.js';
import { Track } from './track.js';
import { makeCar, stepCar, collideCars } from './physics.js';
import { makeDriver, aiInput } from './ai.js';
import { Particles } from './particles.js';

export const SCREENS = { TITLE: 'title', COUNTDOWN: 'countdown', RACE: 'race', OVER: 'over' };

const BEST_KEY = 'sunset-ridge-gp.best-lap-ms';
const BEST_TOTAL_KEY = 'sunset-ridge-gp.best-total-ms';

export class World {
  constructor() {
    this.track = new Track();
    this.particles = new Particles();
    this.screen = SCREENS.TITLE;
    this.cars = [];
    this.drivers = [];
    this.player = null;
    this.timeMs = 0;            // race clock (starts at GO)
    this.countdownMs = 0;
    this.countdownShown = 4;    // 3,2,1,0=GO
    this.message = null;        // {text, until}
    this.frame = 0;
    this.shake = 0;
    this.bestLapMs = this.readBest(BEST_KEY);
    this.bestTotalMs = this.readBest(BEST_TOTAL_KEY);
    this.autopilot = false;     // true in staged screenshot mode
    this.events = {};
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
    for (let i = 0; i < 1 + CONFIG.RIVALS; i++) {
      const car = makeCar(CONFIG.CARS[i], this.track, i);
      car.lapStartMs = 0;
      this.cars.push(car);
      this.drivers.push(makeDriver(1000 + i * 777, CONFIG.AI_SPEED[i === 0 ? 1 : i - 1] ?? 1));
    }
    this.player = this.cars[0];
    this.timeMs = 0;
    this.countdownMs = 0;
    this.countdownShown = 4;
    this.message = null;
    this.events = {};
  }

  startRace() {
    this.reset();
    this.screen = SCREENS.COUNTDOWN;
    this.countdownMs = 0;
    this.countdownShown = 4;
  }

  // Lap / checkpoint bookkeeping for one car. Called after its physics step.
  updateLap(car, nowMs) {
    if (car.finished) return;
    const lapLen = this.track.length;
    const cpDist = (k) => this.track.distAt(this.track.checkpoints[k]);
    // Crossed the next checkpoint?
    while (car.nextCp < 7 && car.distAlong >= cpDist(car.nextCp)) car.nextCp++;
    // Crossed the start/finish line (full loop) with all checkpoints done?
    if (car.distAlong >= lapLen && car.nextCp >= 7) {
      const lapMs = nowMs - car.lapStartMs;
      car.lapTimes.push(lapMs);
      car.lastLapMs = lapMs;
      if (!car.bestLapMs || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
      car.distAlong -= lapLen;
      car.lap++;
      car.nextCp = 0;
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
      const pa = (a.finished ? 1e9 - a.finishMs : a.distAlong + (a.lap - 1) * this.track.length);
      const pb = (b.finished ? 1e9 - b.finishMs : b.distAlong + (b.lap - 1) * this.track.length);
      return pb - pa;
    });
    order.forEach((c, i) => { c.rank = i + 1; });
    return order;
  }

  step(dt, input, audio) {
    this.frame++;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 3);

    if (this.screen === SCREENS.COUNTDOWN) {
      this.countdownMs += dt * 1000;
      const shown = 3 - Math.floor(this.countdownMs / 800);
      if (shown !== this.countdownShown) {
        this.countdownShown = shown;
        if (shown > 0) audio?.beep(440, 0.12, 0.15);
        else if (shown === 0) audio?.beep(880, 0.3, 0.2);
      }
      if (this.countdownMs >= 3 * 800) {
        this.screen = SCREENS.RACE;
        this.timeMs = 0;
        for (const c of this.cars) c.lapStartMs = 0;
      }
      // Cars sit on the grid during the countdown.
      return;
    }
    if (this.screen !== SCREENS.RACE) return;

    this.timeMs += dt * 1000;
    this.events = {};
    const p = this.player;

    // Player input (or autopilot in staged screenshots).
    let pInput;
    if (this.autopilot) {
      pInput = aiInput(this.drivers[0], p, this.track, null, dt, this.cars);
    } else {
      pInput = input.drive();
    }
    const pEvents = {};
    stepCar(p, pInput, this.track, dt, 1, pEvents);
    this.updateLap(p, this.timeMs);
    if (pEvents.wall) {
      this.shake = 0.6;
      this.particles.spark(p.x, p.y, -p.vx * 0.01, -p.vy * 0.01, 8);
      audio?.thud();
    }
    if (p.offroad) this.particles.puff(p.x, p.y, p.vx, p.vy, 1);
    if (p.drifting) {
      const bx = p.x - Math.cos(p.angle) * 16, by = p.y - Math.sin(p.angle) * 16;
      const nx = -Math.sin(p.angle), ny = Math.cos(p.angle);
      this.particles.mark(bx + nx * 9, by + ny * 9, bx + nx * 9 - p.vx * dt * 2, by + ny * 9 - p.vy * dt * 2);
      this.particles.mark(bx - nx * 9, by - ny * 9, bx - nx * 9 - p.vx * dt * 2, by - ny * 9 - p.vy * dt * 2);
    }

    // Rivals.
    for (let i = 1; i < this.cars.length; i++) {
      const car = this.cars[i];
      if (car.finished) continue;
      const d = this.drivers[i];
      const inp = aiInput(d, car, this.track, p, dt, this.cars);
      const ev = {};
      stepCar(car, inp, this.track, dt, 1, ev);
      this.updateLap(car, this.timeMs);
      if (car.offroad) this.particles.puff(car.x, car.y, car.vx, car.vy, 1);
      if (car.drifting) {
        const bx = car.x - Math.cos(car.angle) * 16, by = car.y - Math.sin(car.angle) * 16;
        const nx = -Math.sin(car.angle), ny = Math.cos(car.angle);
        this.particles.mark(bx + nx * 9, by + ny * 9, bx + nx * 9 - car.vx * dt * 2, by + ny * 9 - car.vy * dt * 2);
      }
    }
    collideCars(this.cars);
    this.rankCars();
    this.particles.update(dt);

    // Audio follows the player.
    audio?.setEngine(p.speedF, pInput.throttle, dt);
    audio?.setSkid(p.drifting, p.offroad);

    if (this.events.finish) {
      this.screen = SCREENS.OVER;
      audio?.fanfare();
    }
  }

  // Plain snapshot for the screenshot harness / debugging.
  snapshot() {
    const p = this.player;
    return {
      screen: this.screen,
      lap: p.lap, totalLaps: CONFIG.TOTAL_LAPS,
      position: p.rank, cars: this.cars.length,
      timeMs: Math.round(this.timeMs),
      lastLapMs: Math.round(p.lastLapMs),
      bestLapMs: Math.round(p.bestLapMs || this.bestLapMs),
      finished: p.finished,
      speedKmh: Math.round(Math.abs(p.speedF) * 0.36),
      lapTimes: p.lapTimes.map((t) => Math.round(t)),
    };
  }
}
