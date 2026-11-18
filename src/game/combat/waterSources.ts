// Water benders cannot make water: they bend water that is already there.
// Open water in the world (pools, later rivers and the sea) is listed here; a
// bender also carries a small flask at the hip for when no water is near.

export type WaterSource = { x: number; z: number; r: number };

/** The pools of the Convergence Ring (centre and radius, on the ground plane). See world/Arena.tsx. */
export const RING_POOLS: readonly WaterSource[] = [
  { x: -6.5, z: 9, r: 2.2 },
  { x: 8, z: -4, r: 1.6 },
];

/** The open water in the current arena (each arena sets its own; see world/arenas.ts). */
export let WATER_SOURCES: readonly WaterSource[] = RING_POOLS;
export function setWaterSources(list: readonly WaterSource[]): void {
  WATER_SOURCES = list;
}

/** How far from a pool's edge she can still pull water from it, in metres. */
export const DRAW_RANGE = 9;

/** The nearest pool within reach, and the point on its edge nearest to (x, z); or null. */
export function nearestSource(x: number, z: number): { x: number; z: number; d: number } | null {
  let best: { x: number; z: number; d: number } | null = null;
  for (const s of WATER_SOURCES) {
    const dx = x - s.x, dz = z - s.z;
    const dc = Math.hypot(dx, dz);
    const d = Math.max(0, dc - s.r);
    if (d > DRAW_RANGE || (best && d >= best.d)) continue;
    const k = dc > 0 ? Math.min(1, (s.r * 0.8) / dc) : 0;
    best = { x: s.x + dx * k, z: s.z + dz * k, d };
  }
  return best;
}

/** What a move costs from the water reserve (0..1): bigger moves need more water. */
export function waterCost(damage: number): number {
  return 0.03 + damage * 0.004;
}

/** Refill per second: fast beside a pool, slow from the flask alone. */
export const REFILL_NEAR_POOL = 0.7;
export const REFILL_FLASK = 0.07;
