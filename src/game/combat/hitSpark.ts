// Hit-sparks: the starburst that flashes where a blow lands, with speed lines
// racing out of it. This file decides which hits spark and how each one opens and
// burns out (HitSparks draws them). Standard: CLAUDE.md, "Anime Hit-Sparks".

import type { HitEvent } from "./events";

/** Sizes in metres, times in ms. */
export const HIT_SPARK = {
  light: { size: 0.85, ms: 190, lines: 0.65 },
  heavy: { size: 1.55, ms: 270, lines: 1 },
  /** A blow turned aside or taken on the guard: a glint, and a parry's bright star. */
  guard: { size: 0.75, ms: 150, lines: 0 },
  parry: { size: 1.45, ms: 260, lines: 0.8 },
  /** It is fully open after this share of its life, and burns out from its heart from this one. */
  openShare: 0.24,
  hollowFrom: 0.26,
  /** Damage under this, unless heavy, is a burn or a steady stream ticking away: no spark. */
  leastDamage: 4,
} as const;

/** The pool. */
export const HIT_SPARK_COUNT = 10;

/** 0 fire, 1 water, 2 earth, 3 air, 4 a guard's white, 5 a parry's gold. */
export type SparkTone = 0 | 1 | 2 | 3 | 4 | 5;
export type SparkLook = { size: number; ms: number; lines: number; tone: SparkTone };

const TONE = { fire: 0, water: 1, earth: 2, air: 3 } as const;
/** Labels of a blow that did no harm because it was stopped. (Others only name a hit that sparks by itself.) */
const STOPPED = new Set(["Blocked", "Armour", "Guard break!", "Armour shattered!", "Ice blocks it"]);

/** The spark a hit makes, or null for one that makes none. */
export function sparkOf(e: Pick<HitEvent, "damage" | "element" | "heavy" | "label">): SparkLook | null {
  if (e.label === "Parry!") return { ...HIT_SPARK.parry, tone: 5 };
  if (e.damage <= 0) return e.label && STOPPED.has(e.label) ? { ...HIT_SPARK.guard, tone: 4 } : null;
  if (e.damage < HIT_SPARK.leastDamage && !e.heavy) return null;
  return { ...(e.heavy ? HIT_SPARK.heavy : HIT_SPARK.light), tone: TONE[e.element] };
}

export type HitSpark = SparkLook & { alive: boolean; x: number; y: number; z: number; bornAt: number; seed: number };
export const hitSparks: HitSpark[] = Array.from({ length: HIT_SPARK_COUNT }, () => ({
  alive: false, x: 0, y: 0, z: 0, bornAt: 0, seed: 0, size: 1, ms: 200, lines: 0, tone: 0 as SparkTone,
}));

/** Flash a spark at a point. The oldest gives way if all are in use. */
export function spawnHitSpark(now: number, at: { x: number; y: number; z: number }, look: SparkLook): void {
  const s = hitSparks.find((q) => !q.alive) ?? hitSparks.reduce((a, b) => (a.bornAt <= b.bornAt ? a : b));
  Object.assign(s, look, { alive: true, x: at.x, y: at.y, z: at.z, bornAt: now, seed: Math.random() * 40 });
}

/** How far a spark has opened (0..1), how far its heart has burnt out (0 whole .. 1 nothing left), and its age (0..1). */
export type SparkShape = { open: number; hollow: number; age: number };

/** A spark `age` ms old. False once it is over. */
export function sparkShape(ms: number, age: number, out: SparkShape): boolean {
  const t = Math.max(0, age / ms);
  if (t >= 1) return false;
  const k = Math.min(1, t / HIT_SPARK.openShare);
  out.age = t;
  out.open = 0.45 + 0.55 * (1 - (1 - k) * (1 - k)); // (a flash is there at once)
  out.hollow = Math.max(0, (t - HIT_SPARK.hollowFrom) / (1 - HIT_SPARK.hollowFrom));
  return true;
}

/** Clear them all (a new round, a new match). */
export function clearHitSparks(): void {
  for (const s of hitSparks) s.alive = false;
}
