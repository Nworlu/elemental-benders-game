// A player-made fighter: how it looks (a body, colours, gear), which element and
// style it fights with, which moves fill each combo, and how it spends a fixed
// budget of stat points. Plain data (it is saved to the cloud and sent to an
// online opponent), turned into an ordinary CharacterDef for the game to use.
//
// Everything from outside (a save, the other player) goes through
// parseCustom() first: it rebuilds a clean object from known fields only and
// refuses anything out of range, so a tampered fighter can never be used.

import type { Element, MeleeAbility } from "../core/abilities";
import type { CharacterDef, Slots, StyleDef } from "../core/kit";
import { LIBRARY_MOVES, UNLOCKABLE_MOVES, isUnlockableMove } from "../data/libraryMoves";
import { RUSH_STYLES, SHOT_FINISHERS, SMALL_SHOTS, SPECIALS, ULTIMATE_FLURRY, ULTIMATE_FORMS, buildShots, buildSpecial, buildUltimate, generateSpecials, nameSpecial } from "./specials";
import type { CustomSpecials, ShotFinisher } from "./specials";

// --- bodies and gear ---------------------------------------------------------------

export const BODY_IDS = ["lean-m", "strong-m", "lean-f", "strong-f"] as const;
export type BodyId = (typeof BODY_IDS)[number];

// (the pieces after the first ones, and the shoulder slot, are unlocked by the player's level: progress/unlocks.ts)
export const GEAR = {
  head: ["none", "headband", "bandana", "circlet"],
  shoulders: ["none", "guards"],
  arms: ["none", "bracers", "wraps", "armbands", "gauntlets"],
  waist: ["none", "sash", "tassets"],
} as const;
export type Gear = { [K in keyof typeof GEAR]: (typeof GEAR)[K][number] };

/**
 * How the clothes and gear are finished: matte (as made), silk (a sheen on the
 * top and trousers), metallic (the belt, shoes and gear as polished metal), or
 * glow (the belt, shoes and gear lit in their colour). All but matte are
 * unlocked by the player's level.
 */
export const FINISHES = ["matte", "silk", "metallic", "glow"] as const;
export type Finish = (typeof FINISHES)[number];

/** Colours are "#rrggbb". */
export type Look = {
  body: BodyId;
  skin: string;
  hair: string;
  /** The top (the wrap). */
  outfit: string;
  trousers: string;
  /** Belt, shoes, and the gear. */
  trim: string;
  gear: Gear;
  finish: Finish;
};

// --- moves and stats ----------------------------------------------------------------

/** The combos a player builds. (The air combo, shots, special, evade and ultimate come from the style.) */
export const CUSTOM_CHAINS = ["light", "heavy", "forward", "back", "side", "sideLeft"] as const;
export type CustomChain = (typeof CUSTOM_CHAINS)[number];
export const CHAIN_LENGTH = { min: 3, max: 7 } as const;

/**
 * Stat points: everyone has the same budget (so a build is a choice, never an
 * advantage). 2 in a stat is the standard; each point above or below moves it 4%.
 */
export const STATS = ["power", "speed", "reach"] as const;
export type Stat = (typeof STATS)[number];
export const STAT_BUDGET = 6;
export const STAT_MAX = 4;
const STAT_STEP = 0.04;

export type CustomCharacter = {
  v: 1;
  id: string;
  name: string;
  element: Element;
  style: string;
  look: Look;
  chains: Partial<Record<CustomChain, string[]>>;
  /** The player's own names for its combos (the style's names show where there is none). */
  comboNames: Partial<Record<CustomChain, string>>;
  stats: Record<Stat, number>;
} & CustomSpecials & {
  createdAt: number;
  updatedAt: number;
};

export const NAME_MAX = 18;
export const COMBO_NAME_MAX = 22;
const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} '\-.]*$/u;
const HEX_RE = /^#[0-9a-f]{6}$/;
const ID_RE = /^c-[a-z0-9]{6,24}$/;

export function newCustomId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return "c-" + Array.from(bytes, (b) => (b % 36).toString(36)).join("");
}

