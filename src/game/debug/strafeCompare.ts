// Phase 2B — Kael continuous left-strafe A/B/C comparison (dev only).
//
//   A — capsule 1.2 m/s + A_fast continuous strafe at authored cadence
//   B — capsule 1.5 m/s + same clip, playback scaled 1.25×
//   C — capsule 1.8 m/s + shared walk (production baseline)
//
// Set window.__strafeCompare = "A" | "B" | "C" | "" (off).

export type StrafeCompareMode = "A" | "B" | "C" | "";

/** Authored A_fast cycle: 0.30 m / 0.25 s → 1.2 m/s. */
export const STRAFE_A_SPEED = 1.2;
export const STRAFE_B_SPEED = 1.5;
/** Production locked-on stance pace (unchanged constant; C reads this via footwork). */
export const STRAFE_C_SPEED = 1.8;

/** B playback = B_speed / A_speed so visual stride rate matches capsule. */
export const STRAFE_B_TIMESCALE = STRAFE_B_SPEED / STRAFE_A_SPEED;

export const STRAFE_LEFT_CONTINUOUS = "/animations/kael/dev/strafe-left-continuous.fbx";

type Win = Window & {
  __strafeCompare?: StrafeCompareMode;
  __strafeMetrics?: StrafeMetrics;
  __strafeCompareApi?: {
    set: (mode: StrafeCompareMode) => void;
    get: () => StrafeCompareMode;
    speeds: { A: number; B: number; C: number };
  };
};

export type StrafeMetrics = {
  mode: StrafeCompareMode;
  footwork: string | null;
  capsuleSpeed: number;
  targetSpeed: number;
  distanceM: number;
  samples: number;
  /** Time since input started producing sideLeft (ms). */
  holdMs: number;
  /** Estimated time to reach ≥90% target speed after hold start (ms); -1 if never. */
  accelToTargetMs: number;
  /** Time from release to speed < 0.15 m/s (ms); -1 while still moving / not released. */
  stopMs: number;
  anim: string | null;
};

export function getStrafeCompareMode(): StrafeCompareMode {
  if (process.env.NODE_ENV === "production") return "";
  const m = (window as Win).__strafeCompare;
  return m === "A" || m === "B" || m === "C" ? m : "";
}

/** Capsule pace override while locked on under A/B; null = use production footworkPace. */
export function strafeComparePace(): number | null {
  const m = getStrafeCompareMode();
  if (m === "A") return STRAFE_A_SPEED;
  if (m === "B") return STRAFE_B_SPEED;
  return null;
}

/** True when left strafe should use the continuous A_fast lower clip. */
export function strafeCompareUsesContinuousLeft(): boolean {
  const m = getStrafeCompareMode();
  return m === "A" || m === "B";
}

export function strafeCompareLeftTimescale(): number {
  return getStrafeCompareMode() === "B" ? STRAFE_B_TIMESCALE : 1;
}

export function installStrafeCompareWindow(): void {
  if (process.env.NODE_ENV === "production") return;
  const w = window as Win;
  w.__strafeCompareApi = {
    set: (mode) => { w.__strafeCompare = mode; },
    get: () => getStrafeCompareMode(),
    speeds: { A: STRAFE_A_SPEED, B: STRAFE_B_SPEED, C: STRAFE_C_SPEED },
  };
  // Fresh load: off (shared walk-strafe). Experimental continuous left only after set(...).
  w.__strafeCompare = "";
}
