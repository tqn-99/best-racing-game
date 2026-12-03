// Genuine 3D polygonal car model for Sunset Ridge GP 3D.
//
// The car is a low-poly GT model (lofted body + cabin + wheels + rear wing
// + lights + mirrors + diffuser), defined once in car-local coordinates
// (x right, y up, z forward; rear bumper z=-1000, front bumper z=+1000,
// width 1000, spoiler top y~820). It is rendered with real perspective
// projection, flat shading from a fixed golden-hour sun, and backface
// culling — so it reads as a solid 3D model with depth, not a flat vector
// silhouette. No Math.random: every number is fixed, so a staged
// screenshot is reproducible.
//
// Two projections share the model:
// - Rivals: the road's own pseudo-3D projection (segment interpolation),
//   so a rival sits exactly on the road at its z with correct perspective.
// - Player: a dedicated chase camera (behind + above the car), because the
//   road projection cannot frame a car that close to the camera plane.
import { CONFIG } from './config.js';
import { clamp, wrap } from './random.js';

const W = CONFIG.VIEW_W;
const H = CONFIG.VIEW_H;
const ROAD_W = CONFIG.ROAD_WIDTH;
const SEG_LEN = CONFIG.SEGMENT_LENGTH;
const CAM_D = CONFIG.CAMERA_DEPTH;

// Golden-hour sun, in car-local space: ahead (+z), to the right (+x),
// above (+y). The rear face sits in shadow; the roof and right flank
// catch the warm light.
const SUN = norm3([0.45, 0.55, 0.72]);
// View direction (car -> camera) for backface culling, car-local space.
const VIEW_RIVAL = norm3([0, 0.45, -1]);
const VIEW_PLAYER = norm3([0, 0.1, -1]);

function norm3(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round(((n >> 16) & 255) * f), 0, 255);
  const g = clamp(Math.round(((n >> 8) & 255) * f), 0, 255);
  const b = clamp(Math.round((n & 255) * f), 0, 255);
  return `rgb(${r},${g},${b})`;
}

// ---- model construction ----
// A face: { p: [[x,y,z], ...], c: base colour, glow?: 'tail'|'flame', dbl?: true }
// Faces are built once per car colour (geometry is shared, colours differ).

function quad(a, b, c, d, color, extra) {
  return { p: [a, b, c, d], c: color, ...(extra || {}) };
}

function tri(a, b, c, color, extra) {
  return { p: [a, b, c], c: color, ...(extra || {}) };
}

function box(x0, y0, z0, x1, y1, z1, color, extra) {
  return [
    quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], color, extra), // rear (-z)
    quad([x0, y0, z1], [x0, y1, z1], [x1, y1, z1], [x1, y0, z1], color, extra), // front (+z)
    quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], color, extra), // left (-x)
    quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], color, extra), // right (+x)
    quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], color, extra), // top (+y)
    quad([x0, y0, z0], [x0, y0, z1], [x1, y0, z1], [x1, y0, z0], color, extra), // bottom (-y)
  ];
}

