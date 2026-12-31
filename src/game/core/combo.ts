import { COMBO_WINDOW_MS, totalMs } from "./abilities";
import type { Ability, MeleeAbility } from "./abilities";

// Combo chaining: pressing attack again soon after a step ends continues the
// string; waiting too long (or finishing it) starts over.

export type ComboState = {
  /** Index of the step last used, or -1 for none. */
  readonly step: number;
  /** When that step's recovery ends. */
  readonly endsAtMs: number;
};

export const freshCombo: ComboState = { step: -1, endsAtMs: 0 };

/** Which step a press at `nowMs` would perform, or null while the last step is still recovering. */
export function nextStep(state: ComboState, nowMs: number, combo: readonly Ability[]): number | null {
  if (nowMs < state.endsAtMs) return null;
  const inWindow = state.step >= 0 && nowMs <= state.endsAtMs + COMBO_WINDOW_MS;
  if (!inWindow) return 0;
  const next = state.step + 1;
  return next < combo.length ? next : 0;
}

export function performStep(step: number, nowMs: number, combo: readonly Ability[]): ComboState {
  return { step, endsAtMs: nowMs + totalMs(combo[step]) };
}

/**
 * Give a string of blows its slashes (combat/comboCut.ts): a sweep to the right on
 * the first, one to the left on the second, and a great crescent on the last. It
 * goes by where a blow stands in the string, so any move can be put anywhere.
 */
export function withComboCuts(string: readonly MeleeAbility[]): MeleeAbility[] {
  const last = string.length - 1;
  return string.map((a, i) => {
    const cut: MeleeAbility["cut"] = i === last ? "crescent" : i === 0 ? "leftToRight" : i === 1 ? "rightToLeft" : undefined;
    return cut ? { ...a, cut } : a;
  });
}
