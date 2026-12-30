// Written by Player every frame, read by the animation code. Plain mutable
// object so no React re-render happens. Each fighter has one; "playerState" is
// the one of the fighter being updated right now (see fighters/fighter.ts).

export function createPlayerState() {
  return {
    moving: false,
    sprinting: false,
    grounded: true,
    speed: 0, // horizontal m/s
    vy: 0,
    /** Levitating and moving fast: the body flies level, head first. */
    soaring: false,
    /** Falling and holding Space: blasting the element down from the hands to slow the fall. */
    braking: false,
    /** When the last jump off the air (the double jump) went up (gameNow() ms): she flips. */
    airJumpAt: -1e9,
    /** Footwork toward a locked-on opponent: which way she steps, or null. */
    footwork: null as "forward" | "back" | "side" | null,
    /** Striking on the run: the way the legs carry them over the ground (m/s; 0, 0 when they stand to strike). */
    strideX: 0,
    strideZ: 0,
  };
}

export type PlayerStateT = ReturnType<typeof createPlayerState>;

export let playerState: PlayerStateT = createPlayerState();
export function bindPlayerState(s: PlayerStateT): void {
  playerState = s;
}