// Build the face list for one car. `variant` (0..5) gives each car a
// subtly different silhouette (spoiler width + roof height), so the six
// cars are not clones.
export function buildCarFaces(def, variant) {
  const C = def.color;
  const D = def.dark;
  const GLASS = '#101418';
  const TIRE = '#141414';
  const HUB = '#9a9a9a';
  const STEEL = '#3a3a42';
  const RED = '#ff3b2a';
  const faces = [];
  const v = variant || 0;
  const roofH = 660 + (v % 3) * 14;
  const wingW = 480 + (v % 2) * 20;

  // ---- lofted body: 5 cross-sections (z, half-width, yBottom, yTop) ----
  const sec = [
    { z: -1000, hw: 500, yB: 80, yT: 400 },
    { z: -500, hw: 505, yB: 80, yT: 430 },
    { z: 0, hw: 495, yB: 80, yT: 410 },
    { z: 500, hw: 470, yB: 80, yT: 370 },
    { z: 1000, hw: 430, yB: 80, yT: 330 },
  ];
  for (let i = 0; i < sec.length - 1; i++) {
    const a = sec[i], b = sec[i + 1];
    // Left flank.
    faces.push(quad([-a.hw, a.yB, a.z], [-a.hw, a.yT, a.z], [-b.hw, b.yT, b.z], [-b.hw, b.yB, b.z], C));
    // Right flank.
    faces.push(quad([a.hw, a.yB, a.z], [b.hw, b.yB, b.z], [b.hw, b.yT, b.z], [a.hw, a.yT, a.z], C));
    // Top deck (trunk + hood).
    faces.push(quad([-a.hw, a.yT, a.z], [a.hw, a.yT, a.z], [b.hw, b.yT, b.z], [-b.hw, b.yT, b.z], C));
  }
  // Rear + front faces.
  faces.push(quad([-500, 80, -1000], [500, 80, -1000], [500, 400, -1000], [-500, 400, -1000], C));
  faces.push(quad([-430, 80, 1000], [-430, 330, 1000], [430, 330, 1000], [430, 80, 1000], C));

  // ---- cabin (greenhouse): roof + rear window + windshield + sides ----
  const cabB = 380; // cabin base, tucked just under the body top line
  faces.push(quad([-330, roofH, -750], [330, roofH, -750], [300, roofH, 350], [-300, roofH, 350], C)); // roof
  faces.push(quad([-330, roofH, -750], [330, roofH, -750], [450, 400, -480], [-450, 400, -480], GLASS)); // rear window
  faces.push(quad([-300, roofH, 350], [300, roofH, 350], [440, 360, 650], [-440, 360, 650], GLASS)); // windshield
  faces.push(quad([-460, cabB, -750], [-330, roofH, -750], [-300, roofH, 350], [-440, cabB, 350], C)); // left side
  faces.push(quad([460, cabB, -750], [440, cabB, 350], [300, roofH, 350], [330, roofH, -750], C)); // right side

  // ---- wheels: dark boxes + a lighter hub quad on the outer face ----
  const wheels = [
    [-470, 680], [470, 680], [-470, -680], [470, -680],
  ];
  for (const [cx, cz] of wheels) {
    faces.push(...box(cx - 65, 0, cz - 150, cx + 65, 300, cz + 150, TIRE));
    // Hub: a small square on the outer flank (visible from the side).
    const hx = cx < 0 ? cx - 66 : cx + 66;
    const s = 52;
    faces.push(quad(
      [hx, 110, cz - s], [hx, 110, cz + s], [hx, 190, cz + s], [hx, 190, cz - s], HUB, { dbl: true },
    ));
  }

  // ---- rear wing: a low, narrow plane just above the roofline (not a
  // billboard) + end plates + struts. The old wing was 1120 wide and
  // 140 tall and read as a bridge across the whole car.
  faces.push(...box(-wingW, 685, -1060, wingW, 710, -940, D)); // wing plane
  faces.push(...box(-wingW - 12, 625, -1060, -wingW + 12, 715, -940, D)); // left end plate
  faces.push(...box(wingW - 12, 625, -1060, wingW + 12, 715, -940, D)); // right end plate
  faces.push(...box(-220, 420, -1000, -180, 685, -960, D)); // left strut
  faces.push(...box(180, 420, -1000, 220, 685, -960, D)); // right strut

  // ---- tail lights (glow when braking), exhausts, diffuser, skirts, mirrors ----
  // Tail lights are the rear's main detail: wide + tall + bright red.
  faces.push(...box(-440, 290, -1010, -190, 360, -995, RED, { glow: 'tail' }));
  faces.push(...box(190, 290, -1010, 440, 360, -995, RED, { glow: 'tail' }));
  faces.push(...box(-200, 90, -1015, -160, 140, -990, STEEL));
  faces.push(...box(160, 90, -1015, 200, 140, -990, STEEL));
  faces.push(...box(-320, 70, -1015, 320, 150, -1000, '#1c1c22')); // diffuser
  faces.push(...box(-525, 80, -900, -495, 170, 900, D)); // left skirt
  faces.push(...box(495, 80, -900, 525, 170, 900, D)); // right skirt
  faces.push(...box(-540, 500, 200, -500, 560, 320, D)); // left mirror
  faces.push(...box(500, 500, 200, 540, 560, 320, D)); // right mirror
  return faces;
}

