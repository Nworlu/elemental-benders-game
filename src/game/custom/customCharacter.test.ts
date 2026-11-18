import { describe, expect, it } from "vitest";
import { resolveKit, validateKit } from "../core/kit";
import { STYLES } from "../data/styles";
import { BODIES } from "./bodies";
import { CHAIN_LENGTH, STAT_BUDGET, movePool, newCustom, parseCustom, pointsLeft, toCharacterDef } from "./customCharacter";
import type { CustomCharacter } from "./customCharacter";

const air = STYLES.baguazhang;
const fresh = () => newCustom("air", air, 1000);
const kitOf = (c: CustomCharacter) => resolveKit(toCharacterDef(c, STYLES[c.style], BODIES[c.look.body].model), STYLES);

describe("a custom fighter", () => {
  it("starts with its style's combos, the standard stats, and a valid kit", () => {
    const c = fresh();
    expect(c.id).toMatch(/^c-[a-z0-9]+$/);
    expect(c.chains.light).toEqual(air.slots.light!.map((m) => m.id));
    expect(pointsLeft(c.stats)).toBe(0);
    const kit = kitOf(c);
    expect(validateKit(kit)).toEqual([]);
    expect(kit.model).toBe(BODIES["lean-m"].model);
    expect(kit.slots.air).toEqual(air.slots.air); // the air combo and the specials stay the style's
  });

  it("can build a combo from any of its style's ground moves, the same move twice included", () => {
    const c = fresh();
    const pool = movePool(air).map((m) => m.id);
    c.chains.light = [pool[10], pool[10], pool[3]];
    c.chains.heavy = [pool[3], pool[0], pool[1]];
    const kit = kitOf(c);
    expect(validateKit(kit)).toEqual([]); // every copy gets an id of its own
    expect(kit.slots.light!.map((m) => m.name)).toEqual([pool[10], pool[10], pool[3]].map((id) => movePool(air).find((m) => m.id === id)!.name));
    expect(new Set([...kit.abilities.keys()]).size).toBe(kit.abilities.size);
  });

  it("turns the stat points into small multipliers, never above standard in all three", () => {
    const c = fresh();
    c.stats = { power: 4, speed: 1, reach: 1 };
    const def = toCharacterDef(c, air, "/m.fbx");
    expect(def.tweaks).toEqual({ damage: 1.08, speed: 0.96, range: 0.96 });
  });

  it("keeps the player's own combo names, and the style's where there is none", () => {
    const c = fresh();
    c.comboNames.light = "Storm Petal";
    const kit = kitOf(c);
    expect(kit.comboNames.light).toBe("Storm Petal");
    expect(kit.comboNames.heavy).toBe(air.comboNames?.heavy);
  });
});

describe("checking a fighter from a save or another player", () => {
  const roundTrip = (c: unknown) => parseCustom(JSON.parse(JSON.stringify(c)), STYLES);

  it("accepts a good one and rebuilds it from known fields only", () => {
    const c = { ...fresh(), extra: "<script>", look: { ...fresh().look, sneaky: 1 } };
    const r = roundTrip(c);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).not.toHaveProperty("extra");
    expect(r.value.look).not.toHaveProperty("sneaky");
  });

  it("refuses stats over the budget, moves the style does not have, and combos too short or long", () => {
    const pool = movePool(air).map((m) => m.id);
    const bad = (patch: (c: CustomCharacter) => void) => { const c = fresh(); patch(c); return roundTrip(c).ok; };
    expect(bad((c) => { c.stats = { power: 4, speed: 4, reach: 4 }; })).toBe(false);
    expect(bad((c) => { c.stats = { power: 2, speed: 2, reach: 1 }; })).toBe(false); // must spend all of STAT_BUDGET
    expect(bad((c) => { c.chains.light = ["fire_jab", pool[0], pool[1]]; })).toBe(false);
    expect(bad((c) => { c.chains.light = pool.slice(0, CHAIN_LENGTH.min - 1); })).toBe(false);
    expect(bad((c) => { c.chains.light = Array(CHAIN_LENGTH.max + 1).fill(pool[0]); })).toBe(false);
    expect(STAT_BUDGET).toBe(6);
  });

  it("refuses a style of another element, an unknown body, a bad colour, a bad name or id", () => {
    const bad = (patch: (c: Record<string, unknown>) => void) => { const c = JSON.parse(JSON.stringify(fresh())); patch(c); return roundTrip(c).ok; };
    expect(bad((c) => { c.style = "northern-shaolin"; })).toBe(false);
    expect(bad((c) => { (c.look as Record<string, unknown>).body = "giant"; })).toBe(false);
    expect(bad((c) => { (c.look as Record<string, unknown>).skin = "red; background:url(x)"; })).toBe(false);
    expect(bad((c) => { c.name = "<img src=x>"; })).toBe(false);
    expect(bad((c) => { c.name = "x".repeat(40); })).toBe(false);
    expect(bad((c) => { c.id = "kael"; })).toBe(false);
    expect(bad((c) => { (c.comboNames as Record<string, unknown>).light = "<b>"; })).toBe(false);
  });

  it("refuses things that are not fighters at all", () => {
    for (const x of [null, 42, "c-abc", [], { id: "c-abcdef" }]) expect(parseCustom(x, STYLES).ok).toBe(false);
  });
});

describe("the bodies", () => {
  it("are all rigged, with their models in public/", async () => {
    const { existsSync } = await import("node:fs");
    const path = await import("node:path");
    const { RIGGED_BODIES, bodyModel } = await import("./bodies");
    const { BODY_IDS } = await import("./customCharacter");
    for (const id of BODY_IDS) {
      expect(RIGGED_BODIES.has(id), id).toBe(true);
      expect(existsSync(path.join(process.cwd(), "public", bodyModel(id))), id).toBe(true);
    }
  });
});
