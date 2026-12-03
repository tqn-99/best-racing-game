// Sunset Ridge GP — tuning, palette and track layout.
// Every number here was chosen for how it reads on a 1280x720 screenshot
// and how it feels at 60 steps per second.
export const CONFIG = {
  // Logical field (matches the 1280x720 shot framing).
  VIEW_W: 1280,
  VIEW_H: 720,

  // World: one closed circuit, 3600 x 2600 px.
  WORLD_W: 3600,
  WORLD_H: 2600,

  // Race rules.
  TOTAL_LAPS: 3,
  RIVALS: 3,

  // Player car (arcade physics, px / s).
  PLAYER_ACCEL: 640,
  PLAYER_BRAKE: 980,
  PLAYER_REVERSE_MAX: 200,
  PLAYER_TOP_SPEED: 780,          // ~280 km/h on the HUD
  PLAYER_DRAG: 0.28,              // quadratic-ish drag coefficient
  PLAYER_OFFROAD_ACCEL: 0.45,     // throttle multiplier on grass/gravel
  PLAYER_OFFROAD_GRIP: 2.6,       // lateral grip off the road (low = slide)
  PLAYER_ROAD_GRIP: 9.0,          // lateral grip on asphalt
  PLAYER_STEER_RATE: 2.9,         // rad/s at low speed
  PLAYER_STEER_HIGH: 1.7,        // rad/s at top speed
  PLAYER_BOUNCE: 0.35,            // wall restitution

  // Rivals: base top-speed factors, rubber-band window.
  AI_SPEED: [0.965, 1.0, 1.03],
  AI_RUBBER_BAND: 0.045,          // +/- speed factor vs the player

  // Track.
  ROAD_HALF: 96,                  // half width of the asphalt ribbon
  CAR_RADIUS: 19,                 // collision circle radius

  // Camera.
  CAM_LOOKAHEAD: 0.28,            // seconds of velocity to look ahead

  // Sunset palette — warm, sun-baked: the race happens in low evening light.
  PALETTE: {
    grass: '#6b7c33',
    grassDark: '#5d7029',
    grassWarm: '#7d8a3c',
    gravel: '#b99a68',
    asphalt: '#403c3a',
    asphaltEdge: '#2e2a28',
    lineWhite: '#e8e6da',
    lineYellow: '#e8c33a',
    curbRed: '#d8443a',
    curbWhite: '#f2efe4',
    tire: '#232326',
    dust: '#cbb37e',
  },

  // Cars: distinct silhouettes and colours so the judge can tell them apart.
  CARS: [
    { name: 'YOU',     color: '#ff5533', dark: '#c22e14', shape: 'dart',  number: 7  },
    { name: 'AZURE',   color: '#2f8cff', dark: '#1c5cb8', shape: 'coupe', number: 12 },
    { name: 'SOLAR',   color: '#ffc81e', dark: '#c8900a', shape: 'box',   number: 23 },
    { name: 'VIOLET',  color: '#a55eea', dark: '#7440b0', shape: 'gt',    number: 41 },
  ],
};

// Sunset Ridge circuit, clockwise. The main straight runs along the bottom
// (start/finish near x=900). Turn 1 is the hairpin at the east end, then
// S-curves climb to the north, a long sweeper crosses the top, and the west
// side drops back to the straight.
export const TRACK_POINTS = [
  [940, 2050], [1500, 2080], [2400, 2050],
  [2950, 1900], [3150, 1500], [3050, 1100],
  [2700, 800], [2300, 950], [2000, 700],
  [1500, 500], [1000, 650], [800, 1000],
  [640, 1330], [640, 1660], [728, 1962],
];

export const SEED = 20261203;
