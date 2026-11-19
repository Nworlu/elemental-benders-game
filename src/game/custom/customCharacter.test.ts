import { describe, expect, it } from "vitest";
import { resolveKit, validateKit } from "../core/kit";
import { STYLES } from "../data/styles";
import { BODIES } from "./bodies";
import { CHAIN_LENGTH, STAT_BUDGET, chainsOf, customPool, generateStyle, movePool, newCustom, parseCustom, pointsLeft, recast, toCharacterDef } from "./customCharacter";
import type { CustomCharacter } from "./customCharacter";

const air = STYLES.baguazhang;
const fresh = () => newCustom("air", air, STYLES, 1000);
const kitOf = (c: CustomCharacter) => resolveKit(toCharacterDef(c, STYLES, BODIES[c.look.body].model), STYLES);

describe("a custom fighter", () => {
  it("starts with a style of its own (never a hero's combos), the standard stats, and a valid kit", () => {
    for (const style of Object.values(STYLES)) {
      for (let i = 0; i < 15; i++) {
        const c = newCustom(style.element, style, STYLES, 1000);
        for (const chain of chainsOf(style)) {
          const ids = c.chains[chain]!;
          expect(ids.join(), `${style.id} ${chain}`).not.toBe(style.slots[chain]!.map((m) => m.id).join());
          expect(ids.length).toBeGreaterThanOrEqual(CHAIN_LENGTH.min);
          expect(ids.length).toBeLessThanOrEqual(CHAIN_LENGTH.max);
          expect(c.comboNames[chain], `${style.id} ${chain} name`).toBeTruthy();
        }
        expect(parseCustom(JSON.parse(JSON.stringify(c)), STYLES).ok).toBe(true);
        expect(validateKit(kitOf(c))).toEqual([]);
      }
    }
    const c = fresh();
    expect(c.id).toMatch(/^c-[a-z0-9]+$/);
    expect(pointsLeft(c.stats)).toBe(0);
    const kit = kitOf(c);
    expect(kit.model).toBe(BODIES["lean-m"].model);
    // the air combo and the specials stay the element's (timed to its style's pace)
    expect(kit.slots.air!.map((m) => m.id)).toEqual(air.slots.air!.map((m) => m.id));
  });

  it("gets the same style every time from its id, and another one on a reroll", () => {
    const a = generateStyle("c-sameid1", "fire", STYLES["northern-shaolin"], STYLES);
    const b = generateStyle("c-sameid1", "fire", STYLES["northern-shaolin"], STYLES);
    const c = generateStyle("c-sameid1", "fire", STYLES["northern-shaolin"], STYLES, 1);
    expect(a).toEqual(b);
    expect(JSON.stringify(c.chains)).not.toBe(JSON.stringify(a.chains));
  });

  it("draws on every martial art, recast in its own element without the others' effects", () => {
    const pool = customPool("fire", STYLES);
    expect(pool.length).toBeGreaterThan(movePool(STYLES["northern-shaolin"]).length * 2);
    for (const m of pool) {
      expect(m.element).toBe("fire");
      expect(m.freezeMs, m.id).toBeUndefined(); // no freezing (water)
      // no rock-launched quakes (earth); a fire leap may land in a ring of fire (its own element)
      if (m.landFx) expect(["firering", "firewall"], m.id).toContain(m.fx);
      expect(["gust", "shockwave", "tornado", "wave", "vortex", "ring", "icewall", "quake", "spikes"]).not.toContain(m.fx);
    }
    const gust = air.slots.light!.find((m) => m.name === "Gust Palm")!;
    expect(recast(gust, "fire").name).toBe("Ember Palm");
    expect(recast(gust, "fire").id).toBe(`${gust.id}@fire`);
  });

  it("can build a combo from any move in its element, the same move twice included", () => {
    const c = fresh();
    const pool = customPool("air", STYLES).map((m) => m.id);
    const borrowed = pool.find((id) => id.includes("@"))!;
    c.chains.light = [pool[10], pool[10], borrowed];
    c.chains.heavy = [pool[3], pool[0], pool[1]];
    const kit = kitOf(c);
    expect(validateKit(kit)).toEqual([]); // every copy gets an id of its own
    expect(kit.slots.light!.map((m) => m.id)).toEqual([pool[10], `${pool[10]}~2`, borrowed]);
    expect(new Set([...kit.abilities.keys()]).size).toBe(kit.abilities.size);
  });

  it("turns the stat points into small multipliers, never above standard in all three", () => {
    const c = fresh();
    c.stats = { power: 4, speed: 1, reach: 1 };
    const def = toCharacterDef(c, STYLES, "/m.fbx");
    expect(def.tweaks).toEqual({ damage: 1.08, speed: 0.96, range: 0.96 });
  });

  it("keeps the player's own combo names, and the style's where there is none", () => {
    const c = fresh();
    c.comboNames = { light: "Storm Petal" };
    const kit = kitOf(c);
    expect(kit.comboNames.light).toBe("Storm Petal");
    expect(kit.comboNames.heavy).toBe(air.comboNames?.heavy);
  });
});

