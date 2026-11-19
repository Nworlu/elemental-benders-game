// Fire: Karate (Kenzo). Still and patient, then one explosive straight-line
// strike. Fewer moves than the kung fu styles, each one heavy and exact: the
// reverse punch, the front, side and round kicks, the spear hand and the
// knife hand, all carrying fire. His own mechanic is kime: hold heavy and the
// reverse punch waits, coiled, gathering fire; let go and it lands up to two
// and a half times as hard, and a full charge breaks any guard (see `charge`
// in core/abilities.ts). Built from Kenzo's own Mixamo clips (strike times
// measured with scripts/assets/strike_times.py).

import type { AnimCut, DashAbility, Limb, MeleeAbility, ProjectileAbility } from "../core/abilities";
import type { StyleDef } from "../core/kit";

import { libraryMove } from "./libraryMoves";
import { ACROBAT_CLIPS } from "./moveLibrary";

const K = (f: string) => `/animations/kenzo/${f}.fbx`;
const C = (f: string) => `/animations/combat/${f}.fbx`;
const cut = (file: string, start: number, peak: number, end: number, hips?: "clamp" | "pin"): AnimCut => ({ file, start, peak, end, ...(hips ? { hips } : {}) });

// Strike times measured from each clip (the hand or foot at its furthest, fastest point).
const JAB = cut(K("jab-cross"), 0.15, 0.4, 0.55); // lead hand (left)
const CROSS = cut(K("jab-cross"), 0.42, 0.63, 1.05); // rear hand (right)
const REVERSE = cut(K("punching"), 0.22, 0.57, 0.98); // gyaku-zuki: the hip turns behind it (left)
const ELBOW = cut(K("elbow-punch"), 0.3, 0.6, 1.05); // empi (right)
const FRONT_KICK_L = cut(K("kicking"), 0.6, 0.93, 1.1); // mae-geri, lead leg
const FRONT_KICK_R = cut(K("kicking"), 1.05, 1.27, 1.75); // mae-geri, rear leg
const SIDE_KICK = cut(K("side-kick"), 0.35, 0.7, 1.2); // yoko-geri (right)
const ROUNDHOUSE = cut(K("roundhouse-kick"), 0.6, 1.0, 1.5); // mawashi-geri (left)
const SPIN_KICK = cut(K("spin-kicking"), 1.2, 1.8, 2.4); // ushiro-mawashi: turning back kick (right)
const SPEAR_HAND = cut(K("stabbing"), 0.4, 0.7, 1.15); // nukite: fingers driven straight in (left)
// Knife hand (shuto): the chops from the knife-fight recording, empty-handed.
const KNIFE_SWEEP = cut(C("knifefight"), 17.5, 17.79, 18.0);
const KNIFE_DOWN = cut(C("knifefight"), 17.85, 18.0, 18.5);
// His fighting stance, held while he slides on the Ember Step.
const STANCE = cut(K("fight-idle"), 0.0, 0.5, 1.2, "pin");

const R = (size: number): Limb => ({ bone: "mixamorigRightHand", size });
const L = (size: number): Limb => ({ bone: "mixamorigLeftHand", size });
const RE = (size: number): Limb => ({ bone: "mixamorigRightForeArm", size });
const RF = (size: number): Limb => ({ bone: "mixamorigRightFoot", size });
const LF = (size: number): Limb => ({ bone: "mixamorigLeftFoot", size });

/** Karate snaps: a quick cut into each move. */
const BLEND = 80;

