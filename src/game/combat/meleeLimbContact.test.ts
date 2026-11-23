import { describe, expect, it } from "vitest";
import { resolveMeleeContact } from "./meleeLimbContact";

describe("resolveMeleeContact", () => {
  const body = { x: 0, y: 0.85, z: 0 };
  const target = { x: 0, y: 1.1, z: 1.2 };

  it("Variant A hits with the body-forward sphere at mid range", () => {
    const r = resolveMeleeContact({
      variant: "A",
      body,
      aimX: 0,
      aimZ: 1,
      range: 1.7,
      bodyHitRadius: 0.7,
      limbHitRadius: 0.32,
      limb: null,
      useSweep: false,
      targetCenter: target,
      targetRadius: 0.6,
    });
    expect(r.method).toBe("body");
    expect(r.inRange).toBe(true);
    expect(r.hit).toBe(true);
    expect(r.gap).toBeLessThan(0);
    expect(r.missingLimb).toBe(false);
  });

  it("Variant B misses safely when the limb sample is missing (no body fallback)", () => {
    const r = resolveMeleeContact({
      variant: "B",
      body,
      aimX: 0,
      aimZ: 1,
      range: 1.7,
      bodyHitRadius: 0.7,
      limbHitRadius: 0.32,
      limb: null,
      useSweep: false,
      targetCenter: target,
      targetRadius: 0.6,
    });
    // Body-forward would hit here; limb-missing must not.
    expect(r.missingLimb).toBe(true);
    expect(r.hit).toBe(false);
    expect(r.method).toBe("limb");
  });

  it("Variant B misses when the fist is short of the hurtbox", () => {
    // Body at z=0, target at z=1.6 → A would still overlap; fist only reaches z=0.56.
    const far = { x: 0, y: 1.1, z: 1.6 };
    const r = resolveMeleeContact({
      variant: "B",
      body,
      aimX: 0,
      aimZ: 1,
      range: 1.7,
      bodyHitRadius: 0.7,
      limbHitRadius: 0.32,
      limb: {
        abilityId: "fire_jab",
        actionSeq: 1,
        bone: "mixamorigLeftHand",
        x: 0, y: 1.18, z: 0.56,
        prevX: 0, prevY: 1.18, prevZ: 0.40,
        sampledAt: 0,
      },
      useSweep: false,
      targetCenter: far,
      targetRadius: 0.6,
    });
    expect(r.method).toBe("limb");
    expect(r.inRange).toBe(true);
    expect(r.hit).toBe(false);
    expect(r.gap).toBeGreaterThan(0);
  });

  it("Variant B hits when the limb sphere overlaps the hurtbox", () => {
    const r = resolveMeleeContact({
      variant: "B",
      body,
      aimX: 0,
      aimZ: 1,
      range: 1.7,
      bodyHitRadius: 0.7,
      limbHitRadius: 0.32,
      limb: {
        abilityId: "fire_jab",
        actionSeq: 1,
        bone: "mixamorigLeftHand",
        x: 0, y: 1.1, z: 0.75,
        prevX: 0, prevY: 1.1, prevZ: 0.55,
        sampledAt: 0,
      },
      useSweep: false,
      targetCenter: target,
      targetRadius: 0.6,
    });
    expect(r.hit).toBe(true);
    expect(r.method).toBe("limb");
    expect(r.gap).toBeLessThan(0);
  });

  it("Variant B respects the horizontal range gate", () => {
    const r = resolveMeleeContact({
      variant: "B",
      body,
      aimX: 0,
      aimZ: 1,
      range: 1.7,
      bodyHitRadius: 0.7,
      limbHitRadius: 0.32,
      limb: {
        abilityId: "fire_jab",
        actionSeq: 1,
        bone: "mixamorigLeftHand",
        x: 0, y: 1.1, z: 2.5,
        prevX: 0, prevY: 1.1, prevZ: 2.4,
        sampledAt: 0,
      },
      useSweep: false,
      targetCenter: { x: 0, y: 1.1, z: 2.5 },
      targetRadius: 0.6,
    });
    // horizontal from body z=0 to z=2.5 = 2.5 > 1.7+0.6
    expect(r.inRange).toBe(false);
    expect(r.hit).toBe(false);
  });
});
