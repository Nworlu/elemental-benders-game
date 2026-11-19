// The Severed: the story's villains. They have no element of their own; their
// hooked blades cut a bender off from theirs, and they fight with what they have
// taken. Until they have models of their own (the weapon fighters planned for
// later), each one is a custom fighter body in their colours: black and ash, a
// mask (the bandana), gauntlets, and a cold metal finish. Registered for the
// session when a story fight against one starts; never saved as the player's.

import type { Element } from "../core/abilities";
import { generateStyle, movesIn } from "../custom/customCharacter";
import type { CustomCharacter, Look } from "../custom/customCharacter";
import { registerOpponentFighter } from "../custom/customRegistry";
import { generateSpecials } from "../custom/specials";
import { STYLES } from "../data/styles";

function severed(id: string, name: string, element: Element, styleId: string, look: Look, stats: CustomCharacter["stats"]): CustomCharacter {
  const style = STYLES[styleId];
  const { chains, comboNames } = generateStyle(id, element, style, STYLES);
  return {
    v: 1, id, name, element, style: styleId, look, chains, comboNames, stats, createdAt: 0, updatedAt: 0,
    ...generateSpecials(id, element, movesIn(chains, element, STYLES)),
  };
}

/** Every one of the Severed, by id (ids in the custom fighters' form, so the game builds them like one). */
export const SEVERED: Readonly<Record<string, CustomCharacter>> = {
  // A blade of the Severed, carrying fire cut from the fire school's students.
  "c-severedblade": severed("c-severedblade", "Severed Blade", "fire", "northern-shaolin", {
    body: "lean-m", skin: "#7a5038", hair: "#141212", outfit: "#1d1d22", trousers: "#2c2c33", trim: "#8a8f99",
    gear: { head: "bandana", shoulders: "guards", arms: "gauntlets", waist: "tassets" }, finish: "metallic",
  }, { power: 2, speed: 3, reach: 1 }),
  // Vesh, the Unbound: their leader, with the water she took from Lian.
  "c-veshunbound": severed("c-veshunbound", "Vesh", "water", "tai-chi", {
    body: "lean-f", skin: "#c99572", hair: "#e9e4f2", outfit: "#2a1f3d", trousers: "#17131f", trim: "#9b6bff",
    gear: { head: "circlet", shoulders: "guards", arms: "gauntlets", waist: "sash" }, finish: "glow",
  }, { power: 3, speed: 2, reach: 1 }),
};

export const isSevered = (id: string) => id in SEVERED;

/** Make the Severed known to this session (before a story fight against one is built). */
export function registerSevered(): void {
  for (const c of Object.values(SEVERED)) registerOpponentFighter(c);
}

/** Which story speaker each of the Severed is (story/chapters.ts CAST). */
export const SEVERED_CAST: Readonly<Record<string, string>> = { "c-severedblade": "severed-blade", "c-veshunbound": "vesh" };
