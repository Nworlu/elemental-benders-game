import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { MeleeAbility } from "../core/abilities";
import { parseCharacter, resolveKit, validateKit } from "../core/kit";
import { CHARACTERS } from "./characters";
import { buildKit } from "./kitStore";
import { ELEMENT_DEFAULT_STYLE, STYLES } from "./styles";

const publicDir = path.resolve(import.meta.dirname, "../../../public");

describe("built-in characters and styles", () => {
  it("resolves and validates every built-in character", () => {
    for (const def of Object.values(CHARACTERS)) {
      const kit = resolveKit(def, STYLES);
      expect(validateKit(kit), def.id).toEqual([]);
    }
  });
  it("gives every element's default style a real style", () => {
    for (const id of Object.values(ELEMENT_DEFAULT_STYLE)) expect(STYLES[id as string]).toBeDefined();
  });
  it("gives Kael every slot the game plays", () => {
    const kit = resolveKit(CHARACTERS.kael, STYLES);
    for (const slot of ["light", "heavy", "air", "forward", "back", "side", "shot", "special", "evade", "followup", "ultimate"] as const) {
      expect(kit.slots[slot], slot).toBeDefined();
    }
    expect(kit.traits.flight).toBe(true);
  });
  it("keeps Kael's experimental side-step files for the comparison harness, without style footwork", () => {
    const kit = resolveKit(CHARACTERS.kael, STYLES);
    expect(kit.footwork).toBeUndefined();
    expect(kit.sideSteps?.left).toBe("/animations/kael/step-left.fbx");
    expect(kit.sideSteps?.right).toBe("/animations/kael/step-right.fbx");
    expect(existsSync(path.join(publicDir, kit.sideSteps!.left))).toBe(true);
    expect(existsSync(path.join(publicDir, kit.sideSteps!.right))).toBe(true);
  });
  it("attaches an animation and a fire limb to every strike", () => {
    const kit = resolveKit(CHARACTERS.kael, STYLES);
    for (const a of kit.abilities.values()) {
      if (a.kind === "dash") continue; // the jet has no cut of its own
      expect(a.anim, a.id).toBeDefined();
      expect(a.limb, a.id).toBeDefined();
    }
  });
  it("points every animation at a file that exists in public/", () => {
    const kit = resolveKit(CHARACTERS.kael, STYLES);
    const files = new Set([...kit.abilities.values()].flatMap((a) => (a.anim ? [a.anim.file] : [])));
    expect(files.size).toBeGreaterThan(0);
    for (const f of files) expect(existsSync(path.join(publicDir, f)), f).toBe(true);
  });
  it("gives the jets a dive pose with the hips held at standing height", () => {
    const kit = resolveKit(CHARACTERS.kael, STYLES);
    expect(kit.slots.evade?.anim?.file).toContain("dive-forward");
    expect(kit.slots.evade?.anim?.hips).toBe("pin");
    expect(kit.slots.ultimate?.rush.anim?.hips).toBe("pin");
  });
  it("keeps a flying kick's own leap out of the clip (hips clamped), so physics owns the height", () => {
    const kit = resolveKit(CHARACTERS.kael, STYLES);
    const flyKick = kit.abilities.get("fwd_flykick");
    expect(flyKick?.anim?.hips).toBe("clamp");
    expect(flyKick?.leap).toBeDefined();
    expect(kit.slots.special?.anim?.hips).toBe("clamp");
  });
  it("uses Kael's own real clips for the roundhouse, sweep and flying kick", () => {
    const kit = resolveKit(CHARACTERS.kael, STYLES);
    expect(kit.abilities.get("fire_roundhouse")?.anim?.file).toContain("roundhouse-kick");
    expect(kit.abilities.get("side_kick")?.anim?.file).toContain("leg-sweep");
    expect(kit.abilities.get("fwd_flykick")?.anim?.file).toContain("flying-kick");
  });
  it("tags the effects a move triggers", () => {
    const kit = resolveKit(CHARACTERS.kael, STYLES);
    expect(kit.slots.special?.fx).toBe("pillar");
    expect(kit.slots.ultimate?.flurry.at(-1)?.fx).toBe("explosion");
  });
});

