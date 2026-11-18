// Hit geometry on plain {x, y, z} data (no Three.js), so the server can run
// the same checks for authoritative combat.

export type Vec3 = { readonly x: number; readonly y: number; readonly z: number };

export function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

export function spheresOverlap(c1: Vec3, r1: number, c2: Vec3, r2: number): boolean {
  return distance(c1, c2) <= r1 + r2;
}

/**
 * First contact of a moving sphere (centre travels a -> b, radius `moverRadius`)
 * with a fixed sphere. Returns the fraction (0..1) along the segment, or null.
 * Sweeping avoids fast projectiles skipping through a target between frames.
 */
export function sweepSphereHit(a: Vec3, b: Vec3, moverRadius: number, center: Vec3, radius: number): number | null {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const fx = a.x - center.x, fy = a.y - center.y, fz = a.z - center.z;
  const R = moverRadius + radius;
  const A = dx * dx + dy * dy + dz * dz;
  const C = fx * fx + fy * fy + fz * fz - R * R;
  if (C <= 0) return 0; // already overlapping
  if (A === 0) return null;
  const B = 2 * (fx * dx + fy * dy + fz * dz);
  const disc = B * B - 4 * A * C;
  if (disc < 0) return null;
  const t = (-B - Math.sqrt(disc)) / (2 * A);
  return t >= 0 && t <= 1 ? t : null;
}
