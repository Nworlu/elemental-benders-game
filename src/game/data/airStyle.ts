// Air: Baguazhang. She is never planted. A strike starts as a palm that draws
// the air in, then lets it go as a gust; a kick is the finisher, and it throws
// the air with the foot. Air is everywhere, so she needs nothing to bend it.
// Built from Aera's own Mixamo clips; each move carries its own cut.

import type { AnimCut, DashAbility, Limb, MeleeAbility, ProjectileAbility } from "../core/abilities";
import type { StyleDef } from "../core/kit";
import { ACROBAT_CLIPS, CAPOEIRA, GINGA_FOOTWORK } from "./moveLibrary";

const {
  gustPalm: GUST, twinPalm: TWIN, whirlwind: WHIRL, armada: ARMADA, martelo: MARTELO,
  meiaLuaFrente: MEIA_FRENTE, chapaGiro: CHAPA_GIRO,
  marteloChao: MARTELO_CHAO, chapeuDeCouro: CHAPEU, hurricane: HURRICANE,
  flyingKick: FLYING, rasteira2: RASTEIRA_2, macaco: MACACO,
  esquivaSpin: ESQUIVA_SPIN, esquivaLow: ESQUIVA_LOW, dodgeLeft: DODGE_LEFT, dodgeRight: DODGE_RIGHT,
  au: AU, backflip: BACKFLIP, flipKick: FLIP_KICK, cartwheel: CARTWHEEL,
  insideCrescent: CRESCENT, butterflyTwirl: BUTTERFLY, aerialEvade: AERIAL, stylishFlip: DIVING_FLIP,
} = CAPOEIRA;

const R = (size: number): Limb => ({ bone: "mixamorigRightHand", size });
const L = (size: number): Limb => ({ bone: "mixamorigLeftHand", size });
const BOTH = (size: number): Limb => ({ bone: "mixamorigRightHand", also: "mixamorigLeftHand", size });
const RF = (size: number): Limb => ({ bone: "mixamorigRightFoot", size });
const FEET = (size: number): Limb => ({ bone: "mixamorigRightFoot", also: "mixamorigLeftFoot", size });
const LF = (size: number): Limb => ({ bone: "mixamorigLeftFoot", size });

/** Air flows: every move melts into the next. */
const BLEND = 170;
/** She is quick: the timings below are played a little faster. */
const PACE = 0.85;
const quick = (ms: number) => Math.round(ms * PACE);

type Opts = {
  step?: number; side?: number; evade?: number; cooldown?: number; active?: number; stepAll?: boolean; mirrorWhen?: 1 | -1;
  fx?: MeleeAbility["fx"]; leap?: MeleeAbility["leap"];
};
const m = (id: string, name: string, damage: number, range: number, radius: number, windupMs: number, recoveryMs: number, anim: AnimCut, limb: Limb, o: Opts = {}): MeleeAbility => ({
  id, name, element: "air", kind: "melee", damage, range, radius,
  stepSpeed: o.step ?? 1, cooldownMs: o.cooldown ?? 0, windupMs: quick(windupMs), activeMs: o.active ?? 90, recoveryMs: quick(recoveryMs),
  anim, limb, blendMs: BLEND,
  ...(o.side ? { stepSide: o.side } : {}), ...(o.evade ? { evasionMs: o.evade } : {}), ...(o.stepAll ? { stepAll: true } : {}),
  ...(o.mirrorWhen ? { mirrorWhen: o.mirrorWhen } : {}),
  ...(o.fx ? { fx: o.fx } : {}), ...(o.leap ? { leap: o.leap } : {}),
});
const shot = (id: string, name: string, damage: number, speed: number, radius: number, windupMs: number, recoveryMs: number, anim: AnimCut, limb: Limb, o: { homing?: boolean; cooldown?: number; life?: number } = {}): ProjectileAbility => ({
  id, name, element: "air", kind: "projectile", damage, speed, radius, lifetimeMs: o.life ?? 1200,
  cooldownMs: o.cooldown ?? 0, windupMs: quick(windupMs), activeMs: 0, recoveryMs: quick(recoveryMs), anim, limb, blendMs: BLEND, ...(o.homing ? { homing: true } : {}),
});