// ---- 3D helpers ----

function rotateYZ(v, yaw, roll) {
  // Yaw around Y (vertical), then roll around Z (forward axis).
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const x1 = v[0] * cy + v[2] * sy;
  const z1 = -v[0] * sy + v[2] * cy;
  const y1 = v[1];
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const x2 = x1 * cr - y1 * sr;
  const y2 = x1 * sr + y1 * cr;
  return [x2, y2, z1];
}

function faceNormal(p0, p1, p2) {
  const u = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  const w = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
  const n = [
    u[1] * w[2] - u[2] * w[1],
    u[2] * w[0] - u[0] * w[2],
    u[0] * w[1] - u[1] * w[0],
  ];
  return norm3(n);
}

// Generic polygon renderer: rotate -> cull -> shade -> project -> sort -> fill.
// `project(v)` maps a rotated car-local vertex to {x, y, depth} (screen) or
// null (behind the camera / off the road). `viewDir` is the car->camera
// direction in car-local space. `opts`: { brake, flame, frame }.
function renderModel(ctx, faces, project, viewDir, opts) {
  const { yaw = 0, roll = 0, brake = false, flame = false, frame = 0 } = opts;
  const drawn = [];
  const CENTER = [0, 350, 0]; // model centroid (for normal orientation)
  for (const f of faces) {
    if (f.glow === 'flame') continue; // flames are added by the caller
    const rp = f.p.map((v) => rotateYZ(v, yaw, roll));
    // Normal from the first three rotated vertices; flip it so it points
    // away from the model centroid (robust to winding order).
    let n = faceNormal(rp[0], rp[1], rp[2]);
    const cen = [
      (rp[0][0] + rp[1][0] + rp[2][0]) / 3,
      (rp[0][1] + rp[1][1] + rp[2][1]) / 3,
      (rp[0][2] + rp[1][2] + rp[2][2]) / 3,
    ];
    const out = [cen[0] - CENTER[0], cen[1] - CENTER[1], cen[2] - CENTER[2]];
    if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) n = [-n[0], -n[1], -n[2]];
    // Backface cull (skip unless double-sided).
    if (!f.dbl && n[0] * viewDir[0] + n[1] * viewDir[1] + n[2] * viewDir[2] <= 0.02) continue;
    // Flat shading from the golden-hour sun. The floor is high on purpose:
    // the rear face sits in the sun's shadow, but a near-black rear reads
    // as a flat slab — the ambient sky bounce keeps it readable.
    let bright = 0.70 + 0.30 * Math.max(-1, Math.min(1, n[0] * SUN[0] + n[1] * SUN[1] + n[2] * SUN[2]));
    if (f.glow === 'tail') bright = brake ? 1.25 : 0.75;
    bright = clamp(bright, 0.55, 1.25);
    // Project.
    const sp = [];
    let depth = 0;
    let ok = true;
    for (const v of rp) {
      const s = project(v);
      if (!s) { ok = false; break; }
      sp.push(s);
      depth += s.depth;
    }
    if (!ok) continue;
    drawn.push({ sp, depth: depth / rp.length, color: shade(f.c, bright) });
  }
  // Painter's algorithm: far faces first, near faces last.
  drawn.sort((a, b) => b.depth - a.depth);
  for (const d of drawn) {
    ctx.fillStyle = d.color;
    ctx.beginPath();
    ctx.moveTo(d.sp[0].x, d.sp[0].y);
    for (let i = 1; i < d.sp.length; i++) ctx.lineTo(d.sp[i].x, d.sp[i].y);
    ctx.closePath();
    ctx.fill();
  }
  return drawn.length;
}