describe("a JSON character loaded at runtime (public/characters/ren.json)", () => {
  const raw = JSON.parse(readFileSync(path.join(publicDir, "characters/ren.json"), "utf8"));

  it("is valid", () => {
    expect(parseCharacter(raw).ok).toBe(true);
  });
  it("builds into a valid kit that differs from Kael", () => {
    const parsed = parseCharacter(raw);
    if (!parsed.ok) throw new Error(parsed.errors.join());
    const built = buildKit(parsed.value);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const ren = built.kit;
    const kael = resolveKit(CHARACTERS.kael, STYLES);

    // Same martial art, different character: the chains are swapped...
    expect(ren.styleId).toBe(kael.styleId);
    expect(ren.slots.light?.map((a) => a.id)).toEqual(kael.slots.heavy?.map((a) => a.id));
    expect(ren.slots.heavy?.map((a) => a.id)).toEqual(kael.slots.light?.map((a) => a.id));
    // ...he cannot fly...
    expect(ren.traits.flight).toBe(false);
    // ...his moves are quicker and a little lighter...
    const kaelJab = kael.abilities.get("fire_jab") as MeleeAbility;
    const renJab = ren.abilities.get("fire_jab") as MeleeAbility;
    expect(renJab.windupMs).toBeLessThan(kaelJab.windupMs);
    expect(renJab.damage).toBeLessThan(kaelJab.damage);
    // Step 2D: Kael jab opts into limb contact; Ren keeps the shared body-forward jab.
    expect(kaelJab.contact?.source).toBe("limb");
    expect(kaelJab.contact?.limbRadius).toBe(0.32);
    expect(kaelJab.limb?.bone).toBe("mixamorigLeftHand");
    expect(renJab.contact?.source).not.toBe("limb");
    // ...one move was patched and his ultimate is tuned differently.
    expect((ren.abilities.get("fire_palm") as MeleeAbility).damage).toBeCloseTo(26 * 0.9, 5);
    expect(ren.slots.ultimate?.chargePerDamage).toBe(1.2);
    expect(ren.slots.ultimate?.explosionRadius).toBe(7);
  });
  it("is rejected when the data is wrong", () => {
    expect(buildKit({ id: "x", name: "X", element: "fire", style: "no-such-style" }).ok).toBe(false);
    expect(buildKit({ id: "x", name: "X", element: "fire", style: "northern-shaolin", slotFrom: { light: "northern-shaolin.missing" } }).ok).toBe(false);
  });
});

describe("Lian (water, Tai Chi)", () => {
  const raw = JSON.parse(readFileSync(path.join(publicDir, "characters/lian.json"), "utf8"));
  it("is a valid character that resolves to a valid water kit", () => {
    const parsed = parseCharacter(raw);
    expect(parsed.ok).toBe(true);
    const r = buildKit(raw);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.kit.element).toBe("water");
      expect(r.kit.styleId).toBe("tai-chi");
      for (const a of r.kit.abilities.values()) expect(a.element, a.id).toBe("water");
    }
  });
  it("points at model and animation files that exist", () => {
    expect(existsSync(path.join(publicDir, raw.model))).toBe(true);
    const r = buildKit(raw);
    if (!r.ok) throw new Error(r.errors.join("; "));
    for (const a of r.kit.abilities.values()) {
      if (a.anim) expect(existsSync(path.join(publicDir, a.anim.file)), a.id).toBe(true);
    }
  });
});