// Standing (left mouse): palms that draw the air and let it go, one kick that
// throws it, then both palms fire a gale.
export const AIR_LIGHT: readonly MeleeAbility[] = [
  { ...m("air_gust_palm", "Gust Palm", 6, 2.3, 0.9, 280, 220, GUST, R(0.45), { step: 0.6 }), push: 6 },
  m("air_spiral_palm", "Spiral Palm", 8, 2.4, 1.0, 320, 250, WHIRL, BOTH(0.5), { step: 0.4 }),
  m("air_arc_kick", "Arc Kick", 9, 2.4, 1.0, 300, 260, MARTELO, LF(0.5), { step: 0.8 }),
  m("air_twin_gale", "Twin Gale", 12, 2.6, 1.2, 380, 400, TWIN, BOTH(0.6), { step: 0, cooldown: 600, fx: "gust" }),
];

// Heavy (right mouse): both palms gather a gale, then the kicks throw it
// further, leaving the ground at the end and finishing with the hurricane.
export const AIR_HEAVY: readonly MeleeAbility[] = [
  m("air_gathering", "Gathering Palms", 8, 2.4, 1.05, 340, 260, TWIN, BOTH(0.55), { step: 0.4 }),
  m("air_meia_lua", "Meia Lua", 10, 2.5, 1.0, 320, 320, MEIA_FRENTE, LF(0.5)),
  m("air_armada", "Armada", 12, 2.6, 1.1, 380, 340, ARMADA, LF(0.55)),
  m("air_chapeu", "Chapeu de Couro", 13, 2.6, 1.15, 420, 340, CHAPEU, LF(0.6)),
  m("air_crescent", "Crescent Gale", 13, 2.6, 1.15, 500, 380, CRESCENT, RF(0.6), { step: 0.6 }),
  m("air_butterfly", "Butterfly Twist", 15, 2.7, 1.3, 480, 400, BUTTERFLY, FEET(0.65), { step: 2, evade: 260, fx: "gust" }),
  m("air_hurricane", "Hurricane Kick", 16, 2.8, 1.4, 760, 380, HURRICANE, LF(0.65), { step: 1, cooldown: 900, fx: "shockwave" }),
];

// Heavy, with a direction held (right mouse with W, S, A or D).
// Forward (Typhoon): a palm drives them back, a spiral follows, then both palms
// fire compressed air that blows them clean across the floor.
export const AIR_HEAVY_FORWARD: readonly MeleeAbility[] = [
  { ...m("air_hf_palm", "Driving Palm", 10, 2.5, 1.0, 280, 250, GUST, R(0.5), { step: 2.6 }), push: 10 },
  m("air_hf_spiral", "Gale Spiral", 12, 2.5, 1.1, 340, 280, WHIRL, BOTH(0.55), { step: 1.4, fx: "gust" }),
  { ...m("air_hf_typhoon", "Typhoon Palm", 14, 2.6, 1.2, 380, 420, TWIN, BOTH(0.65), { step: 0.6, cooldown: 900, fx: "gust" }), push: 18 },
];
// Back (Vacuum): she spins away, a palm pulls the air out from in front of
// her and drags them in, and a flip kick on a column of wind launches them.
export const AIR_HEAVY_BACK: readonly MeleeAbility[] = [
  m("air_hb_esquiva", "Spinning Esquiva", 7, 2.0, 0.9, 280, 260, ESQUIVA_SPIN, BOTH(0.45), { step: -1.8, evade: 400 }),
  { ...m("air_hb_vacuum", "Vacuum Palm", 9, 3.4, 1.0, 280, 280, GUST, R(0.5), { step: 0 }), push: -9 },
  { ...m("air_hb_rising", "Rising Gale", 14, 2.5, 1.1, 560, 360, FLIP_KICK, RF(0.6), { step: 0, evade: 450, cooldown: 900, leap: { up: 5.5, forward: 3, ms: 420, delayMs: 140 } }), lift: 10 },
];
// Sideways (Cyclone Step): an aerial round them, a spinning heel, and a sweep
// on a ring of wind that takes them off their feet.
export const AIR_HEAVY_SIDE: readonly MeleeAbility[] = [
  m("air_hs_aerial", "Cyclone Aerial", 10, 2.4, 1.15, 700, 340, AERIAL, FEET(0.55), { step: 0, side: 4.4, evade: 700, stepAll: true, mirrorWhen: -1 }),
  m("air_hs_chapeu", "Cyclone Heel", 12, 2.6, 1.15, 420, 340, CHAPEU, LF(0.6), { step: 0.4, side: 1.2 }),
  { ...m("air_hs_sweep", "Sweeping Wind", 13, 2.5, 1.2, 400, 360, RASTEIRA_2, RF(0.6), { step: 0.4, cooldown: 800, fx: "shockwave" }), floors: true },
];

