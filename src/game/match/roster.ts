// The fighters on the select screen. A character's moves come from its kit
// (data/characters.ts or public/characters/<id>.json); this is only what the
// menus show.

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
];

export const ELEMENT_COLOUR: Readonly<Record<Element, string>> = {
  fire: "#e0532f",
  water: "#3a8fd6",
  earth: "#6f9a46",
  air: "#e3b85c",
};

export function rosterEntry(id: string): RosterEntry | undefined {
  return ROSTER.find((r) => r.id === id);
}
