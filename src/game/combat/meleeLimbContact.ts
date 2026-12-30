// Reusable melee contact helpers for limb-based hits (Step 2B).
// Character-specific limb bones come from ability/kit config — not hardcoded here.
// Production combat stays on body-forward spheres; Variant B is gated by the
// development A/B harness (see jabContactCompare).

import { distance, spheresOverlap, sweepSphereHit } from "../core/hits";
import type { Vec3 } from "../core/hits";

/** Body-forward (A) vs striking-limb (B) contact. */
export type MeleeContactVariant = "A" | "B";

export type LimbPoseSample = {
  /** Ability / move id this sample belongs to. */
  abilityId: string;
  /** Combat action sequence so consumers can reject stale poses. */
  actionSeq: number;
  /** Configured bone name from ability.limb (e.g. mixamorigLeftHand). */
  bone: string;
  x: number;
  y: number;
  z: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  /** performance.now() when the mixer-driven sample was taken. */
  sampledAt: number;
};

/** Latest post-mixer limb pose per fighter (written by PlayerModel). */
const limbPoses = new Map<string, LimbPoseSample>();

export function publishLimbPose(fighterId: string, sample: LimbPoseSample): void {
  limbPoses.set(fighterId, sample);
}

export function readLimbPose(fighterId: string): LimbPoseSample | undefined {
  return limbPoses.get(fighterId);
}

export function clearLimbPose(fighterId: string): void {
  limbPoses.delete(fighterId);
}

export type MeleeContactQuery = {
  variant: MeleeContactVariant;
  /** Attacker capsule / body centre. */
  body: Vec3;
  aimX: number;
  aimZ: number;
  /** Ability range (metres) — horizontal gate for both variants. */
  range: number;
  /** Variant A hit-sphere radius (ability.radius). */
  bodyHitRadius: number;
  /** Variant B hit-sphere radius around the limb. */
  limbHitRadius: number;
  /** Striking limb pose; required for B. */
  limb: LimbPoseSample | null;
  /** When true, B also accepts a swept sphere from prev→current limb. */
  useSweep: boolean;
  targetCenter: Vec3;
  targetRadius: number;
};

export type MeleeContactResult = {
  hit: boolean;
  /** Sphere used for the check (body-forward or limb). */
  center: Vec3;
  radius: number;
  method: "body" | "limb" | "limb-sweep";
  /** Surface gap: distance(centers) − r1 − r2 (negative = overlap). */
  gap: number;
  /** Horizontal attacker→target distance (for the range gate). */
  horizontal: number;
  inRange: boolean;
  /** Instant limb overlap without sweep (for A/B diagnostics). */
  limbInstantHit: boolean;
  /** Sweep would have hit even if the instant sample missed. */
  limbSweepWouldHit: boolean;
  /**
   * Variant B asked for a limb sample that was missing/stale.
   * Always a miss — never falls back to the body sphere (avoids silent ghost hits).
   */
  missingLimb: boolean;
};

/** Collision-only knobs for limb contact (separate from ability.limb.size VFX). */
export type LimbCollisionConfig = {
  /** Hit-sphere radius around the sampled bone (metres). */
  radius: number;
  /** Swept sphere from previous→current limb sample. */
  useSweep: boolean;
};

function bodyForwardCenter(body: Vec3, aimX: number, aimZ: number, range: number): Vec3 {
  const len = Math.hypot(aimX, aimZ) || 1;
  const ax = aimX / len;
  const az = aimZ / len;
  return { x: body.x + ax * range * 0.55, y: body.y + 0.1, z: body.z + az * range * 0.55 };
}

/**
 * Resolve whether a melee strike contacts a target.
 * Variant A: existing body-forward sphere.
 * Variant B: limb-centred sphere (+ optional sweep), still gated by range.
 */
export function resolveMeleeContact(q: MeleeContactQuery): MeleeContactResult {
  const horizontal = Math.hypot(q.targetCenter.x - q.body.x, q.targetCenter.z - q.body.z);
  const inRange = horizontal <= q.range + q.targetRadius;

  const bodyCenter = bodyForwardCenter(q.body, q.aimX, q.aimZ, q.range);
  const bodyGap = distance(bodyCenter, q.targetCenter) - q.bodyHitRadius - q.targetRadius;

  let limbInstantHit = false;
  let limbSweepWouldHit = false;
  let limbGap = Infinity;
  if (q.limb) {
    const limbNow = { x: q.limb.x, y: q.limb.y, z: q.limb.z };
    const limbPrev = { x: q.limb.prevX, y: q.limb.prevY, z: q.limb.prevZ };
    limbGap = distance(limbNow, q.targetCenter) - q.limbHitRadius - q.targetRadius;
    limbInstantHit = spheresOverlap(limbNow, q.limbHitRadius, q.targetCenter, q.targetRadius);
    limbSweepWouldHit =
      limbInstantHit
      || sweepSphereHit(limbPrev, limbNow, q.limbHitRadius, q.targetCenter, q.targetRadius) != null;
  }

  if (q.variant === "A") {
    const hit = inRange && spheresOverlap(bodyCenter, q.bodyHitRadius, q.targetCenter, q.targetRadius);
    return {
      hit,
      center: bodyCenter,
      radius: q.bodyHitRadius,
      method: "body",
      gap: +bodyGap.toFixed(4),
      horizontal: +horizontal.toFixed(4),
      inRange,
      limbInstantHit,
      limbSweepWouldHit,
      missingLimb: false,
    };
  }

  // Variant B — limb contact from caller-supplied pose (bone name comes from ability config).
  // Missing limb ⇒ miss. Never substitute the body-forward sphere.
  if (!q.limb) {
    return {
      hit: false,
      center: bodyCenter,
      radius: q.limbHitRadius,
      method: q.useSweep ? "limb-sweep" : "limb",
      gap: +bodyGap.toFixed(4),
      horizontal: +horizontal.toFixed(4),
      inRange,
      limbInstantHit: false,
      limbSweepWouldHit: false,
      missingLimb: true,
    };
  }

  if (!inRange) {
    return {
      hit: false,
      center: { x: q.limb.x, y: q.limb.y, z: q.limb.z },
      radius: q.limbHitRadius,
      method: q.useSweep ? "limb-sweep" : "limb",
      gap: +limbGap.toFixed(4),
      horizontal: +horizontal.toFixed(4),
      inRange,
      limbInstantHit,
      limbSweepWouldHit,
      missingLimb: false,
    };
  }

  const limbNow = { x: q.limb.x, y: q.limb.y, z: q.limb.z };
  const hit = q.useSweep ? limbSweepWouldHit : limbInstantHit;
  return {
    hit,
    center: limbNow,
    radius: q.limbHitRadius,
    method: q.useSweep ? "limb-sweep" : "limb",
    gap: +limbGap.toFixed(4),
    horizontal: +horizontal.toFixed(4),
    inRange,
    limbInstantHit,
    limbSweepWouldHit,
    missingLimb: false,
  };
}

/** Fresh enough to trust for the same action (mixer just wrote it). */
export function limbSampleIsFresh(
  sample: LimbPoseSample | undefined,
  abilityId: string,
  actionSeq: number,
  nowMs: number,
  maxAgeMs = 48,
): sample is LimbPoseSample {
  return !!sample
    && sample.abilityId === abilityId
    && sample.actionSeq === actionSeq
    && nowMs - sample.sampledAt <= maxAgeMs;
}