export function isCustomId(id: string): boolean {
  return ID_RE.test(id);
}

// --- the move pool --------------------------------------------------------------

/**
 * The ground moves a style offers for building combos: every move in its
 * standing, heavy and directional combos, once each, in order.
 */
export function movePool(style: StyleDef): MeleeAbility[] {
  const seen = new Set<string>();
  const out: MeleeAbility[] = [];
  for (const chain of CUSTOM_CHAINS) {
    for (const m of style.slots[chain] ?? []) {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        out.push(m);
      }
    }
  }
  return out;
}

/** The chains a style has (sideLeft only when it draws the two sides differently). */
export function chainsOf(style: StyleDef): CustomChain[] {
  return CUSTOM_CHAINS.filter((c) => !!style.slots[c]?.length);
}

/** Words that name an element in a move's name, and the word each element puts in their place. */
const ELEMENT_WORDS: Record<Element, { words: RegExp; own: string }> = {
  fire: { words: /\b(Flame|Fire|Ember|Blaze|Phoenix|Burning|Inferno)\b/g, own: "Ember" },
  water: { words: /\b(Water|Tidal|Tide|Ice|Frost|River|Wave|Torrent)\b/g, own: "Tide" },
  earth: { words: /\b(Stone|Rock|Earth|Iron|Mountain|Boulder|Quake)\b/g, own: "Stone" },
  air: { words: /\b(Gust|Wind|Gale|Air|Storm|Breeze|Whirlwind)\b/g, own: "Gale" },
};
/** The extra effects a move may keep in each element (others belong to their own element). */
const OWN_FX: Record<Element, readonly string[]> = {
  fire: ["pillar", "explosion", "firewall", "firering", "lightning", "whip"],
  earth: ["quake", "spikes", "pillar", "entomb", "stonewall", "lava"],
  water: ["geyser", "whip", "icespikes"],
  air: ["gust", "shockwave", "sphere"],
};

/**
 * Another element's move, in this element: the same body movement and timing,
 * its name in this element's words, and none of its own element's effects (a
 * fire bender does not freeze people or throw up rock). Its id says where it
 * came from: "<id>@<element>".
 */
export function recast(m: MeleeAbility, element: Element): MeleeAbility {
  if (m.element === element) return m;
  const out: MeleeAbility = { ...m, id: `${m.id}@${element}`, element, name: m.name.replace(ELEMENT_WORDS[m.element].words, ELEMENT_WORDS[element].own) };
  delete out.freezeMs;
  delete out.landFx;
  if (element !== "fire") delete out.ignite; // (only fire sets the ground alight)
  if (out.fx && !OWN_FX[element].includes(out.fx)) delete out.fx;
  if (out.launch) out.launch = { speed: out.launch.speed, radius: out.launch.radius, lifetimeMs: out.launch.lifetimeMs, ...(out.launch.homing ? { homing: true } : {}) };
  if (element !== "earth" && out.leap && m.landFx) delete out.leap; // an earth bender's rock-launched leap needs the rock
  return out;
}

/**
 * Every ground move a fighter of this element can build combos from: its own
 * martial art's first, then every other art's, recast in this element.
 */
export function customPool(element: Element, styles: Readonly<Record<string, StyleDef>>): MeleeAbility[] {
  const all = Object.values(styles);
  const own = all.filter((s) => s.element === element);
  const seen = new Set<string>();
  const out: MeleeAbility[] = [];
  // (and the library of moves that belong to no one art: elbows, knees, kicks, a boxer's string;
  // then the moves the player's level unlocks, there so a fighter using one checks out, offered only once unlocked)
  const library = { slots: { light: LIBRARY_MOVES } } as unknown as StyleDef;
  const unlockable = { slots: { light: UNLOCKABLE_MOVES.map((u) => u.move) } } as unknown as StyleDef;
  for (const s of [...own, ...all.filter((x) => x.element !== element), library, unlockable]) {
    for (const m of movePool(s)) {
      const r = recast(m, element);
      if (!seen.has(r.id)) {
        seen.add(r.id);
        out.push(r);
      }
    }
  }
  return out;
}

