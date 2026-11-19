// Story mode: "The Severed". Each chapter is played as a different hero; its
// fights are acted out in the arena (scenes before, during and after, with the
// camera cutting between shots and the fighters bowing, taunting and posing),
// some fights have a twist (a boss that rises at half health, a time limit, a
// fight begun hurt), now and then the player chooses what to say, and each
// chapter finished earns a title. Progress (fights won, choices made) is kept
// with the rest of the player's progress (progress.story).

import type { ArenaId } from "../world/arenas";
import type { Difficulty } from "../match/difficulty";
import type { Element } from "../core/abilities";

/** Where the camera stands for a line: everyone, both fighters side on, one of them close, or over one's shoulder at the other. */
export type Shot = "wide" | "both" | "hero" | "foe" | "overHero" | "overFoe";
/** What a fighter does on a line (clips every fighter can play; see story/emotes.ts). */
export type Emote = "bow" | "call" | "stomp" | "flip" | "victory";

/**
 * A line of a scene. `who`: "narrator", "hero" (the chapter's hero), "foe" (this
 * fight's opponent), a hero's id, or one of the CAST. `when`: only if a choice
 * made earlier was this option (flag name, option number from 1).
 */
export type Line = { who: string; text: string; shot?: Shot; hero?: Emote; foe?: Emote; when?: { flag: string; is: number } };
/** The player picks what to say; the answer is remembered (flag) and can change later lines and fights. */
export type Choice = { choice: string; flag: string; options: { text: string; reply?: Line[] }[] };
export type Beat = Line | Choice;
export const isChoice = (b: Beat): b is Choice => "choice" in b;

export type Twist =
  /** At this share of the opponent's health: a scene, then they rise again, harder (damage x, health back). */
  | { kind: "rage"; at: number; beats: Beat[]; damage: number; heal: number }
  /** At this share of the opponent's health: a scene, then the fight goes on. */
  | { kind: "interrupt"; at: number; beats: Beat[] }
  /** The round is this many seconds. */
  | { kind: "timeLimit"; seconds: number }
  /** The hero starts with this share of their health. */
  | { kind: "hurt"; share: number };

export type StoryFight = {
  id: string;
  title: string;
  /** Who you fight: a hero's id, or one of the Severed (story/severed.ts). */
  opponent: string;
  arena: ArenaId;
  difficulty: Difficulty;
  /** Acted before the fight. */
  intro: readonly Beat[];
  /** Acted after a win. */
  outro: readonly Beat[];
  twists?: readonly Twist[];
};

export type Chapter = {
  id: string;
  number: number;
  title: string;
  /** The hero the chapter is played as. */
  hero: string;
  blurb: string;
  fights: readonly StoryFight[];
  /** The title the chapter earns (a challenge, see progress/challenges.ts). */
  reward: { title: string };
  /** Not playable yet: the hero is still being made (`preview`: how their card shows until they join the roster). */
  comingSoon?: boolean;
  preview?: { name: string; element: Element; portrait: string };
};

/** Speakers who are not heroes. */
export const CAST: Record<string, { name: string; portrait: string; colour: string }> = {
  narrator: { name: "", portrait: "", colour: "#c9c2b0" },
  vesh: { name: "Vesh", portrait: "/portraits/severed.svg", colour: "#9b6bff" },
  "severed-blade": { name: "Severed Blade", portrait: "/portraits/severed.svg", colour: "#8a8f99" },
  elder: { name: "Elder Oma", portrait: "", colour: "#e3c27a" },
};

/** The master of each element. */
export const MASTER_OF: Record<Element, string> = { fire: "kael", water: "lian", earth: "toren", air: "aera" };

