// Synthesised sound for Sunset Ridge GP — WebAudio only, no audio files.
// Everything is guarded: in headless screenshot runs there is no gesture,
// so the context simply never starts and the game stays silent.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.skidSrc = null;
    this.skidGain = null;
  }

  // Call from a real user gesture (keydown / click).
  ensure() {
    if (this.ctx || this.muted) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const ctx = this.ctx;
      this.engineGain = ctx.createGain();
      this.engineGain.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass'; filter.frequency.value = 900;
      this.engineOsc = ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 70;
      const sub = ctx.createOscillator();
      sub.type = 'square'; sub.frequency.value = 35;
      const subGain = ctx.createGain(); subGain.gain.value = 0.4;
      this.engineOsc.connect(filter); sub.connect(subGain); subGain.connect(filter);
      filter.connect(this.engineGain); this.engineGain.connect(ctx.destination);
      this.engineOsc.start(); sub.start();
      this.subOsc = sub;
      // Skid: looped noise through a bandpass.
      const len = ctx.sampleRate * 1;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.skidSrc = ctx.createBufferSource();
      this.skidSrc.buffer = buf; this.skidSrc.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 950; bp.Q.value = 0.8;
      this.skidGain = ctx.createGain(); this.skidGain.gain.value = 0;
      this.skidSrc.connect(bp); bp.connect(this.skidGain); this.skidGain.connect(ctx.destination);
      this.skidSrc.start();
    } catch { this.ctx = null; }
  }

  setEngine(speedF, throttle, dt) {
    if (!this.ctx || this.muted) return;
    try {
      const t = this.ctx.currentTime;
      const rpm = 62 + Math.abs(speedF) * 0.21 + throttle * 18;
      this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.05);
      this.subOsc.frequency.setTargetAtTime(rpm / 2, t, 0.05);
      const target = throttle > 0 || Math.abs(speedF) > 30 ? 0.045 + throttle * 0.03 : 0.02;
      this.engineGain.gain.setTargetAtTime(target, t, 0.08);
    } catch { /* audio is decoration, never fatal */ }
  }

  setSkid(drifting, offroad) {
    if (!this.ctx || this.muted) return;
    try {
      const target = drifting ? 0.05 : offroad ? 0.02 : 0;
      this.skidGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.06);
    } catch { /* ignore */ }
  }

  beep(freq, dur = 0.12, vol = 0.16) {
    if (!this.ctx || this.muted) return;
    try {
      const ctx = this.ctx, t = ctx.currentTime;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'square'; o.frequency.value = freq;
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(ctx.destination);
      o.start(t); o.stop(t + dur);
    } catch { /* ignore */ }
  }

  thud() {
    if (!this.ctx || this.muted) return;
    try {
      const ctx = this.ctx, t = ctx.currentTime;
      const len = ctx.sampleRate * 0.12;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ctx.createBufferSource(); src.buffer = buf;
      const g = ctx.createGain(); g.gain.value = 0.3;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300;
      src.connect(f); f.connect(g); g.connect(ctx.destination);
      src.start(t);
    } catch { /* ignore */ }
  }

  fanfare() {
    if (!this.ctx || this.muted) return;
    [523, 659, 784, 1047].forEach((f, i) => {
      setTimeout(() => this.beep(f, 0.22, 0.18), i * 130);
    });
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted && this.ctx) {
      try { this.engineGain.gain.value = 0; this.skidGain.gain.value = 0; } catch { /* ignore */ }
    }
    return this.muted;
  }
}
