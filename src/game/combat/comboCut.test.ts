import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { COMBO_CUT, layCut, lungeSpeed, strikeWindow } from "./comboCut";
import { withComboCuts } from "../core/combo";
import type { Cut } from "./comboCut";
import { createArc } from "./slash";
import { STYLES } from "../data/styles";
import { resolveKit } from "../core/kit";
import type { MeleeAbility } from "../core/abilities";

const blow = (over: Partial<MeleeAbility> = {}) => ({ kind: "melee", element: "fire", windupMs: 200, activeMs: 80, recoveryMs: 220, ...over }) as MeleeAbility;
/** Where the sweep starts and ends, seen by a fighter facing -Z (right is +X), from the arc's centre. */
function ends(cut: Cut, side = 0) {
  const arc = layCut(cut, 0, -1, side, createArc());
  const at = (a: number) => arc.mid.clone().multiplyScalar(Math.cos(a)).addScaledVector(arc.along, Math.sin(a));
  return { arc, from: at(-0.8), to: at(0.8) };
}

describe("the slashes of a firebending string", () => {
  it("sweeps left to right, then right to left, both nearly level", () => {
    const first = ends("leftToRight"), second = ends("rightToLeft");
    expect(first.from.x).toBeLessThan(-0.5);
    expect(first.to.x).toBeGreaterThan(0.5);
    expect(second.from.x).toBeGreaterThan(0.5);
    expect(second.to.x).toBeLessThan(-0.5);
    for (const e of [first, second]) expect(Math.abs(e.to.y - e.from.y)).toBeLessThan(0.35);
  });
  it("turns with the fighter", () => {
    const arc = layCut("leftToRight", 3, 0, 0, createArc()); // facing +X: right is +Z
    expect(arc.along.z).toBeGreaterThan(0.9);
    expect(arc.mid.x).toBeGreaterThan(0.9);
  });
  it("ends on a crescent at 45 degrees, bigger than the sweeps, rising away from the leg that kicks", () => {
    const right = ends("crescent", 1), left = ends("crescent", -1);
    for (const e of [right, left]) expect(e.arc.along.y).toBeCloseTo(Math.SQRT1_2, 5);
    expect(right.to.x).toBeLessThan(right.from.x);
    expect(left.to.x).toBeGreaterThan(left.from.x);
    expect(COMBO_CUT.shape.crescent.radius).toBeGreaterThan(COMBO_CUT.shape.leftToRight.radius * 1.3);
  });
  it("lies in front, its face lifted toward a camera behind, on axes at right angles", () => {
    for (const cut of ["leftToRight", "rightToLeft", "crescent"] as const) {
      const { arc } = ends(cut, -1);
      expect(arc.mid.z).toBeLessThan(-0.9);
      expect(arc.mid.y).toBeGreaterThan(0.05);
      expect(arc.mid.dot(arc.along)).toBeCloseTo(0, 6);
      expect(new THREE.Vector3().crossVectors(arc.normal, arc.mid).dot(arc.along)).toBeCloseTo(1, 6);
    }
  });
  it("marks the first blow, the second and the last, and leaves the rest and the original alone", () => {
    const string = [blow(), blow(), blow(), blow()];
    expect(withComboCuts(string).map((a) => a.cut)).toEqual(["leftToRight", "rightToLeft", undefined, "crescent"]);
    expect(string.every((a) => a.cut === undefined)).toBe(true);
  });
  it("belongs to fire alone, wherever the moves came from", () => {
    const water = resolveKit({ id: "w", name: "W", element: "water", style: "northern-shaolin" }, STYLES);
    expect([...water.abilities.values()].some((a) => a.kind === "melee" && a.cut)).toBe(false);
  });
  it("lunges as the strike window opens, dying away inside it, by the distance written down", () => {
    const a = blow({ cut: "leftToRight" }), w = strikeWindow(a);
    expect(w).toEqual({ from: 125, to: 250 });
    expect(lungeSpeed(a, w.from - 1)).toBe(0);
    expect(lungeSpeed(a, w.from + 1)).toBeGreaterThan(lungeSpeed(a, w.from + 50));
    expect(lungeSpeed(a, w.to)).toBe(0);
    let metres = 0;
    for (let t = 0.5; t < 500; t++) metres += lungeSpeed(a, t) / 1000;
    expect(metres).toBeCloseTo(COMBO_CUT.lunge.metres.leftToRight, 2);
    expect(lungeSpeed(blow(), w.from + 1)).toBe(0);
  });
  it("lands every such blow inside its strike window, in every fire style as it is really played", () => {
    const fire = Object.values(STYLES).filter((style) => style.element === "fire");
    expect(fire).toHaveLength(4);
    for (const c of fire) {
      const cuts = resolveKit({ id: c.id, name: c.name, element: "fire", style: c.id }, STYLES).slots.light!.filter((a) => a.kind === "melee" && a.cut);
      expect(cuts.map((a) => (a.kind === "melee" ? a.cut : ""))).toEqual(["leftToRight", "rightToLeft", "crescent"]);
      for (const a of cuts) {
        const w = strikeWindow(a);
        expect(a.windupMs, `${a.id} lands early`).toBeGreaterThan(w.from);
        expect(a.windupMs, `${a.id} lands late`).toBeLessThan(w.to);
      }
      expect((cuts[2] as MeleeAbility).limb?.bone, `${c.id} ends on a kick`).toMatch(/Foot|Leg/);
    }
  });
});