type Opts = {
  step?: number; side?: number; evade?: number; cooldown?: number; active?: number;
  fx?: MeleeAbility["fx"]; leap?: MeleeAbility["leap"]; launch?: MeleeAbility["launch"];
  charge?: MeleeAbility["charge"]; guardBreak?: boolean;
};
const m = (id: string, name: string, damage: number, range: number, radius: number, windupMs: number, recoveryMs: number, anim: AnimCut, limb: Limb, o: Opts = {}): MeleeAbility => ({
  id, name, element: "fire", kind: "melee", damage, range, radius,
  stepSpeed: o.step ?? 1.2, cooldownMs: o.cooldown ?? 0, windupMs, activeMs: o.active ?? 80, recoveryMs,
  anim, limb, blendMs: BLEND,
  ...(o.side ? { stepSide: o.side } : {}), ...(o.evade ? { evasionMs: o.evade } : {}),
  ...(o.fx ? { fx: o.fx } : {}), ...(o.leap ? { leap: o.leap } : {}), ...(o.launch ? { launch: o.launch } : {}),
  ...(o.charge ? { charge: o.charge } : {}), ...(o.guardBreak ? { guardBreak: true } : {}),
});
const shot = (id: string, name: string, damage: number, speed: number, radius: number, windupMs: number, recoveryMs: number, anim: AnimCut, limb: Limb, o: { homing?: boolean; cooldown?: number; life?: number } = {}): ProjectileAbility => ({
  id, name, element: "fire", kind: "projectile", damage, speed, radius, lifetimeMs: o.life ?? 1100,
  cooldownMs: o.cooldown ?? 0, windupMs, activeMs: 0, recoveryMs, anim, limb, blendMs: BLEND, ...(o.homing ? { homing: true } : {}),
});

/** Kime: the reverse punch held back, coiled, for up to 1.2 s; up to 2.6x the damage, and a full one breaks a guard. */
const KIME = { holdAt: 0.55, maxMs: 1200, damageMul: 2.6 };

// Standing (left mouse): the basic line run long. Jab, reverse punch, front kick, elbow,
// round kick, a knife hand, and the turning back kick to finish.
export const KENZO_LIGHT: readonly MeleeAbility[] = [
  m("kenzo_jab", "Kizami-zuki", 6, 1.8, 0.7, 200, 220, JAB, L(0.4)),
  m("kenzo_cross", "Gyaku-zuki", 8, 1.9, 0.75, 210, 260, CROSS, R(0.45), { step: 1.5 }),
  m("kenzo_front_kick", "Mae-geri", 10, 2.4, 0.85, 260, 300, FRONT_KICK_R, RF(0.5), { step: 1.8 }),
  m("kenzo_light_elbow", "Empi", 9, 1.6, 0.8, 240, 260, ELBOW, RE(0.45), { step: 1.4 }),
  m("kenzo_roundhouse", "Mawashi-geri", 12, 2.4, 1.0, 330, 320, ROUNDHOUSE, LF(0.55), { step: 1.2 }),
  m("kenzo_light_shuto", "Shuto-uchi", 10, 2.0, 0.9, 230, 280, KNIFE_DOWN, R(0.55), { step: 1.2 }),
  m("kenzo_light_spin", "Ushiro-mawashi-geri", 15, 2.6, 1.2, 420, 400, SPIN_KICK, RF(0.6), { step: 0.6, cooldown: 700 }),
];

// Heavy (right mouse): kime first (hold it to charge), then the elbow, a side kick,
// the spear hand, and the turning back kick.
export const KENZO_HEAVY: readonly MeleeAbility[] = [
  m("kenzo_kime", "Kime", 12, 2.0, 0.85, 320, 360, REVERSE, L(0.5), { step: 1.6, charge: KIME }),
  m("kenzo_elbow", "Empi", 11, 1.6, 0.8, 260, 300, ELBOW, RE(0.45), { step: 1.4 }),
  m("kenzo_heavy_side", "Yoko-geri", 12, 2.6, 0.9, 300, 320, SIDE_KICK, RF(0.55), { step: 1.8 }),
  m("kenzo_heavy_spear", "Nukite", 12, 2.4, 0.75, 250, 320, SPEAR_HAND, L(0.5), { step: 2.4 }),
  m("kenzo_spin_kick", "Ushiro-mawashi-geri", 16, 2.6, 1.2, 420, 420, SPIN_KICK, RF(0.6), { step: 0.6, cooldown: 900 }),
];

// Moving forward: the lead front kick, a side kick that drives through, and the spear hand lunging in.
export const KENZO_FORWARD: readonly MeleeAbility[] = [
  m("kenzo_lead_kick", "Lead Mae-geri", 9, 2.4, 0.85, 240, 260, FRONT_KICK_L, LF(0.5), { step: 2.4 }),
  m("kenzo_side_kick", "Yoko-geri", 12, 2.6, 0.9, 300, 320, SIDE_KICK, RF(0.55), { step: 2.0 }),
  m("kenzo_spear", "Nukite", 13, 2.6, 0.75, 260, 340, SPEAR_HAND, L(0.5), { step: 4.5, cooldown: 600 }),
];

