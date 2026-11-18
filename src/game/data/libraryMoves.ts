// Moves that belong to no one martial art: elbows, knees, kicks and a boxer's
// string, cut from their Mixamo clips. Any fighter can be given them (a custom
// fighter's style is drawn partly from here, recast in its element; a hero can
// take one into a combo). Each cut is (start, strike, end) in seconds,
// measured from the clip.

import type { AnimCut, Limb, MeleeAbility } from "../core/abilities";

const L = (f: string) => `/animations/library/${f}.fbx`;
const cut = (file: string, start: number, peak: number, end: number): AnimCut => ({ file, start, peak, end });
const limb = (bone: string, size: number, also?: string): Limb => ({ bone: `mixamorig${bone}`, size, ...(also ? { also: `mixamorig${also}` } : {}) });

/** A library move: written for fire (recast into any element when it is given out). */
function lib(id: string, name: string, damage: number, range: number, radius: number, windupMs: number, recoveryMs: number, anim: AnimCut, l: Limb, o: Partial<MeleeAbility> = {}): MeleeAbility {
  return {
    id, name, element: "fire", kind: "melee", damage, range, radius, stepSpeed: 1, cooldownMs: 0,
    windupMs, activeMs: 80, recoveryMs, anim, limb: l, blendMs: 120, ...o,
  };
}

// The clips.
const ELBOW = cut(L("elbow-punch"), 0.2, 0.53, 1.1);
const RISING_ELBOW = cut(L("illegal-elbow-punch"), 0.25, 0.6, 1.2);
const KNEE = cut(L("knee-kick-lead"), 0.35, 0.8, 1.4);
const SNAP_KICK = cut(L("mma-kick"), 0.15, 0.53, 1.2);
const SPIN_HEEL = cut(L("spin-kick"), 0.8, 1.67, 2.4); // a jumping spin, the heel at the top
const WHIRL_KICK = cut(L("hurricane-kick"), 0.25, 1.1, 1.8); // four spins
const CLAW = cut(L("mutant-swiping"), 0.7, 1.3, 2.0); // both hands raking down
// A boxer's string (Fist Fight A): jab, cross, a big left hook, then two kicks.
const FF = L("fist-fight-a");
const FF_JAB = cut(FF, 0.45, 0.83, 1.3);
const FF_CROSS = cut(FF, 1.4, 1.83, 2.3);
const FF_HOOK = cut(FF, 2.3, 2.75, 3.15);
const FF_LOW_KICK = cut(FF, 3.15, 3.55, 3.95);
const FF_REAR_KICK = cut(FF, 3.8, 4.07, 4.6);
/** Spell-casting clips, for special techniques (see custom/specials.ts). */
export const CASTS = {
  oneHand: cut(L("cast-1h"), 0.2, 0.6, 1.3), // one hand thrown forward
  twoHand: cut(L("cast-2h"), 0.6, 1.27, 1.9), // both hands raised, then brought down to call it
  groundSlam: cut(L("area-attack-2"), 1.0, 1.8, 2.6), // both hands driven at the ground
} as const;

/** A library move given to a fighter of an element, under an id of its own. */
export function libraryMove(id: string, element: MeleeAbility["element"], as: string, name?: string): MeleeAbility {
  const m = LIBRARY_MOVES.find((x) => x.id === id);
  if (!m) throw new Error(`no library move "${id}"`);
  return { ...m, id: as, element, ...(name ? { name } : {}) };
}

/** The casting clips as moves, for special techniques to be built on (custom/specials.ts). */
export const CAST_MOVES: readonly MeleeAbility[] = [
  lib("lib_cast_1h", "Cast", 18, 2.4, 1.0, 360, 420, CASTS.oneHand, limb("RightHand", 0.55), { stepSpeed: 0 }),
  lib("lib_cast_2h", "Calling", 18, 2.4, 1.0, 480, 460, CASTS.twoHand, limb("RightHand", 0.6, "LeftHand"), { stepSpeed: 0 }),
  lib("lib_ground_slam", "Ground Slam", 18, 2.6, 1.2, 520, 480, CASTS.groundSlam, limb("RightHand", 0.6, "LeftHand"), { stepSpeed: 0 }),
];

export const LIBRARY_MOVES: readonly MeleeAbility[] = [
  lib("lib_elbow", "Elbow Strike", 9, 1.6, 0.75, 260, 300, ELBOW, limb("RightForeArm", 0.4), { stepSpeed: 1.4 }),
  lib("lib_rising_elbow", "Rising Elbow", 10, 1.6, 0.8, 300, 320, RISING_ELBOW, limb("RightForeArm", 0.45)),
  lib("lib_knee", "Knee Strike", 10, 1.6, 0.8, 320, 320, KNEE, limb("LeftLeg", 0.45), { stepSpeed: 1.6 }),
  lib("lib_snap_kick", "Snap Kick", 9, 2.2, 0.85, 260, 320, SNAP_KICK, limb("RightFoot", 0.45)),
  lib("lib_spin_heel", "Spinning Heel", 14, 2.6, 1.2, 520, 420, SPIN_HEEL, limb("RightFoot", 0.6)),
  lib("lib_whirl_kick", "Whirling Kick", 15, 2.7, 1.3, 600, 400, WHIRL_KICK, limb("LeftFoot", 0.6), { cooldownMs: 800 }),
  lib("lib_claw", "Raking Claw", 13, 2.2, 1.1, 420, 420, CLAW, limb("RightHand", 0.55, "LeftHand"), { stepSpeed: 1.2 }),
  lib("lib_quick_jab", "Quick Jab", 6, 1.7, 0.7, 220, 240, FF_JAB, limb("RightHand", 0.4), { stepSpeed: 1.2 }),
  lib("lib_driving_cross", "Driving Cross", 8, 1.8, 0.75, 250, 260, FF_CROSS, limb("RightHand", 0.45), { stepSpeed: 1.4 }),
  lib("lib_looping_hook", "Looping Hook", 11, 1.9, 0.9, 300, 300, FF_HOOK, limb("LeftHand", 0.5)),
  lib("lib_low_kick", "Low Kick", 9, 2.0, 0.85, 280, 280, FF_LOW_KICK, limb("LeftFoot", 0.45)),
  lib("lib_rear_kick", "Rear Kick", 10, 2.2, 0.9, 260, 320, FF_REAR_KICK, limb("RightFoot", 0.5)),
];
