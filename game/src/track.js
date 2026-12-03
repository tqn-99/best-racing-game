// Track geometry for Sunset Ridge GP.
// A closed Catmull-Rom spline through TRACK_POINTS is sampled into a dense
// polyline; everything else (lap detection, AI racing line, wall collision,
// minimap, curbs) reads from that polyline.
import { CONFIG, TRACK_POINTS, SEED } from './config.js';
import { mulberry32, range, wrap, clamp } from './random.js';

const SAMPLES_PER_SEGMENT = 24;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t +
    (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
    (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
  const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t +
    (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
    (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
  return [x, y];
}

function buildCenterline() {
  const pts = TRACK_POINTS;
  const n = pts.length;
  const center = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[wrap(i - 1, n)], p1 = pts[i];
    const p2 = pts[wrap(i + 1, n)], p3 = pts[wrap(i + 2, n)];
    for (let s = 0; s < SAMPLES_PER_SEGMENT; s++) {
      center.push(catmullRom(p0, p1, p2, p3, s / SAMPLES_PER_SEGMENT));
    }
  }
  return center;
}

export class Track {
  constructor() {
    this.center = buildCenterline();
    this.count = this.center.length;
    // Cumulative distance along the loop + per-sample tangent/curvature.
    this.cum = new Float64Array(this.count + 1);
    this.tangent = new Float64Array(this.count);   // heading angle
    this.curv = new Float64Array(this.count);      // |d heading / d distance|
    let total = 0;
    for (let i = 0; i < this.count; i++) {
      const a = this.center[i], b = this.center[wrap(i + 1, this.count)];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const d = Math.hypot(dx, dy);
      total += d;
      this.cum[i + 1] = total;
      this.tangent[i] = Math.atan2(dy, dx);
    }
    this.length = total;
    const stepLen = total / this.count;
    for (let i = 0; i < this.count; i++) {
      const a0 = this.tangent[wrap(i - 2, this.count)];
      const a1 = this.tangent[wrap(i + 2, this.count)];
      let d = a1 - a0;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      // Curvature = |d heading| / arc length, i.e. ~1 / corner radius.
      this.curv[i] = Math.abs(d) / (4 * stepLen);
    }
    // Checkpoints: 8 equal slices of the loop (start/finish is slice 0).
    this.checkpoints = [];
    for (let k = 1; k <= 7; k++) {
      this.checkpoints.push(Math.floor((this.count * k) / 8));
    }
    this.startIndex = 0;
    this.decor = this.buildDecor();
  }

  // Distance along the loop (px) for a sample index.
  distAt(index) { return this.cum[wrap(index, this.count)]; }

  // Sample index nearest to a world point. `hint` is the last known index;
  // a local search around it is tried first, then a coarse global search.
  nearest(x, y, hint = -1) {
    const c = this.center, n = this.count;
    let best = -1, bestD = Infinity;
    const consider = (i) => {
      const dx = c[i][0] - x, dy = c[i][1] - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = i; }
    };
    if (hint >= 0) {
      for (let k = -60; k <= 60; k++) consider(wrap(hint + k, n));
      // Local hit is trustworthy when the point is on or near the road.
      if (bestD < (CONFIG.ROAD_HALF + 140) ** 2) return { index: best, dist: Math.sqrt(bestD) };
    }
    best = -1; bestD = Infinity;
    for (let i = 0; i < n; i += 2) consider(i);
    consider(wrap(best - 1, n)); consider(wrap(best + 1, n));
    return { index: best, dist: Math.sqrt(bestD) };
  }

  // Unit normal (left of travel) at a sample, for wall pushback and curbs.
  normalAt(index) {
    const a = this.tangent[wrap(index, this.count)];
    return [-Math.sin(a), Math.cos(a)];
  }

  pointAt(index) { return this.center[wrap(index, this.count)]; }

  // Grid slot: row behind the start line, lateral offset from the centre.
  gridSlot(slot) {
    const back = 46 + Math.floor(slot / 2) * 74;
    const lat = (slot % 2 === 0 ? -1 : 1) * 44;
    const idx = wrap(this.startIndex - Math.round(back / (this.length / this.count)), this.count);
    const [x, y] = this.pointAt(idx);
    const [nx, ny] = this.normalAt(idx);
    return { x: x + nx * lat, y: y + ny * lat, angle: this.tangent[idx] };
  }

  // Deterministic decoration: grass patches, gravel traps, trees, tyre
  // stacks and a grandstand — all seeded, so screenshots are reproducible.
  buildDecor() {
    const rng = mulberry32(SEED);
    const grass = [], gravel = [], trees = [], stacks = [], stands = [];
    for (let i = 0; i < 90; i++) {
      grass.push({ x: range(rng, 80, CONFIG.WORLD_W - 80), y: range(rng, 80, CONFIG.WORLD_H - 80),
        r: range(rng, 40, 170), tone: rng() });
    }
    // Gravel traps outside the hairpin (east) and the top sweeper.
    const trapSpots = [[3220, 1420], [3180, 1750], [1560, 380], [420, 1450], [2920, 820]];
    for (const [tx, ty] of trapSpots) {
      gravel.push({ x: tx, y: ty, r: range(rng, 150, 210) });
    }
    // Trees: keep them off the road (checked against the centreline).
    let placed = 0, guard = 0;
    while (placed < 64 && guard++ < 900) {
      const x = range(rng, 60, CONFIG.WORLD_W - 60), y = range(rng, 60, CONFIG.WORLD_H - 60);
      const near = this.nearest(x, y);
      if (near.dist < CONFIG.ROAD_HALF + 70) continue;
      trees.push({ x, y, r: range(rng, 17, 30), tone: rng() });
      placed++;
    }
    // Tyre stacks guarding the outside of the hairpin and the chicane.
    for (const idx of [70, 74, 78, 150, 154, 158, 250, 254]) {
      const [x, y] = this.pointAt(idx);
      const [nx, ny] = this.normalAt(idx);
      stacks.push({ x: x + nx * (CONFIG.ROAD_HALF + 42), y: y + ny * (CONFIG.ROAD_HALF + 42) });
    }
    // Grandstand along the main straight (south side, above the pits).
    for (let i = 0; i < 5; i++) {
      stands.push({ x: 1050 + i * 300, y: 2280 });
    }
    return { grass, gravel, trees, stacks, stands };
  }
}
