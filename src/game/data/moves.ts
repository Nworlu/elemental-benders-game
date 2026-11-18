// Kael's fire moves, each with its animation attached.
//
// The numbers (damage, timing, reach) live in core/abilities.ts. The strikes'
// motion-capture cuts live in animation/combatCuts.ts. This file joins the two,
// so a move is one self-contained piece of data: a style or a character can
// carry it around (or replace it with a move of their own) with no other lookup.

import { CUTS, CUT_FILES, CUT_LIMBS } from "../animation/combatCuts";
import type { Ability, AnimCut, Limb } from "../core/abilities";

const cuts = CUTS as Record<string, { file: keyof typeof CUT_FILES; start: number; peak: number; end: number; hips?: "clamp" | "pin" }>;
const limbs = CUT_LIMBS as Record<string, Limb>;

/** Attach the animation cut and fire limb that go with this move id. */
export function withCut<T extends Ability>(a: T, fx?: Ability["fx"]): T {
  const cut = cuts[a.id];
  const limb = limbs[a.id];
  const anim: AnimCut | undefined = cut
    ? { file: CUT_FILES[cut.file], start: cut.start, peak: cut.peak, end: cut.end, ...(cut.hips ? { hips: cut.hips } : {}) }
    : undefined;
  return { ...a, ...(anim ? { anim } : {}), ...(limb ? { limb: { ...limb } } : {}), ...(fx ? { fx } : {}) };
}

export const withCuts = <T extends Ability>(list: readonly T[]): T[] => list.map((a) => withCut(a));
