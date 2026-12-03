// Mountain ridge track for Sunset Ridge GP 3D.
// Pseudo-3D road: a list of segments, each with a curve and an elevation.
// The road is a closed loop: the last segment joins the first, so lap
// counting is just distance travelled. All decoration is seeded, so the
// track is identical on every run.
import { CONFIG, SEED } from './config.js';
import { mulberry32, range, clamp, wrap } from './random.js';

function easeIn(a, b, t) { return a + (b - a) * t * t; }
function easeInOut(a, b, t) { return a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5); }

export class Track {
  constructor() {
    this.segments = [];
    this.lastY = 0;
    this.rng = mulberry32(SEED);
    this.build();
    this.decorate();
    this.buildMinimap();
    this.length = this.segments.length * CONFIG.SEGMENT_LENGTH;
    // Sunset straight: the long flat section the cover shot is staged on.
    this.sunsetStart = this.sunsetStartSeg * CONFIG.SEGMENT_LENGTH;
    this.sunsetEnd = this.sunsetEndSeg * CONFIG.SEGMENT_LENGTH;
  }

  addSegment(curve, y) {
    const n = this.segments.length;
    this.segments.push({
      index: n,
      curve,
      p1: { world: { x: 0, y: this.lastY, z: n * CONFIG.SEGMENT_LENGTH }, camera: {}, screen: {} },
      p2: { world: { x: 0, y, z: (n + 1) * CONFIG.SEGMENT_LENGTH }, camera: {}, screen: {} },
      sprites: [],
      cars: [],
      clip: 0,
      fog: 0,
    });
    this.lastY = y;
  }

  // One road section: ease into the curve, hold it, ease out; the
  // elevation change is spread over the whole section.
  addRoad(enter, hold, leave, curve, y) {
    const startY = this.lastY;
    const endY = startY + y;
    const total = enter + hold + leave;
    for (let n = 0; n < enter; n++) {
      this.addSegment(easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));
    }
    for (let n = 0; n < hold; n++) {
      this.addSegment(curve, easeInOut(startY, endY, (enter + n) / total));
    }
    for (let n = 0; n < leave; n++) {
      this.addSegment(easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
    }
  }

  build() {
    // Start/finish straight (gantry + grandstands live here).
    this.addRoad(20, 30, 20, 0, 0);
    // Climb, gentle right, up the ridge.
    this.addRoad(20, 30, 20, 2, 60);
    // Left sweeper along the ridge.
    this.addRoad(15, 40, 15, -3, 30);
    // Right ridge run, cresting then dropping.
    this.addRoad(15, 35, 15, 4, -40);
    // Hairpin descent, sharp left.
    this.addRoad(10, 20, 10, -6, -50);
    // S-curves through the valley, right then left.
    this.addRoad(15, 25, 15, 3, 0);
    this.addRoad(15, 25, 15, -3, 0);
    // Forest climb back up.
    this.addRoad(20, 30, 20, 2, 70);
    // Sunset straight: long, flat, descending gently back to y = 0,
    // heading straight into the low sun. The cover shot lives here.
    this.sunsetStartSeg = this.segments.length;
    this.addRoad(15, 40, 15, 0, -70);
    this.sunsetEndSeg = this.segments.length;
  }

  decorate() {
    const rng = this.rng;
    const N = this.segments.length;
    // Start gantry + grandstands on the start straight.
    this.segments[2].sprites.push({ type: 'gantry', offset: 0 });
    for (let i = 8; i < 46; i += 6) {
      this.segments[i].sprites.push({ type: 'stand', offset: -1.7 });
      this.segments[i + 3].sprites.push({ type: 'stand', offset: 1.7 });
    }
    // Billboards naming the corners.
    const boards = [
      [60, 'SUNSET RIDGE'],
      [150, 'TURN 1 HAIRPIN'],
      [300, 'S-CURVES'],
      [430, 'SUNSET SWEEPER'],
    ];
    for (const [seg, text] of boards) {
      this.segments[seg % N].sprites.push({ type: 'board', offset: 1.5, text });
    }
    // Pines and rocks along the whole road, denser in the forest climb.
    for (let n = 0; n < N; n++) {
      const seg = this.segments[n];
      const forest = n >= 380 && n < 450;
      const density = forest ? 0.55 : 0.28;
      if (rng() < density) {
        const side = rng() < 0.5 ? -1 : 1;
        const count = 1 + Math.floor(rng() * (forest ? 3 : 2));
        for (let k = 0; k < count; k++) {
          seg.sprites.push({
            type: 'pine',
            offset: side * range(rng, 1.35, 3.4),
            scale: range(rng, 0.7, 1.5),
          });
        }
      }
      if (rng() < 0.06) {
        const side = rng() < 0.5 ? -1 : 1;
        seg.sprites.push({ type: 'rock', offset: side * range(rng, 1.3, 2.6), scale: range(rng, 0.5, 1.1) });
      }
    }
  }

  // Top-down schematic of the loop for the minimap: integrate the curve
  // into a heading, trace the centreline, then close the loop by
  // distributing the endpoint error evenly along the points.
  buildMinimap() {
    const N = this.segments.length;
    const pts = [];
    let heading = 0;
    let x = 0;
    let z = 0;
    // Total curve turns the loop once; scale so the heading turns 2*PI.
    let totalCurve = 0;
    for (const s of this.segments) totalCurve += s.curve;
    const k = totalCurve === 0 ? 0 : (Math.PI * 2) / (totalCurve * CONFIG.SEGMENT_LENGTH);
    for (const s of this.segments) {
      heading += s.curve * CONFIG.SEGMENT_LENGTH * k;
      x += Math.cos(heading) * CONFIG.SEGMENT_LENGTH;
      z += Math.sin(heading) * CONFIG.SEGMENT_LENGTH;
      pts.push({ x, z });
    }
    const errX = pts[N - 1].x - pts[0].x;
    const errZ = pts[N - 1].z - pts[0].z;
    for (let i = 0; i < N; i++) {
      pts[i].x -= (errX * i) / N;
      pts[i].z -= (errZ * i) / N;
    }
    this.mapPoints = pts;
    // Normalise to a unit box for the renderer.
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of pts) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
    }
    this.mapBox = { minX, maxX, minZ, maxZ };
  }

  findSegment(z) {
    const n = this.segments.length;
    return this.segments[wrap(Math.floor(z / CONFIG.SEGMENT_LENGTH), n)];
  }

  // Grid slots for the race start: two cars per row, player last (row 6).
  // Start grid: two cars per row, 200 units apart, player (slot 5) alone
  // in the last row — a car sharing the player's exact z would project
  // with a zero camera distance and blow up to an infinite screen width.
  gridSlot(slot) {
    if (slot === 5) return { z: -1000, x: 0.35 };
    const row = Math.floor(slot / 2);
    const side = slot % 2 === 0 ? -0.35 : 0.35;
    return { z: -400 - row * 200, x: side };
  }

  // Max |curve| in the next `count` segments from z — for AI braking.
  curveAhead(z, count) {
    const n = this.segments.length;
    const start = wrap(Math.floor(z / CONFIG.SEGMENT_LENGTH), n);
    let m = 0;
    for (let i = 0; i < count; i++) {
      const c = Math.abs(this.segments[(start + i) % n].curve);
      if (c > m) m = c;
    }
    return m;
  }
}