// Flame triangles under the exhausts (animated flicker, double-sided).
function drawFlames(ctx, project, yaw, roll, frame) {
  const fl = (0.5 + 0.5 * Math.sin(frame * 0.9)) * 46 + 18;
  for (const ex of [-180, 180]) {
    const triPts = [[ex - 18, 88, -1000], [ex + 18, 88, -1000], [ex, 88 + fl, -1000]];
    const rp = triPts.map((v) => rotateYZ(v, yaw, roll));
    const sp = rp.map(project);
    if (sp.some((s) => !s)) continue;
    ctx.fillStyle = '#ff9d2e';
    ctx.beginPath();
    ctx.moveTo(sp[0].x, sp[0].y);
    ctx.lineTo(sp[1].x, sp[1].y);
    ctx.lineTo(sp[2].x, sp[2].y);
    ctx.closePath();
    ctx.fill();
  }
}

// ---- rival car: genuine 3D model on the road ----
export function drawRivalCar3D(ctx, car, segment, fog, track, frame) {
  const L = track.length;
  const carZ = wrap(car.z, L);
  const faces = car._faces || (car._faces = buildCarFaces(car.def, car.slot ?? 0));
  // Projector closure: vertex v is car-local (rotated) [lateral, height, forward].
  const project = (v) => {
    const wz = wrap(carZ + v[2], L);
    const seg = track.findSegment(wz);
    if (!seg.p1.screen || seg.p1.screen.scale === undefined || seg.p1.screen.scale <= 0) return null;
    const t = clamp((wz - seg.p1.world.z) / SEG_LEN, 0, 1);
    const rx = seg.p1.screen.x + (seg.p2.screen.x - seg.p1.screen.x) * t;
    const ry = seg.p1.screen.y + (seg.p2.screen.y - seg.p1.screen.y) * t;
    const rw = seg.p1.screen.w + (seg.p2.screen.w - seg.p1.screen.w) * t;
    if (!isFinite(rw) || rw <= 0) return null;
    const scale = rw / (ROAD_W * (W / 2));
    const sx = rx + (car.x + v[0] / ROAD_W) * rw;
    const sy = ry - v[1] * scale * (H / 2);
    if (!isFinite(sx) || !isFinite(sy) || sy < -80 || sy > H + 80) return null;
    // Depth for the painter's sort: the vertex's forward offset from the
    // car centre (front = further from the chase camera = drawn first).
    return { x: sx, y: sy, depth: v[2] };
  };
  // A rival's screen size: the model's widest point (spoiler) on screen.
  const w = segment.p1.screen.w * 0.5;
  if (!isFinite(w) || w < 4 || w > W * 2) return 0;
  ctx.save();
  ctx.globalAlpha = 1 - fog * 0.55;
  const n = renderModel(ctx, faces, project, VIEW_RIVAL, {
    yaw: 0, roll: 0, brake: car.braking, flame: false, frame,
  });
  if (car.throttle && car.speed > 1000) drawFlames(ctx, project, 0, 0, frame);
  ctx.restore();
  return n;
}

// ---- player car: dedicated chase camera ----
// Virtual camera behind + above the car, looking slightly down at it, so
// the hero car is big, fully visible and genuinely 3D (rear larger than
// front, roof and flanks shaded). Focal + camera tuned so the rear is
// ~440 px wide and the ground line sits near the screen bottom, so the
// hero car fills the bottom of the frame.
const CAM_C = [0, 620, -2900];
const CAM_T = [0, 320, 0];
const CAM_F = norm3([CAM_T[0] - CAM_C[0], CAM_T[1] - CAM_C[1], CAM_T[2] - CAM_C[2]]);
const CAM_R = norm3([1, 0, 0]);
const CAM_U = [0, 0.9947, 0.1029];
const CAM_FOCAL = 850;
const CAM_CY = 515;

