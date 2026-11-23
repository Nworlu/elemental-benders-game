import { describe, expect, it } from "vitest";
import {
  easeHorizVelocity,
  MOVE_FEEL_A_SPEED,
  MOVE_FEEL_ACCEL_S,
  MOVE_FEEL_B_SPEED,
  MOVE_FEEL_BLEND_S,
  MOVE_FEEL_CONTROL_SPEED,
  MOVE_FEEL_LOCK_TURN,
  MOVE_FEEL_STOP_S,
  moveFeelTau,
} from "./moveFeel";

describe("moveFeel Step 1.11", () => {
  it("keeps Control at production locked pace and A/B at approved targets", () => {
    expect(MOVE_FEEL_CONTROL_SPEED).toBe(1.8);
    expect(MOVE_FEEL_A_SPEED).toBe(3.2);
    expect(MOVE_FEEL_B_SPEED).toBe(4.0);
    expect(MOVE_FEEL_ACCEL_S).toBe(0.1);
    expect(MOVE_FEEL_STOP_S).toBe(0.08);
    expect(MOVE_FEEL_BLEND_S).toBe(0.1);
    expect(MOVE_FEEL_LOCK_TURN).toBe(12);
  });

  it("does not change production STANCE_STEP_SPEED", async () => {
    const { STANCE_STEP_SPEED } = await import("../player/footwork");
    expect(STANCE_STEP_SPEED).toBe(1.8);
  });

  it("eases toward target with accel tau and toward zero with stop tau", () => {
    const dt = 1 / 60;
    const accel = easeHorizVelocity(0, 0, 3.2, 0, dt, moveFeelTau(true));
    expect(accel.x).toBeGreaterThan(0);
    expect(accel.x).toBeLessThan(3.2);
    // After ~100 ms should be near ~63% of target
    let x = 0, z = 0;
    for (let i = 0; i < 6; i++) {
      ({ x, z } = easeHorizVelocity(x, z, 3.2, 0, dt, MOVE_FEEL_ACCEL_S));
    }
    expect(x).toBeGreaterThan(3.2 * 0.5);
    expect(x).toBeLessThan(3.2 * 0.75);

    let sx = 3.2, sz = 0;
    for (let i = 0; i < 6; i++) {
      ({ x: sx, z: sz } = easeHorizVelocity(sx, sz, 0, 0, dt, MOVE_FEEL_STOP_S));
    }
    expect(sx).toBeLessThan(3.2 * 0.5);
  });
});
