import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { formOf } from "../animation/form";
import { parseCharacter, resolveKit } from "../core/kit";
import { STYLES } from "../data/styles";
import { scriptedStep } from "./footwork";
import { cartwheelClipTime, compareCartwheel, meleeWouldConnect } from "./cartwheelCurve";

const def = parseCharacter(JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../../public/characters/aera.json"), "utf8")));
if (!def.ok) throw new Error(def.errors.join("; "));
const kit = resolveKit(def.value, STYLES);
const found = kit.abilities.get("air_cartwheel");
if (!found || found.kind !== "melee" || !found.anim) throw new Error("Cartwheel Gale is missing");
const gale = found;
const anim = found.anim;

describe("Cartwheel Gale comparison", () => {
  it("follows the gather, then still reaches the strike at the end of the wind-up", () => {
    const plain = (anim.peak - anim.start) / (gale.windupMs / 1000);
    const early = cartwheelClipTime(gale, gale.windupMs * 0.2, kit.feel.weight);
    const linear = anim.start + (anim.peak - anim.start) * 0.2;
    // The gather plays less of the clip than a steady wind-up would.
    expect(formOf(plain, kit.feel.weight).windup).toBeLessThan(plain);
    expect(early).toBeLessThan(linear);
    expect(cartwheelClipTime(gale, gale.windupMs, kit.feel.weight)).toBeCloseTo(anim.peak, 5);
    const end = gale.windupMs + gale.activeMs + gale.recoveryMs;
    // (the last of the clip plays on a moment after the move: see clipTail in PlayerModel)
    expect(cartwheelClipTime(gale, end, kit.feel.weight)).toBeGreaterThan(anim.peak);
    expect(cartwheelClipTime(gale, end + 200, kit.feel.weight)).toBeCloseTo(anim.end, 2);
  });

  it("keeps the ease that is in the game, and does not take the clip's curve", () => {
    expect(scriptedStep(gale, "windup", true, 0)).toEqual({ forward: 0, side: 0 });
    expect(scriptedStep(gale, "windup", true, gale.windupMs).forward).toBeCloseTo(gale.stepSpeed, 5);
    expect(scriptedStep(gale, "active", true, gale.windupMs).forward).toBe(gale.stepSpeed);
  });

  it("matches today's total distance and moves the hit further forward", () => {
    const c = compareCartwheel(gale, kit.feel.weight);
    expect(c.proposedTotal).toBeCloseTo(c.currentTotal, 2);
    expect(c.currentHit).toBeGreaterThan(0.15);
    expect(c.currentHit).toBeLessThan(0.3);
    // Enough of a reach change that the curve stays a comparison.
    expect(c.proposedHit - c.currentHit).toBeGreaterThan(0.25);
  });

  it("would connect from different distances than the ease does", () => {
    const c = compareCartwheel(gale, kit.feel.weight);
    const distances = [1.6, 2.2, 2.8, 3.2, 3.6];
    const now = distances.filter((d) => meleeWouldConnect(d, c.currentHit, gale.range, gale.radius));
    const proposed = distances.filter((d) => meleeWouldConnect(d, c.proposedHit, gale.range, gale.radius));
    expect(now).not.toEqual(proposed);
    expect(proposed.some((d) => d > Math.max(...now))).toBe(true);
  });
});
