import { describe, expect, it } from "vitest";
import * as THREE from "three";
import type { MeleeAbility } from "../core/abilities";
import { RIM, addRim, easeRim, rimShader, rimStrength } from "./rimGlow";
import type { RimState } from "./rimGlow";

const state = (o: Partial<RimState> = {}): RimState => ({
  phase: "windup", actionStartedAt: 1000, hitstopUntil: 0, frozenAt: -1e9, frozenMs: 0, chargeMs: 0, channelMs: 0, specialActive: false, imbueUntil: 0, dashUntil: 0, ...o,
});
const punch = (o: Partial<MeleeAbility> = {}): MeleeAbility => ({
  id: "p", name: "P", element: "fire", kind: "melee", damage: 8, range: 1.6, radius: 0.7, stepSpeed: 0, cooldownMs: 0, windupMs: 200, activeMs: 80, recoveryMs: 200, ...o,
});
/** The brightest it gets over one beat round `now`. */
const peak = (c: RimState, a: MeleeAbility | null, now: number) =>
  Math.max(...Array.from({ length: 40 }, (_, i) => rimStrength({ ...c, actionStartedAt: c.actionStartedAt + i * 10, imbueUntil: c.imbueUntil + i * 10 }, a, now + i * 10)));

describe("the elemental rim", () => {
  it("is out while nothing is going on", () => {
    expect(rimStrength(state(), null, 5000)).toBe(0);
  });
  it("gathers through the wind-up, is brightest as the blow lands, and is out by the end of the move", () => {
    const early = peak(state(), punch(), 1020), landed = peak(state(), punch(), 1200), late = peak(state(), punch(), 1420);
    expect(early).toBeGreaterThan(0);
    expect(landed).toBeGreaterThan(early);
    expect(late).toBeLessThan(landed);
    expect(rimStrength(state(), punch(), 1480)).toBeCloseTo(0, 5);
  });
  it("builds with a charge, past any plain strike", () => {
    const a = punch({ charge: { holdAt: 0.5, maxMs: 800, damageMul: 2 } });
    const half = peak(state({ chargeMs: 400 }), a, 1100), full = peak(state({ chargeMs: 800 }), a, 1100);
    expect(full).toBeGreaterThan(half);
    expect(full).toBeGreaterThan(RIM.strike);
  });
  it("burns all through an ultimate, and lower while strikes carry the element", () => {
    const special = peak(state({ specialActive: true }), null, 5000), imbued = peak(state({ imbueUntil: 6000 }), null, 5000);
    expect(special).toBeGreaterThan(imbued);
    expect(imbued).toBeGreaterThan(0);
  });
  it("flares up quicker than it dies down, and goes right out", () => {
    expect(easeRim(0, 1, 0.05)).toBeGreaterThan(1 - easeRim(1, 0, 0.05));
    let k = 1;
    for (let i = 0; i < 120; i++) k = easeRim(k, 0, 1 / 60);
    expect(k).toBe(0);
  });
  it("hooks into this version of three.js's own character shader", () => {
    const out = rimShader(THREE.ShaderLib.standard.fragmentShader);
    expect(out).toContain("uRimColour * band * uRim");
    expect(() => rimShader("void main() {}")).toThrow();
  });
  it("gives every material of a fighter the same rim, in the colour of their element", () => {
    const mats = [new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial()];
    const rim = addRim(mats, "water");
    expect(rim.uRimColour.value.toArray()).toEqual([...RIM.colour.water]);
    const shaders = mats.map((m) => {
      const shader = { uniforms: {} as Record<string, unknown>, fragmentShader: THREE.ShaderLib.standard.fragmentShader, vertexShader: "" };
      m.onBeforeCompile(shader as never, null as never);
      return shader;
    });
    for (const s of shaders) expect(s.uniforms.uRim).toBe(rim.uRim);
  });
});
