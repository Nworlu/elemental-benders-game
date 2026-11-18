// Fighting styles: reusable martial arts. A character picks one and may change
// anything of it (see characters.ts and core/kit.ts).

import {
  AIR_COMBO, BACK_COMBO, EMBER_DASH, FIRE_COMBO, FORWARD_COMBO, JET_STRIKE, RISING_PHOENIX, SHOT_CHAIN,
  SIDE_COMBO, SPECIAL, SPECIAL_FLURRY, SPECIAL_RUSH, TIGER_COMBO,
} from "../core/abilities";
import type { Element } from "../core/abilities";
import type { StyleDef } from "../core/kit";
import { withCut, withCuts } from "./moves";
import { libraryMove } from "./libraryMoves";
import { hungGar } from "./earthStyle";
import { baguazhang } from "./airStyle";
import { taiChi } from "./waterStyle";

/** Fire: Northern Shaolin. Long, fast, linear; big kicks; aggressive pressure. */
export const northernShaolin: StyleDef = {
  id: "northern-shaolin",
  name: "Northern Shaolin",
  art: "Northern Shaolin kung fu",
  element: "fire",
  summary: "Long, fast and linear. Kicks, lunges, flame arcs and relentless pressure.",
  // What each combo is called in the move list.
  comboNames: { light: "Phoenix Fang", heavy: "Tiger's Inferno", forward: "Comet Rush", back: "Smoke Step", side: "Wildfire Weave", air: "Falling Sun", slam: "Meteor Drop", shot: "Ember Volley" },
  slots: {
    light: withCuts(FIRE_COMBO), // Jab, Cross, Front Kick, Roundhouse
    // Hook, Hook, Haymaker, a jumping Spinning Heel, then the Great Circle
    heavy: [...withCuts(TIGER_COMBO).slice(0, 3), libraryMove("lib_spin_heel", "fire", "fire_spinning_heel"), ...withCuts(TIGER_COMBO).slice(3)],
    air: withCuts(AIR_COMBO),
    forward: withCuts(FORWARD_COMBO),
    back: withCuts(BACK_COMBO),
    side: withCuts(SIDE_COMBO),
    shot: withCuts(SHOT_CHAIN), // rapid flame shots ending in the great flame
    special: withCut(RISING_PHOENIX, "pillar"),
    evade: withCut(EMBER_DASH), // the Ember Jet, in a dive pose
    followup: withCut(JET_STRIKE),
    ultimate: {
      id: SPECIAL.id,
      name: SPECIAL.name,
      maxCharge: SPECIAL.maxCharge,
      startCharge: SPECIAL.startCharge,
      chargePerDamage: SPECIAL.chargePerDamage,
      rush: withCut(SPECIAL_RUSH),
      flurry: SPECIAL_FLURRY.map((a, i) => withCut(a, i === SPECIAL_FLURRY.length - 1 ? "explosion" : undefined)),
      rushMaxDistance: SPECIAL.rushMaxDistance,
      rushMinDistance: SPECIAL.rushMinDistance,
      explosionRadius: SPECIAL.explosionRadius,
      explosionDamage: SPECIAL.explosionDamage,
    },
  },
  traits: { flight: true },
};

/** Every style the game knows by id. Add a martial art here and characters can use it. */
export const STYLES: Readonly<Record<string, StyleDef>> = {
  [northernShaolin.id]: northernShaolin,
  [taiChi.id]: taiChi,
  [hungGar.id]: hungGar,
  [baguazhang.id]: baguazhang,
};

/** The style an element uses unless a character picks another. */
export const ELEMENT_DEFAULT_STYLE: Partial<Record<Element, string>> = {
  fire: northernShaolin.id,
  water: taiChi.id,
  earth: hungGar.id,
  air: baguazhang.id,
};