describe("checking a fighter from a save or another player", () => {
  const roundTrip = (c: unknown) => parseCustom(JSON.parse(JSON.stringify(c)), STYLES);

  it("still reads a fighter saved before finishes and the shoulder slot (matte, no shoulder gear)", () => {
    const c = fresh();
    const old = { ...c, look: { ...c.look, gear: { head: c.look.gear.head, arms: c.look.gear.arms, waist: c.look.gear.waist } } } as Record<string, unknown>;
    delete (old.look as Record<string, unknown>).finish;
    const r = roundTrip(old);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.look.finish).toBe("matte");
    expect(r.value.look.gear.shoulders).toBe("none");
  });
  it("refuses a finish the game does not have", () => {
    expect(roundTrip({ ...fresh(), look: { ...fresh().look, finish: "plasma" } }).ok).toBe(false);
  });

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

describe("a custom fighter's specials", () => {
  it("are its own: a technique its hero does not use, under a name of its own, and its own ultimate and volley", () => {
    const names = new Set<string>();
    const forms = new Set<string>();
    const rushes = new Set<string>();
    for (const style of Object.values(STYLES)) {
      for (let i = 0; i < 10; i++) {
        const c = newCustom(style.element, style, STYLES, 1000);
        expect(c.special, style.id).not.toBe(style.slots.special!.id);
        const kit = kitOf(c);
        expect(validateKit(kit)).toEqual([]);
        expect(kit.slots.special!.name).toBe(c.specialName);
        expect(kit.slots.ultimate!.name).toBe(c.ultimate.name);
        // Its form shapes it: a melee flurry into a burst, a stream of homing shots, or the element called down.
        const fl = kit.slots.ultimate!.flurry;
        if (c.ultimate.form === "onslaught") {
          expect(fl.length).toBe(c.ultimate.flurry.length + 1);
          expect(fl.slice(0, -1).every((m) => !m.launch && !m.fx)).toBe(true);
          expect(fl[fl.length - 1].fx).toBe("explosion");
        } else if (c.ultimate.form === "barrage") {
          expect(fl.every((m) => m.launch?.homing)).toBe(true);
        } else {
          expect(fl.slice(0, -1).every((m) => m.fx === "calldown")).toBe(true);
          expect(fl[fl.length - 1].fx).toBe("explosion");
        }
        forms.add(`${style.element}:${c.ultimate.form}`);
        rushes.add(c.ultimate.rush);
        expect(kit.slots.shot!.length).toBe(c.shots.small + 1);
        expect(kit.comboNames.shot).toBe(c.shots.name);
        names.add(c.specialName);
      }
    }
    expect(names.size).toBeGreaterThan(25); // 40 fighters: names of their own, hardly ever shared
    expect(forms.size).toBeGreaterThanOrEqual(9); // each element's fighters get different forms of ultimate
    expect(rushes.size).toBe(4); // and close in with every martial art's rush
  });

  it("are filled in for a fighter saved before specials existed, and refused when tampered with", () => {
    const c = JSON.parse(JSON.stringify(fresh()));
    delete c.special; delete c.specialName; delete c.ultimate; delete c.shots;
    const r = parseCustom(c, STYLES);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.specialName).toBeTruthy();
    for (const patch of [
      (x: Record<string, unknown>) => { x.special = "fire_rising_phoenix"; }, // another element's
      (x: Record<string, unknown>) => { x.specialName = "<b>"; },
      (x: Record<string, unknown>) => { x.ultimate = { ...(x.ultimate as object), flurry: ["nope", "nope", "nope"] }; },
      (x: Record<string, unknown>) => { x.ultimate = { ...(x.ultimate as object), form: "nuke" }; },
      (x: Record<string, unknown>) => { x.shots = { name: "Fine", small: 9, finisher: "homing" }; },
    ]) {
      const y = JSON.parse(JSON.stringify(fresh()));
      patch(y);
      expect(parseCustom(y, STYLES).ok).toBe(false);
    }
  });
});

