import { beforeEach, describe, expect, it } from "vitest";
import { TEMPEST, TEMPEST_COUNT, TEMPEST_MS, clearTempests, newTempestShape, spawnTempest, tempestShape, tempests } from "./tempest";

const ULTIMATE = { radius: 6 }, NOVA = { radius: 4.5 };
const at = (t: { radius: number }, age: number) => tempestShape(t, age, newTempestShape());
const ages = Array.from({ length: Math.ceil(TEMPEST_MS / 10) + 1 }, (_, i) => i * 10);

describe("tempestShape", () => {
  it("bursts out from his body, and never draws back", () => {
    for (const t of [ULTIMATE, NOVA]) {
      expect(at(t, 0).wallRadius).toBeCloseTo(TEMPEST.from);
      expect(at(t, TEMPEST.surgeMs).wallRadius).toBeCloseTo(t.radius * TEMPEST.wallReach);
      for (let i = 1; i < ages.length; i++) expect(at(t, ages[i]).wallRadius).toBeGreaterThanOrEqual(at(t, ages[i - 1]).wallRadius);
    }
  });

  it("scorches the ground exactly as far as the blast hurts, and never further", () => {
    for (const t of [ULTIMATE, NOVA]) {
      expect(at(t, TEMPEST.scorchMs).front).toBeCloseTo(t.radius);
      expect(Math.max(...ages.map((a) => at(t, a).front))).toBeLessThanOrEqual(t.radius);
      expect(Math.max(...ages.map((a) => at(t, a).wallRadius))).toBeLessThanOrEqual(t.radius);
    }
  });

  it("stands whole before it burns out: the wall first, then the whirl", () => {
    expect(at(ULTIMATE, TEMPEST.wallBurnAt).wallBurn).toBe(0);
    expect(at(ULTIMATE, TEMPEST.whirlBurnAt).whirlBurn).toBe(0);
    for (const age of ages) expect(at(ULTIMATE, age).whirlBurn).toBeLessThanOrEqual(at(ULTIMATE, age).wallBurn);
  });

  it("clears the air within a second and a quarter, so the fight can be seen", () => {
    const s = at(ULTIMATE, 1250);
    expect([s.wallBurn, s.whirlBurn, s.light]).toEqual([1, 1, 0]);
  });

  it("cools and never heats up again", () => {
    for (let i = 1; i < ages.length; i++) expect(at(ULTIMATE, ages[i]).heat).toBeLessThanOrEqual(at(ULTIMATE, ages[i - 1]).heat);
    expect(at(ULTIMATE, TEMPEST.coldAt).heat).toBe(0);
  });

  it("has gone completely, ash and all, when its time is up", () => {
    for (const t of [ULTIMATE, NOVA]) {
      const end = at(t, TEMPEST_MS);
      expect([end.wallBurn, end.whirlBurn, end.heat, end.edge, end.gone, end.light]).toEqual([1, 1, 0, 0, 1, 0]);
    }
  });
});

describe("the pool of tempests", () => {
  beforeEach(clearTempests);
  it("uses a free one first, and the oldest when none is left", () => {
    const used = Array.from({ length: TEMPEST_COUNT }, (_, i) => spawnTempest(10 + i, i, 0, 0, 6));
    expect(new Set(used).size).toBe(TEMPEST_COUNT);
    const again = spawnTempest(99, 7, 0, 7, 4.5);
    expect(again).toBe(used[0]);
    expect(again).toMatchObject({ alive: true, x: 7, bornAt: 99, radius: 4.5 });
  });
  it("is empty after a new round clears it", () => {
    spawnTempest(0, 0, 0, 0, 6);
    clearTempests();
    expect(tempests.some((t) => t.alive)).toBe(false);
  });
});
