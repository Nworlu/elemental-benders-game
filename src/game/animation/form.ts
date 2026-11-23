// The form of a strike: the body coils while the element is drawn in, then the
// last part of the wind-up snaps so the element leaves the limb when the hit
// lands. Heavier styles (earth) hold the coil longer. Lighter styles (air, a
// fast chain of punches) still gather, then release sooner.
//
// The two speeds are chosen so the clip's strike (start → peak) still arrives
// exactly at the end of the wind-up. Only the shape of the wind-up changes.

export type FormSplit = {
  /** Share of the wind-up spent gathering (0..1). */
  gatherTime: number;
  /** Share of the strike clip played during that gather (0..1). The rest snaps out after. */
  gatherClip: number;
};

/** How a style of this weight splits its wind-up. Weight 1 is the standard. */
export function formPlayback(weight = 1): FormSplit {
  const w = Math.min(1.6, Math.max(0.6, weight));
  const t = (w - 0.6) / 1.0;
  return {
    gatherTime: 0.5 + t * 0.24,
    gatherClip: 0.45 - t * 0.19,
  };
}

/**
 * Playback speed for a wind-up whose plain speed (the one that lands the strike
 * on time at a constant rate) is `windupTs`. `sinceMs` is how far into the move
 * we are. A wind-up of 0 ms keeps the plain speed.
 */
export function formTimeScale(windupTs: number, sinceMs: number, windupMs: number, weight = 1): number {
  if (windupMs <= 0) return windupTs;
  const { gatherTime, gatherClip } = formPlayback(weight);
  const gathering = sinceMs < windupMs * gatherTime;
  return gathering ? windupTs * (gatherClip / gatherTime) : windupTs * ((1 - gatherClip) / (1 - gatherTime));
}
