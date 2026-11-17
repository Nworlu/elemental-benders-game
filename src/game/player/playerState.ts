// Written by Player every frame, read by the animation code. Plain mutable
// object so no React re-render happens.
export const playerState = {
  moving: false,
  sprinting: false,
  grounded: true,
  speed: 0, // horizontal m/s
  vy: 0,
};
