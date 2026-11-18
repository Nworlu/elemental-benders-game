import { describe, expect, it } from "vitest";
import { ALL_ABILITIES, BACK_COMBO, CHAINS, EMBER_DASH, FORWARD_COMBO, SIDE_COMBO, FIRE_COMBO, JET_STRIKE, RISING_PHOENIX, TIGER_COMBO, getAbility, totalMs } from "./abilities";
import { applyDamage, createHealth, heal, isDefeated } from "./health";
import { isReady, noCooldowns, remainingMs, startCooldown } from "./cooldowns";
import { freshCombo, nextStep, performStep } from "./combo";
import { distance, spheresOverlap, sweepSphereHit } from "./hits";

describe("health", () => {
  it("takes damage and never drops below zero", () => {
    let h = createHealth(30);
    h = applyDamage(h, 12);
    expect(h.current).toBe(18);
    h = applyDamage(h, 100);
    expect(h.current).toBe(0);
    expect(isDefeated(h)).toBe(true);
  });
  it("ignores zero, negative and post-defeat damage and healing", () => {
    const h = createHealth(10);
    expect(applyDamage(h, 0)).toBe(h);
    expect(applyDamage(h, -5)).toBe(h);
    const dead = applyDamage(h, 99);
    expect(heal(dead, 5)).toBe(dead);
    expect(applyDamage(dead, 5)).toBe(dead);
  });
  it("heals up to max only", () => {
    const h = heal(applyDamage(createHealth(20), 15), 100);
    expect(h.current).toBe(20);
  });
  it("rejects a non-positive max", () => {
    expect(() => createHealth(0)).toThrow();
  });
});

describe("cooldowns", () => {
  it("is ready before use, blocked during, ready after", () => {
    let c = noCooldowns;
    expect(isReady(c, "x", 0)).toBe(true);
    c = startCooldown(c, "x", 1000, 500);
    expect(isReady(c, "x", 1499)).toBe(false);
    expect(remainingMs(c, "x", 1200)).toBe(300);
    expect(isReady(c, "x", 1500)).toBe(true);
    expect(remainingMs(c, "x", 2000)).toBe(0);
  });
  it("tracks abilities independently and does not mutate", () => {
    const a = startCooldown(noCooldowns, "a", 0, 100);
    const b = startCooldown(a, "b", 0, 900);
    expect(isReady(b, "a", 100)).toBe(true);
    expect(isReady(b, "b", 100)).toBe(false);
    expect(a).not.toHaveProperty("b");
  });
});

describe("combo", () => {
  it("starts at step 0", () => {
    expect(nextStep(freshCombo, 0, FIRE_COMBO)).toBe(0);
  });
  it("blocks a press while the step is still recovering", () => {
    const s = performStep(0, 1000, FIRE_COMBO);
    expect(nextStep(s, 1000 + totalMs(FIRE_COMBO[0]) - 1, FIRE_COMBO)).toBeNull();
  });
  it("chains inside the window, restarts after it", () => {
    const s = performStep(0, 0, FIRE_COMBO);
    const end = s.endsAtMs;
    expect(nextStep(s, end + 100, FIRE_COMBO)).toBe(1);
    expect(nextStep(s, end + 10_000, FIRE_COMBO)).toBe(0);
  });
  it("wraps to step 0 after the finisher", () => {
    const last = FIRE_COMBO.length - 1;
    const s = performStep(last, 0, FIRE_COMBO);
    expect(nextStep(s, s.endsAtMs + 50, FIRE_COMBO)).toBe(0);
  });
});

describe("ability data", () => {
  it("has unique ids and sane timings", () => {
    const ids = ALL_ABILITIES.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const a of ALL_ABILITIES) {
      expect(a.windupMs).toBeGreaterThanOrEqual(0);
      expect(totalMs(a)).toBeGreaterThan(0);
      if (a.kind !== "dash") expect(a.damage).toBeGreaterThan(0);
    }
  });
});

