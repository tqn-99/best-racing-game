// Particles for Sunset Ridge GP 3D: dust puffs and speed lines.
// Dust lives in world coordinates (z along the track, x lateral) so the
// renderer projects it like any other roadside object. Speed lines are
// pure screen space, positioned by a deterministic hash of the frame
// number — never Math.random, so staged screenshots are reproducible.
import { CONFIG } from './config.js';

export class Particles {
  constructor() {
    this.puffs = [];
  }

  puff(z, x, size, life) {
    this.puffs.push({ z, x, size, life, age: 0 });
    if (this.puffs.length > 220) this.puffs.shift();
  }

  update(dt) {
    for (const p of this.puffs) p.age += dt;
    this.puffs = this.puffs.filter((p) => p.age < p.life);
  }
}

// Deterministic 0..1 hash from an integer (no Math.random).
function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

// White streaks at the screen edges while the player is flat out.
// Only above 72% of top speed, so they mean something when they appear.
export function drawSpeedLines(ctx, speedPercent, w, h, frame) {
  if (speedPercent < 0.72) return;
  const strength = (speedPercent - 0.72) / 0.28; // 0..1
  ctx.save();
  ctx.strokeStyle = `rgba(255,255,255,${0.25 + 0.45 * strength})`;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    const y = hash(frame * 31 + i * 7919) * h;
    const len = 50 + hash(frame * 17 + i * 104729) * 170 * strength;
    const side = i % 2 === 0;
    const x0 = side ? 0 : w;
    const x1 = side ? len : w - len;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y + (hash(frame * 7 + i * 13) - 0.5) * 24);
    ctx.stroke();
  }
  ctx.restore();
}
