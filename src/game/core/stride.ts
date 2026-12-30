// Moving while striking: how the movement keys carry a fighter through a light
// strike thrown on the run (see strikesOnTheMove in pace.ts).

export const STRIDE = {
  /** The share of the running speed kept, and when moving away from what is struck at. */
  share: 0.65,
  back: 0.35,
  /** Nearer than this (m), a sidestep circles the opponent instead of running off past them. */
  circle: 6,
  /** Circling out of reach of a blow, how quickly it closes back in: m/s for each metre too far, and at most. */
  pull: 3,
  pullMax: 2.4,
  /**
   * Between running at them and backing off is a sidestep (cosines). It is wide,
   * because the keys follow the camera, which swings round a little behind.
   */
  ahead: 0.6,
  away: -0.6,
} as const;

export type Stride = {
  /** Where the keys point (a unit vector) and the running speed. */
  dirX: number; dirZ: number; speed: number;
  /** Where the strike is aimed (a unit vector, level). */
  aimX: number; aimZ: number;
  /** How far the opponent is, if there is one in front. */
  distance: number | null;
  /** The distance a blow is thrown from; null for a shot, which keeps whatever distance it has. */
  from: number | null;
};

export function strideVelocity(s: Stride): { vx: number; vz: number } {
  const along = s.dirX * s.aimX + s.dirZ * s.aimZ;
  if (along < STRIDE.away) return { vx: s.dirX * s.speed * STRIDE.back, vz: s.dirZ * s.speed * STRIDE.back };
  const run = s.speed * STRIDE.share;
  const sideX = s.dirX - s.aimX * along, sideZ = s.dirZ - s.aimZ * along;
  const side = Math.hypot(sideX, sideZ);
  if (along > STRIDE.ahead || s.distance === null || s.distance > STRIDE.circle || side < 1e-3) return { vx: s.dirX * run, vz: s.dirZ * run };
  // Round the opponent, at the distance the blow lands from.
  const close = s.from === null ? 0 : Math.min(STRIDE.pullMax, Math.max(0, (s.distance - s.from) * STRIDE.pull));
  return { vx: (sideX / side) * run + s.aimX * close, vz: (sideZ / side) * run + s.aimZ * close };
}
