// AI drivers for Sunset Ridge GP 3D.
// Each driver is a seeded wobble phase plus a base speed factor; the
// physics (physics.js) turns those into a racing line, corner braking and
// rubber-banding. Nothing here uses Math.random — every race is identical
// given the same seed and inputs.
import { mulberry32 } from './random.js';

export function makeDriver(seed, speedFactor) {
  const rng = mulberry32(seed);
  return {
    seed,
    speedFactor,
    wobblePhase: rng() * Math.PI * 2,
  };
}