// --- a style of its own ----------------------------------------------------------------

/** A small seeded random number generator, so a fighter's generated style is the same every time. */
function seeded(text: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

const NAME_START: Record<Element, readonly string[]> = {
  fire: ["Ember", "Cinder", "Blaze", "Scorch", "Pyre", "Flare", "Ash", "Kindling", "Sunfire"],
  water: ["Tide", "Current", "Ripple", "Torrent", "Frost", "Mist", "Rain", "Brook", "Moonwater"],
  earth: ["Granite", "Boulder", "Quarry", "Ridge", "Bedrock", "Basalt", "Slate", "Iron Root", "Canyon"],
  air: ["Zephyr", "Squall", "Cyclone", "Drift", "Feather", "Monsoon", "Updraft", "Sky", "Tempest"],
};
const NAME_END: Record<CustomChain, readonly string[]> = {
  light: ["Fang", "Flurry", "Edge", "Needle", "Cadence"],
  heavy: ["Hammer", "Breaker", "Crown", "Avalanche", "Wrath"],
  forward: ["Rush", "Charge", "Lunge", "Comet", "Onslaught"],
  back: ["Veil", "Retreat", "Withdrawal", "Recoil", "Ebb"],
  side: ["Weave", "Wheel", "Arc", "Crescent", "Spiral"],
  sideLeft: ["Turn", "Orbit", "Swirl", "Coil", "Eddy"],
};

/** Whether a move suits a combo (forward combos do not step back, a retreat does not lunge, and so on). */
function suits(chain: CustomChain, m: MeleeAbility): boolean {
  const side = (m.stepSide ?? 0) >= 3;
  switch (chain) {
    case "forward": return m.stepSpeed >= 0 && !side;
    case "back": return m.stepSpeed <= 0.5 && !side;
    case "side":
    case "sideLeft": return m.stepSpeed >= -0.5;
    default: return Math.abs(m.stepSpeed) <= 2.6 && !side;
  }
}

/**
 * A style of its own for a new fighter: each combo drawn from the whole move
 * library in its element (about half from its own martial art), built up from
 * quick strikes to its strongest finisher, never the same as the heroes', each
 * with a name of its own. The same fighter id always gives the same style;
 * `reroll` gives another.
 */
export function generateStyle(
  id: string, element: Element, style: StyleDef, styles: Readonly<Record<string, StyleDef>>, reroll = 0,
): { chains: CustomCharacter["chains"]; comboNames: CustomCharacter["comboNames"] } {
  const rnd = seeded(`${id}#${reroll}`);
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)];
  const ownIds = new Set(movePool(style).map((m) => m.id));
  // (never a move the player has to unlock: they add those themselves)
  const pool = customPool(element, styles).filter((m) => !isUnlockableMove(m.id));
  const chains: CustomCharacter["chains"] = {};
  const comboNames: CustomCharacter["comboNames"] = {};
  const usedStarts = new Set<string>();
  for (const chain of chainsOf(style)) {
    const hero = style.slots[chain]!.map((m) => m.id);
    const fits = pool.filter((m) => suits(chain, m));
    const own = fits.filter((m) => ownIds.has(m.id));
    const other = fits.filter((m) => !ownIds.has(m.id));
    const length = Math.max(CHAIN_LENGTH.min, Math.min(CHAIN_LENGTH.max, hero.length + Math.floor(rnd() * 3) - 1));
    let ids: string[] = [];
    for (let attempt = 0; attempt < 8; attempt++) {
      const chosen: MeleeAbility[] = [];
      while (chosen.length < length) {
        const from = (rnd() < 0.5 && own.length) || !other.length ? own : other;
        const m = pick(from);
        if (!chosen.includes(m)) chosen.push(m);
        if (chosen.length >= fits.length) break;
      }
      // Quick strikes first, building to the strongest as the finisher.
      chosen.sort((a, b) => a.damage - b.damage);
      ids = chosen.map((m) => m.id);
      if (ids.join() !== hero.join()) break;
    }
    chains[chain] = ids;
    let start = pick(NAME_START[element]);
    for (let k = 0; usedStarts.has(start) && k < 10; k++) start = pick(NAME_START[element]);
    usedStarts.add(start);
    let name = `${start} ${pick(NAME_END[chain])}`;
    for (let k = 0; k < 12 && name.length > COMBO_NAME_MAX; k++) name = `${start} ${pick(NAME_END[chain])}`;
    comboNames[chain] = name.length > COMBO_NAME_MAX ? start.slice(0, COMBO_NAME_MAX) : name;
  }
  return { chains, comboNames };
}

