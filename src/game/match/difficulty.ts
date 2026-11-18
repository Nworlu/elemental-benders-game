// How the CPU fights at each difficulty. Every number is something a player
// can feel: how fast it reacts, how often it dodges, how long its combos run,
// how long it rests between them, and how hard it hits.

export type Difficulty = "easy" | "medium" | "hard" | "impossible";

export type CpuProfile = {
  label: string;
  blurb: string;
  /** Delay before it reacts to your attack or shot. */
  reactMs: number;
  /** Chance it dodges an attack it sees coming. */
  evade: number;
  /** Chance it tries to parry a strike instead, and how far off its timing can be (ms). */
  parry: number;
  parryError: number;
  /** Most presses in one combo. */
  comboMax: number;
  /** Time between presses inside a combo. */
  pressGapMs: number;
  /** Rest after a combo before it attacks again: [min, max]. */
  restMs: readonly [number, number];
  /** Chance a combo uses the heavy chain instead of the light one. */
  heavyChance: number;
  /** Chance per decision to throw shots from range. */
  shotChance: number;
  /** Chance per decision to use its special (E) when in reach. */
  specialChance: number;
  /** Chance per decision to fire its ultimate once charged. */
  ultChance: number;
  /** Its damage is scaled by this. */
  damageMul: number;
  /** How quickly it turns to face you (radians per second, roughly). */
  turnRate: number;
  /** Chance per decision it hesitates and does nothing for a moment. */
  hesitate: number;
  /** Its health. */
  health: number;
};

export const DIFFICULTIES: Readonly<Record<Difficulty, CpuProfile>> = {
  easy: {
    label: "Easy",
    blurb: "Slow to react, rarely dodges, short combos. Learn the moves.",
    reactMs: 700, evade: 0.06, parry: 0.03, parryError: 220, comboMax: 2, pressGapMs: 380, restMs: [1300, 2300],
    heavyChance: 0.15, shotChance: 0.2, specialChance: 0.12, ultChance: 0.25,
    damageMul: 0.55, turnRate: 3, hesitate: 0.35, health: 240,
  },
  medium: {
    label: "Medium",
    blurb: "Fights back with full combos and dodges now and then.",
    reactMs: 420, evade: 0.2, parry: 0.12, parryError: 140, comboMax: 3, pressGapMs: 300, restMs: [800, 1500],
    heavyChance: 0.3, shotChance: 0.32, specialChance: 0.28, ultChance: 0.6,
    damageMul: 0.8, turnRate: 5, hesitate: 0.14, health: 300,
  },
  hard: {
    label: "Hard",
    blurb: "Quick, aggressive, dodges often and punishes mistakes.",
    reactMs: 230, evade: 0.42, parry: 0.28, parryError: 80, comboMax: 4, pressGapMs: 240, restMs: [380, 900],
    heavyChance: 0.4, shotChance: 0.42, specialChance: 0.45, ultChance: 0.9,
    damageMul: 1, turnRate: 8, hesitate: 0.04, health: 330,
  },
  impossible: {
    label: "Impossible",
    blurb: "Reads every move, dodges almost everything, hits harder. Good luck.",
    reactMs: 110, evade: 0.75, parry: 0.5, parryError: 35, comboMax: 5, pressGapMs: 200, restMs: [150, 450],
    heavyChance: 0.45, shotChance: 0.5, specialChance: 0.6, ultChance: 1,
    damageMul: 1.3, turnRate: 14, hesitate: 0, health: 380,
  },
};

export const DIFFICULTY_ORDER: readonly Difficulty[] = ["easy", "medium", "hard", "impossible"];
