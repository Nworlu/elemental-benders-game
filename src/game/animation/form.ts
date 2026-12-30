// The form of a strike, as playback speeds of its clip: the body winds up, the
// last part of it snaps so the element leaves the limb exactly when the hit
// lands, and the pose at the end of the blow is held a moment before the body
// recovers. The speeds aimed for are in core/pace.ts.
//
// Heavier styles (earth) stay wound up longer and snap harder. Lighter styles
// (air, a fast chain of punches) flow through more evenly.

import type { Ability } from "../core/abilities";
import { PACE } from "../core/pace";

export type Form = {
  /** Speed of the wind-up, and of the strike that ends it. */
  windup: number;
  strike: number;
  /** Share of the wind-up's time (0..1) after which the strike begins. */
  strikeAt: number;
};

/**
 * How a strike whose clip would reach the hit on time at a constant speed of
 * `plainSpeed` is played. The strike is never slower than its pace: with time to
 * spare, the wind-up takes it; with too little, both go faster.
 */
export function formOf(plainSpeed: number, weight = 1): Form {
  const share = PACE.strikeShare;
  // (both parts at their pace, this is the constant speed they come to)
  const together = 1 / ((1 - share) / PACE.windup + share / PACE.strike);
  const snap = Math.min(1.3, Math.max(0.9, 1 + (weight - 1) * 0.5));
  const strike = Math.max(1, plainSpeed / together) * PACE.strike * snap;
  const strikeTime = (share * plainSpeed) / strike;
  return { windup: ((1 - share) * plainSpeed) / (1 - strikeTime), strike, strikeAt: 1 - strikeTime };
}

/**
 * Playback speed `sinceMs` into a wind-up of `windupMs`. A wind-up of 0 ms keeps
 * the plain speed.
 *
 * `fromMs`: until then the clip must stay on its own timing, because something
 * else goes by it: the moment a leap leaves the ground, the point a charge is
 * held at. The form is made in what is left: a leap hangs, then snaps; a charge
 * let go bursts out.
 */
export function formTimeScale(plainSpeed: number, sinceMs: number, windupMs: number, weight = 1, fromMs = 0): number {
  if (windupMs <= 0 || sinceMs < fromMs) return plainSpeed;
  const f = formOf(plainSpeed, weight);
  return sinceMs < strikeStartsAt(plainSpeed, windupMs, weight, fromMs) ? f.windup : f.strike;
}

/** How far into the wind-up the strike itself begins (ms). */
export function strikeStartsAt(plainSpeed: number, windupMs: number, weight = 1, fromMs = 0): number {
  const from = Math.min(fromMs, windupMs);
  return from + (windupMs - from) * formOf(plainSpeed, weight).strikeAt;
}

/** The part of a move's wind-up that keeps its clip's own timing (see formTimeScale). */
export function ownTimingMs(a: Ability): number {
  if (a.kind !== "melee") return 0;
  if (a.charge) return a.windupMs * a.charge.holdAt;
  return a.leap?.delayMs ?? 0;
}

/** A rush or a dodge: this share of its time, at this much more than its even speed. */
const BURST = { share: 0.3, speed: 1.6 } as const;

/** A dash bursts into its pose and eases through the rest, ending exactly when it does. */
export function dashTimeScale(clipSeconds: number, seconds: number, sinceMs: number): number {
  const even = clipSeconds / Math.max(0.1, seconds);
  return sinceMs < seconds * 1000 * BURST.share ? even * BURST.speed : (even * (1 - BURST.share * BURST.speed)) / (1 - BURST.share);
}

/** The slowest and fastest a body recovers from a blow (speeds of the clip). */
const RECOVER = { min: 0.5, max: 2.4 };

export type FollowThrough = {
  /** Playback speed now. */
  speed: number;
  /** How long after the hit the clip reaches its end (ms). */
  endsMs: number;
};

/**
 * After the hit, `sinceMs` after it: the end of the blow is held (slow) for as
 * long as the hit is live and a moment more, then the rest of the clip is
 * played over the rest of the move, so it ends as the move does.
 */
export function followThrough(clipSeconds: number, sinceMs: number, activeMs: number, recoveryMs: number): FollowThrough {
  const holdMs = Math.min(activeMs + PACE.holdMs, activeMs + recoveryMs);
  const left = Math.max(0, clipSeconds - (holdMs / 1000) * PACE.hold);
  const time = Math.max(0.05, (activeMs + recoveryMs - holdMs) / 1000);
  const recover = Math.min(RECOVER.max, Math.max(RECOVER.min, left / time));
  return { speed: sinceMs < holdMs ? PACE.hold : recover, endsMs: holdMs + (left / recover) * 1000 };
}
