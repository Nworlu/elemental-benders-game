// When a foot comes down. Taken from the feet themselves as the body is drawn, so a
// step is heard as the foot is seen to land, in any walk, run, kick or dodge.

export const FOOTFALL = {
  /** It has left the ground once it is this far above where it stood (m), and has to come down by as much to land. */
  lifted: 0.05,
  /** It lands when, this near the ground (m; the ankle is what is followed), its fall is checked: down to this share of the fastest it fell, or to this (m/s). */
  near: 0.26,
  checked: 0.35,
  stopped: 0.35,
  /** Come down from this high (m), it lands as hard as a foot does. */
  high: 0.6,
  /** The same foot does not land twice within this (ms). */
  gapMs: 130,
} as const;

/** A foot followed: whether it is off the ground, the lowest it has stood and the highest it has been and the fastest it has fallen since, and where it was last. */
export type Foot = { up: boolean; low: number; top: number; fastest: number; last: number; at: number };
export const newFoot = (): Foot => ({ up: false, low: Infinity, top: 0, fastest: 0, last: Infinity, at: -1e9 });

/**
 * Follow a foot: `height` is how far its ankle is above the ground (m) now, `seconds`
 * how long since it was last asked. Returns how hard it has just come down (over 0, up
 * to 1), or 0 if it has not.
 */
export function followFoot(f: Foot, height: number, now: number, seconds: number): number {
  const speed = seconds > 0 && f.last !== Infinity ? (height - f.last) / seconds : 0;
  f.last = height;
  if (!f.up) {
    f.low = Math.min(f.low, height);
    if (height > f.low + FOOTFALL.lifted) { f.up = true; f.top = height; f.fastest = 0; }
    return 0;
  }
  f.top = Math.max(f.top, height);
  f.fastest = Math.max(f.fastest, -speed);
  const fell = f.top - height;
  if (height > FOOTFALL.near || fell < FOOTFALL.lifted || -speed > Math.max(FOOTFALL.stopped, FOOTFALL.checked * f.fastest)) return 0;
  f.up = false;
  f.low = height;
  if (now - f.at < FOOTFALL.gapMs) return 0;
  f.at = now;
  return Math.min(1, fell / FOOTFALL.high);
}

/** Off the ground altogether (a jump): coming down from it is a landing, not a step. */
export function footInAir(f: Foot, now: number): void {
  f.up = false;
  f.low = f.last = Infinity;
  f.at = now;
}

export type Footfall = { id: string; x: number; z: number; /** How hard (0 to 1). */ hard: number };
const listeners = new Set<(s: Footfall) => void>();
/** Hear of every step any fighter takes. */
export function onFootfall(l: (s: Footfall) => void): () => void {
  listeners.add(l);
  return () => { listeners.delete(l); };
}
export function emitFootfall(s: Footfall): void {
  for (const l of listeners) l(s);
}
