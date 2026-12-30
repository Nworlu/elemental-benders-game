import { describe, expect, it } from "vitest";
import { STRIDE, strideVelocity } from "./stride";

const base = { speed: 6, aimX: 0, aimZ: 1, distance: 2, from: 1.8 };

describe("moving while striking", () => {
  it("runs on toward the opponent, a little slower", () => {
    const v = strideVelocity({ ...base, dirX: 0, dirZ: 1 });
    expect(v.vx).toBeCloseTo(0);
    expect(v.vz).toBeCloseTo(6 * STRIDE.share);
  });
  it("backs off slower still", () => {
    expect(strideVelocity({ ...base, dirX: 0, dirZ: -1 }).vz).toBeCloseTo(-6 * STRIDE.back);
  });
  it("circles an opponent close by, and stays in reach of them", () => {
    // Strafing for three seconds round someone standing still, always facing them.
    let x = 0, z = -2;
    for (let i = 0; i < 180; i++) {
      const d = Math.hypot(x, z), aimX = -x / d, aimZ = -z / d;
      // (the camera lags behind, so the key points 30 degrees outward)
      const a = Math.atan2(aimX, aimZ) + Math.PI / 2 + 0.52;
      const v = strideVelocity({ ...base, dirX: Math.sin(a), dirZ: Math.cos(a), aimX, aimZ, distance: d });
      x += v.vx / 60; z += v.vz / 60;
    }
    expect(Math.hypot(x, z)).toBeLessThan(2.2);
    expect(Math.hypot(x, z)).toBeGreaterThan(1.7);
  });
  it("keeps its distance while it shoots", () => {
    expect(strideVelocity({ ...base, dirX: 1, dirZ: 0, distance: 5, from: null }).vz).toBeCloseTo(0);
  });
  it("strafes in a straight line with nobody near", () => {
    const v = strideVelocity({ ...base, dirX: 0.9, dirZ: -0.436, distance: null });
    expect(v.vx).toBeCloseTo(0.9 * 6 * STRIDE.share);
    expect(v.vz).toBeCloseTo(-0.436 * 6 * STRIDE.share);
  });
});