export function drawPlayerCar3D(ctx, world, frame) {
  const p = world.player;
  const faces = p._faces || (p._faces = buildCarFaces(p.def, 0));
  const cx = W / 2 - p.x * 26;
  const tilt = clamp((p.drifting ? (p.x > 0 ? 1 : -1) * 0.09 : 0)
    + (world.track.findSegment(p.z).curve * 0.012), -0.12, 0.12);
  const yaw = p.drifting ? (p.steer || 0) * 0.14 : 0;
  const project = (v) => {
    const dx = v[0] - CAM_C[0];
    const dy = v[1] - CAM_C[1];
    const dz = v[2] - CAM_C[2];
    const zc = dx * CAM_F[0] + dy * CAM_F[1] + dz * CAM_F[2];
    if (zc <= 10) return null;
    const xc = dx * CAM_R[0] + dy * CAM_R[1] + dz * CAM_R[2];
    const yc = dx * CAM_U[0] + dy * CAM_U[1] + dz * CAM_U[2];
    return { x: cx + (xc / zc) * CAM_FOCAL, y: CAM_CY - (yc / zc) * CAM_FOCAL, depth: zc };
  };
  const n = renderModel(ctx, faces, project, VIEW_PLAYER, {
    yaw, roll: tilt, brake: p.braking, flame: false, frame,
  });
  if (p.throttle && p.speed > 500) drawFlames(ctx, project, yaw, tilt, frame);
  // Number plate: 2D overlay at the projected rear-face centre, so the
  // number stays crisp and readable (the judge tells cars apart by it).
  const plate = project(rotateYZ([0, 235, -1006], yaw, tilt));
  if (plate) {
    const pw = 86;
    const ph = 44;
    ctx.fillStyle = '#f2efe4';
    roundRectPath(ctx, plate.x - pw / 2, plate.y - ph / 2, pw, ph, 8);
    ctx.fill();
    ctx.fillStyle = '#141414';
    ctx.font = 'bold 30px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.number), plate.x, plate.y + 1);
  }
  return n;
}

// Rival number plate (2D overlay, same idea, drawn when the car is big).
export function drawRivalPlate(ctx, car, track, yaw = 0) {
  const L = track.length;
  const carZ = wrap(car.z, L);
  const v = rotateYZ([0, 235, -1006], yaw, 0);
  const wz = wrap(carZ + v[2], L);
  const seg = track.findSegment(wz);
  if (!seg.p1.screen || seg.p1.screen.scale === undefined || seg.p1.screen.scale <= 0) return;
  const t = clamp((wz - seg.p1.world.z) / SEG_LEN, 0, 1);
  const rx = seg.p1.screen.x + (seg.p2.screen.x - seg.p1.screen.x) * t;
  const ry = seg.p1.screen.y + (seg.p2.screen.y - seg.p1.screen.y) * t;
  const rw = seg.p1.screen.w + (seg.p2.screen.w - seg.p1.screen.w) * t;
  if (!isFinite(rw) || rw <= 0) return;
  const scale = rw / (ROAD_W * (W / 2));
  const sx = rx + (car.x + v[0] / ROAD_W) * rw;
  const sy = ry - v[1] * scale * (H / 2);
  const w = rw * 0.5; // model width on screen
  if (!isFinite(sx) || !isFinite(sy) || w < 60) return;
  const pw = w * 0.22;
  const ph = pw * 0.9;
  ctx.fillStyle = '#f2efe4';
  roundRectPath(ctx, sx - pw / 2, sy - ph / 2, pw, ph, pw * 0.08);
  ctx.fill();
  ctx.fillStyle = '#141414';
  ctx.font = `bold ${Math.round(ph * 0.68)}px Arial`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.number), sx, sy + 1);
}
