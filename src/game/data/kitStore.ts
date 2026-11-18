// Kits. "active" is the human player's chosen kit (what the HUD and training
// show); getKit() is the kit of the fighter being updated right now, since
// each fighter's frame binds its own (see fighters/fighter.ts). Swapping the
// active kit at runtime (a new character, a different style) needs no reload.

import { useSyncExternalStore } from "react";
import { parseCharacter, resolveKit, validateKit } from "../core/kit";
import type { CharacterDef, Kit } from "../core/kit";
import { bodyModel } from "../custom/bodies";
import { isCustomId, toCharacterDef } from "../custom/customCharacter";
import { getCustomFighter } from "../custom/customRegistry";
import { CHARACTERS, DEFAULT_CHARACTER } from "./characters";
import { STYLES } from "./styles";

let active: Kit = resolveKit(CHARACTERS[DEFAULT_CHARACTER], STYLES);
let bound: Kit = active;
const listeners = new Set<() => void>();

/** The kit of the fighter being updated right now. */
export function getKit(): Kit {
  return bound;
}

/** Called when a fighter's frame begins: its kit becomes the current one. */
export function bindKit(kit: Kit): void {
  bound = kit;
}

/** The human player's kit. */
export function getActiveKit(): Kit {
  return active;
}

export function setKit(next: Kit): void {
  active = next;
  bound = next;
  for (const l of listeners) l();
}

export function subscribeKit(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** React hook: re-renders when the active kit changes. */
export function useKit(): Kit {
  return useSyncExternalStore(subscribeKit, getActiveKit, getActiveKit);
}

export type LoadResult = { ok: true; kit: Kit } | { ok: false; errors: string[] };

/** Resolve a character definition into a validated kit (does not activate it). */
export function buildKit(def: CharacterDef): LoadResult {
  try {
    const kit = resolveKit(def, STYLES);
    const errors = validateKit(kit);
    return errors.length ? { ok: false, errors } : { ok: true, kit };
  } catch (e) {
    return { ok: false, errors: [e instanceof Error ? e.message : String(e)] };
  }
}

/** Look up a character (built in, or /characters/<id>.json) and build its kit, without activating it. */
export async function resolveCharacter(id: string): Promise<LoadResult> {
  // A player-made fighter (theirs, or an online opponent's): its look rides on the kit.
  if (isCustomId(id)) {
    const c = getCustomFighter(id);
    const style = c && STYLES[c.style];
    if (!c || !style) return { ok: false, errors: [`no fighter "${id}"`] };
    const built = buildKit(toCharacterDef(c, STYLES, bodyModel(c.look.body)));
    return built.ok ? { ok: true, kit: { ...built.kit, look: c.look } } : built;
  }
  let def: CharacterDef | undefined = CHARACTERS[id];
  if (!def) {
    try {
      const res = await fetch(`/characters/${encodeURIComponent(id)}.json`);
      if (!res.ok) return { ok: false, errors: [`no character "${id}" (HTTP ${res.status})`] };
      const parsed = parseCharacter(await res.json());
      if (!parsed.ok) return { ok: false, errors: parsed.errors };
      def = parsed.value;
    } catch (e) {
      return { ok: false, errors: [e instanceof Error ? e.message : String(e)] };
    }
  }
  return buildKit(def);
}

/**
 * Make `id` the active character. Built-in characters load instantly; any
 * other id is fetched as JSON from /characters/<id>.json, checked, resolved
 * against the style library, and validated before it is used.
 */
export async function loadCharacter(id: string): Promise<LoadResult> {
  const result = await resolveCharacter(id);
  if (result.ok) setKit(result.kit);
  return result;
}
