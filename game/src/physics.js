// Arcade car physics for Sunset Ridge GP.
// Velocity is split into forward and lateral components; lateral grip pulls
// the car back to its heading, so hard steering at speed produces a real
// slide (and tyre marks) instead of a rail.
import { CONFIG } from './config.js';
import { clamp, angleDiff } from './random.js';

export function makeCar(def, track, slot) {
  const g = track.gridSlot(slot);
  return {
    def,
    x: g.x, y: g.y, angle: g.angle,
    vx: 0, vy: 0,
    speedF: 0, speedL: 0,          // forward / lateral speed, px/s
    steer: 0, throttle: 0, brake: 0,
    offroad: false, drifting: false,
    lap: 1, nextCp: 0, distAlong: 0, prevIndex: -1,
    lapStartMs: 0, lastLapMs: 0, bestLapMs: 0, lapTimes: [],
    totalMs: 0, finished: false, finishMs: 0,
    wrongWay: false, wallHit: 0, rank: slot + 1,
  };
}

// One fixed step. `input` is { throttle 0..1, brake 0..1, steer -1..1 }.
// `tune` scales the car (player vs AI top speed). Returns events.
export function stepCar(car, input, track, dt, tune, events) {
  const near = track.nearest(car.x, car.y, car.prevIndex);
  car.prevIndex = near.index;
  const roadHalf = CONFIG.ROAD_HALF;
  car.offroad = near.dist > roadHalf - 14;

  // Forward progress along the loop (handles wrap-around).
  if (car.prevIndex >= 0) {
    const prev = car._lastIndex ?? near.index;
    let d = (near.index - prev + track.count) % track.count;
    if (d > track.count / 2) d -= track.count;       // wrapped backwards
    const stepLen = d * (track.length / track.count);
    car.distAlong += stepLen;
    car._lastIndex = near.index;
    car.wrongWay = stepLen < -0.5 && car.speedF > 60;
  }

  const fx = Math.cos(car.angle), fy = Math.sin(car.angle);
  const lx = -fy, ly = fx;
  let f = car.vx * fx + car.vy * fy;
  let l = car.vx * lx + car.vy * ly;

  const accel = (car.offroad ? CONFIG.PLAYER_OFFROAD_ACCEL : 1) * CONFIG.PLAYER_ACCEL * tune;
  if (input.throttle > 0) f += accel * input.throttle * dt;
  if (input.brake > 0) {
    if (f > 20) f -= CONFIG.PLAYER_BRAKE * input.brake * dt;
    else f -= accel * 0.55 * input.brake * dt;       // reverse
  }
  // Drag + rolling resistance; top speed emerges from the balance.
  f -= f * CONFIG.PLAYER_DRAG * dt * Math.min(1, Math.abs(f) / 400 + 0.25);
  const top = CONFIG.PLAYER_TOP_SPEED * tune;
  f = clamp(f, -CONFIG.PLAYER_REVERSE_MAX, top);

  // Steering: stronger at low speed, weaker at the top end.
  const speedK = clamp(Math.abs(f) / 420, 0, 1);
  const rate = CONFIG.PLAYER_STEER_RATE + (CONFIG.PLAYER_STEER_HIGH - CONFIG.PLAYER_STEER_RATE) * speedK;
  car.steer = input.steer;
  car.angle += input.steer * rate * clamp(f / 200, -1, 1) * dt;

  // Lateral grip: on asphalt the slide dies fast; on grass it lingers.
  const grip = car.offroad ? CONFIG.PLAYER_OFFROAD_GRIP : CONFIG.PLAYER_ROAD_GRIP;
  l *= Math.exp(-grip * dt);
  car.drifting = Math.abs(l) > 130 && Math.abs(f) > 240;

  // Recompose velocity from the (rotated) frame.
  const nfx = Math.cos(car.angle), nfy = Math.sin(car.angle);
  const nlx = -nfy, nly = nfx;
  car.vx = nfx * f + nlx * l;
  car.vy = nfy * f + nly * l;
  car.speedF = f; car.speedL = l;

  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Wall: the road ribbon is a hard boundary. Push the car back onto the
  // asphalt and bleed speed; a hard hit throws sparks.
  const after = track.nearest(car.x, car.y, car.prevIndex);
  car.prevIndex = after.index;
  const limit = roadHalf + 16;
  if (after.dist > limit) {
    const [cx, cy] = track.pointAt(after.index);
    const dx = car.x - cx, dy = car.y - cy;
    const d = Math.hypot(dx, dy) || 1;
    const nx = dx / d, ny = dy / d;
    car.x = cx + nx * limit;
    car.y = cy + ny * limit;
    const vn = car.vx * nx + car.vy * ny;
    if (vn > 0) {
      car.vx -= nx * vn * (1 + CONFIG.PLAYER_BOUNCE);
      car.vy -= ny * vn * (1 + CONFIG.PLAYER_BOUNCE);
      if (vn > 260) {
        events.wall = true;
        events.wallSpeed = vn;
        car.wallHit = 0.25;
      }
    }
  }
  if (car.wallHit > 0) car.wallHit -= dt;
  return events;
}

// Soft car-vs-car shove: circles push apart, a little speed is exchanged.
export function collideCars(cars) {
  const r = CONFIG.CAR_RADIUS * 2;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i], b = cars[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d === 0 || d >= r) continue;
      const nx = dx / d, ny = dy / d;
      const overlap = (r - d) / 2;
      a.x -= nx * overlap; a.y -= ny * overlap;
      b.x += nx * overlap; b.y += ny * overlap;
      const avn = a.vx * nx + a.vy * ny, bvn = b.vx * nx + b.vy * ny;
      const swap = (avn - bvn) * 0.5;
      a.vx -= nx * swap; a.vy -= ny * swap;
      b.vx += nx * swap; b.vy += ny * swap;
    }
  }
}

// Steer input (-1..1) that turns a car toward a world point.
export function steerToward(car, tx, ty) {
  const want = Math.atan2(ty - car.y, tx - car.x);
  return clamp(angleDiff(car.angle, want) * 2.2, -1, 1);
}
