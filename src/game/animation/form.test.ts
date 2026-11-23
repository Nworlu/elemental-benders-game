import { describe, expect, it } from "vitest";
import { formPlayback, formTimeScale } from "./form";

describe("bending form", () => {
  it("holds a heavy style in the coil longer than a light one, and snaps more of the strike", () => {
    const air = formPlayback(0.8);
    const earth = formPlayback(1.5);
    expect(earth.gatherTime).toBeGreaterThan(air.gatherTime);
    expect(earth.gatherClip).toBeLessThan(air.gatherClip);
    expect(air.gatherTime).toBeGreaterThan(air.gatherClip);
  });

  it("still lands the strike at the end of the wind-up", () => {
    for (const weight of [0.6, 0.8, 1, 1.35, 1.5]) {
      const windupMs = 400;
      const span = 0.5;
      const windupTs = span / (windupMs / 1000);
      const { gatherTime, gatherClip } = formPlayback(weight);
      const gather = formTimeScale(windupTs, 0, windupMs, weight);
      const release = formTimeScale(windupTs, windupMs * gatherTime, windupMs, weight);
      const covered = gather * (windupMs / 1000) * gatherTime + release * (windupMs / 1000) * (1 - gatherTime);
      expect(covered, `weight ${weight}`).toBeCloseTo(span, 5);
      expect(gatherClip).toBeGreaterThan(0.2);
      expect(gatherTime).toBeLessThan(0.8);
    }
  });

  it("leaves a move with no wind-up at its plain speed", () => {
    expect(formTimeScale(1.4, 0, 0, 1.5)).toBe(1.4);
  });
});