// Step 1.12 — Kael recovery-footwork Control/A/B (dev only).
//
//   Control — production: lockUntil + attackHeld refresh plant after attacks
//   A       — footwork allowed once actionId clears (combo string window untouched)
//   B       — also allow limited footwork in the latter half of recovery
//
// A is the chosen feel and is on for every fighter, in development and production.
// In development, window.__recoveryFeel = "Control" | "B" overrides it ("" or unset = A).
// Pair with __moveFeel = "A" (3.2 m/s) for the accepted movement-feel prototype.

export type RecoveryFeelMode = "Control" | "A" | "B" | "";

/** Latter portion of recovery where Variant B may move (share of recoveryMs). */
export const RECOVERY_FEEL_LATE_SHARE = 0.5;

/** Speed scale for Variant B late-recovery footwork (full pace after action ends). */
export const RECOVERY_FEEL_LATE_SPEED_SCALE = 0.5;

type Win = Window & {
  __recoveryFeel?: RecoveryFeelMode;
  __recoveryFeelMetrics?: RecoveryFeelMetrics;
  __recoveryFeelApi?: {
    set: (mode: RecoveryFeelMode) => void;
    get: () => RecoveryFeelMode;
  };
};

export type RecoveryFeelMetrics = {
  mode: RecoveryFeelMode;
  actionId: string | null;
  phase: string;
  attackHeld: boolean;
  heavyHeld: boolean;
  lockRemainingMs: number;
  /** Elapsed since actionId cleared (ms); -1 while still in an action. */
  sinceActionEndMs: number;
  /** Time from action end to first commanded horiz speed > 0.2. */
  timeToMoveMs: number;
  commandedSpeed: number;
  lateRecovery: boolean;
  footwork: string | null;
  anim: string | null;
};

export function getRecoveryFeelMode(): RecoveryFeelMode {
  if (process.env.NODE_ENV === "production" || typeof window === "undefined") return "A";
  const m = (window as Win).__recoveryFeel;
  return m === "Control" || m === "B" ? m : "A";
}

/** A/B: ignore post-attack lockUntil for locomotion (combo.ts window unchanged). */
export function recoveryFeelIgnoresPostAttackLock(): boolean {
  const m = getRecoveryFeelMode();
  return m === "A" || m === "B";
}

/**
 * Variant B: latter half of recovery may footwork while actionId is still set.
 * Windup/active always planted.
 */
export function recoveryFeelLateRecovery(
  phase: string,
  intoRecoveryMs: number,
  recoveryMs: number,
): boolean {
  if (getRecoveryFeelMode() !== "B") return false;
  if (phase !== "recovery" || recoveryMs <= 0) return false;
  return intoRecoveryMs >= recoveryMs * RECOVERY_FEEL_LATE_SHARE;
}

export function recoveryFeelLatePaceScale(): number {
  return RECOVERY_FEEL_LATE_SPEED_SCALE;
}

export function installRecoveryFeelWindow(): void {
  if (process.env.NODE_ENV === "production") return;
  const w = window as Win;
  w.__recoveryFeelApi = {
    set: (mode) => { w.__recoveryFeel = mode; },
    get: () => getRecoveryFeelMode(),
  };
  if (w.__recoveryFeel === undefined) w.__recoveryFeel = "";
}