describe("water bending rules", () => {
  it("gives Lian directional chains like fire, an ice slide and a freezing ice spear", async () => {
    const { taiChi } = await import("./waterStyle");
    for (const k of ["light", "heavy", "forward", "back", "side", "air", "shot"] as const) {
      expect(taiChi.slots[k]?.length, k).toBeGreaterThanOrEqual(3);
    }
    expect(taiChi.slots.evade?.distance).toBeGreaterThanOrEqual(15); // a long ice slide
    const spear = taiChi.slots.shot?.at(-1);
    expect(spear?.ice).toBe(true);
    expect(spear?.freezeMs).toBeGreaterThan(0);
    // Quick, like fire: openers wind up in a third of a second; only the big spinning and cartwheel kicks take longer.
    for (const k of ["light", "forward", "back", "side", "air"] as const) {
      const chain = taiChi.slots[k] ?? [];
      // (a leap, like the backflip, needs its crouch, so it may take longer)
      chain.slice(0, 2).filter((a) => !a.leap).forEach((a) => expect(a.windupMs, a.id).toBeLessThanOrEqual(320));
      chain.filter((a) => !a.leap).forEach((a) => expect(a.windupMs, a.id).toBeLessThanOrEqual(420));
    }
  });
  it("draws from the nearest pool in reach, and bigger moves cost more water", async () => {
    const { nearestSource, waterCost, WATER_SOURCES, DRAW_RANGE } = await import("../combat/waterSources");
    const p = WATER_SOURCES[0];
    expect(nearestSource(p.x + p.r + 1, p.z)).not.toBeNull();
    expect(nearestSource(p.x + p.r + DRAW_RANGE + 5, p.z + 40)).toBeNull();
    expect(waterCost(20)).toBeGreaterThan(waterCost(6));
  });
});

describe("Aera (air, Baguazhang)", () => {
  const def = parseCharacter(JSON.parse(readFileSync(path.join(publicDir, "characters/aera.json"), "utf8")));
  it("is a valid character that resolves to a valid air kit", () => {
    expect(def.ok).toBe(true);
    if (!def.ok) return;
    const kit = resolveKit(def.value, STYLES);
    expect(validateKit(kit)).toEqual([]);
    expect(kit.element).toBe("air");
    expect(kit.traits.doubleJump && kit.traits.glide).toBe(true);
    expect(kit.stance).toBe("/animations/aera/fight-idle.fbx");
    for (const slot of ["light", "heavy", "forward", "back", "side", "sideLeft", "air", "shot"] as const) expect(kit.slots[slot]?.length).toBeGreaterThan(0);
    expect(kit.slots.special?.fx).toBe("tornado");
  });
  it("points at model, stance and animation files that exist", () => {
    if (!def.ok) return;
    const kit = resolveKit(def.value, STYLES);
    expect(existsSync(path.join(publicDir, kit.model!))).toBe(true);
    expect(existsSync(path.join(publicDir, kit.stance!))).toBe(true);
    for (const a of kit.abilities.values()) if (a.anim) expect(existsSync(path.join(publicDir, a.anim.file)), a.anim.file).toBe(true);
    // Her acrobat's body: the fall, the landing and the kip-up.
    expect(Object.keys(kit.clips ?? {}).sort()).toEqual(["fall", "gettingUp", "land"]);
    for (const c of Object.values(kit.clips ?? {})) expect(existsSync(path.join(publicDir, c!.file)), c!.file).toBe(true);
  });
  it("finishes her air combo with a whole-body dive (so it dives to the ground like the slam)", () => {
    if (!def.ok) return;
    const air = resolveKit(def.value, STYLES).slots.air!;
    expect(air[air.length - 1].anim?.hips).toBe("clamp");
  });
  it("has the shared knockout, knockdown and stun clips in public/", async () => {
    const { CLIP_FILES } = await import("../animation/clips");
    for (const f of Object.values(CLIP_FILES)) expect(existsSync(path.join(publicDir, f)), f).toBe(true);
  });
});

describe("heavy strings", () => {
  it("every hero's style has its own heavy string for each direction, each ending in something the plain heavy does not", () => {
    for (const style of Object.values(STYLES)) {
      const s = style.slots;
      for (const c of ["heavyForward", "heavyBack", "heavySide"] as const) {
        const chain = s[c];
        expect(chain?.length ?? 0, `${style.id} ${c}`).toBeGreaterThanOrEqual(3);
        const last = chain![chain!.length - 1];
        // (a finisher that changes the fight: a launch, a push, a pull, a floor, a guard break, or the element worked)
        const changes = !!(last.lift || last.push || last.floors || last.guardBreak || last.fx || last.launch || last.charge || last.freezeMs);
        expect(changes, `${style.id} ${c} finisher`).toBe(true);
      }
    }
  });

  it("only Lian throws a tidal wave: the other water styles end in their own water", () => {
    for (const style of Object.values(STYLES)) {
      if (style.id === "tai-chi") continue;
      const moves = Object.values(style.slots).flatMap((v) => (Array.isArray(v) ? v : []));
      const wave = moves.filter((m) => (m as MeleeAbility).fx === "wave").map((m) => m.id);
      expect(wave, style.id).toEqual([]);
      const flurry = style.slots.ultimate?.flurry ?? [];
      expect(flurry.some((m) => m.fx === "wave"), `${style.id} ultimate`).toBe(false);
    }
  });
});

