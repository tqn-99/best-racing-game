// Arcade physics for Sunset Ridge GP 3D (pseudo-3D).
// A car lives on the road line: `z` is distance along the track, `x` is
// lateral offset in road-half-widths (-1..1 is asphalt), `speed` is
// world units/s. Steering builds REAL lateral velocity (unlike the old
// top-down game, which rotated velocity onto the heading every step and
// therefore never drifted): steer hard at speed and the car slides,
// throws dust and loses a little speed — drift the player can actually do.
import { CONFIG } from './config.js';
import { clamp } from './random.js';

export function makeCar(def, slot, speedFactor) {
  return {
    def,
    slot,                 // grid slot 0..5 (drives the 3D model variant)
    name: def.name,
    color: def.color,
    dark: def.dark,
    number: def.number,
    z: 0,                 // distance along the track (grows unbounded)
    x: 0,                 // lateral offset, road half-widths
    speed: 0,
    speedFactor,          // base top-speed factor (AI) / 1 (player)
    lap: 1,
    lapTimes: [],
    lastLapMs: 0,
    bestLapMs: 0,
    lapStartMs: 0,
    finished: false,
    finishMs: 0,
    rank: slot + 1,
    drifting: false,
    offroad: false,
    braking: false,
    throttle: false,
    steer: 0,             // last steering input (-1..1), drives the 3D yaw
    wobblePhase: slot * 1.7,
  };
}

// One physics step for the PLAYER. `input` is {throttle, brake, steer}.
export function stepPlayer(car, input, track, dt, fx) {
  const speedPercent = car.speed / CONFIG.MAX_SPEED;
  const seg = track.findSegment(car.z + 400);
  const curve = seg.curve;

  // Longitudinal.
  if (input.throttle) car.speed += CONFIG.ACCEL * dt;
  else if (input.brake) car.speed -= CONFIG.BRAKE * dt;
  else car.speed -= CONFIG.DECEL * dt;
  car.throttle = !!input.throttle;
  car.braking = !!input.brake;

  // Lateral: steering + centrifugal push on curves. Steering builds
  // lateral velocity, which is what makes a real slide possible.
  // Steering keeps a floor of authority at low speed, so a car that
  // crawled off the road can still steer back (no low-speed soft-lock).
  const dx = dt * 2 * Math.max(speedPercent, 0.3);
  const steer = input.steer;
  car.steer = steer; // kept for the 3D model's drift yaw
  car.x += dx * steer * CONFIG.STEER_RATE * 0.55;
  car.x -= dx * speedPercent * curve * CONFIG.CENTRIFUGAL;

  // Drift: hard steering at speed on a bend (or with big lateral speed).
  const wasDrifting = car.drifting;
  car.drifting = Math.abs(steer) > 0.72 && speedPercent > 0.55 && Math.abs(curve) > 0.4;
  if (car.drifting) {
    // Slide a little wider and scrub a little speed — the drift tax.
    car.x += steer * dt * speedPercent * 0.9;
    car.speed -= CONFIG.DECEL * 0.6 * dt;
    if (fx) fx.dust(car, 2);
  }

  // Offroad: beyond the asphalt the car slows hard and throws dust.
  car.offroad = Math.abs(car.x) > 1;
  if (car.offroad) {
    // Heavy drag, but never a trap: with the throttle down the car can
    // always crawl back to the asphalt (a stopped car must not soft-lock).
    // (The old code subtracted OFFROAD_DECEL unconditionally, which beat
    // ACCEL, so a stopped offroad car could never move again.)
    car.speed = Math.max(car.speed - CONFIG.OFFROAD_DECEL * dt, input.throttle ? 1200 : 0);
    if (fx) fx.dust(car, 1);
  }

  car.speed = clamp(car.speed, 0, CONFIG.MAX_SPEED);
  car.x = clamp(car.x, -2.4, 2.4);
  car.z += car.speed * dt;
  return wasDrifting !== car.drifting;
}

// One physics step for an AI rival. `driver` holds its wobble seed and
// target speed; the car follows the road line with a seeded lateral wobble
// and a rubber-band that keeps the field close without deciding the winner.
export function stepAI(car, driver, track, dt, player, fx) {
  const seg = track.findSegment(car.z + 400);
  const ahead = track.curveAhead(car.z, 30);
  // Slow for corners: the sharper the bend ahead, the lower the target.
  let target = CONFIG.MAX_SPEED * car.speedFactor * (1 - Math.min(0.45, ahead * 0.085));
  // Rubber-band: a rival far ahead eases off, one far behind pushes on.
  // The band is tight (±3500) so the field stays a visible, raceable pack
  // instead of stringing out over 10 km of road.
  const gap = car.z - player.z;
  if (gap > 3500) target *= 1 - 0.06;
  else if (gap < -3500) target *= 1 + 0.06;
  if (car.speed < target) car.speed = Math.min(target, car.speed + CONFIG.ACCEL * 1.1 * dt);
  else car.speed = Math.max(target, car.speed - CONFIG.BRAKE * 0.6 * dt);

  // Lateral: seeded wobble around the racing line, easing into corners.
  const wobble = Math.sin(car.z * 0.00012 + driver.wobblePhase) * 0.32;
  const cornerLine = -clamp(seg.curve, -1, 1) * 0.25;
  const wantX = clamp(wobble + cornerLine, -0.7, 0.7);
  car.x += (wantX - car.x) * Math.min(1, dt * 2.2);
  car.drifting = Math.abs(seg.curve) > 4 && car.speed > CONFIG.MAX_SPEED * 0.6;
  if (car.drifting && fx) fx.dust(car, 1);
  car.offroad = Math.abs(car.x) > 1;
  car.throttle = true;
  car.braking = car.speed > target + 200;
  car.z += car.speed * dt;
}

// Bump the player off a rival (or a rival off the player) when they
// overlap: slow the player a touch and push it sideways. No soft-locks.
export function collideCars(cars) {
  const p = cars[0];
  for (let i = 1; i < cars.length; i++) {
    const c = cars[i];
    const dz = c.z - p.z;
    if (Math.abs(dz) < 320 && Math.abs(c.x - p.x) < 0.42) {
      const push = p.x < c.x ? -1 : 1;
      p.x = clamp(p.x + push * 0.25, -2.4, 2.4);
      if (p.speed > c.speed) p.speed = Math.max(c.speed * 0.92, p.speed * 0.82);
      else c.speed = Math.max(p.speed * 0.92, c.speed * 0.9);
    }
  }
}

// Steer input for the autopilot (used by the player in staged shots):
// aim for the racing line, brake for sharp bends ahead.
export function autoDrive(car, track) {
  const seg = track.findSegment(car.z + 400);
  const ahead = track.curveAhead(car.z, 45);
  const speedPercent = car.speed / CONFIG.MAX_SPEED;
  const wantX = -clamp(seg.curve, -1, 1) * 0.2;
  // Steer INTO the turn: a right-hand curve (curve > 0) pushes the car
  // left (centrifugal), so the autopilot must steer right (positive) to
  // hold the road. (The old sign steered with the push and drove off.)
  let steer = clamp((wantX - car.x) * 1.6 + seg.curve * speedPercent * 0.9, -1, 1);
  const brake = Math.abs(ahead) > 4.5 && speedPercent > 0.55;
  return { throttle: brake ? 0 : 1, brake: brake ? 1 : 0, steer };
}
