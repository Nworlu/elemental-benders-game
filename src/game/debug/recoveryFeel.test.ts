import { afterEach, describe, expect, it } from "vitest";
import {
  RECOVERY_FEEL_LATE_SHARE,
  RECOVERY_FEEL_LATE_SPEED_SCALE,
  recoveryFeelIgnoresPostAttackLock,
  recoveryFeelLateRecovery,
} from "./recoveryFeel";

describe("recoveryFeel Step 1.12", () => {
  afterEach(() => {
    (globalThis as { window?: { __recoveryFeel?: string } }).window = undefined;
  });

  it("uses latter-half recovery share and half-pace for Variant B", () => {
    expect(RECOVERY_FEEL_LATE_SHARE).toBe(0.5);
    expect(RECOVERY_FEEL_LATE_SPEED_SCALE).toBe(0.5);
  });

  it("A/B ignore post-attack lock; B unlocks only in latter recovery", () => {
    const w = { __recoveryFeel: "" as string };
    (globalThis as unknown as { window: typeof w }).window = w;

    // (unset or "" is the chosen feel, A: on for every fighter)
    w.__recoveryFeel = "";
    expect(recoveryFeelIgnoresPostAttackLock()).toBe(true);

    w.__recoveryFeel = "Control";
    expect(recoveryFeelIgnoresPostAttackLock()).toBe(false);
    expect(recoveryFeelLateRecovery("recovery", 200, 250)).toBe(false);

    w.__recoveryFeel = "A";
    expect(recoveryFeelIgnoresPostAttackLock()).toBe(true);
    expect(recoveryFeelLateRecovery("recovery", 200, 250)).toBe(false);

    w.__recoveryFeel = "B";
    expect(recoveryFeelIgnoresPostAttackLock()).toBe(true);
    expect(recoveryFeelLateRecovery("windup", 999, 250)).toBe(false);
    expect(recoveryFeelLateRecovery("active", 999, 250)).toBe(false);
    expect(recoveryFeelLateRecovery("recovery", 100, 250)).toBe(false); // before 50%
    expect(recoveryFeelLateRecovery("recovery", 125, 250)).toBe(true);
  });
});
