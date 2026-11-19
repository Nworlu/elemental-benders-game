// A custom fighter's own specials: the technique on E, the ultimate on R and
// the volley of shots on Q. The heroes each have one of each; a custom fighter
// picks its E from a library of techniques in its element (made from the
// effects that element has, on moves from any martial art), and gets an
// ultimate and a volley of its own, generated like its combos.

import type { Element, MeleeAbility, ProjectileAbility } from "../core/abilities";
import type { StyleDef, Ultimate } from "../core/kit";
import { recast } from "./customCharacter";
import { CAST_MOVES, LIBRARY_MOVES, UNLOCKABLE_MOVES } from "../data/libraryMoves";

// --- E: the technique ---------------------------------------------------------------

export type SpecialDef = {
  id: string;
  name: string;
  /** What it does, for the creator. */
  what: string;
  /** The move whose body animation (and reach) it is built on. */
  base: string;
  /** What is changed from that move. */
  patch: Partial<MeleeAbility>;
  /** The element's hero uses it (a new fighter is given another). */
  hero?: boolean;
  /** Last words for the names a fighter's own version of it is given ("Cinder" + "Bloom"). */
  endings: readonly string[];
  /** Unlocked by the player's level (progress/unlocks.ts); a new fighter is never given one. */
  at?: { level: number };
};

/** The player level that unlocks the alternate specials (one per element, on the unlockable moves). */
export const ALT_SPECIAL_LEVEL = 12;

/** Every special technique is a big, slow move with a long cooldown. */
const SPECIAL = { cooldownMs: 4500, activeMs: 120, stepSpeed: 0 } as const;

