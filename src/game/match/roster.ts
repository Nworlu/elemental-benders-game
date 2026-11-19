// The fighters on the select screen. A character's moves come from its kit
// (data/characters.ts or public/characters/<id>.json); this is only what the
// menus show.

import { BODIES } from "../custom/bodies";
import { isCustomId } from "../custom/customCharacter";
import { getCustomFighter } from "../custom/customRegistry";
import { STYLES } from "../data/styles";

export type Element = "fire" | "water" | "earth" | "air";

export type RosterEntry = {
  id: string;
  name: string;
  element: Element;
  style: string;
  portrait: string;
  tagline: string;
  /** False while the character's moves are still being built. */
  ready: boolean;
  /** A player-made fighter. */
  custom?: boolean;
};

export const ROSTER: readonly RosterEntry[] = [
  {
    id: "kael", name: "Kael", element: "fire", style: "Northern Shaolin", portrait: "/portraits/kael.jpg",
    tagline: "Long, snapping strikes that throw fire. Flies on jets of flame.", ready: true,
  },
  {
    id: "lian", name: "Lian", element: "water", style: "Tai Chi", portrait: "/portraits/lian.jpg",
    tagline: "Flowing palms that bend water from pools and freeze it into ice.", ready: true,
  },
  {
    id: "toren", name: "Toren", element: "earth", style: "Hung Gar", portrait: "/portraits/toren.jpg",
    tagline: "Rooted stances and crushing blows. Tears stone out of the ground.", ready: true,
  },
  {
    id: "aera", name: "Aera", element: "air", style: "Baguazhang", portrait: "/portraits/aera.jpg",
    tagline: "Circling, evasive and never still. Gusts, spinning kicks, a double jump and a tornado.", ready: true,
  },
  // The new heroes, a row at a time in element order (fire, water, earth, air), so
  // each column of the select screen is one element.
  {
    id: "kenzo", name: "Kenzo", element: "fire", style: "Karate", portrait: "/portraits/kenzo.jpg",
    tagline: "Still, then explosive. Hold heavy to charge a kime punch that breaks any guard.", ready: true,
  },
  {
    id: "mei", name: "Mei", element: "water", style: "Wing Chun", portrait: "/portraits/mei.jpg",
    tagline: "Chain punches down the centre line with water riding them, a trapping hand, rings and spouts of water.", ready: true,
  },
  {
    id: "rin", name: "Rin", element: "fire", style: "Muay Thai", portrait: "/portraits/rin.jpg",
    tagline: "Eight limbs, burning: elbows and knees that set the ground alight, walls and rings of fire.", ready: true,
  },
  {
    id: "isen", name: "Isen", element: "water", style: "Aikido", portrait: "/portraits/isen.jpg",
    tagline: "Calm and patient: turns your blows aside, sends your shots back, and answers with water and ice.", ready: true,
  },
  {
    id: "zhara", name: "Zhara", element: "fire", style: "Kalaripayattu", portrait: "/portraits/zhara.jpg",
    tagline: "The fire dancer: leaping kicks, a cape spin that sends shots back, rings of flame where she lands.", ready: true,
  },
];

/** The four masters, one per element: the faces of the title screen. */
export const MASTERS: readonly RosterEntry[] = ROSTER.slice(0, 4);

export const ELEMENT_COLOUR: Readonly<Record<Element, string>> = {
  fire: "#e0532f",
  water: "#3a8fd6",
  earth: "#6f9a46",
  air: "#e3b85c",
};

/** A fighter's card, a built-in one or a player-made one (shown with its element's emblem). */
export function rosterEntry(id: string): RosterEntry | undefined {
  if (!isCustomId(id)) return ROSTER.find((r) => r.id === id);
  const c = getCustomFighter(id);
  if (!c) return undefined;
  return {
    id: c.id, name: c.name, element: c.element, style: STYLES[c.style]?.name ?? c.style, portrait: `/emblems/${c.element}.svg`,
    tagline: `A ${BODIES[c.look.body].name.toLowerCase()} ${c.element} bender of your own making.`, ready: true, custom: true,
  };
}