describe("combo chains", () => {
  it("has seven chains with unique move ids", () => {
    expect(Object.keys(CHAINS).sort()).toEqual(["air", "back", "forward", "shaolin", "shot", "side", "tiger"]);
    expect(FIRE_COMBO.length).toBeGreaterThanOrEqual(4);
    expect(TIGER_COMBO.length).toBeGreaterThanOrEqual(4);
    const all = Object.values(CHAINS).flat();
    expect(new Set(all.map((a) => a.id)).size).toBe(all.length);
  });
  it("makes the last flame shot the biggest, slowest and hardest-hitting", () => {
    const shots = CHAINS.shot;
    const last = shots[shots.length - 1];
    for (const earlier of shots.slice(0, -1)) {
      expect(last.radius).toBeGreaterThan(earlier.radius);
      expect(last.damage).toBeGreaterThan(earlier.damage);
      expect(last.speed).toBeLessThan(earlier.speed);
    }
  });
  it("keeps the early flame shots rapid", () => {
    for (const a of CHAINS.shot.slice(0, -1)) expect(totalMs(a)).toBeLessThan(350);
  });
  it("makes every chain finisher hit harder than its opener", () => {
    for (const steps of Object.values(CHAINS)) {
      expect(steps[steps.length - 1].damage).toBeGreaterThan(steps[0].damage);
    }
  });
  it("can chain a tiger step after another, and wraps after the finisher", () => {
    let s = freshCombo;
    for (let i = 0; i < TIGER_COMBO.length; i++) {
      const step = nextStep(s, s.endsAtMs + 50, TIGER_COMBO);
      expect(step).toBe(i);
      s = performStep(step!, s.endsAtMs + 50, TIGER_COMBO);
    }
    expect(nextStep(s, s.endsAtMs + 50, TIGER_COMBO)).toBe(0);
  });
  it("registers the specials by id", () => {
    for (const a of [RISING_PHOENIX, JET_STRIKE, EMBER_DASH]) expect(getAbility(a.id)).toBe(a);
    expect(EMBER_DASH.damage).toBeGreaterThan(0);
  });
});

describe("directional combos", () => {
  it("steps forward when moving forward and gives ground when moving back, but only a little", () => {
    for (const a of FORWARD_COMBO) { expect(a.stepSpeed + (a.leap?.forward ?? 0)).toBeGreaterThan(0); expect(a.stepSpeed).toBeLessThanOrEqual(3); }
    for (const a of BACK_COMBO) { expect(a.stepSpeed).toBeLessThan(0); expect(a.stepSpeed).toBeGreaterThanOrEqual(-3); }
  });
  it("gives the back and side combos a dodge built in, so they have a purpose", () => {
    for (const a of [...BACK_COMBO, ...SIDE_COMBO]) expect(a.evasionMs, a.id).toBeGreaterThan(0);
    for (const a of FORWARD_COMBO) expect(a.evasionMs).toBeUndefined();
  });
  it("slides sideways when moving sideways", () => {
    for (const a of SIDE_COMBO) { expect(a.stepSide).toBeGreaterThan(0); expect(a.stepSide).toBeLessThanOrEqual(3); }
  });
  it("makes the great flame home in on targets", () => {
    const last = CHAINS.shot[CHAINS.shot.length - 1];
    expect(last.homing).toBe(true);
    expect(CHAINS.shot[0].homing).toBeFalsy();
  });
  it("gives each direction its own moves, so the combo really is different", () => {
    const ids = [CHAINS.shaolin, FORWARD_COMBO, BACK_COMBO, SIDE_COMBO].map((c) => c.map((a) => a.id).join());
    expect(new Set(ids).size).toBe(4);
  });
});

