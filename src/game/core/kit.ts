// Fighting styles and characters, as data.
//
//   element  -> has a default fighting style (a martial art)
//   style    -> a named set of moves filling slots (light chain, heavy chain, ...)
//   character-> picks an element and a style, then overrides whatever is theirs
//
// resolveKit() merges them into one Kit that the combat code, the HUD and the
// animation loader all read. Everything here is plain data (JSON-friendly) and
// plain TypeScript with no React or Three.js, so the server can use it too.

import type { Ability, DashAbility, Element, MeleeAbility, ProjectileAbility } from "./abilities";
import type { Look } from "../custom/customCharacter";
import { withComboCuts } from "./combo";
import { paced, strikesOnTheMove } from "./pace";

export type Chain = readonly MeleeAbility[];
export type ShotChain = readonly ProjectileAbility[];

export type Ultimate = {
  id: string;
  name: string;
  maxCharge: number;
  /** The meter's starting value (full while tuning; 0 in real play). */
  startCharge: number;
  chargePerDamage: number;
  rush: DashAbility;
  flurry: readonly MeleeAbility[];
  rushMaxDistance: number;
  rushMinDistance: number;
  explosionRadius: number;
  explosionDamage: number;
};

/** Slots that hold a combo chain of melee moves. Left and right mouse pick among them by movement. */
export const MELEE_CHAIN_IDS = [
  "light", "heavy", "air", "forward", "back", "side", "sideLeft", "spout",
  "heavyForward", "heavyBack", "heavySide", "heavySideLeft",
] as const;
/** Every chain, including the projectile one on Q. */
export const CHAIN_IDS = [...MELEE_CHAIN_IDS, "shot"] as const;
export type ChainId = (typeof CHAIN_IDS)[number];

export const SLOT_IDS = [...CHAIN_IDS, "special", "evade", "followup", "bend", "ultimate"] as const;
export type SlotId = (typeof SLOT_IDS)[number];

export type Slots = {
  light?: Chain; // left mouse, standing
  heavy?: Chain; // right mouse
  air?: Chain; // left mouse while airborne
  forward?: Chain; // left mouse while moving forward
  back?: Chain; // left mouse while moving back
  side?: Chain; // left mouse while moving sideways (to the right, or either way without sideLeft)
  sideLeft?: Chain; // left mouse while moving left, when a style wants the two sides to differ
  spout?: Chain; // left mouse while riding a water spout (rapid palms)
  heavyForward?: Chain; // right mouse while moving forward: the breaker, driving them back
  heavyBack?: Chain; // right mouse while moving back: the trap, punishing whoever follows
  heavySide?: Chain; // right mouse while moving sideways (to the right, or either way without heavySideLeft)
  heavySideLeft?: Chain; // right mouse while moving left
  shot?: ShotChain; // Q: rapid projectile shots
  special?: MeleeAbility; // E
  evade?: DashAbility; // C
  followup?: MeleeAbility; // a light attack right after the evade
  ultimate?: Ultimate; // R, charged by landing hits
  bend?: MeleeAbility; // X, held: the element worked (a stream, a wall, a pull)
};

/**
 * flight: tap Space in the air to fly on jets (fire).
 * doubleJump: a second jump in the air, off a burst of wind (air).
 * glide: hold Space while falling to drift down slowly (air).
 * flightSeconds: how long a full tank of flight lasts (default 3 s).
 * levitate: flight is levitation, not jets (air): she stays up without holding
 * Space, hovers upright, flies where the camera looks, and double-tapping Space
 * lets go.
 */
/**
 * How a style feels to fight with, beyond its moves: how quickly its strikes
 * come (pace: 1.3 a flurry, 0.85 heavy and deliberate), how hard they land
 * (weight: the hit pause and the knockback they cause), how fast it moves and
 * how high it jumps. 1 is the standard for each.
 */
export type Feel = { pace?: number; weight?: number; move?: number; jump?: number };

export type Traits = { flight?: boolean; doubleJump?: boolean; glide?: boolean; flightSeconds?: number; levitate?: boolean };

