// How a blow looks while it is frozen (the hit pause: HITSTOP in combatState.ts
// says how long each kind holds). The one who struck stands like a statue at full
// stretch; the one who was struck is caught already folding from it, and shudders
// along the way of the blow until time lets go. Standard: CLAUDE.md, "Anime
// Hit-Sparks & Dynamic Camera" (the 40 ms hit-stop freeze).

/** Tuning. Times in ms unless it says otherwise. */
export const IMPACT = {
  /**
   * How each reaction plays: where in its clip the one struck is caught as the
   * blow lands (s), and how fast it goes on once the freeze lets go. The clips
   * all begin with a quarter to half a second of hardly moving, which is longer
   * than a light hit lasts: from the start, nobody would ever be seen to flinch.
   */
  reaction: {
    /** Folding over a blow to the body: bent furthest at 0.7. */
    hit: { caught: 0.42, speed: 1.4 },
    /** Thrown back off the feet: the head snaps back at 0.65, on the floor at 1.2. */
    knockedDown: { caught: 0.64, speed: 1 },
    /** Reeling from a parry or a broken guard: bent over by 0.25. */
    stunned: { caught: 0.18, speed: 0.55 },
  },
  /** How much of the change into that pose is over in the first frame of the freeze (a share; the rest melts in after it). */
  melted: 0.75,
  shudder: {
    /** How far the body is thrown to and fro (m): so much for each ms of the freeze, and no further than the most. */
    metresPerMs: 0.0007, most: 0.075,
    /** Once there and back. */
    periodMs: 36,
  },
  /** How much of its usual pace loose cloth keeps while its wearer is frozen. */
  clothPace: 0.2,
} as const;

/**
 * How far along the way of the blow the one struck stands from their place (m),
 * `age` ms into a freeze of `ms`. It begins at its furthest, thrown back by the
 * blow, and has died away by the time the freeze ends.
 */
export function shudder(age: number, ms: number): number {
  if (age < 0 || ms <= 0 || age >= ms) return 0;
  const reach = Math.min(IMPACT.shudder.most, ms * IMPACT.shudder.metresPerMs);
  return reach * (1 - age / ms) * Math.cos((age / IMPACT.shudder.periodMs) * Math.PI * 2);
}
