import { describe, expect, it } from "vitest";
import type { DashAbility, MeleeAbility, ProjectileAbility } from "./abilities";
import { parseCharacter, resolveKit, validateKit } from "./kit";
import type { CharacterDef, StyleDef } from "./kit";

const melee = (id: string, damage = 10, over: Partial<MeleeAbility> = {}): MeleeAbility => ({
  id, name: id, element: "fire", kind: "melee", damage, range: 2, radius: 0.8, stepSpeed: 1,
  cooldownMs: 100, windupMs: 200, activeMs: 80, recoveryMs: 200, ...over,
});
const shot: ProjectileAbility = {
  id: "s1", name: "s1", element: "fire", kind: "projectile", damage: 10, speed: 20, radius: 0.3,
  lifetimeMs: 1000, cooldownMs: 0, windupMs: 200, activeMs: 0, recoveryMs: 200,
};
const dash: DashAbility = {
  id: "d1", name: "d1", element: "fire", kind: "dash", damage: 5, distance: 6, invulnerableShare: 0.5,
  cooldownMs: 1000, windupMs: 0, activeMs: 200, recoveryMs: 100,
};

const styles: Record<string, StyleDef> = {
  alpha: { id: "alpha", name: "Alpha", art: "Art A", element: "fire", summary: "", slots: { light: [melee("a1"), melee("a2", 20)], shot: [shot], evade: dash }, traits: { flight: true } },
  beta: { id: "beta", name: "Beta", art: "Art B", element: "fire", summary: "", slots: { heavy: [melee("b1", 30)] } },
};
const base: CharacterDef = { id: "c", name: "C", element: "fire", style: "alpha" };

describe("resolveKit", () => {
  it("takes the style's moves and traits", () => {
    const kit = resolveKit(base, styles);
    expect(kit.styleName).toBe("Alpha");
    expect(kit.slots.light?.map((a) => a.id)).toEqual(["a1", "a2"]);
    expect(kit.traits.flight).toBe(true);
    expect([...kit.abilities.keys()].sort()).toEqual(["a1", "a2", "d1", "s1"]);
  });
  it("swaps in a whole slot from another style (slotFrom)", () => {
    const kit = resolveKit({ ...base, slotFrom: { light: "beta.heavy" } }, styles);
    expect(kit.slots.light?.map((a) => a.id)).toEqual(["b1"]);
  });
  it("lets a character replace a slot with their own moves", () => {
    const kit = resolveKit({ ...base, slotOverrides: { light: [melee("mine", 99)] } }, styles);
    expect(kit.slots.light?.[0].id).toBe("mine");
    expect(kit.abilities.has("a1")).toBe(false);
  });
  it("patches single moves by id without touching the style", () => {
    const kit = resolveKit({ ...base, moveOverrides: { a2: { damage: 50 } } }, styles);
    expect((kit.abilities.get("a2") as MeleeAbility).damage).toBe(50);
    expect((styles.alpha.slots.light![1]).damage).toBe(20);
  });
  it("scales damage, speed, range and cooldown with tweaks", () => {
    const kit = resolveKit({ ...base, tweaks: { damage: 2, speed: 2, range: 1.5, cooldown: 0.5 } }, styles);
    const a1 = kit.abilities.get("a1") as MeleeAbility;
    expect(a1.damage).toBe(20);
    expect(a1.windupMs).toBe(100);
    expect(a1.recoveryMs).toBe(100);
    expect(a1.range).toBe(3);
    expect(a1.cooldownMs).toBe(50);
    expect((kit.abilities.get("d1") as DashAbility).distance).toBe(9);
  });
  it("lets a character change a trait", () => {
    expect(resolveKit({ ...base, traits: { flight: false } }, styles).traits.flight).toBe(false);
  });
  it("fails clearly on an unknown style or slot reference", () => {
    expect(() => resolveKit({ ...base, style: "nope" }, styles)).toThrow(/unknown style/);
    expect(() => resolveKit({ ...base, slotFrom: { light: "beta.nothing" } }, styles)).toThrow(/does not exist/);
  });
});

describe("validateKit", () => {
  it("accepts a sound kit", () => {
    expect(validateKit(resolveKit(base, styles))).toEqual([]);
  });
  it("catches duplicate ids, bad timing, bad damage and bad animation cuts", () => {
    const bad = resolveKit({
      ...base,
      slotOverrides: {
        light: [
          melee("x"),
          melee("x"), // duplicate
          melee("y", 0), // no damage
          melee("z", 10, { anim: { file: "f", start: 2, peak: 1, end: 3 } }), // peak before start
          melee("w", 10, { windupMs: 0, activeMs: 0, recoveryMs: 0 }), // zero duration
        ],
      },
    }, styles);
    const errors = validateKit(bad).join(" | ");
    expect(errors).toMatch(/duplicate move id "x"/);
    expect(errors).toMatch(/y: damage must be positive/);
    expect(errors).toMatch(/z: anim needs start < peak < end/);
    expect(errors).toMatch(/w: zero duration/);
  });
});

describe("parseCharacter (JSON loaded at runtime)", () => {
  it("accepts a valid character", () => {
    const r = parseCharacter({ id: "ren", name: "Ren", element: "fire", style: "alpha", tweaks: { damage: 1.2 }, slotFrom: { light: "beta.heavy" } });
    expect(r.ok).toBe(true);
  });
  it("rejects bad shapes with readable errors", () => {
    const r = parseCharacter({ id: "", name: 5, element: "lava", style: "", tweaks: { damage: -1, flavour: 2 }, slotFrom: { nothing: "x" } });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      const e = r.errors.join(" | ");
      expect(e).toMatch(/element must be one of/);
      expect(e).toMatch(/tweak "damage" must be a positive number/);
      expect(e).toMatch(/unknown tweak "flavour"/);
      expect(e).toMatch(/unknown slot "nothing"/);
    }
  });
  it("rejects a non-object", () => {
    expect(parseCharacter(null).ok).toBe(false);
  });
});
