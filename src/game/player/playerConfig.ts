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
// v = sqrt(2 g h)
export const JUMP_SPEED = Math.sqrt(2 * -GRAVITY * PLAYER.jumpHeight);

export const CAMERA = {
  distance: 4.8,
  targetHeight: 1.35, // look-at point above the capsule centre
  smoothing: 14, // higher = snappier
  wallPadding: 0.3,
} as const;