// Moving back: he gives ground with a jab and a low kick, then a knife hand chops down at whoever follows.
export const KENZO_BACK: readonly MeleeAbility[] = [
  m("kenzo_back_jab", "Retreating Jab", 6, 1.8, 0.7, 200, 220, JAB, L(0.4), { step: -1.8, evade: 200 }),
  { ...libraryMove("lib_low_kick", "fire", "kenzo_back_low_kick", "Gedan-geri"), stepSpeed: -1.4, evasionMs: 200 },
  m("kenzo_back_chop", "Shuto-uchi", 12, 2.0, 0.9, 240, 340, KNIFE_DOWN, R(0.55), { step: -0.6, cooldown: 600 }),
];

// Moving sideways. To the right: a slipping jab, a sweeping knife hand, a side kick across.
// To the left: a slipping cross, the round kick, the turning back kick.
export const KENZO_SIDE: readonly MeleeAbility[] = [
  m("kenzo_slip_jab", "Slipping Jab", 6, 1.8, 0.7, 200, 220, JAB, L(0.4), { step: 0, side: 2.6, evade: 220 }),
  m("kenzo_slip_knife", "Sweeping Shuto", 10, 2.0, 1.0, 240, 300, KNIFE_SWEEP, R(0.55), { step: 0, side: 2.2 }),
  m("kenzo_slip_side_kick", "Yoko-geri Across", 12, 2.6, 0.9, 300, 320, SIDE_KICK, RF(0.55), { step: 0, side: 1.6 }),
];
export const KENZO_SIDE_LEFT: readonly MeleeAbility[] = [
  m("kenzo_slip_cross", "Slipping Gyaku-zuki", 7, 1.9, 0.75, 210, 240, CROSS, R(0.45), { step: 0, side: 2.6, evade: 220 }),
  m("kenzo_slip_round", "Mawashi-geri Across", 12, 2.4, 1.0, 330, 320, ROUNDHOUSE, LF(0.55), { step: 0, side: 1.8 }),
  m("kenzo_slip_spin", "Turning Back Kick", 15, 2.6, 1.2, 420, 400, SPIN_KICK, RF(0.6), { step: 0, side: 1.2, cooldown: 800 }),
];

// In the air: jab, reverse punch, then the flying side kick (right click dives down with it).
export const KENZO_AIR: readonly MeleeAbility[] = [
  m("kenzo_air_jab", "Air Jab", 6, 1.8, 0.8, 190, 230, JAB, L(0.4), { step: 1.5 }),
  m("kenzo_air_cross", "Air Gyaku-zuki", 8, 1.9, 0.85, 200, 240, CROSS, R(0.45), { step: 1.5 }),
  m("kenzo_flying_kick", "Tobi-yoko-geri", 15, 2.6, 1.0, 340, 340, SIDE_KICK, RF(0.6), { step: 1.5, cooldown: 800 }),
];

// Shots (Q): embers punched off the fists, then a reverse punch that throws a fireball.
export const KENZO_SHOTS: readonly ProjectileAbility[] = [
  shot("kenzo_ember_jab", "Ember Jab", 6, 30, 0.28, 200, 160, JAB, L(0.4)),
  shot("kenzo_ember_cross", "Ember Cross", 7, 30, 0.3, 210, 160, CROSS, R(0.4)),
  shot("kenzo_fireball", "Seiken Fireball", 20, 22, 0.65, 330, 420, REVERSE, L(0.55), { homing: true, cooldown: 1000, life: 1400 }),
];

/** Dragon Line (E): a lunging reverse punch that covers ground in a blink and breaks the guard, fire rising where it lands. */
export const KENZO_DRAGON_LINE: MeleeAbility = m("kenzo_dragon_line", "Dragon Line", 22, 3.6, 1.0, 300, 460, REVERSE, L(0.6), {
  step: 11, cooldown: 4500, active: 120, fx: "pillar", guardBreak: true,
});

