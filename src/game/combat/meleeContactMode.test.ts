import { describe, expect, it } from "vitest";
import type { MeleeAbility } from "../core/abilities";
import { FEATURES } from "../features";
import { setJabContactEnabled, setJabContactVariant } from "../debug/jabContactCompare";
import { meleeUsesLimbContact, resolveMeleeContactMode } from "./meleeContactMode";
import { limbSampleIsFresh, resolveMeleeContact } from "./meleeLimbContact";

function melee(over: Partial<MeleeAbility> = {}): MeleeAbility {
  return {
    id: "test_melee",
    name: "Test",
    element: "fire",
    kind: "melee",
    damage: 6,
    range: 1.7,
    radius: 0.7,
    stepSpeed: 1,
    cooldownMs: 0,
    windupMs: 220,
    activeMs: 80,
    recoveryMs: 250,
    ...over,
  };
}

const jabLike = (): MeleeAbility =>
  melee({
    id: "fire_jab",
    limb: { bone: "mixamorigLeftHand", size: 0.36 },
    contact: { source: "limb", limbRadius: 0.32, useSweep: false },
  });

describe("resolveMeleeContactMode", () => {
  it("uses limb contact for opted-in jab when the feature flag is on", () => {
    expect(FEATURES.limbMeleeContact).toBe(true);
    const mode = resolveMeleeContactMode(jabLike());
    expect(mode.variant).toBe("B");
    expect(mode.limbRadius).toBe(0.32);
    expect(mode.useSweep).toBe(false);
    expect(meleeUsesLimbContact(jabLike())).toBe(true);
  });

  it("treats contact.source body as body-forward even if a limb exists", () => {
    const bodyJab = melee({
      id: "fire_jab",
      limb: { bone: "mixamorigLeftHand", size: 0.36 },
      contact: { source: "body" },
    });
    expect(resolveMeleeContactMode(bodyJab).variant).toBe("A");
  });

  it("keeps body-forward contact for melee without contact.source limb", () => {
    const cross = melee({
      id: "fire_cross",
      limb: { bone: "mixamorigRightHand", size: 0.4 },
    });
    expect(resolveMeleeContactMode(cross).variant).toBe("A");
    expect(meleeUsesLimbContact(cross)).toBe(false);
  });

  it("does not use limb contact when limb mapping is missing", () => {
    const noLimb = melee({
      id: "fire_jab",
      contact: { source: "limb", limbRadius: 0.32 },
    });
    expect(resolveMeleeContactMode(noLimb).variant).toBe("A");
  });
});

describe("limb sample freshness (active-window timing)", () => {
  it("accepts a fresh sample for the same action", () => {
    const now = 1000;
    expect(
      limbSampleIsFresh(
        {
          abilityId: "fire_jab",
          actionSeq: 3,
          bone: "mixamorigLeftHand",
          x: 0, y: 1, z: 0.5,
          prevX: 0, prevY: 1, prevZ: 0.4,
          sampledAt: now - 10,
        },
        "fire_jab",
        3,
        now,
      ),
    ).toBe(true);
  });

  it("rejects a stale sample", () => {
    const now = 1000;
    expect(
      limbSampleIsFresh(
        {
          abilityId: "fire_jab",
          actionSeq: 3,
          bone: "mixamorigLeftHand",
          x: 0, y: 1, z: 0.5,
          prevX: 0, prevY: 1, prevZ: 0.4,
          sampledAt: now - 80,
        },
        "fire_jab",
        3,
        now,
      ),
    ).toBe(false);
  });

  it("rejects a sample from a different action sequence", () => {
    const now = 1000;
    expect(
      limbSampleIsFresh(
        {
          abilityId: "fire_jab",
          actionSeq: 2,
          bone: "mixamorigLeftHand",
          x: 0, y: 1, z: 0.5,
          prevX: 0, prevY: 1, prevZ: 0.4,
          sampledAt: now - 5,
        },
        "fire_jab",
        3,
        now,
      ),
    ).toBe(false);
  });
});

describe("one-hit limb evaluation", () => {
  it("missing limb sample never falls back to a body ghost hit", () => {
    const body = { x: 0, y: 0.85, z: 0 };
    const target = { x: 0, y: 1.1, z: 1.2 };
    const bodyHit = resolveMeleeContact({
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
    const limbMiss = resolveMeleeContact({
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
    expect(bodyHit.hit).toBe(true);
    expect(limbMiss.hit).toBe(false);
    expect(limbMiss.missingLimb).toBe(true);
  });
});

describe("dev harness override", () => {
  it("can force Variant A for fire_jab while the harness is enabled", () => {
    setJabContactEnabled(true);
    setJabContactVariant("A");
    try {
      expect(resolveMeleeContactMode(jabLike()).variant).toBe("A");
    } finally {
      setJabContactEnabled(false);
      setJabContactVariant("A");
    }
  });

  it("leaves fire_cross on body-forward while production jab uses limb", () => {
    expect(FEATURES.limbMeleeContact).toBe(true);
    expect(resolveMeleeContactMode(jabLike()).variant).toBe("B");
    expect(
      resolveMeleeContactMode(
        melee({ id: "fire_cross", limb: { bone: "mixamorigRightHand", size: 0.4 } }),
      ).variant,
    ).toBe("A");
  });
});