export const SPECIALS: Readonly<Record<Element, readonly SpecialDef[]>> = {
  fire: [
    { id: "fire_rising_phoenix", name: "Rising Phoenix", base: "fire_rising_phoenix", hero: true, what: "A pillar of fire erupts under the target.", endings: ["Ascent", "Spire", "Pyre", "Uprising"], patch: {} },
    { id: "sp_flame_nova", name: "Flame Nova", base: "air_whirlwind", what: "Both arms sweep round and fire bursts out all around you.", endings: ["Bloom", "Corona", "Nova", "Halo"], patch: { fx: "explosion", damage: 22 } },
    { id: "sp_dragon_flame", name: "Dragon Flame", base: "air_twin_gale", what: "Both palms drive a great fireball that hunts the target.", endings: ["Comet", "Dragon", "Fang", "Wyrm"], patch: { damage: 22, launch: { speed: 20, radius: 0.95, lifetimeMs: 1700, homing: true } } },
    { id: "sp_skyfire", name: "Skyfire", base: "lib_cast_2h", endings: ["Sunfall", "Judgement", "Pyre", "Brand"], what: "Both hands raised, then brought down: a pillar of fire falls on them, wherever they stand.", patch: { fx: "calldown", damage: 20 } },
    { id: "sp_searing_chop", name: "Searing Chop", base: "lib_down_chop", at: { level: ALT_SPECIAL_LEVEL }, endings: ["Brand", "Cleaver", "Scorch", "Verdict"], what: "A chop driven down hard: fire bursts out all around you.", patch: { fx: "explosion", damage: 21 } },
    { id: "sp_fire_lance", name: "Fire Lance", base: "lib_cast_1h", endings: ["Lance", "Javelin", "Bolt", "Needle"], what: "One hand thrown forward: a lance of flame, fast and true, that hunts the target.", patch: { damage: 20, launch: { speed: 34, radius: 0.5, lifetimeMs: 1300, homing: true } } },
  ],
  water: [
    { id: "water_tidal_wave", name: "Tidal Wave", base: "water_tidal_wave", hero: true, what: "A wall of water rises and rolls over everything ahead.", endings: ["Surge", "Breaker", "Deluge", "Swell"], patch: {} },
    { id: "sp_rising_spout", name: "Rising Spout", base: "water_vortex", what: "A column of water lifts you up; strike from on top of it.", endings: ["Geyser", "Fountain", "Column", "Wellspring"], patch: { damage: 12 } },
    { id: "sp_glacier_wall", name: "Glacier Wall", base: "water_ice_wall", what: "A wall of ice bursts up in front of you, blocking and freezing.", endings: ["Bulwark", "Rampart", "Glacier", "Barrier"], patch: { damage: 14 } },
    { id: "sp_frozen_nova", name: "Frozen Nova", base: "water_tidal_ring", what: "Water crashes in all around you and freezes into a ring of ice.", endings: ["Bloom", "Crown", "Halo", "Winter"], patch: { fx: "explosion", damage: 18 } },
    { id: "sp_frost_lance", name: "Frost Lance", base: "water_great_tide", what: "A spear of ice that hunts the target and freezes it solid.", endings: ["Lance", "Spear", "Needle", "Fang"], patch: { fx: undefined, damage: 20, freezeMs: 1800, launch: { speed: 30, radius: 0.55, lifetimeMs: 1500, homing: true, ice: true } } },
    { id: "sp_tide_splitter", name: "Tide Splitter", base: "lib_knife_sweep", at: { level: ALT_SPECIAL_LEVEL }, endings: ["Splitter", "Crest", "Current", "Undertow"], what: "A sweeping knife-hand sends a wave rolling over everything ahead.", patch: { fx: "wave", damage: 18 } },
    { id: "sp_geyser", name: "Geyser", base: "lib_cast_2h", endings: ["Geyser", "Spring", "Upwell", "Fount"], what: "Both hands raised, then brought down: a freezing geyser bursts up under them, wherever they stand.", patch: { fx: "calldown", damage: 20 } },
  ],
  earth: [
    { id: "earth_spikes", name: "Earth Spikes", base: "earth_spikes", hero: true, what: "A line of stone spikes tears out of the ground toward the target.", endings: ["Thorns", "Fangs", "Teeth", "Ridge"], patch: {} },
    { id: "sp_earthshaker", name: "Earthshaker", base: "earth_stomp", what: "One stamp, and the ground quakes all around you.", endings: ["Quake", "Tremor", "Upheaval", "Rumble"], patch: { damage: 20 } },
    { id: "sp_falling_mountain", name: "Falling Mountain", base: "earth_falling_mountain", what: "A pillar of rock throws you up; you come down in a quake.", endings: ["Meteor", "Landslide", "Avalanche", "Impact"], patch: { damage: 22 } },
    { id: "sp_stone_ring", name: "Ring of Stone", base: "earth_mountain_slam", what: "Both fists slam down and a ring of stone pillars bursts up around you.", endings: ["Henge", "Circle", "Crown", "Bastion"], patch: { fx: "explosion", damage: 20 } },
    { id: "sp_boulder_heave", name: "Boulder Heave", base: "earth_rock_toss", what: "A boulder torn from the ground and hurled at the target.", endings: ["Comet", "Hammer", "Monolith", "Fist"], patch: { damage: 22, launch: { speed: 20, radius: 1.0, lifetimeMs: 1500, homing: true } } },
    { id: "sp_stone_spire", name: "Stone Spire", base: "lib_cast_2h", endings: ["Spire", "Obelisk", "Fang", "Pillar"], what: "Both hands raised, then brought down: a spire of stone tears up under them, wherever they stand.", patch: { fx: "calldown", damage: 20 } },
    { id: "sp_fault_line", name: "Fault Line", base: "lib_down_chop", at: { level: ALT_SPECIAL_LEVEL }, endings: ["Fault", "Rift", "Fissure", "Seam"], what: "A chop to the ground splits it: stone spikes race toward the target.", patch: { fx: "spikes", damage: 19 } },
    { id: "sp_rock_spear", name: "Rock Spear", base: "lib_cast_1h", endings: ["Spear", "Shard", "Javelin", "Spike"], what: "One hand thrown forward: a spear of stone, fast and true, that hunts the target.", patch: { damage: 20, launch: { speed: 32, radius: 0.55, lifetimeMs: 1300, homing: true } } },
  ],
  air: [
    { id: "air_whirlwind", name: "Whirlwind", base: "air_whirlwind", hero: true, what: "A tornado tears across the ground and throws up what it catches.", endings: ["Twister", "Maelstrom", "Vortex", "Spiral"], patch: {} },
    { id: "sp_storm_nova", name: "Storm Nova", base: "air_martelo_chao", what: "A kick off the floor that bursts out as a storm, with a tornado at its heart.", endings: ["Burst", "Thunderclap", "Eye", "Squall"], patch: { fx: "explosion", damage: 18 } },
    { id: "sp_hurricane_burst", name: "Hurricane Burst", base: "air_hurricane", what: "Four spins in the air, then a shockwave out all round.", endings: ["Cyclone", "Gyre", "Wheel", "Typhoon"], patch: { fx: "shockwave", damage: 20 } },
    { id: "sp_gale_cannon", name: "Gale Cannon", base: "air_twin_gale", what: "Both palms fire a ball of compressed air that hunts the target.", endings: ["Cannon", "Lance", "Bolt", "Arrow"], patch: { fx: undefined, damage: 20, launch: { speed: 28, radius: 0.8, lifetimeMs: 1400, homing: true } } },
    { id: "sp_twister", name: "Twister", base: "lib_cast_2h", endings: ["Twister", "Funnel", "Whirl", "Spout"], what: "Both hands raised, then brought down: a tornado spins up at their feet and throws them, wherever they stand.", patch: { fx: "calldown", damage: 20 } },
    { id: "sp_cutting_wind", name: "Cutting Wind", base: "lib_knife_sweep", at: { level: ALT_SPECIAL_LEVEL }, endings: ["Edge", "Blade", "Scythe", "Razor"], what: "A sweeping knife-hand throws a thin blade of wind, very fast, that hunts the target.", patch: { fx: undefined, damage: 19, launch: { speed: 38, radius: 0.55, lifetimeMs: 1200, homing: true } } },
    { id: "sp_downburst", name: "Downburst", base: "lib_ground_slam", endings: ["Downburst", "Crash", "Hammer", "Pressure"], what: "Both hands driven at the ground: the air bursts out all around you.", patch: { fx: "explosion", damage: 18 } },
  ],
};

