// Story mode: chapters of scripted fights, each with a scene before it and the
// master's word after. The hero is the player's own fighter (or one of the four).
// Progress through a chapter is kept with the rest of the player's progress
// (progress.story), and clearing a chapter is a challenge with its own title.

import type { ArenaId } from "../world/arenas";
import type { Difficulty } from "../match/difficulty";
import type { Element } from "../core/abilities";

export type Line = { speaker: string; text: string };

export type StoryFight = {
  id: string;
  title: string;
  /** Who you fight: a hero's id, or "own-master" (the master of the player's own element). */
  opponent: string;
  arena: ArenaId;
  difficulty: Difficulty;
  before: readonly Line[];
  /** Said after a win. */
  after: readonly Line[];
};

export type Chapter = {
  id: string;
  number: number;
  title: string;
  /** What the chapter is, on its page. */
  blurb: string;
  fights: readonly StoryFight[];
};

/** The master of each element (for the chapter's last fight, against your own school). */
export const MASTER_OF: Record<Element, string> = { fire: "kael", water: "lian", earth: "toren", air: "aera" };

export const CHAPTERS: readonly Chapter[] = [
  {
    id: "ch1",
    number: 1,
    title: "The Four Schools",
    blurb:
      "Four schools of the elements keep their peaks around the Convergence, and once a year they meet there for the Gathering. You have come a long way to be taken in. Each master must say yes, and none of them will just say it.",
    fights: [
      {
        id: "stone-gate", title: "The Stone Gate", opponent: "toren", arena: "cliff-temple", difficulty: "easy",
        before: [
          { speaker: "Narrator", text: "The path to the Convergence climbs past the temple of the earth school, and its gate is never left unguarded." },
          { speaker: "Toren", text: "Every student comes through this gate. Few come through it standing. Show me your footing." },
        ],
        after: [{ speaker: "Toren", text: "Rooted. Good. The water school is next, on the lake below the pass. Lian will not be as patient as stone." }],
      },
      {
        id: "thin-ice", title: "Thin Ice", opponent: "lian", arena: "frozen-lake", difficulty: "easy",
        before: [
          { speaker: "Narrator", text: "The lake has frozen early this year. The water school trains on it anyway." },
          { speaker: "Lian", text: "You fight like the mountain taught you. Out here the ground moves under you. Keep up." },
        ],
        after: [{ speaker: "Lian", text: "You bent with it instead of breaking. Aera is waiting in the bamboo, if you can find her." }],
      },
      {
        id: "bamboo-wind", title: "Wind in the Bamboo", opponent: "aera", arena: "bamboo-grove", difficulty: "medium",
        before: [
          { speaker: "Narrator", text: "Something laughs high in the bamboo, and the stems sway though there is no wind." },
          { speaker: "Aera", text: "Over here! No, here. You have to catch me first!" },
        ],
        after: [{ speaker: "Aera", text: "Fine, fine, you're quick. Kael will want to see that for himself. He always does." }],
      },
      {
        id: "caldera", title: "Into the Caldera", opponent: "kael", arena: "ember-caldera", difficulty: "medium",
        before: [
          { speaker: "Narrator", text: "The fire school trains where the mountain still burns." },
          { speaker: "Kael", text: "Three masters said yes. I'm not the others. Fire doesn't give, it takes." },
        ],
        after: [{ speaker: "Kael", text: "...You held. That's rare. One more test, and it isn't mine to give." }],
      },
      {
        id: "convergence", title: "The Convergence", opponent: "own-master", arena: "ring", difficulty: "hard",
        before: [
          { speaker: "Narrator", text: "At the Convergence the four masters stand at the four pillars. One of them steps down: the master of your own element." },
          { speaker: "Master", text: "Everything the others taught you, bring it here. Your own school asks the most of you." },
        ],
        after: [
          { speaker: "Narrator", text: "The four masters bow, and the Gathering opens with your name among the students of the Four Schools." },
          { speaker: "Narrator", text: "Chapter 1 complete." },
        ],
      },
    ],
  },
];

export const chapterById = (id: string) => CHAPTERS.find((c) => c.id === id);

/** Who a story fight is against, for a hero of this element (the last fight is against your own school's master). */
export function opponentFor(f: StoryFight, element: Element): string {
  return f.opponent === "own-master" ? MASTER_OF[element] : f.opponent;
}

/** The name a line's speaker goes by ("Master" is the opponent of the fight). */
export function speakerName(line: Line, opponentName: string): string {
  return line.speaker === "Master" ? opponentName : line.speaker;
}