// Moving forward: palms that shove the air ahead of her, then she tumbles through it.
export const AIR_FORWARD: readonly MeleeAbility[] = [
  { ...m("air_driving_palm", "Driving Palm", 7, 2.5, 0.95, 260, 220, GUST, R(0.5), { step: 2.2 }), push: 8 },
  { ...m("air_rushing_gale", "Rushing Gale", 9, 2.5, 1.05, 300, 240, TWIN, BOTH(0.55), { step: 1.8 }), push: 10 },
  m("air_spiral_rush", "Spiral Rush", 10, 2.5, 1.1, 340, 260, WHIRL, BOTH(0.55), { step: 1.2, fx: "gust" }),
  // A cartwheel straight at them, the legs coming over the top.
  m("air_cartwheel", "Cartwheel Gale", 10, 2.4, 1.1, 500, 340, CARTWHEEL, RF(0.55), { step: 3.2, stepAll: true, evade: 400 }),
  // A somersault: up off the ground, a kick at the top of the flip, and down.
  m("air_somersault", "Somersault Kick", 12, 2.5, 1.1, 560, 360, FLIP_KICK, RF(0.6), {
    step: 0, evade: 450, leap: { up: 5.5, forward: 2.5, ms: 450, delayMs: 140 },
  }),
  m("air_wind_leap", "Wind Leap Kick", 14, 2.6, 1.1, 360, 360, FLYING, RF(0.6), {
    step: 0, cooldown: 800, fx: "gust", leap: { up: 6, forward: 9, ms: 420, delayMs: 40 },
  }),
];

// Moving back: she leaves on the air, a palm shoves anyone who follows, then she flips clear.
export const AIR_BACK: readonly MeleeAbility[] = [
  // A backflip away (the leap matches the clip: off the ground 220 ms in, about half a second in the air), throwing a gust.
  m("air_backflip", "Backflip Gale", 9, 2.2, 1.0, 590, 380, BACKFLIP, RF(0.5), {
    step: 0, evade: 800, fx: "gust", leap: { up: 5.2, forward: -5, ms: 460, delayMs: 220 },
  }),
  m("air_esquiva", "Esquiva Palm", 6, 2.0, 0.9, 260, 280, ESQUIVA_LOW, BOTH(0.45), { step: -1.6, evade: 320 }),
  { ...m("air_warding_palm", "Warding Palm", 8, 2.4, 1.0, 280, 250, GUST, R(0.5), { step: -1.2 }), push: 9 },
  m("air_macaco", "Macaco Flip", 10, 2.4, 1.0, 560, 420, MACACO, R(0.5), { step: -2.6, stepAll: true, evade: 520, cooldown: 700, fx: "gust" }),
];