/** Every move the styles have, by id (combos, specials, ultimates). */
function allMoves(styles: Readonly<Record<string, StyleDef>>): Map<string, MeleeAbility> {
  const out = new Map<string, MeleeAbility>();
  for (const s of Object.values(styles)) {
    const sl = s.slots;
    for (const chain of [sl.light, sl.heavy, sl.forward, sl.back, sl.side, sl.sideLeft, sl.air, sl.spout, sl.heavyForward, sl.heavyBack, sl.heavySide, sl.heavySideLeft]) for (const m of chain ?? []) out.set(m.id, m);
    if (sl.special) out.set(sl.special.id, sl.special);
    if (sl.followup) out.set(sl.followup.id, sl.followup);
  }
  for (const m of [...LIBRARY_MOVES, ...CAST_MOVES, ...UNLOCKABLE_MOVES.map((u) => u.move)]) out.set(m.id, m);
  return out;
}

/** A name of a fighter's own for a technique ("Cinder Bloom"): the same for the same fighter, another on a reroll. */
export function nameSpecial(id: string, element: Element, special: string, reroll = 0): string {
  const def = SPECIALS[element].find((x) => x.id === special);
  const rnd = seeded(`${id}#name#${special}#${reroll}`);
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)];
  return fitName(() => `${pick(ULT_START[element])} ${pick(def?.endings ?? ULT_END)}`);
}

/** Names are at most this long (as checked when a fighter is saved). */
const NAME_LIMIT = 22;
/** Draw a name until one fits (two long words can be too long together), falling back to the last word alone. */
function fitName(draw: () => string): string {
  let name = draw();
  for (let i = 0; i < 12 && name.length > NAME_LIMIT; i++) name = draw();
  return name.length > NAME_LIMIT ? name.split(" ").slice(-1)[0].slice(0, NAME_LIMIT) : name;
}

/**
 * The E technique, ready to use: built on its base move, in the fighter's
 * element, under the fighter's own name for it, and a little different for
 * each fighter (a projectile a little bigger and slower, or smaller and faster;
 * the same damage, so no one is stronger for it).
 */
export function buildSpecial(def: SpecialDef, element: Element, styles: Readonly<Record<string, StyleDef>>, owner = "", name?: string): MeleeAbility | null {
  const base = allMoves(styles).get(def.base);
  if (!base) return null;
  const m: MeleeAbility = def.hero
    ? { ...base }
    : { ...recast(base, element), ...SPECIAL, ...def.patch, id: def.id, element };
  for (const k of Object.keys(def.patch) as (keyof MeleeAbility)[]) if (def.patch[k] === undefined) delete m[k];
  m.name = name ?? def.name;
  if (owner && m.launch) {
    const v = 0.85 + seeded(`${owner}#feel`)() * 0.3; // 0.85-1.15
    m.launch = { ...m.launch, radius: +(m.launch.radius * v).toFixed(3), speed: +(m.launch.speed / v).toFixed(2) };
  }
  if (owner) m.windupMs = Math.round(m.windupMs * (0.92 + seeded(`${owner}#windup`)() * 0.16));
  return m;
}