export type StyleDef = {
  id: string;
  name: string;
  /** The real martial art this is inspired by. */
  art: string;
  element: Element;
  summary: string;
  slots: Slots;
  traits?: Traits;
  /** The style's fighting stance (a looping clip under /public), used instead of the shared one. */
  stance?: string;
  /**
   * Only this stretch of the stance clip (seconds), played forward and back: a
   * long form (Lian's Tai Chi) has one posture that is a guard, and the rest is not.
   */
  stanceCut?: { start: number; end: number };
  /** Footwork while facing a locked-on opponent: clips for advancing, retreating and sidestepping, and the pace (m/s). */
  footwork?: Footwork;
  /** The style's own body clips in place of the shared ones (an acrobat's kip-up instead of standing up slowly). */
  clips?: StyleClips;
  /** What each combo is called in the move list (the moves inside keep their own names). */
  comboNames?: ComboNames;
  /** How it feels to fight with (see Feel). */
  feel?: Feel;
};

/** A name for each combo, and for the dive slam (the air combo's finisher on right click). */
export type ComboNames = Partial<Record<ChainId | "slam", string>>;

export type Footwork = { readonly forward: string; readonly back: string; readonly side: string; readonly speed: number };

/** A character's own left and right combat steps, used only while locked on and strafing. */
export type SideSteps = { readonly left: string; readonly right: string };

/** A clip under /public, where to start it (seconds) and how fast to play it. */
export type ClipOverride = { readonly file: string; readonly start?: number; readonly speed?: number };
/** Body clips a style can replace: the falling pose, the landing, and getting up off the floor. */
export type StyleClips = Partial<Record<"fall" | "land" | "gettingUp", ClipOverride>>;

/** Multipliers a character applies to the whole kit. */
export type Tweaks = { damage?: number; speed?: number; range?: number; cooldown?: number };

export type CharacterDef = {
  id: string;
  name: string;
  element: Element;
  /** The base fighting style. */
  style: string;
  /** The character's 3D model (an FBX under /public). Omit to use the default hero. */
  model?: string;
  /** Replace a whole slot with one from another style, e.g. { light: "northern-shaolin.heavy" }. */
  slotFrom?: Partial<Record<SlotId, string>>;
  /** Replace a whole slot with this character's own moves. */
  slotOverrides?: Slots;
  /** Change numbers on single moves by id. */
  moveOverrides?: Record<string, Partial<Ability>>;
  ultimateOverrides?: Partial<Ultimate>;
  tweaks?: Tweaks;
  traits?: Traits;
  /** The character's own names for its combos, over the style's. */
  comboNames?: ComboNames;
  /** Left and right combat steps on this character's skeleton (not the style's shared footwork). */
  sideSteps?: SideSteps;
};

export type Kit = {
  characterId: string;
  name: string;
  element: Element;
  styleId: string;
  styleName: string;
  /** The 3D model to load; undefined means the default hero. */
  model?: string;
  /** The fighting stance clip, if the style has its own. */
  stance?: string;
  /** The stretch of it that is the stance (played forward and back), if not all of it. */
  stanceCut?: { start: number; end: number };
  /** How it feels to fight with: pace, weight, movement and jump (1 each as standard). */
  feel: Required<Feel>;
  /** Footwork while locked on to an opponent, if the style has its own. */
  footwork?: Footwork;
  /** This character's left and right combat steps, if any. */
  sideSteps?: SideSteps;
  /** The style's own body clips, if any. */
  clips?: StyleClips;
  /** The names of its combos (the style's, with the character's own over them). */
  comboNames: ComboNames;
  /** A player-made fighter's look (colours and gear on a body), set by the kit store. */
  look?: Look;
  slots: Slots;
  traits: Traits;
  /** Every move in the kit, by id. */
  abilities: ReadonlyMap<string, Ability>;
  /** The bending done while running and strafing: ids, and how much of the run each one keeps (see core/pace.ts). */
  onTheMove: ReadonlyMap<string, number>;
};

// --- helpers -----------------------------------------------------------------

function slotAbilities(slots: Slots): Ability[] {
  const out: Ability[] = [];
  for (const id of MELEE_CHAIN_IDS) {
    const chain = slots[id];
    if (chain) out.push(...chain);
  }
  if (slots.shot) out.push(...slots.shot);
  for (const a of [slots.special, slots.evade, slots.followup, slots.bend]) if (a) out.push(a);
  // (a special's follow-up moves: a clinch's knees, played after it lands)
  if (slots.special?.kind === "melee") for (const t of slots.special.then ?? []) out.push(t);
  if (slots.ultimate) out.push(slots.ultimate.rush, ...slots.ultimate.flurry);
  return out;
}

export function abilitiesOf(slots: Slots): Ability[] {
  return slotAbilities(slots);
}