// Moving right: she slips aside on the wind, a palm turns with her, and a kick throws a gale.
export const AIR_SIDE: readonly MeleeAbility[] = [
  m("air_slip_right", "Slipping Gust", 6, 2.0, 0.85, 260, 240, DODGE_RIGHT, R(0.4), { step: 0, side: 3.2, evade: 300 }),
  m("air_circling_palm", "Circling Palm", 8, 2.3, 1.0, 300, 250, WHIRL, BOTH(0.5), { step: 0.2, side: 1.6 }),
  // A cartwheel that carries her all the way across (the clip goes left; mirrored to the right).
  m("air_au_right", "Au Breeze", 8, 2.2, 1.0, 380, 320, AU, LF(0.5), { step: 0, side: 4.2, evade: 600, stepAll: true, mirrorWhen: 1 }),
  // A spin away and an aerial, no hands (the clip goes right; mirrored to the left).
  m("air_aerial_right", "Aerial Drift", 11, 2.4, 1.15, 700, 340, AERIAL, FEET(0.55), { step: 0, side: 4.4, evade: 700, stepAll: true, mirrorWhen: -1 }),
  m("air_spinning_chapa", "Spinning Gale", 13, 2.6, 1.2, 440, 380, CHAPA_GIRO, RF(0.6), { step: 0.8, cooldown: 700, fx: "gust" }),
];
// Moving left: the same circle the other way, ending in a kick off the floor.
export const AIR_SIDE_LEFT: readonly MeleeAbility[] = [
  m("air_slip_left", "Slipping Palm", 6, 2.0, 0.85, 260, 240, DODGE_LEFT, L(0.4), { step: 0, side: 3.2, evade: 300 }),
  m("air_circling_palm_left", "Circling Palm", 8, 2.3, 1.0, 300, 250, WHIRL, BOTH(0.5), { step: 0.2, side: 1.6 }),
  m("air_au_left", "Au Breeze", 8, 2.2, 1.0, 380, 320, AU, LF(0.5), { step: 0, side: 4.2, evade: 600, stepAll: true }),
  m("air_aerial_left", "Aerial Drift", 11, 2.4, 1.15, 700, 340, AERIAL, FEET(0.55), { step: 0, side: 4.4, evade: 700, stepAll: true, mirrorWhen: -1 }),
  m("air_rasteira_spin", "Rasteira Spin", 11, 2.4, 1.1, 400, 320, RASTEIRA_2, RF(0.55), { step: 0, side: 1.2 }),
  m("air_martelo_chao", "Martelo do Chao", 14, 2.6, 1.2, 480, 400, MARTELO_CHAO, RF(0.6), { step: 0, cooldown: 800, fx: "shockwave" }),
];

// In the air (jumping or flying): palms only, thrown over hanging legs (no ground
// kicks up there), each one flinging air; then she flips down out of the sky into
// a crouched landing that bursts outward (also her ground slam, on right mouse).
export const AIR_AIR: readonly MeleeAbility[] = [
  m("air_air_palm", "Air Palm", 6, 2.0, 0.85, 220, 220, GUST, R(0.4), { step: 1.2 }),
  m("air_air_twin", "Twin Gust", 8, 2.2, 0.95, 260, 240, TWIN, BOTH(0.5), { step: 1 }),
  m("air_air_spin_gust", "Spinning Gust", 10, 2.4, 1.1, 320, 280, WHIRL, BOTH(0.55), { step: 0.5, fx: "gust" }),
  m("air_falling_gale", "Falling Gale", 15, 2.6, 1.2, 520, 460, DIVING_FLIP, BOTH(0.6), { step: 0, cooldown: 800, fx: "shockwave" }),
];

// Air blasts (Q): balls of air thrown from the palm, then a compressed gale from both.
export const AIR_SHOTS: readonly ProjectileAbility[] = [
  shot("air_blast1", "Air Blast", 6, 30, 0.35, 220, 150, GUST, R(0.4)),
  // A blade of wind: a thin crescent of air, sliced off the edge of the hand, that carries whoever it cuts.
  { ...shot("air_blade", "Wind Blade", 9, 34, 0.45, 240, 160, GUST, R(0.45)), blade: true, push: 7 },
  shot("air_gale", "Compressed Gale", 16, 24, 0.7, 420, 380, TWIN, BOTH(0.6), { homing: true, cooldown: 900, life: 1500 }),
];

/** Whirlwind (E): she sweeps both arms round and sends a tornado tearing across the ground. */
export const AIR_WHIRLWIND: MeleeAbility = m("air_whirlwind", "Whirlwind", 18, 2.6, 1.2, 520, 520, WHIRL, BOTH(0.65), { step: 0, cooldown: 4500, active: 120, fx: "tornado" });

/**
 * Wind Step (C): a burst of wind carries her where the keys (and the camera)
 * point, up into the air too. Tap for a burst; it is short but very evasive.
 */
export const AIR_WIND_STEP: DashAbility = {
  id: "air_wind_step", name: "Wind Step", element: "air", kind: "dash",
  damage: 6, distance: 12, invulnerableShare: 0.75, followupWindowMs: 700,
  cooldownMs: 1600, windupMs: 0, activeMs: 380, recoveryMs: 160, anim: ESQUIVA_SPIN, limb: BOTH(0.45), blendMs: 60,
};

export const AIR_FOLLOWUP: MeleeAbility = m("air_gale_kick", "Gale Kick", 13, 3.0, 1.1, 240, 360, ARMADA, LF(0.55), { step: 4 });

