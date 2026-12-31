import { beforeEach, describe, expect, it } from "vitest";
import { HIT_SPARK, HIT_SPARK_COUNT, clearHitSparks, hitSparks, sparkOf, sparkShape, spawnHitSpark } from "./hitSpark";
import type { SparkShape } from "./hitSpark";

beforeEach(clearHitSparks);

describe("which hits spark", () => {
  it("a heavy blow's is bigger and lasts longer than a light one's, each in its element", () => {
    const light = sparkOf({ damage: 6, element: "water", heavy: false })!, heavy = sparkOf({ damage: 14, element: "air", heavy: true })!;
    expect(heavy.size).toBeGreaterThan(light.size);
    expect(heavy.ms).toBeGreaterThan(light.ms);
    expect([light.tone, heavy.tone]).toEqual([1, 3]);
  });
  it("a blocked blow glints white without speed lines, and a parry flashes gold", () => {
    expect(sparkOf({ damage: 0, element: "fire", heavy: false, label: "Blocked" })).toMatchObject({ tone: 4, lines: 0 });
    expect(sparkOf({ damage: 0, element: "fire", heavy: true, label: "Parry!" })).toMatchObject({ tone: 5 });
  });
  it("a word that only names a hit makes no spark of its own (the hit has made it)", () => {
    for (const label of ["Caught!", "Fire Dragon!", "Missed"]) expect(sparkOf({ damage: 0, element: "fire", heavy: true, label })).toBeNull();
  });
  it("a burn or a stream ticking away does not flicker with sparks", () => {
    expect(sparkOf({ damage: HIT_SPARK.leastDamage - 1, element: "fire", heavy: false })).toBeNull();
    expect(sparkOf({ damage: HIT_SPARK.leastDamage - 1, element: "fire", heavy: true })).not.toBeNull();
  });
});

describe("a spark", () => {
  it("is bright from its first moment, opens at once, then burns out from its heart", () => {
    const out: SparkShape = { open: 0, hollow: 0, age: 0 };
    sparkShape(200, 0, out);
    expect(out.open).toBeGreaterThan(0.3);
    let open = 0, hollow = 0;
    for (let t = 0; t < 200; t += 5) {
      expect(sparkShape(200, t, out)).toBe(true);
      expect(out.open).toBeGreaterThanOrEqual(open);
      expect(out.hollow).toBeGreaterThanOrEqual(hollow);
      if (out.hollow > 0) expect(out.open).toBeCloseTo(1, 5);
      open = out.open; hollow = out.hollow;
    }
    expect(hollow).toBeGreaterThan(0.9);
    expect(sparkShape(200, 200, out)).toBe(false);
  });
  it("the oldest gives way when all are in use", () => {
    const look = sparkOf({ damage: 10, element: "earth", heavy: false })!;
    for (let i = 0; i <= HIT_SPARK_COUNT; i++) spawnHitSpark(i, { x: i, y: 0, z: 0 }, look);
    expect(hitSparks.every((s) => s.alive)).toBe(true);
    expect(hitSparks.some((s) => s.x === 0)).toBe(false);
  });
});
