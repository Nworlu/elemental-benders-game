// Cel-shaded dust and smoke: clusters of low-poly balls that burst out, swell and
// are eaten away, shaded in three flat bands like drawn smoke. Stone striking,
// a body hitting the ground, a dash kicking off it.
//
// This file is where each puff is and how much of it is left (SmokeEffects draws
// them). Standard: CLAUDE.md, "Cel-Shaded Earth & Smoke Bursts".

/** How the puffs move and how long they last. Lengths in metres, times in ms. */
export const SMOKE = {
  /** A puff jumps to full size in this share of its life... */
  popShare: 0.22,
  /** ...starting from this share of it (never a dot)... */
  popFrom: 0.35,
  /** ...then goes on swelling by this much... */
  swell: 0.28,
  /** ...and from this share of its life on it is eaten away. */
  burnFrom: 0.26,
  /** The air stops it: how quickly it loses its way (per second). */
  drag: 5.5,
  /** Then it drifts up (m/s). */
  rise: 0.35,
  /** A burst of `n`, `spread` wide: the size of its puffs, how fast they fly out and up, and how long they last. */
  size: [0.12, 0.28],
  out: [2.2, 6],
  up: [0.5, 2.6],
  lifeMs: [380, 720],
  /** A blow of stone landing: few and small, and a little under the blow, so the flash and both bodies stay in sight. */
  blow: { light: { puffs: 4, spread: 0.45 }, heavy: { puffs: 7, spread: 0.75 }, below: 0.25 },
  /** A dash: the burst it kicks off with, and a puff at its heels this often. */
  dash: { puffs: 7, spread: 0.7, trailEveryMs: 60, trailSize: [0.08, 0.16] },
} as const;

/** The pool. */
export const PUFF_COUNT = 180;

export type Puff = {
  alive: boolean;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  bornAt: number; lifeMs: number; size: number;
  /** Its own lumps. */
  seed: number;
};
export const puffs: Puff[] = Array.from({ length: PUFF_COUNT }, () => ({
  alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, bornAt: 0, lifeMs: 600, size: 0.4, seed: 0,
}));

const rand = ([from, to]: readonly [number, number]) => from + Math.random() * (to - from);
let next = 0;

/** One puff of dust. */
export function spawnPuff(now: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, lifeMs: number): void {
  const p = puffs[next++ % PUFF_COUNT];
  p.alive = true; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
  p.bornAt = now; p.lifeMs = lifeMs; p.size = size; p.seed = Math.random() * 50;
}

/** A cluster of `n` puffs thrown out all round from a point near the ground, about `spread` metres wide. */
export function smokeBurst(now: number, x: number, y: number, z: number, n: number, spread: number): void {
  const wide = Math.sqrt(Math.max(0.2, spread)); // (a wider burst has bigger puffs flying further, not a thin ring)
  const from = Math.random() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const a = from + ((i + Math.random() * 0.6) / n) * Math.PI * 2;
    const dx = Math.cos(a), dz = Math.sin(a), out = rand(SMOKE.out) * spread;
    const size = rand(SMOKE.size) * wide;
    spawnPuff(now, x + dx * spread * 0.25, y + size * 0.5, z + dz * spread * 0.25, dx * out, rand(SMOKE.up), dz * out, size, rand(SMOKE.lifeMs));
  }
}

/** A dash along (dx, dz) kicking off at (x, y, z), y being the ground: dust thrown back behind it. */
export function dashSmoke(now: number, x: number, y: number, z: number, dx: number, dz: number): void {
  const { puffs: n, spread } = SMOKE.dash;
  for (let i = 0; i < n; i++) {
    const side = (i / (n - 1) - 0.5) * 2, back = 2 + Math.random() * 4.5;
    const size = rand(SMOKE.size) * 0.8;
    spawnPuff(now, x - dz * side * spread * 0.4, y + size * 0.5, z + dx * side * spread * 0.4,
      -dx * back - dz * side * 3.2, 0.2 + Math.random() * 1.1, -dz * back + dx * side * 3.2, size, rand(SMOKE.lifeMs));
  }
}

/** One puff left at a dasher's heels. */
export function heelSmoke(now: number, x: number, y: number, z: number, dx: number, dz: number): void {
  const size = rand(SMOKE.dash.trailSize);
  spawnPuff(now, x + (Math.random() - 0.5) * 0.4, y + size * 0.5, z + (Math.random() - 0.5) * 0.4, -dx * 1.5, 0.3 + Math.random() * 0.8, -dz * 1.5, size, rand(SMOKE.lifeMs) * 0.8);
}

export type PuffShape = { x: number; y: number; z: number; size: number; /** 0 whole .. 1 nothing left. */ burn: number };

/** A puff at `now`. False once nothing is left of it. */
export function puffShape(p: Puff, now: number, out: PuffShape): boolean {
  const t = (now - p.bornAt) / p.lifeMs;
  if (t >= 1) return false;
  const k = Math.max(0, t), s = (k * p.lifeMs) / 1000;
  const gone = (1 - Math.exp(-SMOKE.drag * s)) / SMOKE.drag; // (how far 1 m/s has carried it by now)
  out.x = p.x + p.vx * gone;
  out.y = p.y + p.vy * gone + SMOKE.rise * s;
  out.z = p.z + p.vz * gone;
  const pop = Math.min(1, k / SMOKE.popShare);
  out.size = p.size * (SMOKE.popFrom + (1 - SMOKE.popFrom) * (1 - (1 - pop) * (1 - pop)) + SMOKE.swell * k);
  out.burn = Math.max(0, (k - SMOKE.burnFrom) / (1 - SMOKE.burnFrom));
  return true;
}

/** Clear them all (a new round, a new match). */
export function clearSmoke(): void {
  for (const p of puffs) p.alive = false;
}
