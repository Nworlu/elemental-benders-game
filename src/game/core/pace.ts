// The pace of a strike: a fast wind-up, an explosive strike, and a held
// follow-through, as speeds of its motion-capture clip. The clip always reaches
// its strike exactly when the hit lands (see animation/form.ts); this file
// says how long the wind-up should then be, and which moves are thrown on the run.

import type { Ability } from "./abilities";

export const PACE = {
  /** The wind-up, the strike itself, and the follow-through right after it (1: as recorded). */
  windup: 1.4,
  strike: 1.8,
  hold: 0.8,
  /** The strike is the last part of the clip before the hit: this share of it. */
  strikeShare: 0.4,
  /** The follow-through is held for the time the hit is live and this long after (ms). */
  holdMs: 60,
  /** A wind-up is never cut to less than this share of what the move was given (it must stay readable). */
  shortest: 0.8,
} as const;

/** How long a clip takes to reach its strike at that pace (ms). A heavy style (weight over 1) takes longer. */
export function pacedWindupMs(clipSeconds: number, weight = 1): number {
  return ((clipSeconds * (1 - PACE.strikeShare)) / PACE.windup + (clipSeconds * PACE.strikeShare) / PACE.strike) * 1000 * Math.max(1, weight);
}

/** A plain strike: nothing in it (a jump, a charge, a hold) depends on the clip's own timing. */
function plain(a: Ability): boolean {
  if (a.kind === "dash" || !a.anim || a.leap || a.anim.hips === "clamp") return false;
  return a.kind !== "melee" || (!a.charge && !a.channel && !a.stepAll);
}

/**
 * A strike whose wind-up is slower than the pace strikes sooner. The time saved
 * goes into its recovery, so a single blow leaves a fighter open for as long as
 * before; following it up is what gets quicker.
 */
export function paced<A extends Ability>(a: A, weight = 1): A {
  if (!plain(a) || a.windupMs <= 0) return a;
  const windupMs = Math.round(Math.max(pacedWindupMs(a.anim!.peak - a.anim!.start, weight), a.windupMs * PACE.shortest));
  return windupMs < a.windupMs ? { ...a, windupMs, recoveryMs: a.recoveryMs + a.windupMs - windupMs } : a;
}

/**
 * How much of its pace on the run a fighter keeps while bending: through a light
 * strike, through a heavy one (or a special), and while an element is being
 * worked with X held.
 */
export const ON_THE_MOVE = { light: 1, heavy: 0.7, held: 0.6 } as const;

/** Longer to wind up than this, and a move is thrown standing (ms). */
const LONGEST_WINDUP_MS = { light: 350, heavy: 600 } as const;
/** Bending thrown from the hands. Everything else a move can call up rises out of the ground, or all round: those are planted. */
const THROWN: ReadonlySet<string> = new Set(["lightning", "whip", "gust"]);
/** Held bends that pour out of the hands or draw something in. (A wall is held up, and a spin or a gathering is the whole body.) */
const WORKED: ReadonlySet<string> = new Set(["flameStream", "barrage", "undertow", "vacuum"]);

/** A move that brings its own steps: a lunge, a slip to the side, a retreat. */
const ownSteps = (a: Ability) => a.kind === "melee" && (!!a.stepSide || !!a.evasionMs || a.stepSpeed < 0 || a.stepSpeed >= 3);

/**
 * How much of the run is kept while this move is thrown (see ON_THE_MOVE), or 0
 * if it is thrown standing. Bending with the hands or elbows can be done while
 * running or strafing, the arms and body striking over the legs. Kicks are
 * planted (the legs are the strike), and so are charged blows and grabs.
 */
export function strikesOnTheMove(a: Ability, slot: "light" | "heavy" = "light"): number {
  if (!/Hand|ForeArm/.test(a.limb?.bone ?? "") || a.mirrorWhen || (a.fx && !THROWN.has(a.fx))) return 0;
  if (a.kind === "melee" && a.channel) return WORKED.has(a.channel.power) ? ON_THE_MOVE.held : 0;
  if (!plain(a) || a.windupMs > LONGEST_WINDUP_MS[slot] || (a.kind === "melee" && a.then)) return 0;
  return slot === "heavy" && ownSteps(a) ? 0 : ON_THE_MOVE[slot];
}
