import { describe, expect, it } from "vitest";
import type { BendPower, MeleeAbility } from "./abilities";
import { totalMs } from "./abilities";
import { ON_THE_MOVE, PACE, paced, pacedWindupMs, strikesOnTheMove } from "./pace";

const strike = (over: Partial<MeleeAbility> = {}): MeleeAbility => ({
  id: "a", name: "A", element: "fire", kind: "melee", damage: 5, range: 1.7, radius: 0.7, stepSpeed: 1,
  cooldownMs: 0, windupMs: 260, activeMs: 80, recoveryMs: 260,
  anim: { file: "x.fbx", start: 0.5, peak: 0.8, end: 1.2 }, limb: { bone: "mixamorigRightHand", size: 0.4 }, ...over,
});

describe("the pace of a strike", () => {
  it("brings a slow wind-up forward to its pace, without making the whole move shorter", () => {
    const before = strike(), after = paced(before);
    expect(after.windupMs).toBeLessThan(before.windupMs);
    expect(totalMs(after)).toBeCloseTo(totalMs(before));
  });
  it("never cuts a wind-up too short to be seen coming, and never slows a quick one down", () => {
    expect(paced(strike({ windupMs: 600 })).windupMs).toBeCloseTo(600 * PACE.shortest);
    const quick = strike({ windupMs: 120 });
    expect(paced(quick)).toBe(quick);
  });
  it("lets a heavy style take its time", () => {
    expect(pacedWindupMs(0.3, 1.5)).toBeGreaterThan(pacedWindupMs(0.3));
    expect(pacedWindupMs(0.3, 0.6)).toBe(pacedWindupMs(0.3));
  });
  it("leaves alone what is timed to its clip: a leap, a charge, a held bend", () => {
    for (const over of [
      { leap: { up: 5, forward: 0, ms: 0 } }, { charge: { holdAt: 0.5, maxMs: 500, damageMul: 2 } },
      { channel: { holdAt: 0.5, maxMs: 500, power: "vacuum" as const } },
    ]) {
      const a = strike({ windupMs: 600, ...over });
      expect(paced(a)).toBe(a);
    }
  });
});

describe("what is thrown on the run", () => {
  it("is a light strike of the hands or elbows, at the pace of a run", () => {
    expect(strikesOnTheMove(strike())).toBe(ON_THE_MOVE.light);
    expect(strikesOnTheMove(strike({ limb: { bone: "mixamorigRightForeArm", size: 0.4 } }))).toBe(ON_THE_MOVE.light);
  });
  it("is a heavy one too, more slowly, unless it brings its own steps", () => {
    const heavy = strike({ windupMs: 420 });
    expect(strikesOnTheMove(heavy)).toBe(0); // (too long for a light one)
    expect(strikesOnTheMove(heavy, "heavy")).toBe(ON_THE_MOVE.heavy);
    for (const steps of [{ stepSpeed: 5 }, { stepSpeed: -2 }, { stepSide: 4 }, { evasionMs: 200 }]) {
      expect(strikesOnTheMove(strike(steps), "heavy")).toBe(0);
    }
  });
  it("is bending thrown from the hands, not what rises out of the ground", () => {
    expect(strikesOnTheMove(strike({ fx: "lightning" }), "heavy")).toBe(ON_THE_MOVE.heavy);
    expect(strikesOnTheMove(strike({ fx: "whip" }))).toBe(ON_THE_MOVE.light);
    for (const fx of ["icewall", "quake", "tentacles", "lava"] as const) expect(strikesOnTheMove(strike({ fx }), "heavy")).toBe(0);
  });
  it("is an element worked with X held, but not a wall held up or a spin", () => {
    const bend = (power: BendPower) => strikesOnTheMove(strike({ channel: { holdAt: 0.9, maxMs: 2000, power } }), "heavy");
    for (const power of ["flameStream", "barrage", "undertow", "vacuum"] as const) expect(bend(power)).toBe(ON_THE_MOVE.held);
    for (const power of ["stoneWall", "spinGuard", "imbue"] as const) expect(bend(power)).toBe(0);
  });
  it("is never a kick, a charged blow, a leap or a grab", () => {
    for (const over of [
      { limb: { bone: "mixamorigRightFoot", size: 0.4 } }, { charge: { holdAt: 0.5, maxMs: 500, damageMul: 2 } },
      { leap: { up: 5, forward: 0, ms: 0 } }, { then: [strike({ id: "knee" })] },
    ]) expect(strikesOnTheMove(strike(over), "heavy")).toBe(0);
  });
});
