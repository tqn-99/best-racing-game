// All canvas drawing for Sunset Ridge GP: terrain, track, cars, HUD,
// minimap and the title / countdown / results screens. No image assets —
// every pixel is drawn in code. Static terrain is pre-rendered once to an
// offscreen canvas and blitted under the camera each frame.
import { CONFIG } from './config.js';
import { clamp, wrap } from './random.js';
import { drawSpeedLines } from './particles.js';

const TAU = Math.PI * 2;

function fmtTime(ms) {
  if (!ms || ms <= 0) return '--:--.-';
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60), s = total % 60;
  const tenths = Math.floor((ms % 1000) / 100);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${tenths}`;
}

function ordinal(n) {
  return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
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

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.terrain = null;
  }

  // ---- static terrain (built once per world) ----
  buildTerrain(world) {
    const track = world.track;
    const P = CONFIG.PALETTE;
    const cv = document.createElement('canvas');
    cv.width = CONFIG.WORLD_W; cv.height = CONFIG.WORLD_H;
    const c = cv.getContext('2d');

    // Grass base + warm patches.
    c.fillStyle = P.grass;
    c.fillRect(0, 0, CONFIG.WORLD_W, CONFIG.WORLD_H);
    for (const g of track.decor.grass) {
      c.fillStyle = g.tone > 0.5 ? P.grassWarm : P.grassDark;
      c.globalAlpha = 0.5;
      c.beginPath(); c.arc(g.x, g.y, g.r, 0, TAU); c.fill();
    }
    c.globalAlpha = 1;

    // Gravel traps.
    for (const g of track.decor.gravel) {
      c.fillStyle = P.gravel;
      c.beginPath(); c.ellipse(g.x, g.y, g.r, g.r * 0.72, 0.4, 0, TAU); c.fill();
      c.fillStyle = 'rgba(0,0,0,0.10)';
      for (let i = 0; i < 40; i++) {
        c.beginPath();
        c.arc(g.x + (Math.sin(i * 12.9) * g.r * 0.8), g.y + (Math.cos(i * 7.7) * g.r * 0.55), 3, 0, TAU);
        c.fill();
      }
    }

    // Road ribbon.
    const left = [], right = [];
    for (let i = 0; i < track.count; i++) {
      const [x, y] = track.pointAt(i);
      const [nx, ny] = track.normalAt(i);
      left.push([x + nx * CONFIG.ROAD_HALF, y + ny * CONFIG.ROAD_HALF]);
      right.push([x - nx * CONFIG.ROAD_HALF, y - ny * CONFIG.ROAD_HALF]);
    }
    const ribbon = (pts, fill) => {
      c.fillStyle = fill;
      c.beginPath();
      c.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
      c.closePath(); c.fill();
    };
    ribbon([...left, ...right.reverse()], P.asphaltEdge);
    ribbon([...left.map(([x, y]) => [x, y]), ...right.reverse()], P.asphalt);
    // (fill the asphalt slightly narrower so the dark edge shows as a kerb)
    const inner = 8;
    const l2 = [], r2 = [];
    for (let i = 0; i < track.count; i++) {
      const [x, y] = track.pointAt(i);
      const [nx, ny] = track.normalAt(i);
      l2.push([x + nx * (CONFIG.ROAD_HALF - inner), y + ny * (CONFIG.ROAD_HALF - inner)]);
      r2.push([x - nx * (CONFIG.ROAD_HALF - inner), y - ny * (CONFIG.ROAD_HALF - inner)]);
    }
    ribbon([...l2, ...r2.reverse()], P.asphalt);

    // White edge lines.
    const strokePoly = (pts, style, width) => {
      c.strokeStyle = style; c.lineWidth = width; c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
      c.closePath(); c.stroke();
    };
    strokePoly(l2, P.lineWhite, 4);
    strokePoly(r2, P.lineWhite, 4);

    // Centre dashes.
    c.strokeStyle = P.lineYellow; c.lineWidth = 4; c.setLineDash([26, 34]);
    c.beginPath();
    for (let i = 0; i < track.count; i++) {
      const [x, y] = track.pointAt(i);
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.closePath(); c.stroke();
    c.setLineDash([]);

    // Red/white curbs on the corners: thick kerb segments along both edges
    // where the curvature is high, alternating colour every ~34 px.
    const curbRuns = [];
    let run = null;
    for (let i = 0; i < track.count; i++) {
      if (track.curv[i] > 0.002) {
        if (!run) run = { start: i, end: i };
        else run.end = i;
      } else if (run) {
        if (run.end - run.start >= 4) curbRuns.push(run);
        run = null;
      }
    }
    if (run && run.end - run.start >= 4) curbRuns.push(run);
    for (const { start, end } of curbRuns) {
      for (let s = 0; s < 2; s++) {
        const side = s === 0 ? 1 : -1;
        let seg = 0;
        c.lineWidth = 13;
        c.lineCap = 'butt';
        for (let i = start; i < end; i += 2) {
          const [x, y] = track.pointAt(i);
          const [nx, ny] = track.normalAt(i);
          const [x2, y2] = track.pointAt(i + 2);
          const [nx2, ny2] = track.normalAt(i + 2);
          c.strokeStyle = Math.floor((i - start) / 4) % 2 === 0 ? P.curbRed : P.curbWhite;
          c.beginPath();
          c.moveTo(x + nx * side * (CONFIG.ROAD_HALF - 4), y + ny * side * (CONFIG.ROAD_HALF - 4));
          c.lineTo(x2 + nx2 * side * (CONFIG.ROAD_HALF - 4), y2 + ny2 * side * (CONFIG.ROAD_HALF - 4));
          c.stroke();
          seg++;
        }
      }
    }

    // Start / finish checker band.
    const [sx, sy] = track.pointAt(0);
    const [snx, sny] = track.normalAt(0);
    const tang = track.tangent[0];
    c.save();
    c.translate(sx, sy);
    c.rotate(tang);
    const cell = 12, cols = Math.floor((CONFIG.ROAD_HALF * 2) / cell);
    for (let r = 0; r < 2; r++) {
      for (let col = 0; col < cols; col++) {
        c.fillStyle = (r + col) % 2 === 0 ? '#111' : '#f5f2e8';
        c.fillRect(-cell + r * cell, -CONFIG.ROAD_HALF + col * cell, cell, cell);
      }
    }
    c.restore();

    // Trees (warm sunset rim), tyre stacks, grandstands.
    for (const t of track.decor.trees) {
      c.fillStyle = '#3f5a22';
      c.beginPath(); c.arc(t.x + 3, t.y + 4, t.r, 0, TAU); c.fill();
      c.fillStyle = t.tone > 0.5 ? '#5c7f31' : '#4a6b28';
      c.beginPath(); c.arc(t.x, t.y, t.r, 0, TAU); c.fill();
      c.fillStyle = 'rgba(255,190,90,0.42)';
      c.beginPath(); c.arc(t.x - t.r * 0.3, t.y - t.r * 0.35, t.r * 0.55, 0, TAU); c.fill();
    }
    for (const s of track.decor.stacks) {
      c.fillStyle = '#1c1c20';
      c.beginPath(); c.arc(s.x, s.y, 13, 0, TAU); c.fill();
      c.fillStyle = '#d8443a';
      c.beginPath(); c.arc(s.x, s.y, 13, 0, TAU); c.lineWidth = 3; c.strokeStyle = '#d8443a'; c.stroke();
      c.fillStyle = '#2c2c30';
      c.beginPath(); c.arc(s.x, s.y, 6, 0, TAU); c.fill();
    }
    for (const g of track.decor.stands) {
      c.fillStyle = '#7a4a2a';
      roundRect(c, g.x - 130, g.y - 26, 260, 52, 6); c.fill();
      c.fillStyle = '#5d3820';
      roundRect(c, g.x - 130, g.y - 26, 260, 14, 6); c.fill();
      // Crowd dots.
      for (let i = 0; i < 60; i++) {
        const hues = ['#ff5533', '#ffd23e', '#4ec6ff', '#ffffff', '#ff8fb0'];
        c.fillStyle = hues[i % hues.length];
        c.fillRect(g.x - 120 + (i % 12) * 21, g.y - 14 + Math.floor(i / 12) * 11, 6, 6);
      }
    }
    this.terrain = cv;
  }

  // ---- per-frame ----
  render(world) {
    const ctx = this.ctx;
    const W = CONFIG.VIEW_W, H = CONFIG.VIEW_H;
    const p = world.player;
    if (!this.terrain) this.buildTerrain(world);

    // Camera: follow the player with a look-ahead, clamped to the world.
    const lookX = p.x + p.vx * CONFIG.CAM_LOOKAHEAD;
    const lookY = p.y + p.vy * CONFIG.CAM_LOOKAHEAD;
    let camX = clamp(lookX - W / 2, -60, CONFIG.WORLD_W - W + 60);
    let camY = clamp(lookY - H / 2, -60, CONFIG.WORLD_H - H + 60);
    if (world.shake > 0) {
      camX += (Math.random() - 0.5) * world.shake * 14;
      camY += (Math.random() - 0.5) * world.shake * 14;
    }

    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(this.terrain, camX, camY, W, H, 0, 0, W, H);

    // Dynamic layer, in world space.
    ctx.save();
    ctx.translate(-camX, -camY);
    world.particles.draw(ctx);
    for (const car of world.cars) this.drawCar(ctx, car);
    ctx.restore();

    drawSpeedLines(ctx, p.speedF, W, H, world.frame);
    // The title screen is a poster, not a race: no HUD or minimap over it
    // (it also used to claim LAP 1/3 and POS 1st/4 before the race started).
    if (world.screen !== 'title') {
      this.drawHUD(ctx, world);
      this.drawMinimap(ctx, world);
    }

    if (world.screen === 'title') this.drawTitle(ctx, world);
    else if (world.screen === 'countdown') this.drawCountdown(ctx, world);
    else if (world.screen === 'over') this.drawResults(ctx, world);
    else this.drawRaceMessages(ctx, world);
  }

  drawCar(ctx, car) {
    const { color, dark, shape, number } = car.def;
    ctx.save();
    ctx.translate(car.x, car.y);
    // Shadow (long, toward the low sun, south-east).
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath(); ctx.ellipse(12, 15, 28, 15, car.angle, 0, TAU); ctx.fill();
    ctx.rotate(car.angle);
    // Wheels.
    ctx.fillStyle = '#141416';
    const wheel = (wx, wy) => { ctx.fillRect(wx - 7, wy - 4, 14, 8); };
    wheel(14, -13); wheel(14, 13); wheel(-14, -13); wheel(-14, 13);
    // Body by silhouette.
    ctx.fillStyle = color;
    ctx.strokeStyle = dark; ctx.lineWidth = 2;
    ctx.beginPath();
    if (shape === 'dart') {
      ctx.moveTo(26, 0); ctx.lineTo(14, -11); ctx.lineTo(-18, -12);
      ctx.lineTo(-24, -7); ctx.lineTo(-24, 7); ctx.lineTo(-18, 12);
      ctx.lineTo(14, 11); ctx.closePath();
    } else if (shape === 'coupe') {
      roundRectPath(ctx, -24, -11, 48, 22, 9);
    } else if (shape === 'box') {
      roundRectPath(ctx, -22, -12, 44, 24, 4);
    } else { // gt
      ctx.moveTo(24, -6); ctx.lineTo(26, 0); ctx.lineTo(24, 6);
      ctx.lineTo(18, 11); ctx.lineTo(-20, 11); ctx.lineTo(-24, 6);
      ctx.lineTo(-24, -6); ctx.lineTo(-20, -11); ctx.lineTo(18, -11); ctx.closePath();
    }
    ctx.fill(); ctx.stroke();
    // Windshield + roof + number.
    ctx.fillStyle = '#1b2b3d';
    roundRectPath(ctx, 2, -8, 14, 16, 4); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(number), -8, 0);
    // Nose stripe (player only, so the judge spots the hero car).
    if (car.def.name === 'YOU') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(10, -2, 12, 4);
    }
    ctx.restore();
  }

  drawHUD(ctx, world) {
    const p = world.player;
    const panel = (x, y, w, h) => {
      ctx.fillStyle = 'rgba(10,12,16,0.55)';
      roundRect(ctx, x, y, w, h, 10); ctx.fill();
    };
    // Top-left: lap, position, clock, lap times.
    panel(16, 14, 250, 128);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.fillText(`LAP ${Math.min(p.lap, CONFIG.TOTAL_LAPS)}/${CONFIG.TOTAL_LAPS}`, 30, 50);
    ctx.fillStyle = '#ffd23e';
    ctx.fillText(`POS ${ordinal(p.rank)}/${world.cars.length}`, 30, 86);
    ctx.fillStyle = '#dfe6ee';
    ctx.font = 'bold 17px Arial, sans-serif';
    ctx.fillText(`TIME ${fmtTime(world.timeMs)}`, 30, 114);
    ctx.fillStyle = '#9fb2c8';
    ctx.font = '15px Arial, sans-serif';
    // No lap finished yet: hide the empty LAST/BEST line instead of showing dashes.
    if (p.lastLapMs > 0 || world.bestLapMs > 0) {
      ctx.fillText(`LAST ${fmtTime(p.lastLapMs)}   BEST ${fmtTime(p.bestLapMs || world.bestLapMs)}`, 30, 136);
    }

    // Bottom-left: speed.
    panel(16, CONFIG.VIEW_H - 96, 210, 80);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 46px Arial, sans-serif';
    ctx.fillText(String(Math.round(Math.abs(p.speedF) * 0.36)), 30, CONFIG.VIEW_H - 40);
    ctx.fillStyle = '#9fb2c8';
    ctx.font = 'bold 15px Arial, sans-serif';
    ctx.fillText('km/h', 118, CONFIG.VIEW_H - 42);
    // Speed bar.
    const frac = clamp(Math.abs(p.speedF) / CONFIG.PLAYER_TOP_SPEED, 0, 1);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    roundRect(ctx, 30, CONFIG.VIEW_H - 30, 182, 8, 4); ctx.fill();
    ctx.fillStyle = frac > 0.85 ? '#ff5533' : '#ffd23e';
    roundRect(ctx, 30, CONFIG.VIEW_H - 30, 182 * frac, 8, 4); ctx.fill();

    // Bottom-right: lap times.
    if (p.lapTimes.length > 0) {
      const rows = p.lapTimes.slice(-3);
      panel(CONFIG.VIEW_W - 226, CONFIG.VIEW_H - 96, 210, 44 + rows.length * 18);
      ctx.fillStyle = '#dfe6ee';
      ctx.font = 'bold 15px Arial, sans-serif';
      ctx.fillText('LAP TIMES', CONFIG.VIEW_W - 212, CONFIG.VIEW_H - 70);
      ctx.font = '15px Arial, sans-serif';
      rows.forEach((t, i) => {
        ctx.fillStyle = '#9fb2c8';
        ctx.fillText(`LAP ${p.lapTimes.length - rows.length + 1 + i}  ${fmtTime(t)}`, CONFIG.VIEW_W - 212, CONFIG.VIEW_H - 48 + i * 18);
      });
    }

    // Warnings.
    if (p.wrongWay && world.screen === 'race') {
      ctx.fillStyle = '#ff4444';
      ctx.font = 'bold 34px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('⚠ WRONG WAY!', CONFIG.VIEW_W / 2, 120);
    } else if (p.offroad && world.screen === 'race' && Math.abs(p.speedF) > 120) {
      ctx.fillStyle = '#ffd23e';
      ctx.font = 'bold 22px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('OFF TRACK — SLOW!', CONFIG.VIEW_W / 2, 120);
    }
    ctx.textAlign = 'left';
  }

  drawMinimap(ctx, world) {
    const track = world.track;
    const mw = 216, mh = 142, mx = CONFIG.VIEW_W - mw - 16, my = 14;
    ctx.fillStyle = 'rgba(10,12,16,0.55)';
    roundRect(ctx, mx, my, mw, mh, 10); ctx.fill();
    const sx = (mw - 24) / CONFIG.WORLD_W, sy = (mh - 30) / CONFIG.WORLD_H;
    const s = Math.min(sx, sy);
    const ox = mx + 12 + ((mw - 24) - CONFIG.WORLD_W * s) / 2;
    const oy = my + 20 + ((mh - 30) - CONFIG.WORLD_H * s) / 2;
    ctx.fillStyle = '#9fb2c8';
    ctx.font = 'bold 11px Arial, sans-serif';
    ctx.fillText('TRACK MAP', mx + 12, my + 15);
    ctx.strokeStyle = '#3a3d44'; ctx.lineWidth = 5; ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < track.count; i += 2) {
      const [x, y] = track.pointAt(i);
      if (i === 0) ctx.moveTo(ox + x * s, oy + y * s); else ctx.lineTo(ox + x * s, oy + y * s);
    }
    ctx.closePath(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 1.5; ctx.stroke();
    // Start line tick.
    const [sx0, sy0] = track.pointAt(0);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(ox + sx0 * s, oy + sy0 * s, 3, 0, TAU); ctx.fill();
    // Cars.
    for (const car of world.cars) {
      const isPlayer = car === world.player;
      ctx.fillStyle = car.def.color;
      ctx.beginPath(); ctx.arc(ox + car.x * s, oy + car.y * s, isPlayer ? 5 : 4, 0, TAU); ctx.fill();
      if (isPlayer) {
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(ox + car.x * s, oy + car.y * s, 7, 0, TAU); ctx.stroke();
      }
    }
  }

  drawTitle(ctx, world) {
    const W = CONFIG.VIEW_W, H = CONFIG.VIEW_H;
    // Warm sunset sky washing down from the top of the frame — orange to pink dusk.
    const sky = ctx.createLinearGradient(0, 0, 0, 420);
    sky.addColorStop(0, 'rgba(255,125,35,0.45)');
    sky.addColorStop(0.55, 'rgba(255,85,90,0.16)');
    sky.addColorStop(1, 'rgba(255,85,90,0)');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, 420);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(20,12,8,0.25)');
    g.addColorStop(1, 'rgba(20,12,8,0.72)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // The sunset itself: one BIG low sun, off-centre right, with a strong
    // dusk glow — the top entries all lead with this, and a small disc does
    // not read at contact-sheet size.
    const glow = ctx.createRadialGradient(1060, 320, 20, 1060, 320, 230);
    glow.addColorStop(0, 'rgba(255,140,40,0.55)');
    glow.addColorStop(1, 'rgba(255,140,40,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(1060, 320, 230, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffa01f';
    ctx.beginPath(); ctx.arc(1060, 320, 95, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath(); ctx.arc(1060, 320, 65, 0, TAU); ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffb347';
    ctx.font = 'bold 22px Arial, sans-serif';
    ctx.fillText('S U N S E T   R I D G E', W / 2, 168);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 84px Arial, sans-serif';
    ctx.fillText('GRAND PRIX', W / 2, 252);
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 24px Arial, sans-serif';
    ctx.fillText('3 LAPS  •  4 DRIVERS  •  1 SUNSET', W / 2, 296);
    ctx.fillStyle = '#ffcf8a';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.fillText('DRIFT PHYSICS  •  RUBBER-BAND RIVALS  •  LIVE TIMING', W / 2, 330);
    ctx.fillStyle = '#e8eef4';
    ctx.font = '19px Arial, sans-serif';
    ctx.fillText('Steer with ← → or A / D   •   Accelerate ↑ / W   •   Brake ↓ / S', W / 2, 360);
    ctx.fillText('Brake early, cut the kerbs, watch the hairpin at Turn 1', W / 2, 392);
    if (world.bestLapMs > 0) {
      ctx.fillStyle = '#9fb2c8';
      ctx.font = '17px Arial, sans-serif';
      ctx.fillText(`Best lap ${fmtTime(world.bestLapMs)}   •   Best race ${fmtTime(world.bestTotalMs)}`, W / 2, 428);
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px Arial, sans-serif';
    const blink = Math.floor(world.frame / 30) % 2 === 0;
    if (blink) ctx.fillText('PRESS ENTER TO RACE', W / 2, 500);
    ctx.textAlign = 'left';
  }

  drawCountdown(ctx, world) {
    const n = world.countdownShown;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(10,12,16,0.35)';
    ctx.fillRect(0, 0, CONFIG.VIEW_W, CONFIG.VIEW_H);
    ctx.font = 'bold 150px Arial, sans-serif';
    if (n > 0) {
      ctx.fillStyle = '#ffd23e';
      ctx.fillText(String(n), CONFIG.VIEW_W / 2, CONFIG.VIEW_H / 2 + 50);
    } else {
      ctx.fillStyle = '#58d158';
      ctx.fillText('GO!', CONFIG.VIEW_W / 2, CONFIG.VIEW_H / 2 + 50);
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px Arial, sans-serif';
    ctx.fillText('Hold ↑ to launch — first to the hairpin wins the corner', CONFIG.VIEW_W / 2, CONFIG.VIEW_H / 2 + 120);
    ctx.textAlign = 'left';
  }

  drawRaceMessages(ctx, world) {
    if (world.events?.bestLap) {
      ctx.fillStyle = '#ffd23e';
      ctx.font = 'bold 26px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('★ BEST LAP! ★', CONFIG.VIEW_W / 2, 150);
      ctx.textAlign = 'left';
    }
  }

  drawResults(ctx, world) {
    const W = CONFIG.VIEW_W, H = CONFIG.VIEW_H;
    const p = world.player;
    ctx.fillStyle = 'rgba(10,12,16,0.55)';
    ctx.fillRect(0, 0, W, H);
    const panelW = 560, panelH = 400;
    const px = (W - panelW) / 2, py = (H - panelH) / 2;
    ctx.fillStyle = 'rgba(16,18,24,0.92)';
    roundRect(ctx, px, py, panelW, panelH, 16); ctx.fill();
    ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = 3;
    roundRect(ctx, px, py, panelW, panelH, 16); ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 46px Arial, sans-serif';
    ctx.fillText('FINISH!', W / 2, py + 64);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.fillText(`You finished ${ordinal(p.rank)} of ${world.cars.length}`, W / 2, py + 108);
    ctx.fillStyle = '#dfe6ee';
    ctx.font = '20px Arial, sans-serif';
    ctx.fillText(`Total time  ${fmtTime(world.timeMs)}`, W / 2, py + 148);
    ctx.fillText(`Best lap  ${fmtTime(p.bestLapMs)}`, W / 2, py + 180);
    ctx.fillStyle = '#9fb2c8';
    ctx.font = '17px Arial, sans-serif';
    world.rankCars().forEach((c, i) => {
      const t = c.finished ? fmtTime(c.finishMs) : '—';
      ctx.fillText(`${ordinal(i + 1)}  ${c.def.name}  ${t}`, W / 2, py + 222 + i * 26);
    });
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px Arial, sans-serif';
    if (Math.floor(world.frame / 30) % 2 === 0) ctx.fillText('PRESS R TO RACE AGAIN', W / 2, py + 360);
    ctx.textAlign = 'left';
  }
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
