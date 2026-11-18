// Strikes cut out of long motion-capture recordings (Mixamo "Combat" pack,
// made for Mixamo's default character). Times are seconds into each source
// file, found by measuring hand and foot reach and speed:
//   start = the limb begins to move, peak = the strike lands, end = recovered.
// The game plays a cut so that `peak` lands at the end of the ability's
// wind-up, so the numbers in core/abilities.ts and these cuts stay linked
// through (peak - start) / windup.

export type CutId =
  | "ember_dash" | "special_rush" // the dive pose of the jets
  | "fire_jab" | "fire_cross" | "fire_front_kick" | "fire_roundhouse" // Shaolin chain
  | "fire_hook" | "fire_hook2" | "fire_haymaker" | "fire_palm" // Tiger chain
  | "air_strike1" | "air_strike2" | "air_flame_palm" // air chain
  | "special_jab" | "special_cross" | "special_hook" | "special_haymaker" | "special_kick" | "special_finisher" // Ashen Tempest
  | "flame_jab" | "flame_cross" | "flame_round" // flame shot chain (Q)
  | "fwd_kick" | "fwd_haymaker" | "fwd_flykick" // moving forward
  | "back_jab" | "back_hook" | "back_spin" // moving back
  | "side_hook" | "side_cross" | "side_kick" // moving sideways
  | "fire_rising_phoenix" | "fire_jet_strike";

export type Cut = {
  file: string;
  start: number;
  peak: number;
  end: number;
  hips?: "clamp" | "pin";
};

export const CUT_FILES = {
  boxing: "/animations/combat/boxing.fbx",
  roundhouse: "/animations/combat/roundhouse.fbx",
  frontkick: "/animations/combat/frontkick.fbx",
  // Kael's own Mixamo clips (his rig, so they fit exactly)
  jabcross: "/animations/kael/moves/jab-cross.fbx",
  rkick: "/animations/kael/moves/roundhouse-kick.fbx",
  kicking: "/animations/kael/moves/kicking.fbx",
  sweep: "/animations/kael/moves/leg-sweep.fbx",
  flykick: "/animations/kael/moves/flying-kick.fbx",
  dive: "/animations/kael/moves/dive-forward.fbx",
  flipkick: "/animations/kael/moves/flip-kick.fbx", // a backflip with a kick at the top
  shadowboxing: "/animations/combat/shadowboxing.fbx",
  knifefight: "/animations/combat/knifefight.fbx",
  kata: "/animations/combat/kata.fbx",
} as const;

export const CUTS: Record<CutId, Cut & { file: keyof typeof CUT_FILES }> = {
  fire_jab: { file: "jabcross", start: 0.12, peak: 0.38, end: 0.62 },
  fire_cross: { file: "jabcross", start: 0.45, peak: 0.67, end: 1.15 },
  fire_front_kick: { file: "frontkick", start: 3.5, peak: 3.98, end: 4.75 }, // long front kick
  fire_roundhouse: { file: "rkick", start: 0.45, peak: 1.08, end: 1.9 },
  // Directional combos (left mouse + a movement key)
  fwd_kick: { file: "frontkick", start: 3.5, peak: 3.98, end: 4.75 },
  fwd_haymaker: { file: "shadowboxing", start: 6.45, peak: 6.7, end: 7.15 },
  fwd_flykick: { file: "flykick", start: 0.05, peak: 0.42, end: 1.1, hips: "clamp" }, // flying kick (a real leap)
  back_jab: { file: "jabcross", start: 0.12, peak: 0.38, end: 0.62 },
  back_hook: { file: "shadowboxing", start: 6.08, peak: 6.28, end: 6.72 },
  back_spin: { file: "rkick", start: 0.45, peak: 1.08, end: 1.9 },
  side_hook: { file: "shadowboxing", start: 5.55, peak: 5.8, end: 6.3 },
  side_cross: { file: "jabcross", start: 0.45, peak: 0.67, end: 1.15 },
  side_kick: { file: "sweep", start: 0.7, peak: 1.3, end: 2.1 }, // leg sweep
  // Flame shots (Q): the same strikes, but each throws a fireball
  flame_jab: { file: "jabcross", start: 0.12, peak: 0.38, end: 0.62 },
  flame_cross: { file: "jabcross", start: 0.45, peak: 0.67, end: 1.15 },
  flame_round: { file: "rkick", start: 0.45, peak: 1.08, end: 1.9 },
  // Tiger chain (right mouse): quick hooks into a heavy palm
  fire_hook: { file: "shadowboxing", start: 5.55, peak: 5.8, end: 6.3 },
  fire_hook2: { file: "shadowboxing", start: 6.08, peak: 6.28, end: 6.72 },
  fire_haymaker: { file: "shadowboxing", start: 6.45, peak: 6.7, end: 7.15 },
  // The big circle: the arms sweep wide (about 12.1 s) and the hands JOIN in front of the chest at
  // about 12.65 s, where the great flame is released.
  fire_palm: { file: "kata", start: 11.85, peak: 12.65, end: 13.2 },
  // Air chain (left mouse while airborne)
  air_strike1: { file: "shadowboxing", start: 16.92, peak: 17.17, end: 17.65 },
  air_strike2: { file: "shadowboxing", start: 19.42, peak: 19.67, end: 20.15 },
  // (in the air he strikes with his hands only: the kata's two-handed palm push)
  air_flame_palm: { file: "kata", start: 11.85, peak: 12.65, end: 13.2 },
  // Ashen Tempest: the same moves, played fast
  special_jab: { file: "jabcross", start: 0.12, peak: 0.38, end: 0.62 },
  special_cross: { file: "jabcross", start: 0.45, peak: 0.67, end: 1.15 },
  special_hook: { file: "shadowboxing", start: 5.55, peak: 5.8, end: 6.3 },
  special_haymaker: { file: "shadowboxing", start: 6.45, peak: 6.7, end: 7.15 },
  special_kick: { file: "frontkick", start: 3.5, peak: 3.98, end: 4.75 },
  special_finisher: { file: "flipkick", start: 0.45, peak: 1.0, end: 1.75, hips: "clamp" }, // crouch, flip, kick at the top, land
  // The jets: the horizontal part of a dive, hips held at standing height
  ember_dash: { file: "dive", start: 0.45, peak: 0.6, end: 0.88, hips: "pin" },
  special_rush: { file: "dive", start: 0.45, peak: 0.6, end: 0.88, hips: "pin" },
  // Specials
  fire_rising_phoenix: { file: "kicking", start: 0.9, peak: 1.83, end: 2.7, hips: "clamp" }, // a rising kick
  fire_jet_strike: { file: "knifefight", start: 10.7, peak: 10.92, end: 11.45 }, // lunging thrust
};

