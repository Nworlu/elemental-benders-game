// The custom fighters this game knows right now: the player's own (loaded from
// their saves; see customSaves.ts) and any an online opponent brought. Plain
// data; the kit store builds kits from it (kitStore.resolveCharacter).

import { useSyncExternalStore } from "react";
import type { CustomCharacter } from "./customCharacter";

let mine: readonly CustomCharacter[] = [];
/** A fighter being tried out from the creator, before it is saved (it wins over a saved copy). */
let trial: CustomCharacter | null = null;

export function setTrialFighter(c: CustomCharacter | null): void {
  trial = c;
}
const others = new Map<string, CustomCharacter>();
const listeners = new Set<() => void>();

function changed(): void {
  for (const l of listeners) l();
}

/** One of the player's fighters, or an opponent's, by id. */
export function getCustomFighter(id: string): CustomCharacter | undefined {
  if (trial?.id === id) return trial;
  return mine.find((c) => c.id === id) ?? others.get(id);
}

export function myFighters(): readonly CustomCharacter[] {
  return mine;
}

/** Replace the player's list (newest first). */
export function setMyFighters(list: readonly CustomCharacter[]): void {
  mine = [...list].sort((a, b) => b.updatedAt - a.updatedAt);
  changed();
}

/** An online opponent's fighter (already checked with parseCustom): kept for this session only. */
export function registerOpponentFighter(c: CustomCharacter): void {
  others.set(c.id, c);
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

const none: readonly CustomCharacter[] = [];
/** React hook: the player's fighters. */
export function useMyFighters(): readonly CustomCharacter[] {
  return useSyncExternalStore(subscribe, myFighters, () => none);
}
