// Particles: dust puffs, tyre marks, sparks and speed lines.
// All of it is drawn in code — no image assets anywhere in the game.
import { CONFIG } from './config.js';

export class Particles {
  constructor() {
    this.dust = [];       // {x,y,vx,vy,life,max,size}
    this.marks = [];      // {x1,y1,x2,y2,life} — ring buffer, fades slowly
    this.sparks = [];     // {x,y,vx,vy,life}
    this.maxMarks = 700;
  }

  puff(x, y, vx, vy, n = 1) {
    for (let i = 0; i < n; i++) {
      if (this.dust.length > 260) return;
      this.dust.push({
        x: x + (Math.random() - 0.5) * 14, y: y + (Math.random() - 0.5) * 14,
        vx: vx * 0.25 + (Math.random() - 0.5) * 40,
        vy: vy * 0.25 + (Math.random() - 0.5) * 40,
        life: 0, max: 0.5 + Math.random() * 0.5, size: 5 + Math.random() * 9,
      });
    }
  }

  mark(x1, y1, x2, y2) {
    this.marks.push({ x1, y1, x2, y2, life: 9 });
    if (this.marks.length > this.maxMarks) this.marks.shift();
  }

  spark(x, y, nx, ny, n = 6) {
    for (let i = 0; i < n; i++) {
      this.sparks.push({
        x, y,
        vx: nx * (60 + Math.random() * 160) + (Math.random() - 0.5) * 120,
        vy: ny * (60 + Math.random() * 160) + (Math.random() - 0.5) * 120,
        life: 0, max: 0.25 + Math.random() * 0.25,
      });
    }
  }

  update(dt) {
    for (const p of this.dust) { p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.size += 14 * dt; }
    this.dust = this.dust.filter((p) => p.life < p.max);
    for (const s of this.sparks) { s.life += dt; s.x += s.vx * dt; s.y += s.vy * dt; }
    this.sparks = this.sparks.filter((s) => s.life < s.max);
    for (const m of this.marks) m.life -= dt;
    while (this.marks.length && this.marks[0].life <= 0) this.marks.shift();
  }

  draw(ctx) {
    // Tyre marks first (under everything). Dark and wide enough to read
    // as a drift trail on the asphalt, not a faint smudge.
    ctx.lineCap = 'round';
    for (const m of this.marks) {
      ctx.strokeStyle = `rgba(15,15,18,${Math.min(0.72, m.life / 9 * 0.72)})`;
      ctx.lineWidth = 8;
      ctx.beginPath(); ctx.moveTo(m.x1, m.y1); ctx.lineTo(m.x2, m.y2); ctx.stroke();
    }
    // Dust.
    for (const p of this.dust) {
      const a = (1 - p.life / p.max) * 0.42;
      ctx.fillStyle = `rgba(203,179,126,${a})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    }
    // Sparks.
    ctx.lineWidth = 2;
    for (const s of this.sparks) {
      const a = 1 - s.life / s.max;
      ctx.strokeStyle = `rgba(255,214,90,${a})`;
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - s.vx * 0.03, s.y - s.vy * 0.03); ctx.stroke();
    }
  }
}

// Speed lines at the screen edges when the player is flat out.
export function drawSpeedLines(ctx, speedF, w, h, frame) {
  if (speedF < 560) return;
  const k = Math.min(1, (speedF - 560) / 220);
  ctx.strokeStyle = `rgba(255,255,255,${0.28 * k})`;
  ctx.lineWidth = 2;
  for (let i = 0; i < 10; i++) {
    const seed = (frame * 7 + i * 53) % 100;
    const y = (seed / 100) * h;
    const len = 40 + (seed % 40);
    const x = i % 2 === 0 ? 8 : w - 8 - len;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (i % 2 === 0 ? len : -len), y); ctx.stroke();
  }
}
