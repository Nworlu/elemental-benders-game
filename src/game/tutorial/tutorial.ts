// The first-time tutorial: a guided training session with one dummy. Each step
// is done when the player has actually done it (moved, landed a combo, blocked
// a blow...), checked every frame by TutorialDirector and by the hit events.
// For the guard and parry steps the dummy strikes back: it winds up (a flash
// and a countdown), then hits the player through the normal hit pipeline, so
// guarding and parrying work exactly as in a fight.

import { useSyncExternalStore } from "react";

export type StepId = "move" | "jump" | "combo" | "heavy" | "guard" | "parry" | "special" | "shots" | "ultimate";

export type TutorialStep = {
  id: StepId;
  title: string;
  /** What to do; keys in [brackets] are drawn as key caps. */
  how: string;
  /** The same for a controller, where it is more than the names of the keys that change. */
  howPad?: string;
  /** How many times (hits, blocks...) it takes. */
  goal: number;
};

export const STEPS: readonly TutorialStep[] = [
  { id: "move", title: "Move", how: "Walk with [W] [A] [S] [D] and look around with the mouse. Hold [Shift] to run.", howPad: "Walk with the [left stick] and look around with the [right stick]. Click the left stick ([Shift]) to run.", goal: 1 },
  { id: "jump", title: "Jump", how: "Jump with [Space]. Tap it again in the air to flip.", goal: 1 },
  { id: "combo", title: "Combo", how: "Walk up to the dummy and press [Left click] again and again: each press is the next hit of a combo.", goal: 4 },
  { id: "heavy", title: "Heavy combo", how: "[Right click] is your heavy combo: slower, harder hits. Land two.", goal: 2 },
  { id: "guard", title: "Guard", how: "The dummy will strike. Face it and hold [V] when it flashes: you take far less from a blow you block.", goal: 2 },
  { id: "parry", title: "Parry", how: "Now tap [V] just as it strikes, not before: a parry stops the blow dead and leaves the attacker open.", goal: 1 },
  { id: "special", title: "Special", how: "[E] is your special technique. Use it on the dummy.", goal: 1 },
  { id: "shots", title: "Shots", how: "[Q] throws your element at range. Hit the dummy from a distance.", goal: 2 },
  { id: "ultimate", title: "Ultimate", how: "Landing hits fills your meter; when it is full, [R] unleashes your ultimate. It is full now: use it.", goal: 1 },
];

export type TutorialState = {
  /** The step being taught (STEPS.length when it is all done). */
  step: number;
  /** How far the current step has come (toward its goal). */
  count: number;
  /** The dummy's next strike (performance.now() ms), while a step needs it; 0 otherwise. */
  strikeAt: number;
};

let state: TutorialState = { step: 0, count: 0, strikeAt: 0 };
const listeners = new Set<() => void>();
function set(p: Partial<TutorialState>): void {
  state = { ...state, ...p };
  for (const l of listeners) l();
}
export const getTutorial = () => state;
export function useTutorial(): TutorialState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    getTutorial,
    getTutorial,
  );
}

export const currentStep = (): TutorialStep | undefined => STEPS[state.step];
export const tutorialDone = () => state.step >= STEPS.length;

export function resetTutorial(): void {
  set({ step: 0, count: 0, strikeAt: 0 });
}

/** The current step moved on by `n` (it completes at its goal, and the next begins). */
export function progress(id: StepId, n = 1): void {
  const s = currentStep();
  if (!s || s.id !== id) return;
  const count = state.count + n;
  if (count >= s.goal) {
    set({ step: state.step + 1, count: 0, strikeAt: 0 });
    if (state.step >= STEPS.length) markTutorialSeen();
  } else {
    set({ count });
  }
}

/** Skip the step being taught (from the panel). */
export function skipStep(): void {
  if (state.step < STEPS.length) set({ step: state.step + 1, count: 0, strikeAt: 0 });
  if (state.step >= STEPS.length) markTutorialSeen();
}

export function setStrikeAt(t: number): void {
  if (state.strikeAt !== t) set({ strikeAt: t });
}

// --- whether this player has seen it (offered on the title screen until then) --------------------

const SEEN_KEY = "elemental-benders.tutorial-seen";
export function tutorialSeen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
}
export function markTutorialSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, "1");
  } catch {
    // not remembered
  }
}