/** Apply number multipliers to one move, without mutating it. */
function tweak<T extends Ability>(a: T, t: Tweaks | undefined): T {
  if (!t) return a;
  const dmg = t.damage ?? 1;
  const speed = t.speed ?? 1;
  const range = t.range ?? 1;
  const cd = t.cooldown ?? 1;
  const timing = {
    windupMs: Math.round(a.windupMs / speed),
    activeMs: Math.round(a.activeMs / speed),
    recoveryMs: Math.round(a.recoveryMs / speed),
    cooldownMs: Math.round(a.cooldownMs * cd),
  };
  switch (a.kind) {
    case "melee": return { ...a, ...timing, damage: a.damage * dmg, range: a.range * range } as T;
    case "projectile": return { ...a, ...timing, damage: a.damage * dmg, speed: a.speed * range } as T;
    case "dash": return { ...a, ...timing, damage: a.damage * dmg, distance: a.distance * range } as T;
  }
}

function mapSlots(slots: Slots, fn: (a: Ability) => Ability): Slots {
  const out: Record<string, unknown> = {};
  for (const id of MELEE_CHAIN_IDS) {
    const chain = slots[id];
    if (chain) out[id] = chain.map((a) => fn(a) as MeleeAbility);
  }
  if (slots.shot) out.shot = slots.shot.map((a) => fn(a) as ProjectileAbility);
  if (slots.special) out.special = fn(slots.special) as MeleeAbility;
  if (slots.evade) out.evade = fn(slots.evade) as DashAbility;
  if (slots.followup) out.followup = fn(slots.followup) as MeleeAbility;
  if (slots.bend) out.bend = fn(slots.bend) as MeleeAbility;
  if (slots.ultimate) {
    const u = slots.ultimate;
    out.ultimate = { ...u, rush: fn(u.rush) as DashAbility, flurry: u.flurry.map((a) => fn(a) as MeleeAbility) };
  }
  return out as Slots;
}

/** "style.slot" -> that slot's value, or undefined if it does not exist. */
function lookupSlot(ref: string, styles: Readonly<Record<string, StyleDef>>): Slots[SlotId] | undefined {
  const [styleId, slot] = ref.split(".");
  return styles[styleId]?.slots[slot as SlotId];
}

/** The moves that can be thrown while running, lightest first (see strikesOnTheMove). An ultimate is not among them: it holds on to who it caught. */
const LIGHT_SLOTS = ["light", "forward", "back", "side", "sideLeft", "shot"] as const;
const HEAVY_SLOTS = ["heavy", "heavyForward", "heavyBack", "heavySide", "heavySideLeft", "special", "followup", "bend"] as const;

// --- resolving ------------------------------------------------------------------

/**
 * Merge element -> style -> character into one kit:
 *   1. start from the style's slots;
 *   2. swap in whole slots from other styles (slotFrom), then the character's own (slotOverrides);
 *   3. patch single moves (moveOverrides) and the ultimate (ultimateOverrides);
 *   4. apply the character's multipliers (tweaks).
 */
export function resolveKit(character: CharacterDef, styles: Readonly<Record<string, StyleDef>>): Kit {
  const style = styles[character.style];
  if (!style) throw new Error(`Character "${character.id}": unknown style "${character.style}"`);

  const base: Record<string, unknown> = { ...style.slots };
  for (const [slot, ref] of Object.entries(character.slotFrom ?? {})) {
    const v = lookupSlot(ref, styles);
    if (!v) throw new Error(`Character "${character.id}": slotFrom ${slot} -> "${ref}" does not exist`);
    base[slot] = v;
  }
  Object.assign(base, character.slotOverrides ?? {});
  let slots = base as Slots;

  if (slots.ultimate && character.ultimateOverrides) slots = { ...slots, ultimate: { ...slots.ultimate, ...character.ultimateOverrides } };

  const patches = character.moveOverrides ?? {};
  // The style's pace quickens (or slows) every move, on top of the character's own speed.
  const feel: Required<Feel> = { pace: 1, weight: 1, move: 1, jump: 1, ...style.feel };
  const tweaks = feel.pace !== 1 ? { ...character.tweaks, speed: (character.tweaks?.speed ?? 1) * feel.pace } : character.tweaks;
  // (and every strike is brought to the pace of core/pace.ts)
  slots = mapSlots(slots, (a) => paced(tweak(patches[a.id] ? ({ ...a, ...patches[a.id] } as Ability) : a, tweaks), feel.weight));
  // (firebenders' standing string cuts its slashes a set way: each blow by its place in it)
  if (character.element === "fire" && slots.light) slots = { ...slots, light: withComboCuts(slots.light) };
  if (slots.ultimate && character.tweaks) {
    const t = character.tweaks;
    slots = { ...slots, ultimate: { ...slots.ultimate!, explosionDamage: slots.ultimate!.explosionDamage * (t.damage ?? 1) } };
  }

  const abilities = new Map<string, Ability>();
  for (const a of slotAbilities(slots)) abilities.set(a.id, a);
  const onTheMove = new Map<string, number>();
  for (const [weight, ids] of [["light", LIGHT_SLOTS], ["heavy", HEAVY_SLOTS]] as const) {
    for (const slot of ids) {
      for (const a of [slots[slot] ?? []].flat() as Ability[]) {
        const share = strikesOnTheMove(a, weight);
        if (share && !onTheMove.has(a.id)) onTheMove.set(a.id, share);
      }
    }
  }

  return {
    characterId: character.id,
    name: character.name,
    element: character.element,
    styleId: style.id,
    styleName: style.name,
    slots,
    traits: { ...style.traits, ...character.traits },
    model: character.model,
    stance: style.stance,
    stanceCut: style.stanceCut,
    feel,
    footwork: style.footwork,
    sideSteps: character.sideSteps,
    clips: style.clips,
    comboNames: { ...style.comboNames, ...character.comboNames },
    abilities,
    onTheMove,
  };
}