// --- a new fighter -------------------------------------------------------------------

export const DEFAULT_LOOK: Look = {
  body: "lean-m",
  skin: "#8d5a3b",
  hair: "#1d1a18",
  outfit: "#f1ede4",
  trousers: "#5b6470",
  trim: "#2a2522",
  gear: { head: "none", shoulders: "none", arms: "wraps", waist: "none" },
  finish: "matte",
};

/** A fresh fighter of an element: a style of its own (see generateStyle), standard stats. */
export function newCustom(element: Element, style: StyleDef, styles: Readonly<Record<string, StyleDef>>, now = Date.now()): CustomCharacter {
  const id = newCustomId();
  const { chains, comboNames } = generateStyle(id, element, style, styles);
  return {
    v: 1, id, name: "New Fighter", element, style: style.id,
    look: { ...DEFAULT_LOOK, gear: { ...DEFAULT_LOOK.gear } },
    chains, comboNames, stats: { power: 2, speed: 2, reach: 2 }, createdAt: now, updatedAt: now,
    ...generateSpecials(id, element, movesIn(chains, element, styles)),
  };
}

/** The moves a fighter's combos use (for drawing its ultimate from). */
export function movesIn(chains: CustomCharacter["chains"], element: Element, styles: Readonly<Record<string, StyleDef>>): MeleeAbility[] {
  const pool = new Map(customPool(element, styles).map((m) => [m.id, m]));
  return Object.values(chains).flatMap((ids) => (ids ?? []).flatMap((id) => pool.get(id) ?? []));
}

/** Points left to spend. */
export function pointsLeft(stats: Record<Stat, number>): number {
  return STAT_BUDGET - STATS.reduce((s, k) => s + stats[k], 0);
}

// --- into the game ------------------------------------------------------------------

/**
 * The CharacterDef the game resolves into a kit: the style, its combos replaced
 * by the player's, and the stats as multipliers. A move used more than once
 * (in two combos, or twice in one) gets its own copy with a numbered id, since
 * every move in a kit needs an id of its own.
 */
export function toCharacterDef(c: CustomCharacter, styles: Readonly<Record<string, StyleDef>>, model: string): CharacterDef {
  const style = styles[c.style];
  const pool = new Map(customPool(c.element, styles).map((m) => [m.id, m]));
  const uses = new Map<string, number>();
  const slotOverrides: Slots = {};
  for (const chain of chainsOf(style)) {
    const ids = c.chains[chain];
    if (!ids?.length) continue;
    slotOverrides[chain] = ids.flatMap((id) => {
      const m = pool.get(id);
      if (!m) return [];
      const n = (uses.get(id) ?? 0) + 1;
      uses.set(id, n);
      return [n === 1 ? m : { ...m, id: `${m.id}~${n}` }];
    });
  }
  // Its own specials: the E technique, the ultimate, the volley.
  const def = SPECIALS[c.element].find((x) => x.id === c.special);
  const special = def ? buildSpecial(def, c.element, styles, c.id, c.specialName) : null;
  if (special) slotOverrides.special = special;
  const ultimate = buildUltimate(c.ultimate, c.element, style, styles, pool);
  if (ultimate) slotOverrides.ultimate = ultimate;
  const shots = buildShots(c.shots, style);
  if (shots.length) slotOverrides.shot = shots;
  const mul = (k: Stat) => +(1 + (c.stats[k] - 2) * STAT_STEP).toFixed(3);
  return {
    id: c.id, name: c.name, element: c.element, style: c.style, model,
    slotOverrides,
    comboNames: { ...c.comboNames, shot: c.shots.name },
    tweaks: { damage: mul("power"), speed: mul("speed"), range: mul("reach") },
  };
}