// --- R and Q: generated -------------------------------------------------------------------

export const SHOT_FINISHERS = ["homing", "fast", "wide"] as const;
export type ShotFinisher = (typeof SHOT_FINISHERS)[number];

/** The shape of an ultimate: what it does, not only what it is called. */
export const ULTIMATE_FORMS = ["onslaught", "barrage", "cataclysm", "skirmish", "detonation"] as const;
export type UltimateForm = (typeof ULTIMATE_FORMS)[number];
/** The forms a new fighter may be given; the others are unlocked by the player's level (FORM_LEVEL). */
const FREE_FORMS: readonly UltimateForm[] = ["onslaught", "barrage", "cataclysm"];
export const FORM_LEVEL: Readonly<Partial<Record<UltimateForm, number>>> = { skirmish: 16, detonation: 22 };
export const ULTIMATE_FORM_INFO: Readonly<Record<UltimateForm, { name: string; what: string }>> = {
  onslaught: { name: "Onslaught", what: "Rush in, a blur of your own moves, then your strongest move bursts with your element." },
  barrage: { name: "Barrage", what: "Keep your distance and pour out a stream of homing shots from your own strikes, then one huge one." },
  cataclysm: { name: "Cataclysm", what: "Call your element down on them again and again, wherever they stand, then the final blast." },
  skirmish: { name: "Skirmish", what: "Strike twice, slip back firing homing shots, then charge back in for the blast." },
  detonation: { name: "Detonation", what: "Three blasts of your element from your own strikes, each bigger than the last, then the great one." },
};

export type CustomSpecials = {
  /** The E technique (an id from SPECIALS of the fighter's element). */
  special: string;
  /** Its name for its special: its own, not the technique's. */
  specialName: string;
  /**
   * The ultimate: its name, its form, the fighter's own moves it is made of,
   * the move it finishes with, and whose rush it closes in with (a style id).
   */
  ultimate: { name: string; form: UltimateForm; flurry: string[]; finisher: string; rush: string };
  /** The volley on Q: its name, how many quick shots, and what the last one does. */
  shots: { name: string; small: number; finisher: ShotFinisher };
};

export const ULTIMATE_FLURRY = { min: 3, max: 5 } as const;
export const SMALL_SHOTS = { min: 2, max: 4 } as const;

const ULT_START: Record<Element, readonly string[]> = {
  fire: ["Ashen", "Molten", "Crimson", "Sunfall", "Infernal", "Ember"],
  water: ["Abyssal", "Glacial", "Tidal", "Moonlit", "Frozen", "Deepwater"],
  earth: ["Iron", "Tectonic", "Granite", "Titan's", "Bedrock", "Mountain's"],
  air: ["Skyborne", "Howling", "Thunderhead", "Endless", "Cyclonic", "Feathered"],
};
/** Whose rush an ultimate may close in with (every martial art's, recast in the fighter's element). */
export const RUSH_STYLES = ["northern-shaolin", "tai-chi", "hung-gar", "baguazhang"] as const;
const ULT_END = ["Tempest", "Cataclysm", "Requiem", "Dominion", "Eclipse", "Reckoning", "Ascension", "Judgement"];
const SHOT_START: Record<Element, readonly string[]> = {
  fire: ["Ember", "Cinder", "Spark", "Flare"],
  water: ["Hail", "Frost", "Droplet", "Shard"],
  earth: ["Pebble", "Gravel", "Shale", "Flint"],
  air: ["Breeze", "Gust", "Zephyr", "Whistling"],
};
const SHOT_END = ["Volley", "Barrage", "Rain", "Salvo", "Hail"];