export const CHAPTERS: readonly Chapter[] = [
  {
    id: "s1",
    number: 1,
    title: "Ashes at the Gathering",
    hero: "kenzo",
    blurb:
      "Kenzo walks out of the eastern hills with a karate no school teaches and a letter from a father he never met. Once a year the Four Schools meet at the Convergence for the Gathering, and he means to be taken in. He arrives on the night the Severed come.",
    reward: { title: "Ember of the Gathering" },
    fights: [
      {
        id: "stone-gate", title: "The Stone Gate", opponent: "toren", arena: "cliff-temple", difficulty: "easy",
        intro: [
          { who: "narrator", text: "The road to the Convergence climbs past the earth temple. Its gate has stood for four hundred years, and so, it seems, has its keeper.", shot: "wide" },
          { who: "toren", text: "Another one. Every year they come up this road thinking the gate is made of wood.", shot: "foe", foe: "stomp" },
          { who: "hero", text: "I'm not here to break your gate. I'm here to walk through it.", shot: "hero" },
          { who: "toren", text: "Then plant your feet, boy. Nobody walks past stone. You go through it, or you go home.", shot: "overHero" },
          {
            choice: "Toren asks what brings him up the mountain.", flag: "kenzo-why",
            options: [
              { text: "\"To become the strongest of the four schools.\"", reply: [{ who: "toren", text: "Strongest. Hah. The mountain has heard that one before. It is still standing.", shot: "foe" }] },
              { text: "\"My father trained here. I want to know what he knew.\"", reply: [{ who: "toren", text: "...Your father. Then you'll want to stay on your feet long enough to ask about him.", shot: "foe" }] },
            ],
          },
        ],
        outro: [
          { who: "toren", text: "Hm. You hit like a closed door. Straight, and all at once.", shot: "foe" },
          { who: "toren", text: "There was a man who fought like that, years ago. Go on down to the lake. Lian will make you pay for every step.", shot: "both", foe: "bow", hero: "bow" },
        ],
      },
      {
        id: "thin-ice", title: "Thin Ice", opponent: "lian", arena: "frozen-lake", difficulty: "easy",
        twists: [{ kind: "timeLimit", seconds: 60 }],
        intro: [
          { who: "narrator", text: "The lake below the pass has frozen early. The water school trains on it anyway, and the ice groans under every step.", shot: "wide" },
          { who: "lian", text: "The ice gives way in a minute. Win before it does, or swim back to the hills.", shot: "foe", foe: "call" },
          { who: "hero", text: "A minute is plenty.", shot: "hero" },
          { who: "lian", text: "They all say that. Water doesn't argue. It just waits for you to be wrong.", shot: "overHero" },
        ],
        outro: [
          { who: "lian", text: "You don't flow. You stop, and then you strike. It shouldn't work against water.", shot: "foe" },
          { who: "lian", text: "It did. The fire school is next, and their master has been in a foul mood all week. Something about the Gathering.", shot: "both" },
        ],
      },
      {
        id: "fire-meets-fire", title: "Fire Meets Fire", opponent: "kael", arena: "ember-caldera", difficulty: "medium",
        twists: [{
          kind: "interrupt", at: 0.5,
          beats: [
            { who: "kael", text: "Wait. That punch. You hold it, and the fire waits with you.", shot: "foe" },
            { who: "kael", text: "Only one man ever struck like that. He left the fire school fifteen years ago and never came back.", shot: "overFoe" },
            { who: "hero", text: "Then you knew my father. Finish this, and then you tell me everything.", shot: "hero" },
          ],
        }],
        intro: [
          { who: "narrator", text: "The fire school trains where the mountain still burns.", shot: "wide" },
          { who: "kael", text: "Toren and Lian let you through. I'm not them. Fire doesn't give, it takes.", shot: "foe", foe: "victory" },
          { who: "hero", text: "Then take it. If you can.", shot: "hero", hero: "bow", when: { flag: "kenzo-why", is: 1 } },
          { who: "hero", text: "I didn't come to take anything from you. Only to learn.", shot: "hero", hero: "bow", when: { flag: "kenzo-why", is: 2 } },
        ],
        outro: [
          { who: "kael", text: "Your father was Daichi. The best of us, and the most stubborn. He went east to find a way of fighting no one could cut off.", shot: "foe" },
          { who: "kael", text: "Cut off. That's what he kept saying. As if he knew something we didn't.", shot: "overFoe" },
          { who: "kael", text: "The Gathering starts at dusk. Stand with the fire school tonight. You've earned that much.", shot: "both", foe: "bow", hero: "bow" },
        ],
      },
      {
        id: "gathering-falls", title: "The Gathering Falls", opponent: "c-severedblade", arena: "ring", difficulty: "medium",
        twists: [{ kind: "hurt", share: 0.6 }],
        intro: [
          { who: "narrator", text: "At dusk the four schools meet in the ring of the Convergence. The elder lifts her lamp to open the Gathering, and every lamp in the ring goes out at once.", shot: "wide" },
          { who: "elder", text: "Who opened the eastern gate? That gate is sealed from the inside!", shot: "wide" },
          { who: "narrator", text: "Masked fighters pour over the walls. Where their hooked blades touch a bender, the element goes dead in their hands. A blade catches Kenzo across the ribs before he sees it coming.", shot: "both" },
          { who: "severed-blade", text: "Your fire is borrowed, student. We're only here to give it back to the world.", shot: "foe", foe: "call" },
          { who: "hero", text: "It isn't borrowed. I trained for every spark of it.", shot: "hero" },
        ],
        outro: [
          { who: "severed-blade", text: "Keep it, then. She'll take it from you herself.", shot: "foe" },
          { who: "narrator", text: "The masked fighter falls back into the dark. At the far side of the ring, the master of the water school is on her knees, and the water around her will not move.", shot: "wide" },
        ],
      },
      {
        id: "the-unbound", title: "The Unbound", opponent: "c-veshunbound", arena: "ring", difficulty: "hard",
        twists: [{
          kind: "rage", at: 0.5, damage: 1.35, heal: 0.25,
          beats: [
            { who: "vesh", text: "Enough. Do you feel that? The water I took from your lake master. It never wanted her.", shot: "foe", foe: "call" },
            { who: "vesh", text: "Let me show you what an element does when nobody owns it.", shot: "overHero" },
            { who: "narrator", text: "The stolen water boils up around her, wild and cold. She comes on faster, and harder.", shot: "wide" },
          ],
        }],
        intro: [
          { who: "narrator", text: "In the middle of the ring stands a woman with no mask, Lian's water curling round her arms as if it had always been hers.", shot: "wide" },
          { who: "vesh", text: "I am Vesh. Benders call us the Severed. We call ourselves the honest ones.", shot: "foe", foe: "bow" },
          { who: "vesh", text: "The elements were never yours. You took them from the world, one student at a time. Tonight we start taking them back.", shot: "overHero" },
          { who: "hero", text: "Then you start with me.", shot: "hero", when: { flag: "kenzo-why", is: 1 } },
          { who: "hero", text: "My father spent his life looking for a way to fight you. I'll finish what he started.", shot: "hero", when: { flag: "kenzo-why", is: 2 } },
          { who: "vesh", text: "Daichi's son. Of course. He was very nearly one of us, you know.", shot: "foe" },
        ],
        outro: [
          { who: "vesh", text: "Strong. He'd have been proud. It won't matter.", shot: "foe" },
          { who: "narrator", text: "Before Kenzo can close the distance, Vesh is behind Kael. One touch of her hooked blade, and the fire master's flame gutters out like a candle.", shot: "wide" },
          { who: "kael", text: "Kenzo... the gate. Someone opened it from inside. One of our own let them in.", shot: "both" },
          { who: "vesh", text: "Find out who, Daichi's son. It will hurt more than anything I could do to you.", shot: "foe", foe: "flip" },
          { who: "narrator", text: "And the Severed are gone, with the fire of the fire school's master, and the water of the water school's. Chapter 1 complete.", shot: "wide" },
        ],
      },
    ],
  },
  {
    id: "s2", number: 2, title: "The Burning Trail", hero: "rin", comingSoon: true, reward: { title: "Trailblazer" },
    preview: { name: "Rin", element: "fire", portrait: "/portraits/rin.jpg" },
    blurb: "Kael's student Rin will not wait for the masters to decide anything. With her master's fire gone, she follows the Severed's trail down the mountain, alone, and faster than is wise.",
    fights: [],
  },
  {
    id: "s3", number: 3, title: "The Dancer's Debt", hero: "zhara", comingSoon: true, reward: { title: "Unbroken Flame" },
    preview: { name: "Zhara", element: "fire", portrait: "/portraits/zhara.jpg" },
    blurb: "Zhara owes the Severed a debt she has never told anyone about. When they come for her, she has to decide which side of it she is on.",
    fights: [],
  },
];

export const chapterById = (id: string) => CHAPTERS.find((c) => c.id === id);

/** The name a speaker goes by in a fight (hero and foe resolved by the caller). */
export function castName(who: string): string | undefined {
  return CAST[who]?.name;
}

/** The lines of a scene that apply, given the choices made (a flag's value is its option number from 1). */
export function visibleBeats(beats: readonly Beat[], flags: Readonly<Record<string, number>>): Beat[] {
  return beats.filter((b) => isChoice(b) || !b.when || flags[b.when.flag] === b.when.is);
}

/** The story's choices made so far, from the player's story progress (kept as "flag:<name>" entries). */
export function flagsOf(story: Readonly<Record<string, number>>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(story)) if (k.startsWith("flag:")) out[k.slice(5)] = v;
  return out;
}
