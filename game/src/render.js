// Pseudo-3D renderer for Sunset Ridge GP 3D (OutRun-style).
// The road is a list of segments projected with perspective division
// (scale = cameraDepth / z) and drawn far-to-near; roadside sprites and
// rival cars are drawn inline at their segment so the painter's order is
// right. The sky, sun and mountain ridges are parallax layers. Everything
// is drawn from code — no images, no network. No Math.random anywhere:
// every decorative shape comes from a seeded ridge function or the frame
// counter, so a staged screenshot is reproducible.
import { CONFIG } from './config.js';
import { SCREENS } from './world.js';
import { drawSpeedLines } from './particles.js';
import { clamp, wrap } from './random.js';

const W = CONFIG.VIEW_W;
const H = CONFIG.VIEW_H;
const SEG_LEN = CONFIG.SEGMENT_LENGTH;
const ROAD_W = CONFIG.ROAD_WIDTH;
const DRAW = CONFIG.DRAW_DISTANCE;
const CAM_H = CONFIG.CAMERA_HEIGHT;
const CAM_D = CONFIG.CAMERA_DEPTH;
const PLAYER_Z = CAM_H * CAM_D; // camera-to-player distance (882)

function fmtTime(ms) {
  if (!ms) return '--:--.-';
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const t = Math.floor((ms % 1000) / 100);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${t}`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function polygon(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.lineTo(x4, y4);
  ctx.closePath();
  ctx.fill();
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.skyOffset = 0; // parallax accumulator (grows with total turning)
  }

  project(p, cameraX, cameraY, cameraZ) {
    p.camera.x = (p.world.x || 0) - cameraX;
    p.camera.y = (p.world.y || 0) - cameraY;
    p.camera.z = (p.world.z || 0) - cameraZ;
    p.screen.scale = CAM_D / p.camera.z;
    p.screen.x = Math.round(W / 2 + p.screen.scale * p.camera.x * (W / 2));
    p.screen.y = Math.round(H / 2 - p.screen.scale * p.camera.y * (H / 2));
    p.screen.w = Math.round(p.screen.scale * ROAD_W * (W / 2));
  }

  render(world) {
    const ctx = this.ctx;
    const p = world.player;
    const speedPercent = p.speed / CONFIG.MAX_SPEED;
    // Parallax follows the road's total turning (bounded, so the sun stays framed).
    const baseSeg = world.track.findSegment(p.z);
    this.skyOffset += baseSeg.curve * speedPercent * 0.9;
    this.skyOffset = clamp(this.skyOffset, -900, 900);

    this.drawRace(world);

    // Speed lines go under the HUD/overlays: they convey speed at the
    // screen edges, but must not streak across the HUD panels or the
    // countdown text (a streak over "LAP 2/3" reads as a defect).
    if (world.screen === SCREENS.RACE || world.screen === SCREENS.COUNTDOWN) {
      drawSpeedLines(ctx, speedPercent, W, H, world.frame);
    }

    if (world.screen === SCREENS.TITLE) this.drawTitle(world);
    else if (world.screen === SCREENS.COUNTDOWN) this.drawCountdown(world);
    else if (world.screen === SCREENS.OVER) this.drawResults(world);
    else {
      this.drawHUD(world);
      if (world.events.bestLap) this.drawBanner('★ BEST LAP! ★');
      if (p.offroad) this.drawBanner('OFF TRACK — SLOW!');
    }
  }

  // ---- background: sky, sun, mountain ridges (parallax) ----

  drawSky(world) {
    const ctx = this.ctx;
    const P = CONFIG.PALETTE;
    const g = ctx.createLinearGradient(0, 0, 0, H * 0.62);
    g.addColorStop(0, P.skyTop);
    g.addColorStop(0.38, P.skyMid);
    g.addColorStop(0.62, P.skyLow);
    g.addColorStop(0.85, P.horizon);
    g.addColorStop(1, '#ffd98a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H * 0.62);
    // Valley floor below the horizon (covered by road bands, but safe).
    ctx.fillStyle = P.valleyDark;
    ctx.fillRect(0, H * 0.62, W, H * 0.38);

    // Big low sun, drifting gently with the parallax.
    const sunX = W * 0.68 + this.skyOffset * 0.12;
    const sunY = H * 0.30;
    const glow = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 240);
    glow.addColorStop(0, 'rgba(255,157,46,0.85)');
    glow.addColorStop(0.45, 'rgba(255,157,46,0.28)');
    glow.addColorStop(1, 'rgba(255,157,46,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 240, sunY - 240, 480, 480);
    ctx.fillStyle = P.sunCore;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 92, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = P.sunGlow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 96, 0, Math.PI * 2);
    ctx.globalAlpha = 0.35;
    ctx.fill();
    ctx.globalAlpha = 1;

    // Mountain ridges: periodic sine ridges so they tile seamlessly.
    this.drawRidge(0.16, 150, CONFIG.PALETTE.mountainFar, 3, 0.9);
    this.drawRidge(0.34, 110, CONFIG.PALETTE.mountainNear, 5, 1.4);

    // A few birds high over the ridge — a small, living detail.
    this.drawBirds();
  }

  // Bird silhouettes at fixed seeded positions (deterministic, so a
  // staged screenshot is reproducible). Subtle: dark against the sky.
  drawBirds() {
    const ctx = this.ctx;
    const birds = [
      { x: 0.14, y: 0.10, s: 1.0 },
      { x: 0.23, y: 0.16, s: 0.8 },
      { x: 0.34, y: 0.08, s: 1.1 },
      { x: 0.52, y: 0.13, s: 0.9 },
      { x: 0.86, y: 0.09, s: 1.0 },
      { x: 0.94, y: 0.17, s: 0.75 },
    ];
    ctx.save();
    ctx.strokeStyle = 'rgba(46,26,62,0.85)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (const b of birds) {
      const cx = b.x * W + this.skyOffset * 0.05;
      const cy = b.y * H;
      const w = 18 * b.s;
      const h = 6 * b.s;
      ctx.beginPath();
      ctx.moveTo(cx - w / 2, cy);
      ctx.quadraticCurveTo(cx - w * 0.15, cy - h, cx, cy);
      ctx.quadraticCurveTo(cx + w * 0.15, cy - h, cx + w / 2, cy);
      ctx.stroke();
    }
    ctx.restore();
  }

  // One ridge layer: a sine-sum silhouette, offset by parallax, drawn twice
  // for a seamless wrap across the screen.
  drawRidge(parallax, baseH, color, waves, amp) {
    const ctx = this.ctx;
    const off = ((this.skyOffset * parallax) % 2560 + 2560) % 2560;
    const baseY = H * 0.56;
    const ridge = (x) => {
      const t = (x / 2560) * Math.PI * 2;
      // Pointed peaks (1 - |sin|) read as mountains; smooth sines read as hills.
      const peak1 = 1 - Math.abs(Math.sin(t * waves + 1.3));
      const peak2 = 1 - Math.abs(Math.sin(t * (waves + 2) + 2.1));
      return baseY - baseH * (0.3 + 0.7 * (0.6 * peak1 + 0.4 * peak2)) * amp
        - 22 * Math.sin(t * (waves + 3) + 0.7);
    };
    ctx.fillStyle = color;
    for (const start of [-off, -off + 2560]) {
      ctx.beginPath();
      ctx.moveTo(start, H * 0.66);
      for (let x = 0; x <= 2560; x += 40) ctx.lineTo(start + x, ridge(x));
      ctx.lineTo(start + 2560, H * 0.66);
      ctx.closePath();
      ctx.fill();
    }
  }

  // ---- the road, far to near ----
  //
  // Two passes. Pass 1 draws the road bands near→far (each band tiles
  // above the previous one). Pass 2 draws sprites, rivals and dust for
  // the visible segments in REVERSE (far→near). The two passes matter:
  // a car drawn inline during pass 1 would be painted over by the
  // narrower, higher road bands drawn after it — a rival 860 units ahead
  // came out invisible that way, its body hidden under the asphalt.

  drawRace(world) {
    const ctx = this.ctx;
    const track = world.track;
    const p = world.player;
    const N = track.segments.length;
    const trackLength = track.length;
    // Camera z must live in [0, trackLength): the player sits on the grid at
    // z = -1000, and the classic looped-segment math only works normalised.
    const position = wrap(p.z, trackLength);

    this.drawSky(world);

    const baseSegment = track.findSegment(position);
    const basePercent = ((position % SEG_LEN) + SEG_LEN) % SEG_LEN / SEG_LEN;
    const playerSegment = track.findSegment(position + PLAYER_Z);
    const playerPercent = ((position + PLAYER_Z) % SEG_LEN + SEG_LEN) % SEG_LEN / SEG_LEN;
    const playerY = playerSegment.p1.world.y + (playerSegment.p2.world.y - playerSegment.p1.world.y) * playerPercent;

    // Assign every car to its segment so rivals render inline, far-to-near.
    for (const s of track.segments) s.cars.length = 0;
    for (let i = 1; i < world.cars.length; i++) {
      const car = world.cars[i];
      track.findSegment(car.z).cars.push(car);
    }

    // Pass 1: road bands, near to far; remember the visible segments.
    const visible = [];
    let maxy = H;
    let x = 0;
    let dx = -(baseSegment.curve * basePercent);
    for (let n = 0; n < DRAW; n++) {
      const segment = track.segments[(baseSegment.index + n) % N];
      const looped = segment.index < baseSegment.index;
      const fog = 1 - Math.exp(-((n / DRAW) ** 2) * 3.2);
      this.project(segment.p1, p.x * ROAD_W - x, playerY + CAM_H, position - (looped ? trackLength : 0));
      this.project(segment.p2, p.x * ROAD_W - x - dx, playerY + CAM_H, position - (looped ? trackLength : 0));
      x += dx;
      dx += segment.curve;
      if (segment.p1.camera.z <= CAM_D || segment.p2.screen.y >= segment.p1.screen.y || segment.p2.screen.y >= maxy) continue;
      this.drawRoadBand(segment, fog);
      visible.push({ segment, fog });
      maxy = segment.p1.screen.y;
    }

    // Pass 2: sprites, rivals and dust for the visible segments, far→near.
    for (let i = visible.length - 1; i >= 0; i--) {
      const { segment, fog } = visible[i];
      for (const sprite of segment.sprites) this.drawSprite(sprite, segment, fog);
      for (const car of segment.cars) this.drawRivalCar(car, segment, fog, trackLength);
      this.drawDust(segment, world);
    }

    // The player car is the camera: fixed at the bottom, big, tilted by steering.
    this.drawPlayerCar(world);
  }

  drawRoadBand(segment, fog) {
    const ctx = this.ctx;
    const P = CONFIG.PALETTE;
    const x1 = segment.p1.screen.x, y1 = segment.p1.screen.y, w1 = segment.p1.screen.w;
    const x2 = segment.p2.screen.x, y2 = segment.p2.screen.y, w2 = segment.p2.screen.w;
    const band = segment.index % 2 === 0;
    // Valley grass, full width.
    polygon(ctx, 0, y2, W, y2, W, y1, 0, y1, band ? P.valley : P.valleyDark);
    // Rumble strips.
    polygon(ctx, x1 - w1 * 1.18, y1, x1 + w1 * 1.18, y1, x2 + w2 * 1.18, y2, x2 - w2 * 1.18, y2,
      band ? P.rumbleRed : P.rumbleWhite);
    // Asphalt.
    polygon(ctx, x1 - w1, y1, x1 + w1, y1, x2 + w2, y2, x2 - w2, y2,
      band ? P.asphalt : P.asphaltDark);
    // Centre dashed line.
    if (segment.index % 3 === 0) {
      const lw1 = Math.max(1, w1 * 0.02), lw2 = Math.max(1, w2 * 0.02);
      polygon(ctx, x1 - lw1, y1, x1 + lw1, y1, x2 + lw2, y2, x2 - lw2, y2, P.lineWhite);
    }
    // Golden-hour haze over the whole band.
    if (fog > 0.02) {
      ctx.save();
      ctx.globalAlpha = fog * 0.5;
      polygon(ctx, 0, y2, W, y2, W, y1, 0, y1, '#ffb347');
      ctx.restore();
    }
  }

  // ---- roadside sprites (all vector, all seeded) ----

  drawSprite(sprite, segment, fog) {
    const ctx = this.ctx;
    const P = CONFIG.PALETTE;
    const scale = segment.p1.screen.scale;
    if (scale <= 0) return;
    const sx = segment.p1.screen.x + sprite.offset * segment.p1.screen.w;
    const sy = segment.p1.screen.y;
    const s = sprite.scale || 1;
    ctx.save();
    ctx.globalAlpha = 1 - fog * 0.55;
    if (sprite.type === 'pine') {
      const h = segment.p1.screen.w * 1.15 * s;
      const w = h * 0.42;
      if (h < 3) { ctx.restore(); return; }
      // Trunk + three stacked triangles, warm rim on the sun side.
      ctx.fillStyle = '#4a3220';
      ctx.fillRect(sx - w * 0.04, sy - h * 0.22, w * 0.08, h * 0.22);
      ctx.fillStyle = P.pine;
      for (let i = 0; i < 3; i++) {
        const ty = sy - h * (0.18 + i * 0.27);
        const tw = w * (1 - i * 0.26);
        ctx.beginPath();
        ctx.moveTo(sx, ty - h * 0.3);
        ctx.lineTo(sx - tw / 2, ty);
        ctx.lineTo(sx + tw / 2, ty);
        ctx.closePath();
        ctx.fill();
      }
    } else if (sprite.type === 'rock') {
      const r = segment.p1.screen.w * 0.16 * s;
      if (r < 2) { ctx.restore(); return; }
      ctx.fillStyle = P.rock;
      ctx.beginPath();
      ctx.moveTo(sx - r, sy);
      ctx.lineTo(sx - r * 0.6, sy - r * 0.9);
      ctx.lineTo(sx + r * 0.5, sy - r * 1.1);
      ctx.lineTo(sx + r, sy);
      ctx.closePath();
      ctx.fill();
    } else if (sprite.type === 'board') {
      const bw = segment.p1.screen.w * 0.9;
      const bh = bw * 0.32;
      if (bw < 8) { ctx.restore(); return; }
      ctx.fillStyle = '#241a10';
      ctx.fillRect(sx - bw / 2, sy - bh * 2.4, bw, bh);
      ctx.fillStyle = '#ffb347';
      ctx.font = `bold ${Math.max(6, bh * 0.42)}px Arial`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sprite.text, sx, sy - bh * 1.9);
      ctx.fillStyle = '#4a3220';
      ctx.fillRect(sx - bw * 0.06, sy - bh * 1.4, bw * 0.05, bh * 1.4);
      ctx.fillRect(sx + bw * 0.02, sy - bh * 1.4, bw * 0.05, bh * 1.4);
    } else if (sprite.type === 'gantry') {
      const gw = segment.p1.screen.w * 2.4;
      const gh = gw * 0.16;
      if (gw < 10) { ctx.restore(); return; }
      ctx.fillStyle = '#1c1c22';
      ctx.fillRect(sx - gw / 2, sy - gh * 4.4, gw * 0.05, gh * 4.4);
      ctx.fillRect(sx + gw / 2 - gw * 0.05, sy - gh * 4.4, gw * 0.05, gh * 4.4);
      // Checkered banner.
      const cols = 14;
      const cw = gw / cols;
      for (let i = 0; i < cols; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#f2efe4' : '#141414';
        ctx.fillRect(sx - gw / 2 + i * cw, sy - gh * 4.4, cw, gh);
      }
      ctx.fillStyle = '#ffb347';
      ctx.font = `bold ${Math.max(6, gh * 0.5)}px Arial`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SUNSET RIDGE GP', sx, sy - gh * 5.2);
    } else if (sprite.type === 'stand') {
      const sw = segment.p1.screen.w * 1.1;
      const sh = sw * 0.42;
      if (sw < 8) { ctx.restore(); return; }
      // Tiered grandstand: dark base, a warm roof lip that catches the
      // sun, tier dividers, and the crowd in three seated rows (not a
      // flat wall of confetti dots).
      ctx.fillStyle = '#2a1e12';
      ctx.fillRect(sx - sw / 2, sy - sh, sw, sh);
      ctx.fillStyle = '#ffb347';
      ctx.fillRect(sx - sw / 2, sy - sh, sw, Math.max(1, sh * 0.05));
      ctx.fillStyle = '#4a3520';
      ctx.fillRect(sx - sw / 2, sy - sh * 0.66, sw, Math.max(1, sh * 0.04));
      ctx.fillRect(sx - sw / 2, sy - sh * 0.36, sw, Math.max(1, sh * 0.04));
      // Crowd in three seated rows, seeded by segment index so they never move.
      const rngSeed = segment.index * 7919 + (sprite.offset < 0 ? 3 : 7);
      const colors = ['#d8d4c8', '#ffd23e', '#ff8a7a', '#9ecfff', '#c9b8e8'];
      for (let row = 0; row < 3; row++) {
        const ry = sy - sh * (0.82 - row * 0.28);
        for (let i = 0; i < 13; i++) {
          const k = row * 13 + i;
          const hx = Math.sin(rngSeed * 127.1 + k * 311.7) * 43758.5453;
          const f1 = hx - Math.floor(hx);
          const hy = Math.sin(rngSeed * 269.5 + k * 183.3) * 28001.193;
          const f2 = hy - Math.floor(hy);
          ctx.fillStyle = colors[k % 5];
          ctx.fillRect(sx - sw / 2 + (0.04 + f1 * 0.9) * sw, ry + f2 * sh * 0.08, Math.max(1, sw * 0.011), Math.max(1, sh * 0.07));
        }
      }
    }
    ctx.restore();
  }

  drawDust(segment, world) {
    const ctx = this.ctx;
    const trackLength = world.track.length;
    for (const puff of world.particles.puffs) {
      const pz = wrap(puff.z, trackLength);
      if (pz < segment.p1.world.z || pz >= segment.p2.world.z) continue;
      const t = (pz - segment.p1.world.z) / SEG_LEN;
      const sx = segment.p1.screen.x + (segment.p2.screen.x - segment.p1.screen.x) * t
        + puff.x * (segment.p1.screen.w + (segment.p2.screen.w - segment.p1.screen.w) * t);
      const sy = segment.p1.screen.y + (segment.p2.screen.y - segment.p1.screen.y) * t;
      const r = Math.max(2, puff.size * segment.p1.screen.scale * 0.9);
      const a = (1 - puff.age / puff.life) * 0.4;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = '#d8c49a';
      ctx.beginPath();
      ctx.arc(sx, sy - r * 0.4, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // ---- cars: one vector rear-view car, drawn at any scale ----

  drawCarShape(ctx, cx, bottomY, w, color, dark, number, opts) {
    const { tilt = 0, brake = false, flame = false, frame = 0 } = opts;
    const h = w * 0.54;
    ctx.save();
    ctx.translate(cx, bottomY);
    ctx.rotate(tilt);
    // Ground shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(0, -h * 0.02, w * 0.52, h * 0.07, 0, 0, Math.PI * 2);
    ctx.fill();
    // Rear wheels.
    ctx.fillStyle = '#141414';
    ctx.fillRect(-w * 0.48, -h * 0.3, w * 0.13, h * 0.3);
    ctx.fillRect(w * 0.35, -h * 0.3, w * 0.13, h * 0.3);
    // Main body: wide at the bottom, narrower at the roof.
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-w * 0.5, -h * 0.08);
    ctx.lineTo(-w * 0.44, -h * 0.62);
    ctx.lineTo(-w * 0.34, -h * 0.82);
    ctx.lineTo(w * 0.34, -h * 0.82);
    ctx.lineTo(w * 0.44, -h * 0.62);
    ctx.lineTo(w * 0.5, -h * 0.08);
    ctx.closePath();
    ctx.fill();
    // Roof + rear window.
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.moveTo(-w * 0.32, -h * 0.8);
    ctx.lineTo(w * 0.32, -h * 0.8);
    ctx.lineTo(w * 0.26, -h * 0.58);
    ctx.lineTo(-w * 0.26, -h * 0.58);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#101418';
    ctx.beginPath();
    ctx.moveTo(-w * 0.28, -h * 0.78);
    ctx.lineTo(w * 0.28, -h * 0.78);
    ctx.lineTo(w * 0.23, -h * 0.6);
    ctx.lineTo(-w * 0.23, -h * 0.6);
    ctx.closePath();
    ctx.fill();
    // Sky reflection streak on the window (short, top-left, subtle).
    ctx.strokeStyle = 'rgba(255,179,71,0.55)';
    ctx.lineWidth = Math.max(1, w * 0.012);
    ctx.beginPath();
    ctx.moveTo(-w * 0.2, -h * 0.66);
    ctx.lineTo(-w * 0.08, -h * 0.75);
    ctx.stroke();
    // Spoiler with end plates + struts to the roof.
    ctx.fillStyle = dark;
    ctx.fillRect(-w * 0.56, -h * 0.98, w * 1.12, h * 0.07);
    ctx.fillRect(-w * 0.56, -h * 0.98, w * 0.05, h * 0.22);
    ctx.fillRect(w * 0.51, -h * 0.98, w * 0.05, h * 0.22);
    ctx.fillRect(-w * 0.24, -h * 0.92, w * 0.05, h * 0.12);
    ctx.fillRect(w * 0.19, -h * 0.92, w * 0.05, h * 0.12);
    // Tail lights (bright under braking).
    ctx.fillStyle = brake ? '#ff3b2a' : '#c22e14';
    if (brake) {
      ctx.shadowColor = '#ff3b2a';
      ctx.shadowBlur = w * 0.06;
    }
    ctx.fillRect(-w * 0.42, -h * 0.42, w * 0.2, h * 0.07);
    ctx.fillRect(w * 0.22, -h * 0.42, w * 0.2, h * 0.07);
    ctx.shadowBlur = 0;
    // Diffuser + exhausts.
    ctx.fillStyle = '#1c1c22';
    ctx.fillRect(-w * 0.3, -h * 0.16, w * 0.6, h * 0.1);
    ctx.fillStyle = '#888888';
    ctx.fillRect(-w * 0.2, -h * 0.1, w * 0.06, h * 0.05);
    ctx.fillRect(w * 0.14, -h * 0.1, w * 0.06, h * 0.05);
    if (flame) {
      const fl = (0.5 + 0.5 * Math.sin(frame * 0.9)) * h * 0.22 + h * 0.08;
      ctx.fillStyle = '#ff9d2e';
      ctx.beginPath();
      ctx.moveTo(-w * 0.2, -h * 0.06);
      ctx.lineTo(-w * 0.17, -h * 0.06 + fl);
      ctx.lineTo(-w * 0.14, -h * 0.06);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(w * 0.14, -h * 0.06);
      ctx.lineTo(w * 0.17, -h * 0.06 + fl);
      ctx.lineTo(w * 0.2, -h * 0.06);
      ctx.closePath();
      ctx.fill();
    }
    // Number plate.
    if (w > 60) {
      ctx.fillStyle = '#f2efe4';
      roundRect(ctx, -w * 0.11, -h * 0.4, w * 0.22, h * 0.2, w * 0.02);
      ctx.fill();
      ctx.fillStyle = '#141414';
      ctx.font = `bold ${Math.round(h * 0.16)}px Arial`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(number), 0, -h * 0.29);
    }
    ctx.restore();
  }

  drawRivalCar(car, segment, fog, trackLength) {
    const ctx = this.ctx;
    // Normalise the car's z the same way the camera z is normalised: a car
    // on the grid has a negative z while its segment's world z is ~112000,
    // so the raw difference would place it hundreds of segments away.
    const cz = wrap(car.z, trackLength);
    const t = clamp((cz - segment.p1.world.z) / SEG_LEN, 0, 1);
    const sx = segment.p1.screen.x + (segment.p2.screen.x - segment.p1.screen.x) * t
      + car.x * (segment.p1.screen.w + (segment.p2.screen.w - segment.p1.screen.w) * t);
    const sy = segment.p1.screen.y + (segment.p2.screen.y - segment.p1.screen.y) * t;
    const w = (segment.p1.screen.w + (segment.p2.screen.w - segment.p1.screen.w) * t) * 0.46;
    if (!isFinite(w) || !isFinite(sx) || !isFinite(sy) || w < 4 || w > W * 2 || sy < -50 || sy > H + 50) return;
    ctx.save();
    ctx.globalAlpha = 1 - fog * 0.55;
    this.drawCarShape(ctx, sx, sy, w, car.color, car.dark, car.number, {
      tilt: 0, brake: car.braking, flame: car.throttle && car.speed > 1000, frame: 0,
    });
    ctx.restore();
  }

  drawPlayerCar(world) {
    const p = world.player;
    const ctx = this.ctx;
    const w = 300;
    const cx = W / 2 - p.x * 26;
    const bottomY = H - 26;
    const steer = world.autopilot ? 0 : 0; // tilt from drift + curve below
    const tilt = clamp((p.drifting ? (p.x > 0 ? 1 : -1) * 0.09 : 0) + (world.track.findSegment(p.z).curve * 0.012), -0.12, 0.12);
    this.drawCarShape(ctx, cx, bottomY, w, p.color, p.dark, p.number, {
      tilt,
      brake: p.braking,
      flame: p.throttle && p.speed > 500,
      frame: world.frame,
    });
    void steer;
  }

  // ---- HUD ----

  drawPanel(ctx, x, y, w, h) {
    ctx.fillStyle = 'rgba(10,8,14,0.55)';
    roundRect(ctx, x, y, w, h, 10);
    ctx.fill();
  }

  drawHUD(world) {
    const ctx = this.ctx;
    const p = world.player;
    const kmh = Math.round((p.speed / CONFIG.MAX_SPEED) * 320);
    // Top-left: LAP / POS / TIME / LAST / BEST.
    this.drawPanel(ctx, 16, 14, 250, 108);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px Arial';
    ctx.fillText(`LAP ${Math.min(p.lap, CONFIG.TOTAL_LAPS)}/${CONFIG.TOTAL_LAPS}`, 30, 48);
    ctx.fillStyle = '#ffd23e';
    ctx.fillText(`POS ${p.rank}${['st', 'nd', 'rd'][p.rank - 1] ?? 'th'}/${world.cars.length}`, 150, 48);
    ctx.fillStyle = '#e8e6da';
    ctx.font = '17px Arial';
    ctx.fillText(`TIME ${fmtTime(world.timeMs)}`, 30, 76);
    ctx.fillStyle = '#b8b4a8';
    ctx.font = '15px Arial';
    ctx.fillText(`LAST ${fmtTime(p.lastLapMs)}   BEST ${fmtTime(p.bestLapMs || world.bestLapMs)}`, 30, 100);
    // Bottom-left: speedometer.
    this.drawPanel(ctx, 16, H - 108, 210, 92);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 52px Arial';
    ctx.fillText(String(kmh), 30, H - 42);
    ctx.font = '16px Arial';
    ctx.fillStyle = '#b8b4a8';
    ctx.fillText('km/h', 138, H - 42);
    const frac = p.speed / CONFIG.MAX_SPEED;
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(30, H - 30, 182, 8);
    ctx.fillStyle = frac > 0.85 ? '#ff5533' : '#ffd23e';
    ctx.fillRect(30, H - 30, 182 * frac, 8);
    // Top-right: minimap.
    this.drawMinimap(world);
    // Bottom-right: lap times.
    this.drawPanel(ctx, W - 226, H - 108, 210, 92);
    ctx.fillStyle = '#e8e6da';
    ctx.font = 'bold 15px Arial';
    ctx.fillText('LAP TIMES', W - 212, H - 82);
    ctx.font = '15px Arial';
    ctx.fillStyle = '#b8b4a8';
    p.lapTimes.slice(-3).forEach((t, i) => {
      ctx.fillText(`Lap ${p.lapTimes.length - Math.min(3, p.lapTimes.length) + i + 1}: ${fmtTime(t)}`, W - 212, H - 58 + i * 20);
    });
    if (p.lapTimes.length === 0) ctx.fillText('No lap yet', W - 212, H - 58);
  }

  drawMinimap(world) {
    const ctx = this.ctx;
    const track = world.track;
    const bx = W - 226, by = 14, bw = 210, bh = 108;
    this.drawPanel(ctx, bx, by, bw, bh);
    const { minX, maxX, minZ, maxZ } = track.mapBox;
    const px = (v) => bx + 14 + ((v - minX) / (maxX - minX)) * (bw - 28);
    const pz = (v) => by + 12 + ((v - minZ) / (maxZ - minZ)) * (bh - 24);
    ctx.strokeStyle = '#e8e6da';
    ctx.lineWidth = 2;
    ctx.beginPath();
    track.mapPoints.forEach((pt, i) => {
      if (i === 0) ctx.moveTo(px(pt.x), pz(pt.z));
      else ctx.lineTo(px(pt.x), pz(pt.z));
    });
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 11px Arial';
    ctx.textAlign = 'left';
    ctx.fillText('SUNSET RIDGE', bx + 12, by + 12);
    for (const car of world.cars) {
      const f = (((car.z % track.length) + track.length) % track.length) / track.length;
      const idx = Math.floor(f * track.mapPoints.length) % track.mapPoints.length;
      const pt = track.mapPoints[idx];
      ctx.fillStyle = car === world.player ? '#ffffff' : car.color;
      ctx.beginPath();
      ctx.arc(px(pt.x), pz(pt.z), car === world.player ? 4.5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      if (car === world.player) {
        ctx.strokeStyle = '#ff5533';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px(pt.x), pz(pt.z), 7, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  drawBanner(text) {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = 'bold 26px Arial';
    ctx.textAlign = 'center';
    const w = ctx.measureText(text).width + 44;
    this.drawPanel(ctx, (W - w) / 2, 132, w, 44);
    ctx.fillStyle = '#ffd23e';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, W / 2, 155);
    ctx.restore();
  }

  // ---- screens ----

  drawTitle(world) {
    const ctx = this.ctx;
    ctx.save();
    ctx.textAlign = 'center';
    // Warm dusk wash so the title reads over the road and the stands.
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(30,20,69,0.3)');
    g.addColorStop(0.55, 'rgba(30,20,69,0.2)');
    g.addColorStop(1, 'rgba(30,20,69,0.4)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffb347';
    ctx.font = 'bold 26px Arial';
    ctx.fillText('S U N S E T   R I D G E', W / 2, 150);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 96px Arial';
    ctx.fillText('GRAND PRIX', W / 2, 252);
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 26px Arial';
    ctx.fillText('3 LAPS  •  6 DRIVERS  •  1 SUNSET', W / 2, 300);
    ctx.fillStyle = '#f2efe4';
    ctx.font = 'bold 21px Arial';
    ctx.fillText('DRIFT PHYSICS  •  RUBBER-BAND RIVALS  •  LIVE TIMING', W / 2, 340);
    ctx.fillStyle = '#e8e6da';
    ctx.font = '17px Arial';
    ctx.fillText('Steer with ← → or A / D  •  Accelerate ↑ / W  •  Brake ↓ / S', W / 2, 378);
    ctx.fillText('TURN 1 HAIRPIN  •  S-CURVES  •  SUNSET SWEEPER', W / 2, 404);
    if (Math.floor(world.frame / 30) % 2 === 0) {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 28px Arial';
      ctx.fillText('PRESS ENTER TO RACE', W / 2, 470);
    }
    ctx.restore();
  }

  drawCountdown(world) {
    const ctx = this.ctx;
    const shown = world.countdownShown;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (shown > 0) {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 170px Arial';
      ctx.fillText(String(shown), W / 2, H / 2 - 20);
    } else if (shown === 0) {
      ctx.fillStyle = '#3dff7a';
      ctx.font = 'bold 190px Arial';
      ctx.fillText('GO!', W / 2, H / 2 - 20);
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px Arial';
    ctx.strokeStyle = 'rgba(10,8,14,0.65)';
    ctx.lineWidth = 5;
    ctx.strokeText('Hold ↑ to launch — first to the hairpin wins the corner', W / 2, H / 2 + 110);
    ctx.fillText('Hold ↑ to launch — first to the hairpin wins the corner', W / 2, H / 2 + 110);
    ctx.restore();
  }

  drawResults(world) {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = 'rgba(10,8,14,0.45)';
    ctx.fillRect(0, 0, W, H);
    const pw = 560, ph = 420;
    const px = (W - pw) / 2, py = (H - ph) / 2;
    this.drawPanel(ctx, px, py, pw, ph);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 44px Arial';
    ctx.fillText(world.player.rank === 1 ? 'YOU WIN!' : 'FINISH!', W / 2, py + 62);
    ctx.textAlign = 'left';
    ctx.font = 'bold 20px Arial';
    const order = world.rankCars();
    order.forEach((car, i) => {
      const y = py + 112 + i * 40;
      const gap = car.finishMs - order[0].finishMs;
      ctx.fillStyle = car === world.player ? '#ffd23e' : '#e8e6da';
      ctx.fillText(`${i + 1}.  #${car.number} ${car.name}`, px + 40, y);
      ctx.textAlign = 'right';
      ctx.fillText(gap === 0 ? fmtTime(car.finishMs) : `+${(gap / 1000).toFixed(1)}s`, px + pw - 40, y);
      ctx.textAlign = 'left';
    });
    ctx.fillStyle = '#b8b4a8';
    ctx.font = '17px Arial';
    ctx.fillText(`BEST LAP ${fmtTime(world.player.bestLapMs || world.bestLapMs)}`, px + 40, py + ph - 58);
    if (Math.floor(world.frame / 30) % 2 === 0) {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 22px Arial';
      ctx.textAlign = 'center';
      ctx.fillText('PRESS R TO RACE AGAIN', W / 2, py + ph - 26);
    }
    ctx.restore();
  }
}
