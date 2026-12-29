import { describe, expect, it } from "vitest";
import { cpuPitch } from "./cpuAim";

describe("CPU aim", () => {
  it("looks up (negative pitch) at an opponent in the air, down at one below, level otherwise", () => {
    expect(cpuPitch(3)).toBeLessThan(0);
    expect(cpuPitch(-1)).toBeGreaterThan(0);
    expect(cpuPitch(0)).toBeCloseTo(0);
  });
  it("stays within its limits", () => {
    expect(cpuPitch(50)).toBe(-0.7);
    expect(cpuPitch(-50)).toBe(0.2);
  });
});
