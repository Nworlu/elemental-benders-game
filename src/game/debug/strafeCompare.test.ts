import { describe, expect, it } from "vitest";
import {
  STRAFE_A_SPEED,
  STRAFE_B_SPEED,
  STRAFE_B_TIMESCALE,
  STRAFE_C_SPEED,
} from "./strafeCompare";

describe("strafeCompare Phase 2B constants", () => {
  it("keeps A at authored 1.2 m/s and B scaled from that stride", () => {
    expect(STRAFE_A_SPEED).toBe(1.2);
    expect(STRAFE_B_SPEED).toBe(1.5);
    expect(STRAFE_B_TIMESCALE).toBeCloseTo(1.25);
    expect(STRAFE_C_SPEED).toBe(1.8);
  });

  it("does not permanently change production stance pace constant", async () => {
    const { STANCE_STEP_SPEED } = await import("../player/footwork");
    expect(STANCE_STEP_SPEED).toBe(1.8);
  });
});
