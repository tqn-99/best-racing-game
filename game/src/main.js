// Sunset Ridge GP — boot and game loop.
// Interactive play: ?shot is absent, the player drives with keyboard or
// pointer. Staged screenshots: ?shot=start|race|finish|duel&seed=N runs the
// scene to its moment, paints twice and raises window.__shotReady.
import { CONFIG } from './config.js';
import { World, SCREENS } from './world.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { AudioEngine } from './audio.js';
import { makeShotDirector } from './shots.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const world = new World();
const renderer = new Renderer(canvas);
const input = new Input();
const audio = new AudioEngine();
const params = new URLSearchParams(location.search);
const shotName = params.get('shot');

window.__game = world;      // debug snapshot for the screenshot harness
window.__shotReady = false;

function setStatus(text) {
  if (statusEl) statusEl.textContent = text;
}

function raceStatus() {
  const p = world.player;
  const laps = p.lapTimes.map((t, i) => `Lap ${i + 1}: ${(t / 1000).toFixed(1)}s`).join('  ');
  return `Lap ${Math.min(p.lap, CONFIG.TOTAL_LAPS)}/${CONFIG.TOTAL_LAPS}  •  ${p.rank}${['st', 'nd', 'rd'][p.rank - 1] ?? 'th'} of ${world.cars.length}  •  ${Math.round(Math.abs(p.speedF) * 0.36)} km/h  •  ${laps}`;
}

input.onFirstGesture = () => audio.ensure();
input.onKey = (code) => {
  if (code === 'Enter') {
    if (world.screen === SCREENS.TITLE || world.screen === SCREENS.OVER) {
      world.startRace();
      setStatus('Race on! Hold ↑ to launch.');
    }
  } else if (code === 'KeyR') {
    if (world.screen === SCREENS.RACE || world.screen === SCREENS.OVER) {
      world.startRace();
      setStatus('Race restarted.');
    }
  } else if (code === 'KeyM') {
    const muted = audio.toggleMute();
    setStatus(muted ? 'Sound off — press M to turn it on.' : 'Sound on.');
  }
};

let paused = false;
input.onKey = ((prev) => (code) => {
  prev(code);
  if (code === 'Escape' && world.screen === SCREENS.RACE) {
    paused = !paused;
    setStatus(paused ? 'Paused — Esc to resume.' : raceStatus());
  }
})(input.onKey);

if (shotName) {
  // Staged screenshots: hide the status bar so the canvas fills the whole
  // 1280x720 viewport — the bar's top edge used to clip into every shot.
  if (statusEl) statusEl.style.display = 'none';
  const director = makeShotDirector(world, shotName);
  director.run();
  let paints = 0;
  const paint = () => {
    renderer.render(world);
    if (++paints >= 2) {
      window.__shotReady = true;
    } else {
      requestAnimationFrame(paint);
    }
  };
  requestAnimationFrame(paint);
} else {
  // Interactive mode: fixed 1/60 s steps, render every animation frame.
  let acc = 0, last = performance.now(), statusTick = 0;
  const loop = (now) => {
    requestAnimationFrame(loop);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.25) dt = 0.25;
    if (!paused) {
      acc += dt;
      const step = 1 / 60;
      let n = 0;
      while (acc >= step && n < 5) {
        world.step(step, input, audio);
        acc -= step;
        n++;
      }
    }
    renderer.render(world);
    if (++statusTick % 15 === 0) {
      if (world.screen === SCREENS.RACE) setStatus(raceStatus());
      else if (world.screen === SCREENS.TITLE) setStatus('Sunset Ridge GP — press Enter to race. Arrows / WASD to drive, M to mute, Esc to pause.');
      else if (world.screen === SCREENS.OVER) setStatus('Race over — press R to race again.');
    }
  };
  requestAnimationFrame(loop);
}
