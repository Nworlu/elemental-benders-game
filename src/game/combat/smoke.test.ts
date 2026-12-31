import { beforeEach, describe, expect, it } from "vitest";
import { PUFF_COUNT, SMOKE, clearSmoke, dashSmoke, heelSmoke, puffShape, puffs, smokeBurst, spawnPuff } from "./smoke";
import type { PuffShape } from "./smoke";

const live = () => puffs.filter((p) => p.alive);
const shape = (): PuffShape => ({ x: 0, y: 0, z: 0, size: 0, burn: 0 });
beforeEach(clearSmoke);

describe("a puff of smoke", () => {
  it("bursts out quickly, slows, and never turns back", () => {
    spawnPuff(1000, 0, 0, 0, 6, 0, 0, 0.4, 600);
    const p = live()[0], out = shape();
    let last = -1, lastStep = Infinity;
    for (let t = 0; t < 600; t += 20) {
      expect(puffShape(p, 1000 + t, out)).toBe(true);
      expect(out.x).toBeGreaterThan(last);
      if (t > 0) { expect(out.x - last).toBeLessThan(lastStep); lastStep = out.x - last; }
      last = out.x;
    }
    expect(last).toBeLessThan(6 / SMOKE.drag);
  });
  it("only ever grows: it goes by being eaten away, not by shrinking or fading", () => {
    spawnPuff(0, 0, 0, 0, 0, 0, 0, 0.4, 600);
    const p = live()[0], out = shape();
    let size = 0, burn = 0;
    for (let t = 0; t < 600; t += 10) {
      puffShape(p, t, out);
      expect(out.size).toBeGreaterThanOrEqual(size);
      expect(out.burn).toBeGreaterThanOrEqual(burn);
      if (t < 600 * SMOKE.burnFrom) expect(out.burn).toBe(0);
      size = out.size; burn = out.burn;
    }
    expect(burn).toBeGreaterThan(0.95);
    expect(puffShape(p, 600, out)).toBe(false);
  });
});

describe("bursts", () => {
  it("throws its puffs out all round, clear of the ground", () => {
    smokeBurst(0, 5, 1, 5, 12, 1.5);
    expect(live()).toHaveLength(12);
    expect(live().some((p) => p.vx > 0) && live().some((p) => p.vx < 0)).toBe(true);
    for (const p of live()) expect(p.y).toBeGreaterThan(1);
  });
  it("a dash kicks its dust back behind it", () => {
    dashSmoke(0, 0, 0, 0, 0, -1);
    heelSmoke(0, 0, 0, 0, 0, -1);
    expect(live()).toHaveLength(SMOKE.dash.puffs + 1);
    for (const p of live()) expect(p.vz).toBeGreaterThan(0);
  });
  it("never uses more than its pool", () => {
    for (let i = 0; i < 30; i++) smokeBurst(i, 0, 0, 0, 12, 1);
    expect(live()).toHaveLength(PUFF_COUNT);
  });
});
