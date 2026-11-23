// Locked-on combat footwork, kept apart from damage and the element.
// The capsule stays the thing that moves through the world. These rules only
// choose when it may step, and how fast, while a fighter is squared up.

import type { Ability } from "../core/abilities";
import type { Phase } from "../combat/combatState";
import type { Footwork } from "../core/kit";

/** Free running, locked-on combat steps, or a move that is allowed to travel. */
export type MoveMode = "free" | "footwork" | "attack";

/**
 * A step this large already plays as its own leg layer in PlayerModel.
 * Anything smaller is a pose stood in place, so the capsule must not slide.
 */
export const LAYERED_STEP = 3;

/**
 * Pace of a locked-on step when the style has a stance but no step clips.
 * Slow enough for the shared in-place walk to read as steps.
 */
export const STANCE_STEP_SPEED = 1.8;

/** Playback rate of that shared walk while locked on. */
export const WALK_FOOTWORK_SCALE = 1.4;

/**
 * A stepAll kick stays planted, then eases up to its travel speed across the
 * last moments of the wind-up, so the capsule does not lurch as the strike lands.
 */
export const KICK_EASE_MS = 140;

/**
 * How far the hips travel during the wind-up of a clip that actually steps,
 * in metres along the fighter's facing. Negative steps back. Measured from
 * the clip; planted strikes are absent and stay still.
 */
const WINDUP_TRAVEL_M: Readonly<Record<string, number>> = {
  fire_front_kick: 0.38, // combat/frontkick.fbx, 3.50–3.98 s
  fwd_kick: 0.38, // the same front kick
  air_esquiva: -0.54, // aera/esquiva-3.fbx, 0–0.47 s
  air_hb_esquiva: -0.58, // aera/esquiva-2.fbx, 0–0.40 s
};

/** Hermite smoothstep. 0 and 1 stay put, the middle rises evenly. */
export function smoothstep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

/** 0 until the last {@link KICK_EASE_MS} of the wind-up, then 0→1. */
export function kickTravelEase(elapsedMs: number, windupMs: number): number {
  if (windupMs <= KICK_EASE_MS) return smoothstep(windupMs <= 0 ? 1 : elapsedMs / windupMs);
  const start = windupMs - KICK_EASE_MS;
  if (elapsedMs <= start) return 0;
  if (elapsedMs >= windupMs) return 1;
  return smoothstep((elapsedMs - start) / KICK_EASE_MS);
}

export function isKick(a: Ability): boolean {
  return !!a.limb?.bone.includes("Foot");
}

export function isHandStrike(a: Ability): boolean {
  return !!a.limb?.bone.includes("Hand");
}

/** The legs are already a separate step under this strike. */
export function legsAreStepping(a: Ability): boolean {
  return a.kind === "melee" && (Math.abs(a.stepSpeed) >= LAYERED_STEP || (a.stepSide ?? 0) >= LAYERED_STEP);
}

const NO_STEP = { forward: 0, side: 0 };

/**
 * The scripted step added to the capsule during an attack.
 * A kick stays planted through its wind-up, except a kick whose clip already
 * steps (it covers that distance by the strike) and a kick that travels the
 * whole move (it eases in over the last {@link KICK_EASE_MS}). On the ground,
 * any other step happens only when the move says the whole body travels
 * (`stepAll`) or the clip already steps its legs (a hand strike at
 * {@link LAYERED_STEP} or more). In the air, outside a kick's wind-up, the
 * previous step is kept. A leap is not this step: physics carries that on its own.
 */
export function scriptedStep(a: Ability, phase: Phase, grounded: boolean, elapsedMs = 0): { forward: number; side: number } {
  if (a.kind !== "melee") return NO_STEP;
  const windupTravel = phase === "windup" && grounded ? WINDUP_TRAVEL_M[a.id] : undefined;
  if (windupTravel !== undefined && a.windupMs > 0) {
    return { forward: windupTravel / (a.windupMs / 1000), side: 0 };
  }
  const travelling = phase === "windup" || !!a.stepAll;
  if (!travelling) return NO_STEP;
  if (isKick(a) && phase === "windup") {
    if (!a.stepAll) return NO_STEP;
    const ease = kickTravelEase(elapsedMs, a.windupMs);
    return { forward: a.stepSpeed * ease, side: (a.stepSide ?? 0) * ease };
  }
  if (!grounded) return { forward: a.stepSpeed, side: a.stepSide ?? 0 };
  if (a.stepAll || (isHandStrike(a) && legsAreStepping(a))) {
    return { forward: a.stepSpeed, side: a.stepSide ?? 0 };
  }
  return NO_STEP;
}

/**
 * Locked on, on the ground, and free to step.
 * Dashes, leaps, flight, boosts and the element rides keep the velocity they
 * already set. Footwork never replaces those.
 */
export function footworkEligible(o: {
  lockedOn: boolean;
  grounded: boolean;
  sprint: boolean;
  attacking: boolean;
  dashing: boolean;
  comboLocked: boolean;
  down: boolean;
  inHitstun: boolean;
  flying: boolean;
  leaping: boolean;
  boosting: boolean;
  slamming: boolean;
  suspended: boolean;
  riding: boolean;
  inVortex: boolean;
}): boolean {
  return o.lockedOn && o.grounded && !o.sprint && !o.attacking && !o.dashing && !o.comboLocked && !o.down && !o.inHitstun
    && !o.flying && !o.leaping && !o.boosting && !o.slamming && !o.suspended && !o.riding && !o.inVortex;
}

/**
 * How fast the capsule steps while locked on.
 * A style with its own clips keeps that pace. Everyone else uses the stance
 * pace, scaled by how quick the style already moves.
 */
export function footworkPace(foot: Footwork | undefined, moveScale: number): number {
  if (foot) return foot.speed;
  return STANCE_STEP_SPEED * moveScale;
}

/** Which way the feet step while locked on. A and D name the side. */
export type FootworkWay = "forward" | "back" | "sideLeft" | "sideRight";

/** Which ginga or side-step clip to play. A step that also goes forward uses the forward clip. */
export function footworkDirection(forward: number, strafe: number): FootworkWay | null {
  if (forward === 0 && strafe === 0) return null;
  if (forward > 0) return "forward";
  if (forward < 0) return "back";
  return strafe < 0 ? "sideLeft" : "sideRight";
}