describe("signature bending", () => {
  const finisher = (id: string) => STYLES[id].slots.ultimate?.flurry.at(-1);
  it("no two styles end their ultimate in the same thing, besides fire's rings (each has its own)", () => {
    const seen = new Map<string, string>();
    for (const style of Object.values(STYLES)) {
      const fx = finisher(style.id)?.fx;
      if (!fx || fx === "firering") continue;
      expect(seen.get(fx), `${style.id} ends in ${fx}, as ${seen.get(fx)} does`).toBeUndefined();
      seen.set(fx, style.id);
    }
  });
  it("gives the water, earth and air ultimates their own techniques", () => {
    expect(finisher("tai-chi")?.fx).toBe("tentacles");
    expect(finisher(ELEMENT_DEFAULT_STYLE.earth as string)?.fx).toBe("lava");
    expect(finisher(ELEMENT_DEFAULT_STYLE.air as string)?.fx).toBe("sphere");
  });
  it("each technique belongs to an element that can bend it", () => {
    const allowed: Record<string, readonly string[]> = {
      lightning: ["fire"], whip: ["fire", "water"], tentacles: ["water"], icespikes: ["water"], lava: ["earth"], sphere: ["air"],
    };
    for (const style of Object.values(STYLES)) {
      const moves = Object.values(style.slots).flatMap((v) => (Array.isArray(v) ? v : v && "flurry" in v ? v.flurry : v ? [v] : []));
      for (const m of moves as MeleeAbility[]) {
        const ok = m.fx ? allowed[m.fx] : undefined;
        if (ok) expect(ok, `${m.id} (${m.fx}) in ${style.id}`).toContain(m.element);
      }
    }
  });
});

describe("combo names", () => {
  it("every style names each of its combos, its dive slam and its shots, with no name used twice", () => {
    for (const style of Object.values(STYLES)) {
      const n = style.comboNames ?? {};
      const missing = (["light", "heavy", "forward", "back", "side", "sideLeft", "air", "spout", "shot", "heavyForward", "heavyBack", "heavySide", "heavySideLeft"] as const)
        .filter((c) => style.slots[c]?.length && !n[c]);
      if (style.slots.air?.length && !n.slam) missing.push("slam" as never);
      expect(missing, style.id).toEqual([]);
      const all = Object.values(n);
      expect(new Set(all).size, style.id).toBe(all.length);
    }
  });
  it("a character can rename a combo of its style", () => {
    const kit = resolveKit({ ...CHARACTERS.kael, comboNames: { light: "Kael's Own" } }, STYLES);
    expect(kit.comboNames.light).toBe("Kael's Own");
    expect(kit.comboNames.heavy).toBe(STYLES["northern-shaolin"].comboNames?.heavy);
  });
});

describe("what a fight loads", () => {
  const heroes = () => [
    resolveKit(CHARACTERS.kael, STYLES),
    ...["lian", "toren", "aera", "ren", "kenzo", "rin", "zhara", "mei", "isen"].map((id) => {
      const def = parseCharacter(JSON.parse(readFileSync(path.join(publicDir, `characters/${id}.json`), "utf8")));
      if (!def.ok) throw new Error(`${id}: ${def.errors.join("; ")}`);
      return resolveKit(def.value, STYLES);
    }),
  ];
  it("lists only files that are there, for every hero (the loading screen fetches exactly these)", async () => {
    const { kitFiles } = await import("../animation/assets");
    for (const kit of heroes()) {
      const f = kitFiles(kit);
      for (const file of [f.model, ...f.clips, ...f.moves]) expect(existsSync(path.join(publicDir, file)), `${kit.characterId}: ${file}`).toBe(true);
    }
  });
  it("packs no PNG texture into a model (they are JPEG: a PNG makes the model three or four times the size)", async () => {
    const { BODIES } = await import("../custom/bodies");
    const { kitFiles } = await import("../animation/assets");
    const models = new Set([...heroes().map((k) => kitFiles(k).model), ...Object.values(BODIES).map((b) => b.model)]);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const m of models) expect(readFileSync(path.join(publicDir, m)).includes(png), `${m} (shrink it: scripts/assets/fbx_textures_to_jpeg.py)`).toBe(false);
  });
});