describe("generated names", () => {
  it("always fit the name limit, so a new fighter always saves (300 fighters)", () => {
    for (let i = 0; i < 75; i++) {
      for (const style of Object.values(STYLES)) {
        const c = newCustom(style.element, style, STYLES, 1000);
        const r = parseCustom(JSON.parse(JSON.stringify(c)), STYLES);
        expect(r.ok ? [] : r.errors, `${c.specialName} / ${c.ultimate.name} / ${c.shots.name}`).toEqual([]);
      }
    }
  });
});

describe("moves and specials the player's level unlocks", () => {
  it("never hands one to a new fighter", async () => {
    const { isUnlockableMove } = await import("../data/libraryMoves");
    const { SPECIALS } = await import("./specials");
    for (const element of ["fire", "water", "earth", "air"] as const) {
      const style = STYLES[{ fire: "northern-shaolin", water: "tai-chi", earth: "hung-gar", air: "baguazhang" }[element]];
      for (let i = 0; i < 60; i++) {
        const c = newCustom(element, style, STYLES);
        const used = Object.values(c.chains).flat();
        expect(used.filter((id) => isUnlockableMove(id!)), c.id).toEqual([]);
        expect(SPECIALS[element].find((s) => s.id === c.special)?.at, c.id).toBeUndefined();
      }
    }
  });
  it("still checks out a fighter that uses them", async () => {
    const { SPECIALS } = await import("./specials");
    const c = newCustom("earth", STYLES["hung-gar"], STYLES);
    const alt = SPECIALS.earth.find((s) => s.at)!;
    const withThem = { ...c, chains: { ...c.chains, light: ["lib_down_chop@earth", "lib_spear_hand@earth", "lib_rising_cross@earth"] }, special: alt.id };
    const r = parseCustom(JSON.parse(JSON.stringify(withThem)), STYLES);
    expect(r.ok).toBe(true);
    if (r.ok) expect(validateKit(kitOf(r.value))).toEqual([]);
  });
  it("cuts each from a clip that is there", async () => {
    const { UNLOCKABLE_MOVES } = await import("../data/libraryMoves");
    const { existsSync } = await import("node:fs");
    const path = await import("node:path");
    for (const { move } of UNLOCKABLE_MOVES) {
      expect(existsSync(path.resolve(import.meta.dirname, "../../../public", `.${move.anim!.file}`)), move.id).toBe(true);
      expect(move.anim!.start < move.anim!.peak && move.anim!.peak < move.anim!.end, move.id).toBe(true);
    }
  });
});

describe("the ultimate forms the player's level unlocks", () => {
  it("never gives one to a new fighter", async () => {
    const { FORM_LEVEL } = await import("./specials");
    for (const style of Object.values(STYLES)) for (let i = 0; i < 40; i++) {
      const c = newCustom(style.element, style, STYLES);
      expect(FORM_LEVEL[c.ultimate.form], c.ultimate.form).toBeUndefined();
    }
  });
  it("builds Skirmish and Detonation for every element, as they are described", () => {
    for (const style of Object.values(STYLES)) {
      const c = newCustom(style.element, style, STYLES);
      const skirmish = kitOf({ ...c, ultimate: { ...c.ultimate, form: "skirmish" } }).slots.ultimate!;
      expect(skirmish.flurry.filter((m) => m.stepSpeed < 0 && m.launch).length, style.id).toBe(2); // slips back firing, twice
      expect(skirmish.flurry.at(-1)?.fx).toBe("explosion");
      const det = kitOf({ ...c, ultimate: { ...c.ultimate, form: "detonation" } }).slots.ultimate!;
      const blasts = det.flurry.filter((m) => m.fx === "explosion");
      expect(blasts.length, style.id).toBe(4); // three growing, then the great one
      expect(blasts[0].radius < blasts[1].radius && blasts[1].radius < blasts[2].radius).toBe(true);
    }
  });
});