export const CUT_IDS = Object.keys(CUTS) as CutId[];

export function isCutId(id: string): id is CutId {
  return id in CUTS;
}

/** Playback speed that lands the strike at the end of the wind-up. */
export function cutTimeScale(id: CutId, windupMs: number): number {
  const c = CUTS[id];
  return (c.peak - c.start) / (windupMs / 1000);
}

/** The limb that trails fire during each strike, and how big its flames are. */
/** `also`: a second limb that carries fire too, and the muzzle is midway between the two. */
export const CUT_LIMBS: Partial<Record<CutId, { bone: string; also?: string; size: number }>> = {
  fire_jab: { bone: "mixamorigLeftHand", size: 0.36 },
  fire_cross: { bone: "mixamorigRightHand", size: 0.4 },
  fire_front_kick: { bone: "mixamorigRightFoot", size: 0.5 },
  fire_roundhouse: { bone: "mixamorigRightFoot", size: 0.55 },
  fwd_kick: { bone: "mixamorigRightFoot", size: 0.55 },
  fwd_haymaker: { bone: "mixamorigRightHand", size: 0.5 },
  fwd_flykick: { bone: "mixamorigRightFoot", size: 0.65 },
  back_jab: { bone: "mixamorigLeftHand", size: 0.4 },
  back_hook: { bone: "mixamorigLeftHand", size: 0.4 },
  back_spin: { bone: "mixamorigRightFoot", size: 0.55 },
  side_hook: { bone: "mixamorigRightHand", size: 0.4 },
  side_cross: { bone: "mixamorigRightHand", size: 0.44 },
  side_kick: { bone: "mixamorigRightFoot", size: 0.5 },
  flame_jab: { bone: "mixamorigLeftHand", size: 0.4 },
  flame_cross: { bone: "mixamorigRightHand", size: 0.44 },
  flame_round: { bone: "mixamorigRightFoot", size: 0.7 },
  fire_hook: { bone: "mixamorigRightHand", size: 0.38 },
  fire_hook2: { bone: "mixamorigLeftHand", size: 0.38 },
  fire_haymaker: { bone: "mixamorigRightHand", size: 0.48 },
  fire_palm: { bone: "mixamorigRightHand", also: "mixamorigLeftHand", size: 0.6 },
  fire_rising_phoenix: { bone: "mixamorigRightHand", size: 0.6 },
  fire_jet_strike: { bone: "mixamorigRightHand", size: 0.55 },
  air_strike1: { bone: "mixamorigRightHand", size: 0.4 },
  air_strike2: { bone: "mixamorigLeftHand", size: 0.4 },
  air_flame_palm: { bone: "mixamorigRightHand", also: "mixamorigLeftHand", size: 0.6 },
  special_jab: { bone: "mixamorigLeftHand", size: 0.5 },
  special_cross: { bone: "mixamorigRightHand", size: 0.55 },
  special_hook: { bone: "mixamorigRightHand", size: 0.55 },
  special_haymaker: { bone: "mixamorigRightHand", size: 0.6 },
  special_kick: { bone: "mixamorigRightFoot", size: 0.65 },
  special_finisher: { bone: "mixamorigRightFoot", size: 0.75 },
};