describe("grounded movement during attacks", () => {
  it("keeps punch step-ins short, so strikes do not skate across the ground", () => {
    for (const a of [...FIRE_COMBO, ...TIGER_COMBO]) expect(Math.abs(a.stepSpeed)).toBeLessThanOrEqual(2);
  });
  it("only the deliberate directional moves travel further", () => {
    for (const a of [...FORWARD_COMBO, ...BACK_COMBO, ...SIDE_COMBO]) expect(Math.abs(a.stepSpeed) + (a.stepSide ?? 0)).toBeLessThanOrEqual(3);
  });
});

describe("the great circle finisher", () => {
  it("releases a big homing flame after a long wind-up (the arms draw a circle)", () => {
    const a = TIGER_COMBO[TIGER_COMBO.length - 1];
    expect(a.launch).toBeDefined();
    expect(a.launch!.radius).toBeGreaterThan(0.6);
    expect(a.launch!.homing).toBe(true);
    expect(a.windupMs).toBeGreaterThanOrEqual(500);
  });
  it("is the heaviest hit and slowest step of the tiger chain", () => {
    const last = TIGER_COMBO[TIGER_COMBO.length - 1];
    for (const a of TIGER_COMBO.slice(0, -1)) {
      expect(last.damage).toBeGreaterThan(a.damage);
      expect(last.windupMs).toBeGreaterThan(a.windupMs);
    }
  });
});

describe("leaps and kicks", () => {
  it("ends the forward chain with a flying kick that really leaps", () => {
    const last = FORWARD_COMBO[FORWARD_COMBO.length - 1];
    expect(last.name).toBe("Flying Kick");
    expect(last.leap).toBeDefined();
    expect(last.leap!.up).toBeGreaterThan(5);
    expect(last.leap!.forward).toBeGreaterThan(0);
    // The leap's rise time (v / g, g = 20) should land the kick at the end of the wind-up.
    expect(last.leap!.up / 20 * 1000).toBeGreaterThan(last.windupMs * 0.7);
    expect(last.leap!.up / 20 * 1000).toBeLessThan(last.windupMs * 1.3);
  });
  it("ends the side chain with a leg sweep", () => {
    expect(SIDE_COMBO[SIDE_COMBO.length - 1].name).toBe("Leg Sweep");
  });
});

describe("hit geometry", () => {
  const o = { x: 0, y: 0, z: 0 };
  it("measures distance and sphere overlap", () => {
    expect(distance(o, { x: 3, y: 4, z: 0 })).toBe(5);
    expect(spheresOverlap(o, 1, { x: 2, y: 0, z: 0 }, 1)).toBe(true);
    expect(spheresOverlap(o, 1, { x: 2.01, y: 0, z: 0 }, 1)).toBe(false);
  });
  it("sweeps a fast sphere through a target it would skip between frames", () => {
    // 20 m step, target in the middle: a point test at the end would miss it.
    const t = sweepSphereHit(o, { x: 20, y: 0, z: 0 }, 0.3, { x: 10, y: 0, z: 0 }, 0.5);
    expect(t).not.toBeNull();
    expect(t!).toBeCloseTo((10 - 0.8) / 20, 5);
  });
  it("misses when the path passes wide, or stops short", () => {
    expect(sweepSphereHit(o, { x: 20, y: 0, z: 0 }, 0.3, { x: 10, y: 3, z: 0 }, 0.5)).toBeNull();
    expect(sweepSphereHit(o, { x: 5, y: 0, z: 0 }, 0.3, { x: 10, y: 0, z: 0 }, 0.5)).toBeNull();
  });
  it("reports an immediate hit when already overlapping, and a zero-length path safely", () => {
    expect(sweepSphereHit(o, { x: 1, y: 0, z: 0 }, 0.5, { x: 0.2, y: 0, z: 0 }, 0.5)).toBe(0);
    expect(sweepSphereHit(o, o, 0.1, { x: 5, y: 0, z: 0 }, 0.1)).toBeNull();
  });
});
