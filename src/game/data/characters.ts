// Characters built into the game. More can be loaded at runtime from JSON
// (public/characters/<id>.json) with no code change: see kitStore.loadCharacter.

import type { CharacterDef } from "../core/kit";

export const kael: CharacterDef = {
  id: "kael",
  name: "Kael",
  element: "fire",
  style: "northern-shaolin",
};

export const CHARACTERS: Readonly<Record<string, CharacterDef>> = {
  [kael.id]: kael,
};

export const DEFAULT_CHARACTER = kael.id;
