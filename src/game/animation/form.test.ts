import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Ability } from "../core/abilities";
import { resolveKit } from "../core/kit";
import type { Kit } from "../core/kit";
import { PACE } from "../core/pace";
import { CHARACTERS } from "../data/characters";
import { STYLES } from "../data/styles";
import { dashTimeScale, followThrough, formOf, formTimeScale, ownTimingMs, strikeStartsAt } from "./form";

describe("the form of a strike", () => {
  it("lands the strike at the end of the wind-up, however quick the move and heavy the style", () => {
    for (const weight of [0.6, 0.8, 1, 1.35, 1.5]) for (const plain of [0.7, 1, 1.5, 2.6]) {
      const windupMs = 400;
      let played = 0;
      for (let t = 0; t < windupMs; t += 0.1) played += formTimeScale(plain, t, windupMs, weight) * 0.0001;
      expect(played, `weight ${weight}, speed ${plain}`).toBeCloseTo((plain * windupMs) / 1000, 2);
    }
  });
  it("winds up at 1.4 and strikes at 1.8 when the move has just the time for it", () => {
    const f = formOf(1 / (0.6 / 1.4 + 0.4 / 1.8));
    expect(f.windup).toBeCloseTo(1.4);
    expect(f.strike).toBeCloseTo(1.8);
  });
  it("never strikes slower than its pace: a slow move only winds up for longer", () => {
    expect(formOf(0.8).strike).toBeCloseTo(PACE.strike);
    expect(formOf(0.8).windup).toBeLessThan(PACE.windup);
    expect(formOf(2.5).strike).toBeGreaterThan(PACE.strike);
  });
  it("keeps a heavy style wound up longer, and snaps harder", () => {
    expect(formOf(1.2, 1.5).strikeAt).toBeGreaterThan(formOf(1.2, 0.8).strikeAt);
    expect(formOf(1.2, 1.5).strike).toBeGreaterThan(formOf(1.2, 0.8).strike);
  });
  it("leaves the clip its own timing until a leap takes off, then hangs and snaps, still landing on time", () => {
    const plain = 0.7, windupMs = 400, from = 120;
    expect(formTimeScale(plain, from - 1, windupMs, 1, from)).toBe(plain);
    expect(formTimeScale(plain, from, windupMs, 1, from)).toBeLessThan(plain);
    expect(formTimeScale(plain, windupMs - 1, windupMs, 1, from)).toBeCloseTo(PACE.strike);
    let played = 0;
    for (let t = 0; t < windupMs; t += 0.1) played += formTimeScale(plain, t, windupMs, 1, from) * 0.0001;
    expect(played).toBeCloseTo((plain * windupMs) / 1000, 2);
  });
  it("leaves a move with no wind-up at its plain speed", () => {
    expect(formTimeScale(1.4, 0, 0, 1.5)).toBe(1.4);
  });
});

describe("the follow-through", () => {
  it("holds the end of the blow, then recovers and ends with the move", () => {
    expect(followThrough(0.5, 0, 80, 300).speed).toBe(PACE.hold);
    expect(followThrough(0.5, 79, 80, 300).speed).toBe(PACE.hold);
    expect(followThrough(0.5, 200, 80, 300).speed).toBeGreaterThan(PACE.hold);
    expect(followThrough(0.5, 0, 80, 300).endsMs).toBeCloseTo(380);
  });
  it("lets a clip too long for the move run on after it, rather than race through it", () => {
    expect(followThrough(2, 0, 80, 300).endsMs).toBeGreaterThan(380);
  });
});

describe("a rush or a dodge", () => {
  it("bursts into its pose, eases through the rest, and ends exactly with the dash", () => {
    let played = 0;
    for (let t = 0; t < 400; t += 0.1) played += dashTimeScale(0.6, 0.4, t) * 0.0001;
    expect(played).toBeCloseTo(0.6, 2);
    expect(dashTimeScale(0.6, 0.4, 0)).toBeGreaterThan(dashTimeScale(0.6, 0.4, 399) * 1.5);
  });
});

/** Every fighter in the game. */
const kits: Kit[] = [
  ...Object.values(CHARACTERS),
  ...readdirSync("public/characters").filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(`public/characters/${f}`, "utf8"))),
].map((c) => resolveKit(c, STYLES));
const attacks = kits.flatMap((k) => [...k.abilities.values()]
  .filter((a): a is Ability & { anim: NonNullable<Ability["anim"]> } => !!a.anim && a.kind !== "dash")
  .map((a) => ({ name: `${k.name}: ${a.name}`, a, weight: k.feel.weight })));

describe("every attack in the game", () => {
  it("is there to be checked", () => {
    expect(kits.length).toBeGreaterThanOrEqual(10);
    expect(attacks.length).toBeGreaterThan(400);
  });
  it("winds up, strikes faster than it wound up, and holds its follow-through", () => {
    for (const { name, a, weight } of attacks) {
      const plain = (a.anim.peak - a.anim.start) / (a.windupMs / 1000), from = ownTimingMs(a);
      const at = (ms: number) => formTimeScale(plain, ms, a.windupMs, weight, from);
      expect(at(a.windupMs - 1), name).toBeGreaterThan(at(from));
      expect(at(a.windupMs - 1), name).toBeGreaterThanOrEqual(PACE.strike * 0.9 - 1e-6);
      expect(strikeStartsAt(plain, a.windupMs, weight, from), name).toBeLessThan(a.windupMs);
      expect(followThrough(a.anim.end - a.anim.peak, 0, a.activeMs, a.recoveryMs).speed, name).toBe(PACE.hold);
    }
  });
  it("reaches its strike exactly when the hit lands", () => {
    for (const { name, a, weight } of attacks) {
      const plain = (a.anim.peak - a.anim.start) / (a.windupMs / 1000);
      let played = 0;
      for (let t = 0; t < a.windupMs; t += 0.5) played += formTimeScale(plain, t, a.windupMs, weight, ownTimingMs(a)) * 0.0005;
      expect(Math.abs(played - (a.anim.peak - a.anim.start)), name).toBeLessThan(0.006);
    }
  });
});
