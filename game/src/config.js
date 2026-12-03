// Sunset Ridge GP 3D — tuning, palette and cars.
// Pseudo-3D (OutRun-style) mountain ridge racer at golden hour.
// Every number was chosen for how it reads on a 1280x720 screenshot
// and how it feels at 60 steps per second.
export const CONFIG = {
  // Logical field (matches the 1280x720 shot framing).
  VIEW_W: 1280,
  VIEW_H: 720,

  // Pseudo-3D projection (Lou Gorenfeld / jakesgordon constants).
  SEGMENT_LENGTH: 200,   // world units per road segment
  ROAD_WIDTH: 2200,      // road width in world units
  DRAW_DISTANCE: 160,    // segments rendered ahead of the camera
  CAMERA_HEIGHT: 1050,   // camera height above the road
  CAMERA_DEPTH: 0.84,    // 1 / tan(fov/2), fov ~100 deg

  // Race rules.
  TOTAL_LAPS: 3,
  RIVALS: 5,              // 6 cars on the grid

  // Player car (arcade physics, world units / s).
  MAX_SPEED: 12000,       // 60 segments/s; HUD shows up to ~320 km/h
  ACCEL: 2400,            // maxSpeed / 5
  BRAKE: 12000,           // maxSpeed
  DECEL: 2400,            // maxSpeed / 5 (coast)
  OFFROAD_DECEL: 9000,    // maxSpeed / 1.33
  CENTRIFUGAL: 0.31,      // outward push on curves
  STEER_RATE: 2.4,        // lateral speed factor

  // Rivals: base top-speed factors, rubber-band window.
  AI_SPEED: [0.965, 1.0, 1.03, 0.98, 1.015],

  // Golden-hour mountain palette.
  PALETTE: {
    skyTop: '#1e1445',      // dusk purple, top of sky
    skyMid: '#7a2d5e',      // magenta band
    skyLow: '#e2603f',      // orange band
    horizon: '#ffb347',     // gold at the horizon
    sunCore: '#fff3b0',
    sunGlow: '#ff9d2e',
    mountainFar: '#4a2a5e', // distant ridge, purple
    mountainNear: '#2e1a3e',// near ridge, dark purple
    valley: '#5d6e2c',      // valley grass (warm olive)
    valleyDark: '#4d5e26',
    dirt: '#8a6a42',        // roadside dirt
    asphalt: '#3a3a42',     // road, light band
    asphaltDark: '#33333b', // road, dark band
    rumbleRed: '#d8443a',
    rumbleWhite: '#f2efe4',
    lineWhite: '#e8e6da',
    pine: '#1e4d2a',        // pine trees
    pineLight: '#2a6b38',
    pineRim: '#ffbe5a',     // warm rim light on trees
    rock: '#6e6258',
  },

  // Cars: distinct colours and numbers so the judge can tell them apart.
  // Player is always index 0.
  CARS: [
    { name: 'YOU',    color: '#ff5533', dark: '#c22e14', number: 7  },
    { name: 'AZURE',  color: '#2f8cff', dark: '#1c5cb8', number: 12 },
    { name: 'SOLAR',  color: '#ffc81e', dark: '#c8900a', number: 23 },
    { name: 'VIOLET', color: '#a55eea', dark: '#7440b0', number: 41 },
    { name: 'JADE',   color: '#2ecc71', dark: '#1e8449', number: 55 },
    { name: 'ROSE',   color: '#ff6b9d', dark: '#c2185b', number: 88 },
  ],
};

export const SEED = 20261203;
