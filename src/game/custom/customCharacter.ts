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

// --- bodies and gear ---------------------------------------------------------------

export const BODY_IDS = ["lean-m", "strong-m", "lean-f", "strong-f"] as const;
export type BodyId = (typeof BODY_IDS)[number];

export const GEAR = {
  head: ["none", "headband", "bandana"],
  arms: ["none", "bracers", "wraps"],
  waist: ["none", "sash"],
} as const;
export type Gear = { [K in keyof typeof GEAR]: (typeof GEAR)[K][number] };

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

// --- a new fighter -------------------------------------------------------------------

export const DEFAULT_LOOK: Look = {
  body: "lean-m",
  skin: "#8d5a3b",
  hair: "#1d1a18",
  outfit: "#f1ede4",
  trousers: "#5b6470",
  trim: "#2a2522",
  gear: { head: "none", arms: "wraps", waist: "none" },
};

/** A fresh fighter of an element: the style's own combos, standard stats. */
export function newCustom(element: Element, style: StyleDef, now = Date.now()): CustomCharacter {
  const chains: CustomCharacter["chains"] = {};
  for (const c of chainsOf(style)) chains[c] = style.slots[c]!.map((m) => m.id);
  return {
    v: 1, id: newCustomId(), name: "New Fighter", element, style: style.id,
    look: { ...DEFAULT_LOOK, gear: { ...DEFAULT_LOOK.gear } },
    chains, comboNames: {}, stats: { power: 2, speed: 2, reach: 2 }, createdAt: now, updatedAt: now,
  };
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
export function toCharacterDef(c: CustomCharacter, style: StyleDef, model: string): CharacterDef {
  const pool = new Map(movePool(style).map((m) => [m.id, m]));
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
  const mul = (k: Stat) => +(1 + (c.stats[k] - 2) * STAT_STEP).toFixed(3);
  return {
    id: c.id, name: c.name, element: c.element, style: c.style, model,
    slotOverrides,
    comboNames: { ...c.comboNames },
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
  const look: Look = {
    body, skin: hex(l.skin, "skin"), hair: hex(l.hair, "hair"), outfit: hex(l.outfit, "outfit"),
    trousers: hex(l.trousers, "trousers"), trim: hex(l.trim, "trim"), gear: gear as Gear,
  };

  const chains: CustomCharacter["chains"] = {};
  const c = (o.chains && typeof o.chains === "object" ? o.chains : {}) as Record<string, unknown>;
  if (style) {
    const pool = new Set(movePool(style).map((m) => m.id));
    for (const chain of chainsOf(style)) {
      const ids = c[chain];
      if (ids === undefined) continue;
      if (!Array.isArray(ids) || ids.length < CHAIN_LENGTH.min || ids.length > CHAIN_LENGTH.max) {
        errors.push(`${chain} combo needs ${CHAIN_LENGTH.min}-${CHAIN_LENGTH.max} moves`);
        continue;
      }
      if (!ids.every((x) => typeof x === "string" && pool.has(x))) {
        errors.push(`${chain} combo has a move this style does not have`);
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

  const time = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    value: { v: 1, id, name, element, style: style!.id, look, chains, comboNames, stats, createdAt: time(o.createdAt), updatedAt: time(o.updatedAt) },
  };
}
