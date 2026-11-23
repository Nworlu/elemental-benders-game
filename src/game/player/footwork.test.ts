import { describe, expect, it } from "vitest";
import type { Ability, MeleeAbility } from "../core/abilities";
import { footworkDirection, footworkEligible, footworkPace, kickTravelEase, scriptedStep, STANCE_STEP_SPEED, WALK_FOOTWORK_SCALE } from "./footwork";

function melee(over: Partial<MeleeAbility> = {}): MeleeAbility {
  return {
    id: "strike",
    name: "Strike",
    element: "air",
    kind: "melee",
    damage: 1,
    range: 1,
    radius: 0.5,
    stepSpeed: 1,
    cooldownMs: 0,
    windupMs: 200,
    activeMs: 80,
    recoveryMs: 200,
    ...over,
  };
}

const hand = { bone: "mixamorigRightHand", size: 0.4 };
const foot = { bone: "mixamorigRightFoot", size: 0.5 };
const clear = {
  lockedOn: true, grounded: true, sprint: false, attacking: false, dashing: false, comboLocked: false, down: false, inHitstun: false,
  flying: false, leaping: false, boosting: false, slamming: false, suspended: false, riding: false, inVortex: false,
};

describe("scripted attack step", () => {
  it("keeps a kick planted at the start of its wind-up", () => {
    expect(scriptedStep(melee({ limb: foot, stepSpeed: 4, stepAll: true, windupMs: 500 }), "windup", true, 0)).toEqual({ forward: 0, side: 0 });
    expect(scriptedStep(melee({ limb: foot, stepSpeed: 2, stepSide: 1 }), "windup", false)).toEqual({ forward: 0, side: 0 });
  });

  it("eases a travelling kick up to speed across the last 140 ms of the wind-up", () => {
    const kick = melee({ limb: foot, stepSpeed: 3.2, stepSide: 4.2, stepAll: true, windupMs: 500 });
    expect(kickTravelEase(360, 500)).toBe(0);
    expect(kickTravelEase(430, 500)).toBeCloseTo(0.5);
    expect(kickTravelEase(500, 500)).toBe(1);
    expect(scriptedStep(kick, "windup", true, 360)).toEqual({ forward: 0, side: 0 });
    expect(scriptedStep(kick, "windup", true, 430).forward).toBeCloseTo(1.6);
    expect(scriptedStep(kick, "windup", true, 430).side).toBeCloseTo(2.1);
    expect(scriptedStep(kick, "active", true, 500)).toEqual({ forward: 3.2, side: 4.2 });
  });

  it("covers the measured wind-up travel for the clips that already step, and leaves planted strikes still", () => {
    const front = melee({ id: "fire_front_kick", limb: foot, stepSpeed: 2, windupMs: 320 });
    expect(scriptedStep(front, "windup", true, 100).forward).toBeCloseTo(0.38 / 0.32);
    expect(scriptedStep(front, "active", true, 400)).toEqual({ forward: 0, side: 0 });
    const lunge = melee({ id: "fwd_kick", limb: foot, stepSpeed: 2.2, windupMs: 300 });
    expect(scriptedStep(lunge, "windup", true, 50).forward).toBeCloseTo(0.38 / 0.3);
    const palm = melee({ id: "air_esquiva", limb: hand, stepSpeed: -1.6, windupMs: 221 });
    expect(scriptedStep(palm, "windup", true, 40).forward).toBeCloseTo(-0.54 / 0.221);
    const spin = melee({ id: "air_hb_esquiva", limb: hand, stepSpeed: -1.8, windupMs: 238 });
    expect(scriptedStep(spin, "windup", true, 40).forward).toBeCloseTo(-0.58 / 0.238);
    expect(scriptedStep(melee({ id: "air_driving_palm", limb: hand, stepSpeed: 2.2 }), "windup", true, 40)).toEqual({ forward: 0, side: 0 });
    expect(scriptedStep(front, "windup", false, 100)).toEqual({ forward: 0, side: 0 });
  });

  it("lets a travelling kick move again once the wind-up is over", () => {
    expect(scriptedStep(melee({ limb: foot, stepSpeed: 4, stepAll: true }), "active", true)).toEqual({ forward: 4, side: 0 });
  });

  it("does not slide a grounded strike whose legs are not stepping", () => {
    expect(scriptedStep(melee({ limb: hand, stepSpeed: 2.2 }), "windup", true)).toEqual({ forward: 0, side: 0 });
    expect(scriptedStep(melee({ limb: hand, stepSpeed: 1.2 }), "recovery", true)).toEqual({ forward: 0, side: 0 });
  });

  it("moves a grounded hand strike only while its legs are a real step", () => {
    expect(scriptedStep(melee({ limb: hand, stepSpeed: 3.2 }), "windup", true)).toEqual({ forward: 3.2, side: 0 });
    expect(scriptedStep(melee({ limb: hand, stepSpeed: 3.2 }), "active", true)).toEqual({ forward: 0, side: 0 });
    expect(scriptedStep(melee({ limb: hand, stepSpeed: -3.5 }), "windup", true)).toEqual({ forward: -3.5, side: 0 });
  });

  it("keeps a whole-body travel on the ground for as long as the move says", () => {
    expect(scriptedStep(melee({ limb: hand, stepSpeed: 2, stepAll: true }), "recovery", true)).toEqual({ forward: 2, side: 0 });
  });

  it("keeps the previous airborne step, except a kick's wind-up", () => {
    expect(scriptedStep(melee({ limb: hand, stepSpeed: 1.2, stepSide: 0.4 }), "windup", false)).toEqual({ forward: 1.2, side: 0.4 });
    expect(scriptedStep(melee({ limb: foot, stepSpeed: 2, stepAll: true }), "active", false)).toEqual({ forward: 2, side: 0 });
  });

  it("adds nothing for a dash or a shot", () => {
    const dash = { ...melee(), kind: "dash" } as unknown as Ability;
    expect(scriptedStep(dash, "windup", true)).toEqual({ forward: 0, side: 0 });
  });
});

