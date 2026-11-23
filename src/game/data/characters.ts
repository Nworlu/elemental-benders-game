// Characters built into the game. More can be loaded at runtime from JSON
// (public/characters/<id>.json) with no code change: see kitStore.loadCharacter.

import type { CharacterDef } from "../core/kit";

export const kael: CharacterDef = {
  id: "kael",
  name: "Kael",
  element: "fire",
  style: "northern-shaolin",
  // Experimental left/right steps (tmp/sidestep bake). Loaded for the comparison
  // harness; live playback is gated off in PlayerModel (KAEL_SIDESTEPS_LIVE).
  sideSteps: {
    left: "/animations/kael/step-left.fbx",
    right: "/animations/kael/step-right.fbx",
  },
  // Step 2D: Kael-only jab limb contact (shared FIRE_COMBO stays body-forward for others).
  // Reversible: FEATURES.limbMeleeContact / NEXT_PUBLIC_LIMB_MELEE_CONTACT=0, or remove this override.
  moveOverrides: {
    fire_jab: { contact: { source: "limb", limbRadius: 0.32, useSweep: false } },
  },
};

export const CHARACTERS: Readonly<Record<string, CharacterDef>> = {
  [kael.id]: kael,
};

export const DEFAULT_CHARACTER = kael.id;
