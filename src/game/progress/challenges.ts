// Challenges: goals that pay bonus experience once, and some of them a title.
// Most add up across matches ("land 25 specials"); a few are one match ("win a
// round without being touched"). Each one says how a finished match moves its
// count on.

import type { Element } from "../core/abilities";
import { ARENAS } from "../world/arenas";
import type { Progress } from "./progress";
import { CHAPTERS } from "../story/chapters";

/** What the player did in one finished match (matchStats.ts records it). */
export type MatchStats = {
  fighterId: string;
  element: Element;
  /** A fighter the player made in the creator. */
  custom: boolean;
  arena: string;
  /** The CPU's difficulty; undefined online. */
  difficulty?: string;
  online: boolean;
  result: "win" | "lose" | "draw";
  roundsWon: number;
  roundsLost: number;
  /** Rounds won without losing any health. */
  flawlessRounds: number;
  /** Rounds won with under a tenth of the health left. */
  clutchRounds: number;
  /** Lost the first round. */
  lostFirstRound: boolean;
  /** Hits landed (each blow, shot or wave that connected). */
  hits: number;
  /** Specials (E) that connected, ultimates (R) that connected, and shots (Q) that hit. */
  specials: number;
  ultimates: number;
  shots: number;
  /** Attacks parried and blocked. */
  parries: number;
  blocks: number;
  /** Health lost, in all. */
  damageTaken: number;
  /** A story fight: which chapter and fight, and whether it is the chapter's last. */
  story?: { chapter: string; fight: number; last: boolean; flags?: Readonly<Record<string, number>> };
};

export type Challenge = {
  id: string;
  name: string;
  /** What to do, as the progress screen says it. */
  detail: string;
  goal: number;
  /** Bonus experience when it is done. */
  xp: number;
  /** The count after this match (`was` is the count before it). */
  count: (s: MatchStats, p: Progress, was: number) => number;
};

const won = (s: MatchStats) => s.result === "win";
const HARD = ["hard", "impossible"];

export const CHALLENGES: readonly Challenge[] = [
  { id: "first-win", name: "First Victory", detail: "Win a match.", goal: 1, xp: 100, count: (s, _, n) => n + (won(s) ? 1 : 0) },
  { id: "hits-500", name: "Relentless", detail: "Land 500 hits.", goal: 500, xp: 200, count: (s, _, n) => n + s.hits },
  { id: "specials-25", name: "Signature Moves", detail: "Land 25 specials (E).", goal: 25, xp: 150, count: (s, _, n) => n + s.specials },
  { id: "ultimates-10", name: "Unleashed", detail: "Land 10 ultimates (R).", goal: 10, xp: 200, count: (s, _, n) => n + s.ultimates },
  { id: "shots-150", name: "Sharpshooter", detail: "Hit with 150 shots (Q).", goal: 150, xp: 150, count: (s, _, n) => n + s.shots },
  { id: "parries-20", name: "Perfect Timing", detail: "Parry 20 attacks.", goal: 20, xp: 150, count: (s, _, n) => n + s.parries },
  { id: "flawless", name: "Flawless", detail: "Win a round without losing any health.", goal: 1, xp: 200, count: (s, _, n) => n + s.flawlessRounds },
  { id: "clutch", name: "By a Thread", detail: "Win a round with under a tenth of your health left.", goal: 1, xp: 150, count: (s, _, n) => n + s.clutchRounds },
  { id: "comeback", name: "Comeback", detail: "Win a match after losing the first round.", goal: 1, xp: 200, count: (s, _, n) => n + (won(s) && s.lostFirstRound ? 1 : 0) },
  { id: "hard-5", name: "Tested", detail: "Win 5 matches against the CPU on Hard or Impossible.", goal: 5, xp: 250, count: (s, _, n) => n + (won(s) && !s.online && HARD.includes(s.difficulty ?? "") ? 1 : 0) },
  { id: "impossible", name: "The Impossible", detail: "Beat the CPU on Impossible.", goal: 1, xp: 400, count: (s, _, n) => n + (won(s) && !s.online && s.difficulty === "impossible" ? 1 : 0) },
  { id: "all-arenas", name: "Wanderer", detail: `Win in every arena (${ARENAS.length}).`, goal: ARENAS.length, xp: 300, count: (_, p) => p.arenasWon.filter((a) => ARENAS.some((x) => x.id === a)).length },
  { id: "all-elements", name: "Elementalist", detail: "Win with a fighter of each element.", goal: 4, xp: 300, count: (_, p) => p.elementsWon.length },
  { id: "own-fighter", name: "Self-Made", detail: "Win with a fighter you made.", goal: 1, xp: 150, count: (s, _, n) => n + (won(s) && s.custom ? 1 : 0) },
  { id: "story-ch1", name: "The Four Schools", detail: "Finish chapter 1 of the story.", goal: 1, xp: 400, count: (s, _, n) => n + (won(s) && s.story?.chapter === "ch1" && s.story.last ? 1 : 0) },
  { id: "online-3", name: "Rival", detail: "Win 3 online matches.", goal: 3, xp: 250, count: (s, _, n) => n + (won(s) && s.online ? 1 : 0) },
  // Each chapter of the story, finished (its title is the reward: progress/unlocks.ts).
  ...CHAPTERS.filter((c) => !c.comingSoon).map((c): Challenge => ({
    id: `story-${c.id}`, name: c.title, detail: `Finish chapter ${c.number} of the story.`, goal: 1, xp: 400,
    count: (s, _, n) => n + (won(s) && s.story?.chapter === c.id && s.story.last ? 1 : 0),
  })),
];

export const challengeById = (id: string) => CHALLENGES.find((c) => c.id === id);