// --- checking what comes from outside -----------------------------------------------

export type ParseResult = { ok: true; value: CustomCharacter } | { ok: false; errors: string[] };

const ELEMENTS: readonly Element[] = ["fire", "water", "earth", "air"];

/**
 * Check a fighter from a save or another player against the styles the game
 * knows, and rebuild it from known fields only.
 */
export function parseCustom(raw: unknown, styles: Readonly<Record<string, StyleDef>>): ParseResult {
  const errors: string[] = [];
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const hex = (v: unknown, field: string) => {
    const s = str(v).toLowerCase();
    if (!HEX_RE.test(s)) errors.push(`${field} must be a colour like #a1b2c3`);
    return s;
  };

  const id = str(o.id);
  if (!ID_RE.test(id)) errors.push("bad id");
  const name = str(o.name).trim();
  if (!name || name.length > NAME_MAX || !NAME_RE.test(name)) errors.push(`name must be 1-${NAME_MAX} letters, numbers, spaces or ' - .`);
  const element = str(o.element) as Element;
  if (!ELEMENTS.includes(element)) errors.push("unknown element");
  const style = styles[str(o.style)];
  if (!style) errors.push("unknown style");
  else if (style.element !== element) errors.push("the style is of another element");

  const l = (o.look && typeof o.look === "object" ? o.look : {}) as Record<string, unknown>;
  const g = (l.gear && typeof l.gear === "object" ? l.gear : {}) as Record<string, unknown>;
  const body = str(l.body) as BodyId;
  if (!BODY_IDS.includes(body)) errors.push("unknown body");
  const gear = {} as Record<string, string>;
  for (const slot of Object.keys(GEAR) as (keyof typeof GEAR)[]) {
    const v = str(g[slot]) || "none";
    if (!(GEAR[slot] as readonly string[]).includes(v)) errors.push(`unknown ${slot} gear`);
    gear[slot] = v;
  }
  // (a fighter saved before finishes existed is matte)
  const finish = (str(l.finish) || "matte") as Finish;
  if (!FINISHES.includes(finish)) errors.push("unknown finish");
  const look: Look = {
    body, skin: hex(l.skin, "skin"), hair: hex(l.hair, "hair"), outfit: hex(l.outfit, "outfit"),
    trousers: hex(l.trousers, "trousers"), trim: hex(l.trim, "trim"), gear: gear as Gear, finish,
  };

  const chains: CustomCharacter["chains"] = {};
  const c = (o.chains && typeof o.chains === "object" ? o.chains : {}) as Record<string, unknown>;
  if (style) {
    const pool = new Set(customPool(element, styles).map((m) => m.id));
    for (const chain of chainsOf(style)) {
      const ids = c[chain];
      if (ids === undefined) continue;
      if (!Array.isArray(ids) || ids.length < CHAIN_LENGTH.min || ids.length > CHAIN_LENGTH.max) {
        errors.push(`${chain} combo needs ${CHAIN_LENGTH.min}-${CHAIN_LENGTH.max} moves`);
        continue;
      }
      if (!ids.every((x) => typeof x === "string" && pool.has(x))) {
        errors.push(`${chain} combo has a move this element does not have`);
        continue;
      }
      chains[chain] = [...(ids as string[])];
    }
  }

  const comboNames: CustomCharacter["comboNames"] = {};
  const cn = (o.comboNames && typeof o.comboNames === "object" ? o.comboNames : {}) as Record<string, unknown>;
  for (const chain of CUSTOM_CHAINS) {
    const v = cn[chain];
    if (v === undefined || v === "") continue;
    const t = str(v).trim();
    if (!t || t.length > COMBO_NAME_MAX || !NAME_RE.test(t)) errors.push(`${chain} combo name must be 1-${COMBO_NAME_MAX} letters, numbers, spaces or ' - .`);
    else comboNames[chain] = t;
  }

  const s = (o.stats && typeof o.stats === "object" ? o.stats : {}) as Record<string, unknown>;
  const stats = {} as Record<Stat, number>;
  for (const k of STATS) {
    const v = s[k];
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > STAT_MAX) errors.push(`${k} must be 0-${STAT_MAX}`);
    stats[k] = typeof v === "number" ? v : 0;
  }
  if (pointsLeft(stats) !== 0) errors.push(`stats must spend exactly ${STAT_BUDGET} points`);

  // Its specials (a fighter saved before they existed gets its own generated).
  let specials: CustomSpecials | null = null;
  if (style && !errors.length) {
    const gen = generateSpecials(id, element, movesIn(chains, element, styles));
    const pool = new Set(customPool(element, styles).map((m) => m.id));
    const special = o.special === undefined ? gen.special : str(o.special);
    if (!SPECIALS[element].some((x) => x.id === special)) errors.push("unknown special");
    const specialName = o.specialName === undefined ? nameSpecial(id, element, special) : str(o.specialName).trim();
    if (!specialName || specialName.length > COMBO_NAME_MAX || !NAME_RE.test(specialName)) errors.push("bad special name");
    const u = (o.ultimate && typeof o.ultimate === "object" ? o.ultimate : null) as Record<string, unknown> | null;
    const uName = u ? str(u.name).trim() : gen.ultimate.name;
    const flurry = u ? u.flurry : gen.ultimate.flurry;
    if (!uName || uName.length > COMBO_NAME_MAX || !NAME_RE.test(uName)) errors.push("bad ultimate name");
    if (!Array.isArray(flurry) || flurry.length < ULTIMATE_FLURRY.min || flurry.length > ULTIMATE_FLURRY.max || !flurry.every((x) => typeof x === "string" && pool.has(x))) errors.push("bad ultimate moves");
    // (form, finisher and rush came later: generated when a save has none)
    const form = (u && u.form !== undefined ? str(u.form) : gen.ultimate.form) as (typeof ULTIMATE_FORMS)[number];
    const finisher0 = u && u.finisher !== undefined ? str(u.finisher) : gen.ultimate.finisher;
    const rush = u && u.rush !== undefined ? str(u.rush) : gen.ultimate.rush;
    if (!ULTIMATE_FORMS.includes(form)) errors.push("bad ultimate form");
    if (!pool.has(finisher0)) errors.push("bad ultimate finisher");
    if (!(RUSH_STYLES as readonly string[]).includes(rush)) errors.push("bad ultimate rush");
    const sh = (o.shots && typeof o.shots === "object" ? o.shots : null) as Record<string, unknown> | null;
    const sName = sh ? str(sh.name).trim() : gen.shots.name;
    const small = sh ? sh.small : gen.shots.small;
    const finisher = (sh ? str(sh.finisher) : gen.shots.finisher) as ShotFinisher;
    if (!sName || sName.length > COMBO_NAME_MAX || !NAME_RE.test(sName)) errors.push("bad volley name");
    if (typeof small !== "number" || !Number.isInteger(small) || small < SMALL_SHOTS.min || small > SMALL_SHOTS.max) errors.push("bad volley size");
    if (!SHOT_FINISHERS.includes(finisher)) errors.push("bad volley finisher");
    if (!errors.length) specials = { special, specialName, ultimate: { name: uName, form, flurry: [...(flurry as string[])], finisher: finisher0, rush }, shots: { name: sName, small: small as number, finisher } };
  }

  const time = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  if (errors.length || !specials) return { ok: false, errors: errors.length ? errors : ["bad specials"] };
  return {
    ok: true,
    value: { v: 1, id, name, element, style: style!.id, look, chains, comboNames, stats, ...specials, createdAt: time(o.createdAt), updatedAt: time(o.updatedAt) },
  };
}
