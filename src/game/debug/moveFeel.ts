// Step 1.11 — Kael locked-on movement-feel A/B prototype (dev only).
//
//   Control — production: 1.8 m/s, instant velocity, current blends / turn
//   A       — 3.2 m/s, ~100 ms accel, ~80 ms stop, 0.10 s blend, turn 12
//   B       — 4.0 m/s, same response curve as A
//
// A is the chosen feel and is on for every fighter, in development and production.
// In development, window.__moveFeel = "Control" | "B" overrides it for comparison
// ("" or unset = A).

export type MoveFeelMode = "Control" | "A" | "B" | "";

/** Production locked-on stance pace (must stay unchanged when selector is off/Control). */
export const MOVE_FEEL_CONTROL_SPEED = 1.8;
export const MOVE_FEEL_A_SPEED = 3.2;
export const MOVE_FEEL_B_SPEED = 4.0;

/** Time constants for exponential approach of horizontal velocity (seconds). */
export const MOVE_FEEL_ACCEL_S = 0.1;
export const MOVE_FEEL_STOP_S = 0.08;

/** Footwork clip cross-fade while A/B is active (seconds). Production uses 0.25. */
export const MOVE_FEEL_BLEND_S = 0.1;

/** Lock-on face-target turn rate while A/B is active. Production footwork uses 10. */
export const MOVE_FEEL_LOCK_TURN = 12;

type Win = Window & {
  __moveFeel?: MoveFeelMode;
  __moveFeelMetrics?: MoveFeelMetrics;
  __moveFeelApi?: {
    set: (mode: MoveFeelMode) => void;
    get: () => MoveFeelMode;
    speeds: { Control: number; A: number; B: number };
  };
};

export type MoveFeelMetrics = {
  mode: MoveFeelMode;
  footwork: string | null;
  /** Speed written to setLinvel this frame (commanded). */
  commandedSpeed: number;
  /** Horizontal linvel at frame start (post-physics / post-damping from last step). */
  physicsSpeed: number;
  /** |Δposition|/dt this frame (actual capsule travel rate). */
  displacementSpeed: number;
  /** Alias of commandedSpeed for older HUD/playtest readers. */
  capsuleSpeed: number;
  targetSpeed: number;
  /** Euclidean chord from hold origin. */
  distanceM: number;
  /** Path length ∫|Δp| while holding (valid vs speed×time). */
  pathLengthM: number;
  holdMs: number;
  /** Time for commanded speed to reach 90% of target. */
  accelCmdMs: number;
  /** Time for displacement speed to reach 90% of target. */
  accelDispMs: number;
  /** Legacy: same as accelCmdMs. */
  accelToTargetMs: number;
  /** Time for commanded speed to fall below 0.15 after release. */
  stopCmdMs: number;
  /** Time for displacement speed to fall below 0.15 after release. */
  stopDispMs: number;
  /** Legacy: same as stopCmdMs. */
  stopMs: number;
  /** Time for commanded speed along new input to reach 90% after A↔D flip. */
  reverseMs: number;
  /** Peak |commanded − physics| while colliding / blocked (burst detector). */
  cmdPhysicsGap: number;
  /** Peak displacementSpeed in the 300 ms after leaving a blocked state. */
  postBlockBurst: number;
  /** Peak commandedSpeed in that same post-block window (detects command wind-up). */
  postBlockBurstCmd: number;
  linearDamping: number | null;
  anim: string | null;
  facingDot: number | null;
};

export function getMoveFeelMode(): MoveFeelMode {
  if (process.env.NODE_ENV === "production" || typeof window === "undefined") return "A";
  const m = (window as Win).__moveFeel;
  return m === "Control" || m === "B" ? m : "A";
}

/** True when the responsive curve (accel/stop/blend/turn) applies — A or B only. */
export function moveFeelResponsive(): boolean {
  const m = getMoveFeelMode();
  return m === "A" || m === "B";
}

/** Locked-on pace for the active mode; null = caller should use production footworkPace. */
export function moveFeelPace(): number | null {
  const m = getMoveFeelMode();
  if (m === "Control") return MOVE_FEEL_CONTROL_SPEED;
  if (m === "A") return MOVE_FEEL_A_SPEED;
  if (m === "B") return MOVE_FEEL_B_SPEED;
  return null;
}

export function moveFeelBlendSeconds(): number | null {
  return moveFeelResponsive() ? MOVE_FEEL_BLEND_S : null;
}

export function moveFeelLockTurnRate(): number | null {
  return moveFeelResponsive() ? MOVE_FEEL_LOCK_TURN : null;
}

/**
 * Exponential ease of horizontal velocity toward a target.
 * `tau` is the time constant in seconds (~63% of the gap closed per tau).
 */
export function easeHorizVelocity(
  curX: number,
  curZ: number,
  targetX: number,
  targetZ: number,
  dt: number,
  tau: number,
): { x: number; z: number } {
  const t = Math.max(1e-4, tau);
  const k = 1 - Math.exp(-Math.max(0, dt) / t);
  return {
    x: curX + (targetX - curX) * k,
    z: curZ + (targetZ - curZ) * k,
  };
}

/** Pick accel vs stop time-constant from whether there is stick input. */
export function moveFeelTau(hasInput: boolean): number {
  return hasInput ? MOVE_FEEL_ACCEL_S : MOVE_FEEL_STOP_S;
}

export function installMoveFeelWindow(): void {
  if (process.env.NODE_ENV === "production") return;
  const w = window as Win;
  w.__moveFeelApi = {
    set: (mode) => { w.__moveFeel = mode; },
    get: () => getMoveFeelMode(),
    speeds: {
      Control: MOVE_FEEL_CONTROL_SPEED,
      A: MOVE_FEEL_A_SPEED,
      B: MOVE_FEEL_B_SPEED,
    },
  };
  if (w.__moveFeel === undefined) w.__moveFeel = "";
}