const rush: DashAbility = {
  id: "storm_rush", name: "Eye of the Storm", element: "air", kind: "dash",
  damage: 14, distance: 10, invulnerableShare: 1, cooldownMs: 0, windupMs: 0, activeMs: 260, recoveryMs: 40,
  anim: ESQUIVA_SPIN, limb: BOTH(0.55), blendMs: 60,
};
const flurryStep = (id: string, windupMs: number, anim: AnimCut, limb: Limb, damage = 10): MeleeAbility => ({
  id, name: "Eye of the Storm", element: "air", kind: "melee", damage, range: 2.7, radius: 1.25, stepSpeed: 1.2,
  cooldownMs: 0, windupMs, activeMs: 70, recoveryMs: 100, anim, limb, blendMs: 80,
});

/** Baguazhang. Circling and evasive: the palms bend the air, the kicks finish. */
export const baguazhang: StyleDef = {
  id: "baguazhang",
  name: "Baguazhang",
  art: "Baguazhang",
  element: "air",
  summary: "Circling and evasive. Palms draw the air and let it go; kicks finish and throw it. A double jump, flight on the wind, a glide, and a tornado.",
  // What each combo is called in the move list.
  comboNames: { light: "Gale Palm", heavy: "Hurricane Ring", heavyForward: "Typhoon", heavyBack: "Vacuum", heavySide: "Cyclone Step", forward: "Wind Rush", back: "Backdraft", side: "Circling Breeze", sideLeft: "Turning Gust", air: "Sky Dance", slam: "Falling Gale", shot: "Wind Volley" },
  stance: "/animations/aera/fight-idle.fbx",
  footwork: GINGA_FOOTWORK,
  // An acrobat: loose legs falling, a soft crouched landing, a kip-up off her back.
  clips: ACROBAT_CLIPS,
  // How it feels: quick and floaty, never still.
  feel: { pace: 1.12, weight: 0.8, move: 1.15, jump: 1.15 },
  slots: {
    light: AIR_LIGHT,
    heavy: AIR_HEAVY,
    heavyForward: AIR_HEAVY_FORWARD,
    heavyBack: AIR_HEAVY_BACK,
    heavySide: AIR_HEAVY_SIDE,
    forward: AIR_FORWARD,
    back: AIR_BACK,
    side: AIR_SIDE,
    sideLeft: AIR_SIDE_LEFT,
    air: AIR_AIR,
    shot: AIR_SHOTS,
    special: AIR_WHIRLWIND,
    // X, held: the air in front of her pulled in, dragging them toward her; let go and it bursts back out.
    bend: { ...m("air_vacuum", "Vacuum", 10, 2.6, 1.2, 300, 380, TWIN, BOTH(0.6), { step: 0, cooldown: 4000 }), channel: { holdAt: 0.95, maxMs: 2000, power: "vacuum" } },
    evade: AIR_WIND_STEP,
    followup: AIR_FOLLOWUP,
    ultimate: {
      id: "eye_of_the_storm", name: "Eye of the Storm", maxCharge: 100, startCharge: 100, chargePerDamage: 1.6,
      rush,
      // She rides the wind in, palms throwing gusts, one kick, then the whirlwind
      // closes into a sphere of wind round them and carries them off, spinning,
      // until it bursts and throws them down.
      flurry: [
        flurryStep("storm_palm", 180, GUST, R(0.5), 8),
        flurryStep("storm_spiral", 220, WHIRL, BOTH(0.55), 10),
        flurryStep("storm_martelo", 240, MARTELO, LF(0.55), 11),
        { ...flurryStep("storm_chao", 320, MARTELO_CHAO, RF(0.65), 13), fx: "shockwave" as const },
        { ...flurryStep("storm_finisher", 460, WHIRL, BOTH(0.85), 24), name: "Eye of the Storm", range: 3, radius: 1.6, activeMs: 140, recoveryMs: 560, fx: "sphere" as const },
      ],
      rushMaxDistance: 10, rushMinDistance: 1.4, explosionRadius: 7, explosionDamage: 42,
    },
  },
  // She flies by levitating on the wind (calm and upright, leaning into a dive when she moves fast),
  // for up to 8 s (hovering uses half as much), jumps again in the air, and glides down.
  traits: { flight: true, levitate: true, flightSeconds: 8, doubleJump: true, glide: true },
};
