export const PLAYER = {
  radius: 0.35,
  halfHeight: 0.5, // half the straight section of the capsule
  walkSpeed: 6.5, // m/s
  sprintSpeed: 10.5, // m/s
  jumpHeight: 1.2, // m
  groundSkin: 0.12, // how far below the feet still counts as ground
  spawn: [0, 2, 0] as const,
} as const;

export const GRAVITY = -20; // m/s^2
/** Nobody flies higher than this above the arena floor (the boundary walls stop at 40 m). */
export const MAX_HEIGHT = 24;
// v = sqrt(2 g h)
export const JUMP_SPEED = Math.sqrt(2 * -GRAVITY * PLAYER.jumpHeight);

export const CAMERA = {
  distance: 5,
  shoulder: 0.65, // how far to the player's right the camera stands
  targetHeight: 1.35, // look-at point above the capsule centre
  smoothing: 14, // higher = snappier
  wallPadding: 0.3,
} as const;

export const FLIGHT = {
  riseSpeed: 6.5, // m/s upward while jets are on
  accel: 7, // how quickly vertical speed approaches riseSpeed
  horizontalFactor: 0.9, // air control while flying
  seconds: 3, // a full tank lasts this long
  rechargeSeconds: 1.6, // time on the ground to refill from empty
  minFuelToStart: 0.08,
} as const;

/** Landing from a high fall: the "Falling To Roll" clip plays, and he rolls along the ground. */
export const ROLL = {
  minImpactSpeed: 12, // m/s downward at touchdown (about a 3.6 m drop)
  durationMs: 1500, // until he is standing again (the clip is 1.8 s)
  startAt: 0.1, // seconds into the clip: skip the first frames of the fall
  invulnerableMs: 900, // only the rolling part
  speed: 3.4, // m/s at the start of the roll; eases off (about 3.4 m in total)
} as const;

/** Flight boost: double-tap a direction key (a burst that way) or Space (a burst straight up) while flying. */
export const BOOST = {
  speed: 27, // m/s along the chosen direction
  verticalSpeed: 20, // m/s for a straight-up boost
  ms: 420,
  cost: 0.22, // share of a full tank
  cooldownMs: 900,
  doubleTapMs: 280, // two presses of the same key within this make a double tap
  flightGraceMs: 700, // a double-tap of Space right after releasing it still counts as "in flight"
} as const;
