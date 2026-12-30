import { beforeEach, describe, expect, it } from "vitest";
import { TIDE, TIDE_COUNT, TIDE_MS, clearTides, newTideShape, spawnTide, tideShape, tides } from "./tide";

const water = { reach: 3.4, height: 0.9, frost: 3.8, freezes: false };
const ice = { reach: 4.4, height: 1.3, frost: 5.9, freezes: true };
const at = (t: typeof water, age: number) => tideShape(t, age, newTideShape());
const ages = Array.from({ length: Math.ceil(TIDE_MS / 10) + 1 }, (_, i) => i * 10);

describe("tideShape", () => {
  it("rolls out from the caster to its reach, and never back", () => {
    for (const t of [water, ice]) {
      expect(at(t, 0).radius).toBeCloseTo(TIDE.from);
      expect(at(t, TIDE.surgeMs).radius).toBeCloseTo(t.reach);
      for (let i = 1; i < ages.length; i++) expect(at(t, ages[i]).radius).toBeGreaterThanOrEqual(at(t, ages[i - 1]).radius);
    }
  });

  it("bursts out: most of the way in the first half of the surge", () => {
    expect(at(ice, TIDE.surgeMs / 2).radius).toBeGreaterThan(TIDE.from + (ice.reach - TIDE.from) * 0.8);
  });

  it("runs the frost out ahead of the wave, to the edge of what it freezes", () => {
    for (const age of ages.filter((a) => a > 60)) expect(at(ice, age).front).toBeGreaterThan(at(ice, age).radius);
    expect(at(ice, TIDE.frostMs).front).toBeCloseTo(ice.frost);
  });

  it("freezes only the freezing kind, and stops its water flowing", () => {
    expect(ages.every((a) => at(water, a).freeze === 0)).toBe(true);
    const frozen = TIDE.freezeAt + TIDE.freezeMs;
    expect(at(ice, TIDE.freezeAt).freeze).toBe(0);
    expect(at(ice, frozen).freeze).toBe(1);
    expect(at(ice, frozen + 400).flow).toBe(at(ice, frozen).flow);
    expect(at(water, frozen + 400).flow).toBeGreaterThan(at(water, frozen).flow);
  });

  it("stands as ice, whole, before it breaks up", () => {
    const s = at(ice, TIDE.breakAt);
    expect([s.freeze, s.erode, s.height]).toEqual([1, 0, ice.height]);
  });

  it("has eroded away completely, frost and all, when its time is up", () => {
    for (const t of [water, ice]) {
      const end = at(t, TIDE_MS);
      expect([end.erode, end.melt, end.edge]).toEqual([1, 1, 0]);
    }
  });
});

describe("the pool of tides", () => {
  beforeEach(clearTides);
  it("uses a free one first, and the oldest when none is left", () => {
    const used = Array.from({ length: TIDE_COUNT }, (_, i) => spawnTide(i, i, 0, 0, water));
    expect(new Set(used).size).toBe(TIDE_COUNT);
    const again = spawnTide(99, 7, 0, 7, ice);
    expect(tides).toContain(again);
    expect(again).toMatchObject({ alive: true, x: 7, bornAt: 99, freezes: true });
  });
  it("is empty after a new round clears it", () => {
    spawnTide(0, 0, 0, 0, water);
    clearTides();
    expect(tides.some((t) => t.alive)).toBe(false);
  });
});