/** Ember Step (C): a low, quick slide in his stance, along the ground. */
export const KENZO_EMBER_STEP: DashAbility = {
  id: "kenzo_ember_step", name: "Ember Step", element: "fire", kind: "dash",
  damage: 10, distance: 7, invulnerableShare: 0.6, followupWindowMs: 650, ground: true,
  cooldownMs: 2600, windupMs: 0, activeMs: 240, recoveryMs: 140, anim: STANCE, limb: RF(0.45), blendMs: BLEND,
};

/** Out of the Ember Step: the spear hand, driven straight in. */
export const KENZO_FOLLOWUP: MeleeAbility = m("kenzo_step_spear", "Ember Spear", 14, 3.2, 0.8, 200, 340, SPEAR_HAND, L(0.5), { step: 6 });

const rush: DashAbility = {
  id: "kenzo_ember_rush", name: "Thousand Embers", element: "fire", kind: "dash",
  damage: 14, distance: 9, invulnerableShare: 1, cooldownMs: 0, windupMs: 0, activeMs: 260, recoveryMs: 40, ground: true,
  anim: STANCE, limb: L(0.55), blendMs: BLEND,
};
const flurryStep = (id: string, windupMs: number, anim: AnimCut, limb: Limb, damage = 9): MeleeAbility => ({
  id, name: "Thousand Embers", element: "fire", kind: "melee", damage, range: 2.6, radius: 1.2, stepSpeed: 1.4,
  cooldownMs: 0, windupMs, activeMs: 70, recoveryMs: 80, anim, limb, blendMs: BLEND,
});

/** Karate. Still, then one straight, exact, explosive strike. */
export const karate: StyleDef = {
  id: "karate",
  name: "Karate",
  art: "Karate",
  element: "fire",
  summary: "Still and exact, then explosive. Straight punches and snapping kicks that carry fire, and kime: hold heavy to charge a reverse punch that breaks any guard.",
  stance: K("fight-idle"),
  // What each combo is called in the move list.
  comboNames: { light: "Kihon", heavy: "Kime", forward: "Advancing Line", back: "Giving Ground", side: "Turning Line", sideLeft: "Open Gate", air: "Flying Line", slam: "Falling Kick", shot: "Ember Points" },
  slots: {
    light: KENZO_LIGHT,
    heavy: KENZO_HEAVY,
    forward: KENZO_FORWARD,
    back: KENZO_BACK,
    side: KENZO_SIDE,
    sideLeft: KENZO_SIDE_LEFT,
    air: KENZO_AIR,
    shot: KENZO_SHOTS,
    special: KENZO_DRAGON_LINE,
    // X, held: fire poured from his extended fist, burning the ground ahead.
    bend: { ...m("kenzo_stream", "Ember Torrent", 8, 2.4, 1.0, 260, 360, REVERSE, L(0.6), { step: 0, cooldown: 3500 }), channel: { holdAt: 0.95, maxMs: 2000, power: "flameStream" } },
    evade: KENZO_EMBER_STEP,
    followup: KENZO_FOLLOWUP,
    ultimate: {
      id: "thousand_embers", name: "Thousand Embers", maxCharge: 100, startCharge: 100, chargePerDamage: 1.5,
      rush,
      // Its own sequence: slide in, jab, reverse punch, front kick, elbow, the
      // turning back kick, then one last kime that bursts into a great flame.
      flurry: [
        flurryStep("embers_jab", 160, JAB, L(0.5), 8),
        flurryStep("embers_cross", 170, CROSS, R(0.5), 9),
        flurryStep("embers_kick", 220, FRONT_KICK_R, RF(0.55), 10),
        flurryStep("embers_elbow", 200, ELBOW, RE(0.5), 10),
        { ...flurryStep("embers_spin", 300, SPIN_KICK, RF(0.65), 12), fx: "pillar" as const },
        { ...flurryStep("embers_kime", 420, REVERSE, L(0.85), 18), range: 3, radius: 1.6, activeMs: 140, recoveryMs: 560, fx: "explosion" as const },
      ],
      rushMaxDistance: 9, rushMinDistance: 1.4, explosionRadius: 6, explosionDamage: 45,
    },
  },
  clips: ACROBAT_CLIPS,
  traits: { flight: false },
};
