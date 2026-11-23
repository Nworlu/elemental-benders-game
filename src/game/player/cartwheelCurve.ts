// A development comparison for Cartwheel Gale.
// The capsule still moves with scriptedStep. This module only asks what the
// capsule would do if its speed followed the cartwheel clip, including the
// gather-and-snap warp, while covering the same distance overall.

import type { Ability, MeleeAbility } from "../core/abilities";
import { formPlayback } from "../animation/form";
import { scriptedStep } from "./footwork";

/** Hip speed of public/animations/aera/cartwheel.fbx, metres per second, from 0.80 s to 2.40 s. */
const HIP_SPEED: readonly (readonly [number, number])[] = [
  [0.8, 1.296], [0.85, 1.296], [0.9, 0.725], [0.95, 0.783], [1.0, 1.789], [1.05, 2.166],
  [1.1, 1.257], [1.15, 1.371], [1.2, 2.955], [1.25, 3.249], [1.3, 1.721], [1.35, 1.604],
  [1.4, 2.982], [1.45, 2.453], [1.5, 0.768], [1.55, 0.624], [1.6, 1.452], [1.65, 2.352],
  [1.7, 1.543], [1.75, 1.739], [1.8, 3.811], [1.85, 3.634], [1.9, 1.646], [1.95, 1.538],
  [2.0, 2.852], [2.05, 1.307], [2.1, 2.446], [2.15, 1.058], [2.2, 1.53], [2.25, 1.106],
  [2.3, 0.457], [2.35, 0.408], [2.4, 0.686],
];

/** Where the cartwheel clip is, in seconds, at `sinceMs` into the move. */
export function cartwheelClipTime(a: MeleeAbility, sinceMs: number, weight: number): number {
  const anim = a.anim;
  if (!anim || a.windupMs <= 0) return anim?.start ?? 0;
  const span = anim.peak - anim.start;
  const windupTs = span / (a.windupMs / 1000);
  if (sinceMs <= a.windupMs) {
    const { gatherTime, gatherClip } = formPlayback(weight);
    const gatherMs = a.windupMs * gatherTime;
    if (sinceMs <= gatherMs) {
      const u = gatherMs <= 0 ? 1 : sinceMs / gatherMs;
      return anim.start + span * gatherClip * u;
    }
    const snapMs = a.windupMs - gatherMs;
    const u = snapMs <= 0 ? 1 : (sinceMs - gatherMs) / snapMs;
    return anim.start + span * (gatherClip + (1 - gatherClip) * u);
  }
  const restSec = Math.max(0.05, (a.activeMs + a.recoveryMs) / 1000);
  const followTs = Math.min(windupTs * 1.8, Math.max(0.35, (anim.end - anim.peak) / restSec));
  return Math.min(anim.end, anim.peak + ((sinceMs - a.windupMs) / 1000) * followTs);
}

function hipSpeed(clipTime: number): number {
  const rows = HIP_SPEED;
  if (clipTime <= rows[0][0]) return rows[0][1];
  const last = rows[rows.length - 1];
  if (clipTime >= last[0]) return last[1];
  for (let i = 1; i < rows.length; i++) {
    const [t1, v1] = rows[i];
    if (clipTime <= t1) {
      const [t0, v0] = rows[i - 1];
      const u = (clipTime - t0) / (t1 - t0);
      return v0 + (v1 - v0) * u;
    }
  }
  return last[1];
}

function phaseOf(a: MeleeAbility, elapsedMs: number): "windup" | "active" | "recovery" {
  if (elapsedMs < a.windupMs) return "windup";
  if (elapsedMs < a.windupMs + a.activeMs) return "active";
  return "recovery";
}

function integrate(speedAt: (ms: number) => number, untilMs: number): number {
  let distance = 0;
  for (let t = 0; t < untilMs; t += 1) {
    distance += speedAt(t) * Math.min(1, untilMs - t) / 1000;
  }
  return distance;
}

export type CartwheelComparison = {
  /** Metres the capsule travels before the hit, with the ease that is in the game. */
  currentHit: number;
  /** Metres it would travel before the hit if the clip's speed were used. */
  proposedHit: number;
  currentTotal: number;
  proposedTotal: number;
  /** Proposed speed at one moment, metres per second. */
  proposedSpeed: (elapsedMs: number) => number;
};

/** The current ease against a clip-shaped curve scaled to the same total distance. */
export function compareCartwheel(a: MeleeAbility, weight: number): CartwheelComparison {
  const totalMs = a.windupMs + a.activeMs + a.recoveryMs;
  const currentSpeed = (ms: number) => scriptedStep(a, phaseOf(a, ms), true, ms).forward;
  const clipSpeed = (ms: number) => hipSpeed(cartwheelClipTime(a, ms, weight));
  const currentTotal = integrate(currentSpeed, totalMs);
  const clipDistance = integrate(clipSpeed, totalMs);
  const scale = clipDistance > 1e-6 ? currentTotal / clipDistance : 1;
  const proposedSpeed = (ms: number) => clipSpeed(ms) * scale;
  return {
    currentHit: integrate(currentSpeed, a.windupMs),
    proposedHit: integrate(proposedSpeed, a.windupMs),
    currentTotal,
    proposedTotal: integrate(proposedSpeed, totalMs),
    proposedSpeed,
  };
}

/**
 * Whether a melee strike at this distance would connect after the attacker has
 * already travelled `traveled` metres straight at the target. Matches the hit
 * test: within range of the body, and overlapping the strike sphere.
 */
export function meleeWouldConnect(startDistance: number, traveled: number, range: number, radius: number, targetRadius = 0.6): boolean {
  const gap = Math.abs(startDistance - traveled);
  if (gap > range + targetRadius) return false;
  return Math.abs(startDistance - (traveled + range * 0.55)) <= radius + targetRadius;
}

/** One line for the movement readout. Null for every move except Cartwheel Gale. */
export function cartwheelReadout(a: Ability, elapsedMs: number, weight: number): string | null {
  if (a.kind !== "melee" || a.id !== "air_cartwheel") return null;
  const c = compareCartwheel(a, weight);
  return `curve ${c.proposedSpeed(elapsedMs).toFixed(2)} m/s  hit ${c.proposedHit.toFixed(2)} m vs ${c.currentHit.toFixed(2)} m (not applied)`;
}
