// Keyboard + pointer input for Sunset Ridge GP.
export class Input {
  constructor() {
    this.keys = new Set();
    this.steerTouch = 0;       // -1..1 from pointer drag on the left half
    this.throttleTouch = false;
    this.brakeTouch = false;
    this.onFirstGesture = null;
    this.onKey = null;         // (code) => {} for menu keys (Enter, R, M, Esc)
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (!e.repeat) {
        if (this.onFirstGesture) { const f = this.onFirstGesture; this.onFirstGesture = null; f(); }
        if (this.onKey) this.onKey(e.code);
      }
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    // Pointer: drag steers, hold right side = throttle, bottom-left = brake.
    let dragging = false;
    window.addEventListener('pointerdown', (e) => {
      if (this.onFirstGesture) { const f = this.onFirstGesture; this.onFirstGesture = null; f(); }
      dragging = true;
      this.updatePointer(e);
    });
    window.addEventListener('pointermove', (e) => { if (dragging) this.updatePointer(e); });
    window.addEventListener('pointerup', () => {
      dragging = false; this.steerTouch = 0; this.throttleTouch = false; this.brakeTouch = false;
    });
  }

  updatePointer(e) {
    const w = window.innerWidth, h = window.innerHeight;
    if (e.clientX < w * 0.45) {
      this.steerTouch = Math.max(-1, Math.min(1, (e.clientX / (w * 0.45) - 0.5) * 2));
      this.throttleTouch = false;
    } else {
      this.throttleTouch = true;
      this.brakeTouch = e.clientY > h * 0.7;
    }
  }

  get down() { return this.keys.has('ArrowDown') || this.keys.has('KeyS') || this.brakeTouch; }
  get up() { return this.keys.has('ArrowUp') || this.keys.has('KeyW') || this.throttleTouch; }
  get left() { return this.keys.has('ArrowLeft') || this.keys.has('KeyA'); }
  get right() { return this.keys.has('ArrowRight') || this.keys.has('KeyD'); }

  // Driving input for one step: { throttle 0..1, brake 0..1, steer -1..1 }.
  drive() {
    let steer = 0;
    if (this.left) steer -= 1;
    if (this.right) steer += 1;
    if (this.steerTouch !== 0) steer = this.steerTouch;
    return {
      throttle: this.up ? 1 : 0,
      brake: this.down ? 1 : 0,
      steer,
    };
  }
}