function seeded(text: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/**
 * A fighter's own specials: an E technique its element's hero does not use, an
 * ultimate whose flurry is drawn from its own moves (`moves`: the ids in its
 * combos), and a volley of its own. The same id always gives the same; `reroll`
 * gives others.
 */
export function generateSpecials(id: string, element: Element, moves: readonly MeleeAbility[], reroll = 0): CustomSpecials {
  const rnd = seeded(`${id}#specials#${element}#${reroll}`);
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)];
  // (not the hero's own, and not one the player has to unlock: they pick those themselves)
  const own = SPECIALS[element].filter((s) => !s.hero && !s.at);
  // The ultimate's flurry: strong moves of its own, building up.
  const strong = [...new Set(moves)].filter((m) => !m.leap && !m.launch).sort((a, b) => b.damage - a.damage).slice(0, 8);
  const count = Math.min(strong.length, ULTIMATE_FLURRY.min + Math.floor(rnd() * (ULTIMATE_FLURRY.max - ULTIMATE_FLURRY.min + 1)));
  const flurry: MeleeAbility[] = [];
  while (flurry.length < count) {
    const m = pick(strong);
    if (!flurry.includes(m)) flurry.push(m);
  }
  flurry.sort((a, b) => a.damage - b.damage);
  const special = pick(own);
  // Its finisher: one of its strongest moves, if it can, not one already in the flurry.
  const finishers = strong.filter((m) => !flurry.includes(m)).slice(0, 3);
  const finisher = finishers.length ? pick(finishers) : flurry[flurry.length - 1];
  return {
    special: special.id,
    specialName: nameSpecial(id, element, special.id, reroll),
    ultimate: {
      name: fitName(() => `${pick(ULT_START[element])} ${pick(ULT_END)}`), form: pick(FREE_FORMS), flurry: flurry.map((m) => m.id),
      finisher: finisher?.id ?? "", rush: pick(RUSH_STYLES),
    },
    shots: { name: fitName(() => `${pick(SHOT_START[element])} ${pick(SHOT_END)}`), small: SMALL_SHOTS.min + Math.floor(rnd() * (SMALL_SHOTS.max - SMALL_SHOTS.min + 1)), finisher: pick(SHOT_FINISHERS) },
  };
}

/** A move of the fighter's, made into a step of its ultimate: its own effects and steps taken off, then `patch`. */
function ultStep(m: MeleeAbility, id: string, name: string, element: Element, patch: Partial<MeleeAbility>): MeleeAbility {
  const x: MeleeAbility = { ...m, id, name, element, cooldownMs: 0, blendMs: 80 };
  for (const k of ["leap", "launch", "landFx", "evasionMs", "fx", "freezeMs", "stepSide", "stepAll", "mirrorWhen"] as const) delete x[k];
  return Object.assign(x, patch);
}

/**
 * The ultimate, ready to use, in its form:
 *   onslaught: the rush in, the fighter's own moves as a quick flurry, and its
 *     own strongest move bursting into the element's great blast;
 *   barrage: closing only to range, then a stream of homing shots thrown from
 *     its own strikes, and a huge one to end;
 *   cataclysm: the element called down on the opponent three times (a pillar of
 *     fire, a geyser, a stone spike, a tornado), then the great blast.
 * Whatever the form, about as strong in all.
 */
