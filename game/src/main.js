// Entry point for Sunset Ridge GP 3D.
// ?shot=<name> → staged screenshot mode: run the shot director, paint twice,
// set window.__shotReady (the Playwright driver waits for it).
// No ?shot= → interactive game at a fixed 1/60 s step.
import { World, SCREENS } from './world.js';
import { Renderer } from './render.js';
import { makeShotDirector } from './shots.js';
import { Input } from './input.js';
import { AudioEngine } from './audio.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const shotName = params.get('shot');

const world = new World();
const renderer = new Renderer(canvas);
window.__game = world;

function paint() {
  renderer.render(world);
}

if (shotName) {
  statusEl.style.display = 'none';
  world.autopilot = true;
  const director = makeShotDirector(world, shotName);
  director.run();
  paint();
  paint();
  window.__shotReady = true;
} else {
  world.screen = SCREENS.TITLE;
  const input = new Input();
  const audio = new AudioEngine();
  input.onFirstGesture = () => audio.ensure();
  input.onKey = (code) => {
    if (code === 'Enter' && world.screen === SCREENS.TITLE) world.startRace();
    else if (code === 'KeyR' && world.screen === SCREENS.OVER) world.startRace();
    else if (code === 'KeyM') audio.toggleMute();
  };

  let last = performance.now();
  let acc = 0;
  let prevShown = world.countdownShown;
  let prevScreen = world.screen;
  const STEP = 1 / 60;
  function loop(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += dt;
    while (acc >= STEP) {
      acc -= STEP;
      world.step(STEP, input.drive(), audio);
      if (world.screen === SCREENS.COUNTDOWN && world.countdownShown !== prevShown) {
        audio.beep(world.countdownShown === 0 ? 880 : 440, 0.15, 0.2);
        prevShown = world.countdownShown;
      }
      if (world.screen === SCREENS.OVER && prevScreen !== SCREENS.OVER) audio.fanfare();
      prevScreen = world.screen;
    }
    paint();
    const p = world.player;
    const kmh = Math.round((p.speed / 12000) * 320);
    statusEl.textContent = `Sunset Ridge GP 3D — LAP ${Math.min(p.lap, 3)}/3 · POS ${p.rank}/6 · ${kmh} km/h · ${world.screen}`;
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}