describe("Kenzo (fire, Karate)", () => {
  const raw = JSON.parse(readFileSync(path.join(publicDir, "characters/kenzo.json"), "utf8"));
  it("resolves to a valid fire kit in his own style, stance and clips", () => {
    const r = buildKit(raw);
    if (!r.ok) throw new Error(r.errors.join("; "));
    expect(r.kit.styleId).toBe("karate");
    expect(r.kit.stance).toBe("/animations/kenzo/fight-idle.fbx");
    for (const a of r.kit.abilities.values()) expect(a.element, a.id).toBe("fire");
    for (const slot of ["light", "heavy", "forward", "back", "side", "sideLeft", "air", "shot"] as const) expect(r.kit.slots[slot]?.length, slot).toBeGreaterThan(0);
  });
  it("opens his heavy chain with a kime that charges, and a special that breaks guards", () => {
    const r = buildKit(raw);
    if (!r.ok) throw new Error(r.errors.join("; "));
    const kime = r.kit.slots.heavy![0] as MeleeAbility;
    expect(kime.charge).toBeDefined();
    expect(kime.charge!.damageMul).toBeGreaterThan(1);
    expect(kime.charge!.holdAt).toBeGreaterThan(0);
    expect(kime.charge!.holdAt).toBeLessThan(1);
    expect((r.kit.slots.special as MeleeAbility).guardBreak).toBe(true);
  });
});

describe("held bending (X)", () => {
  it("gives every style a bend that is held (a channel) and keeps it in the kit", () => {
    for (const style of Object.values(STYLES)) {
      const bend = style.slots.bend;
      expect(bend?.channel, style.id).toBeDefined();
      expect(bend!.channel!.holdAt).toBeGreaterThan(0);
      expect(bend!.channel!.maxMs).toBeGreaterThan(500);
    }
    for (const id of ["lian", "toren", "aera", "kenzo", "rin", "zhara", "mei", "isen"]) {
      const r = buildKit(JSON.parse(readFileSync(path.join(publicDir, `characters/${id}.json`), "utf8")));
      if (!r.ok) throw new Error(r.errors.join("; "));
      expect(r.kit.slots.bend, id).toBeDefined();
      expect(r.kit.abilities.has(r.kit.slots.bend!.id), id).toBe(true);
    }
    expect(resolveKit(CHARACTERS.kael, STYLES).slots.bend?.channel?.power).toBe("flameStream");
  });
});

describe("how a style feels", () => {
  it("gives every style its own feel, and its pace sets the kit's timing", () => {
    const seen = new Set<string>();
    for (const style of Object.values(STYLES)) {
      expect(style.feel, style.id).toBeDefined();
      seen.add(JSON.stringify(style.feel));
    }
    expect(seen.size).toBeGreaterThanOrEqual(Object.keys(STYLES).length - 1); // (no two alike, Kael is the standard)
    const mei = buildKit(JSON.parse(readFileSync(path.join(publicDir, "characters/mei.json"), "utf8")));
    const toren = buildKit(JSON.parse(readFileSync(path.join(publicDir, "characters/toren.json"), "utf8")));
    if (!mei.ok || !toren.ok) throw new Error("kits");
    const meiFirst = mei.kit.slots.light![0], meiRaw = STYLES["wing-chun"].slots.light![0];
    expect(meiFirst.windupMs).toBeLessThan(meiRaw.windupMs); // Mei's pace: quicker than written
    expect(toren.kit.slots.light![0].windupMs).toBeGreaterThan(STYLES["hung-gar"].slots.light![0].windupMs); // Toren's: slower
    expect(toren.kit.feel.weight).toBeGreaterThan(mei.kit.feel.weight);
  });
});