// --- validation (for data loaded at runtime) ----------------------------------------

/** Problems with a resolved kit, or [] when it is fine. */
export function validateKit(kit: Kit): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const a of slotAbilities(kit.slots)) {
    if (seen.has(a.id)) errors.push(`duplicate move id "${a.id}"`);
    seen.add(a.id);
    if (!(a.windupMs >= 0 && a.activeMs >= 0 && a.recoveryMs >= 0)) errors.push(`${a.id}: negative timing`);
    if (a.windupMs + a.activeMs + a.recoveryMs <= 0) errors.push(`${a.id}: zero duration`);
    if (a.kind !== "dash" && !(a.damage > 0)) errors.push(`${a.id}: damage must be positive`);
    if (a.anim && !(a.anim.start < a.anim.peak && a.anim.peak < a.anim.end)) errors.push(`${a.id}: anim needs start < peak < end`);
    if (a.anim && a.kind !== "dash" && a.windupMs <= 0) errors.push(`${a.id}: an animated move needs a wind-up so the strike can land at its end`);
  }
  for (const id of CHAIN_IDS) {
    const chain = kit.slots[id];
    if (chain && chain.length === 0) errors.push(`${id} chain is empty`);
  }
  if (!kit.slots.light && !kit.slots.heavy && !kit.slots.shot && !kit.slots.special) errors.push("kit has no attacks");
  return errors;
}

const ELEMENTS = ["water", "earth", "fire", "air"];

/** Check JSON loaded at runtime before trusting it. */
export function parseCharacter(raw: unknown): { ok: true; value: CharacterDef } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const o = (raw ?? {}) as Record<string, unknown>;
  if (typeof o.id !== "string" || !o.id) errors.push("id must be a non-empty string");
  if (typeof o.name !== "string" || !o.name) errors.push("name must be a non-empty string");
  if (!ELEMENTS.includes(o.element as string)) errors.push(`element must be one of ${ELEMENTS.join(", ")}`);
  if (typeof o.style !== "string" || !o.style) errors.push("style must be a non-empty string");
  if (o.model !== undefined && (typeof o.model !== "string" || !o.model.startsWith("/models/") || !o.model.endsWith(".fbx"))) errors.push("model must be a /models/....fbx path");
  if (o.tweaks !== undefined) {
    for (const [k, v] of Object.entries(o.tweaks as Record<string, unknown>)) {
      if (!["damage", "speed", "range", "cooldown"].includes(k)) errors.push(`unknown tweak "${k}"`);
      else if (typeof v !== "number" || !(v > 0)) errors.push(`tweak "${k}" must be a positive number`);
    }
  }
  if (o.slotFrom !== undefined) {
    for (const [slot, ref] of Object.entries(o.slotFrom as Record<string, unknown>)) {
      if (!(SLOT_IDS as readonly string[]).includes(slot)) errors.push(`unknown slot "${slot}"`);
      if (typeof ref !== "string" || !ref.includes(".")) errors.push(`slotFrom.${slot} must look like "style.slot"`);
    }
  }
  return errors.length ? { ok: false, errors } : { ok: true, value: raw as CharacterDef };
}
