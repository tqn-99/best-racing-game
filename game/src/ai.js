// Rival autopilot (also drives the player car in staged screenshots).
// Pure pursuit on the centreline with a speed-sensitive look-ahead, a
// corner-speed target from the track curvature, a seeded wobble so each
// driver takes a slightly different line, and rubber-banding that keeps the
// field close without ever deciding the race for the player.
import { CONFIG } from './config.js';
import { clamp, mulberry32, wrap } from './random.js';
import { steerToward } from './physics.js';

export function makeDriver(seed, speedFactor) {
  return { rng: mulberry32(seed), wobble: 0, speedFactor, targetSpeed: 0 };
}

export function aiInput(driver, car, track, player, dt, cars = null) {
  const rng = driver.rng;
  driver.wobble += (rng() - 0.5) * 0.5 * dt;
  driver.wobble = clamp(driver.wobble, -0.4, 0.4);

  const stepLen = track.length / track.count;
  const lookahead = Math.round((90 + Math.abs(car.speedF) * 0.55) / stepLen);
  const targetIdx = wrap(car.prevIndex + lookahead, track.count);
  const [tx, ty] = track.pointAt(targetIdx);
  const [nx, ny] = track.normalAt(targetIdx);
  const px = tx + nx * driver.wobble * 46;
  const py = ty + ny * driver.wobble * 46;

  // Corner speed: slow for the curvature a little way ahead (about 500 px
  // of braking distance — no further, or the car crawls for corners it has
  // not reached yet).
  let maxCurv = 0;
  for (let k = 0; k < 8; k++) {
    const c = track.curv[wrap(car.prevIndex + k * 3, track.count)];
    if (c > maxCurv) maxCurv = c;
  }
  maxCurv = Math.min(maxCurv, 0.008);
  // v = sqrt(a_lat / curvature); a_lat tuned so the hairpin needs ~55% speed.
  const cornerSpeed = maxCurv > 0.0004 ? Math.sqrt(280000 / (maxCurv * 1000)) : 9999;
  let targetSpeed = Math.min(CONFIG.PLAYER_TOP_SPEED * driver.speedFactor, cornerSpeed);

  // Rubber-band: rivals behind the player gain a little, leaders lose a little.
  if (player && car !== player) {
    const gap = (player.distAlong - car.distAlong);
    if (gap > 500) targetSpeed *= (1 + CONFIG.AI_RUBBER_BAND);
    else if (gap < -500) targetSpeed *= (1 - CONFIG.AI_RUBBER_BAND);
  }
  driver.targetSpeed = targetSpeed;

  const steer = steerToward(car, px, py);
  const speed = Math.abs(car.speedF);
  let throttle = 0, brake = 0;
  if (speed < targetSpeed - 12) throttle = 1;
  else if (speed > targetSpeed + 24) brake = 0.9;
  else throttle = 0.35;
  // If the nose points away from the target, lift off instead of ploughing on.
  const want = Math.atan2(py - car.y, px - car.x);
  let diff = want - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  if (Math.abs(diff) > 1.3) { throttle = 0; brake = 0.25; }

  // Don't ram the car ahead: ease off when a rival sits on the racing line.
  if (cars) {
    const fx = Math.cos(car.angle), fy = Math.sin(car.angle);
    for (const other of cars) {
      if (other === car || other.finished) continue;
      const dx = other.x - car.x, dy = other.y - car.y;
      const fwd = dx * fx + dy * fy;
      const lat = dx * (-fy) + dy * fx;
      if (fwd > 20 && fwd < 120 && Math.abs(lat) < 48) {
        if (fwd < 60) { throttle = 0; brake = Math.max(brake, 0.5); }
        else throttle = Math.min(throttle, 0.25);
      }
    }
  }
  return { throttle, brake, steer };
}
