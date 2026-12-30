// Written by Player every frame, read by the animation code. Plain mutable
// object so no React re-render happens. Each fighter has one; "playerState" is
// the one of the fighter being updated right now (see fighters/fighter.ts).

import type { FootworkWay, MoveMode } from "./footwork";

export function createPlayerState() {
  return {
    moving: false,
    sprinting: false,
    grounded: true,
    speed: 0, // horizontal m/s
    /** The horizontal speed it is told to move at this frame (m/s): what the steps are timed to. */
    pace: 0,
    vy: 0,
    /** Levitating and moving fast: the body flies level, head first. */
    soaring: false,
    /** Falling and holding Space: blasting the element down from the hands to slow the fall. */
    braking: false,
    /** When the last jump off the air (the double jump) went up (gameNow() ms): she flips. */
    airJumpAt: -1e9,
    /** Free running, locked-on steps, or an attack that is allowed to travel. */
    mode: "free" as MoveMode,
    /** Footwork toward a locked-on opponent: which way she steps, or null. */
    footwork: null as FootworkWay | null,
    /** Striking on the run: the way the legs carry them over the ground (m/s; 0, 0 when they stand to strike). */
    strideX: 0,
    strideZ: 0,
    /**
     * Dev-only Step 1.9: one-shot grounded left sidestep trial in progress.
     * Written by Player; read by PlayerModel for layered fight-idle + step playback.
     */
    sidestepTrial: null as null | {
      startedAt: number;
      duration: number;
      seq: number;
      originX: number;
      originY: number;
      originZ: number;
      yaw: number;
    },
  };
}

export type PlayerStateT = ReturnType<typeof createPlayerState>;

export let playerState: PlayerStateT = createPlayerState();
export function bindPlayerState(s: PlayerStateT): void {
  playerState = s;
}