describe("locked-on footwork", () => {
  it("steps only while locked on, grounded, and out of every other mover", () => {
    expect(footworkEligible(clear)).toBe(true);
    expect(footworkEligible({ ...clear, lockedOn: false })).toBe(false);
    expect(footworkEligible({ ...clear, sprint: true })).toBe(false);
    expect(footworkEligible({ ...clear, attacking: true })).toBe(false);
    expect(footworkEligible({ ...clear, dashing: true })).toBe(false);
    expect(footworkEligible({ ...clear, comboLocked: true })).toBe(false);
    expect(footworkEligible({ ...clear, inHitstun: true })).toBe(false);
    expect(footworkEligible({ ...clear, grounded: false })).toBe(false);
    expect(footworkEligible({ ...clear, down: true })).toBe(false);
    expect(footworkEligible({ ...clear, flying: true })).toBe(false);
    expect(footworkEligible({ ...clear, leaping: true })).toBe(false);
    expect(footworkEligible({ ...clear, boosting: true })).toBe(false);
    expect(footworkEligible({ ...clear, slamming: true })).toBe(false);
    expect(footworkEligible({ ...clear, suspended: true })).toBe(false);
    expect(footworkEligible({ ...clear, riding: true })).toBe(false);
    expect(footworkEligible({ ...clear, inVortex: true })).toBe(false);
  });

  it("uses the style's own pace when it has step clips, and a slower stance pace otherwise", () => {
    const ginga = { forward: "a", back: "b", side: "c", speed: 2.2 };
    expect(footworkPace(ginga, 1.1)).toBe(2.2);
    expect(footworkPace(undefined, 1)).toBe(STANCE_STEP_SPEED);
    expect(STANCE_STEP_SPEED).toBe(1.8);
    expect(WALK_FOOTWORK_SCALE).toBe(1.4);
    expect(footworkPace(undefined, 0.86)).toBeCloseTo(STANCE_STEP_SPEED * 0.86);
  });

  it("picks the forward clip when a step also goes forward, and names the side", () => {
    expect(footworkDirection(1, 1)).toBe("forward");
    expect(footworkDirection(-1, 0)).toBe("back");
    expect(footworkDirection(0, -1)).toBe("sideLeft");
    expect(footworkDirection(0, 1)).toBe("sideRight");
    expect(footworkDirection(0, 0)).toBeNull();
  });
});