export function buildUltimate(
  u: CustomSpecials["ultimate"], element: Element, style: StyleDef, styles: Readonly<Record<string, StyleDef>>, pool: ReadonlyMap<string, MeleeAbility>,
): Ultimate | undefined {
  const base = style.slots.ultimate;
  if (!base) return undefined;
  const moves = u.flurry.flatMap((id) => pool.get(id) ?? []);
  const fin = pool.get(u.finisher) ?? moves[moves.length - 1];
  if (!moves.length || !fin) return { ...base, name: u.name };
  const rushFrom = styles[u.rush]?.slots.ultimate?.rush ?? base.rush;
  const rush = { ...rushFrom, id: "ult_rush", element, name: u.name };
  const blast = ultStep(fin, `ult_fin_${fin.id}`, u.name, element, {
    damage: 18, range: 3, radius: 1.6, stepSpeed: 0.8, windupMs: 460, activeMs: 140, recoveryMs: 560, fx: "explosion",
  });
  if (u.form === "barrage") {
    const shots = Array.from({ length: 6 }, (_, i) => {
      const m = moves[i % moves.length];
      return ultStep(m, `ult${i}_${m.id}`, u.name, element, {
        damage: 8, stepSpeed: 0, windupMs: 170, activeMs: 0, recoveryMs: 70, launch: { speed: 30, radius: 0.38, lifetimeMs: 1300, homing: true },
      });
    });
    const huge = ultStep(fin, `ult_fin_${fin.id}`, u.name, element, {
      damage: 30, stepSpeed: 0, windupMs: 420, activeMs: 0, recoveryMs: 520, launch: { speed: 18, radius: 1.25, lifetimeMs: 2000, homing: true },
    });
    return { ...base, name: u.name, rush, flurry: [...shots, huge], rushMaxDistance: 4, rushMinDistance: 8 };
  }
  if (u.form === "cataclysm") {
    const strikes = Array.from({ length: 3 }, (_, i) => {
      const m = moves[i % moves.length];
      return ultStep(m, `ult${i}_${m.id}`, u.name, element, { damage: 13, stepSpeed: 0, windupMs: 300, activeMs: 90, recoveryMs: 170, fx: "calldown" });
    });
    return { ...base, name: u.name, rush, flurry: [...strikes, blast], rushMaxDistance: 3, rushMinDistance: 5 };
  }
  if (u.form === "skirmish") {
    const at = (i: number) => moves[i % moves.length];
    const strike = (i: number, damage: number, windupMs: number) =>
      ultStep(at(i), `ult${i}_${at(i).id}`, u.name, element, { damage, range: 2.7, radius: 1.25, stepSpeed: 1.2, windupMs, activeMs: 70, recoveryMs: 100 });
    // (slipping back out of reach, each throws a homing shot)
    const retreat = (i: number) => ultStep(at(i), `ult${i}_${at(i).id}`, u.name, element, {
      damage: 9, stepSpeed: -5, evasionMs: 300, windupMs: 200, activeMs: 0, recoveryMs: 80, launch: { speed: 30, radius: 0.42, lifetimeMs: 1300, homing: true },
    });
    const charge = ultStep(at(4), `ult4_${at(4).id}`, u.name, element, { damage: 12, range: 2.8, radius: 1.3, stepSpeed: 3.2, windupMs: 260, activeMs: 90, recoveryMs: 120 });
    return { ...base, name: u.name, rush, flurry: [strike(0, 10, 200), strike(1, 11, 230), retreat(2), retreat(3), charge, blast] };
  }
  if (u.form === "detonation") {
    // (each blast a little wider and harder than the one before: see the explosion in CombatSystem, sized by the step's radius)
    const blasts = Array.from({ length: 3 }, (_, i) => {
      const m = moves[i % moves.length];
      return ultStep(m, `ult${i}_${m.id}`, u.name, element, {
        damage: 6 + i * 2, range: 2.6, radius: 1.0 + i * 0.35, stepSpeed: 0.6, windupMs: 320 + i * 40, activeMs: 100, recoveryMs: 220, fx: "explosion",
      });
    });
    return { ...base, name: u.name, rush, flurry: [...blasts, blast], rushMaxDistance: 3, rushMinDistance: 4 };
  }
  const steps = moves.map((m, i) => ultStep(m, `ult${i}_${m.id}`, u.name, element, {
    damage: 9 + i * 1.5, range: 2.7, radius: 1.25, stepSpeed: 1.2, windupMs: 200 + i * 40, activeMs: 70, recoveryMs: 100,
  }));
  return { ...base, name: u.name, rush, flurry: [...steps, blast] };
}

/** The volley, ready to use: the element's quick shots (as many as chosen), then its big shot, changed by the finisher. */
export function buildShots(sh: CustomSpecials["shots"], style: StyleDef): ProjectileAbility[] {
  const chain = style.slots.shot ?? [];
  if (chain.length < 2) return [...chain];
  const quick = chain.slice(0, -1);
  const big = chain[chain.length - 1];
  const each = (quick.reduce((s, m) => s + m.damage, 0) * 1.1) / sh.small; // about the same in all, spread over the shots
  const shots: ProjectileAbility[] = Array.from({ length: sh.small }, (_, i) => ({
    ...quick[i % quick.length], id: `cshot${i}`, name: `${sh.name}`, damage: Math.round(each),
  }));
  const f = sh.finisher;
  shots.push({
    ...big, id: "cshot_big", name: sh.name,
    speed: big.speed * (f === "fast" ? 1.6 : f === "wide" ? 0.8 : 1),
    radius: big.radius * (f === "fast" ? 0.7 : f === "wide" ? 1.5 : 1),
    damage: Math.round(big.damage * (f === "fast" ? 0.9 : f === "wide" ? 1.1 : 1)),
    homing: f !== "fast",
  });
  return shots;
}
