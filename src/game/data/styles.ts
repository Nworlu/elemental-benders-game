// Fighting styles: reusable martial arts. A character picks one and may change
// anything of it (see characters.ts and core/kit.ts).

import {
  AIR_COMBO, BACK_COMBO, EMBER_DASH, FIRE_COMBO, FORWARD_COMBO, JET_STRIKE, RISING_PHOENIX, SHOT_CHAIN,
  SIDE_COMBO, SPECIAL, SPECIAL_FLURRY, SPECIAL_RUSH, TIGER_COMBO,
} from "../core/abilities";
import type { AnimCut, Element, MeleeAbility } from "../core/abilities";
import { ACROBAT_CLIPS, CAPOEIRA } from "./moveLibrary";
import type { StyleDef } from "../core/kit";
import { withCut, withCuts } from "./moves";
import { CASTS, libraryMove } from "./libraryMoves";
import { hungGar } from "./earthStyle";
import { baguazhang } from "./airStyle";
import { taiChi } from "./waterStyle";
import { karate } from "./karateStyle";
import { muayThai } from "./rinStyle";
import { kalaripayattu } from "./zharaStyle";
import { wingChun } from "./meiStyle";
import { aikido } from "./isenStyle";

// --- Kael's directional combos -----------------------------------------------------

/** A library move in Kael's hands, changed by `o` (a step, a dodge built in, more damage). */
const kaelLib = (lib: string, id: string, name: string, o: Partial<MeleeAbility>): MeleeAbility => ({ ...libraryMove(lib, "fire", id, name), ...o });
/** A move on one of the shared acrobatic cuts (a backflip, a cartwheel). */
const kaelAcro = (id: string, name: string, damage: number, anim: AnimCut, bone: string, o: Partial<MeleeAbility>): MeleeAbility => ({
  id, name, element: "fire", kind: "melee", damage, range: 2.4, radius: 1.1, stepSpeed: 0, cooldownMs: 700,
  windupMs: 560, activeMs: 90, recoveryMs: 380, anim, limb: { bone: `mixamorig${bone}`, size: 0.55 }, blendMs: 120, ...o,
});
const byId = (list: readonly MeleeAbility[], id: string) => list.find((m) => m.id === id)!;

/**
 * Moving back (Smoke Step): strikes that give ground and hit harder as they
 * go, a low kick, the retreating spin, and a backflip out of reach that leaves
 * a pillar of fire where he stood.
 */
const KAEL_BACK: MeleeAbility[] = [
  { ...byId(withCuts(BACK_COMBO), "back_jab"), damage: 7 },
  { ...byId(withCuts(BACK_COMBO), "back_hook"), damage: 9 },
  kaelLib("lib_low_kick", "fire_back_low_kick", "Retreating Low Kick", { stepSpeed: -1.6, evasionMs: 220, damage: 10 }),
  kaelLib("lib_driving_cross", "fire_back_wall", "Wall of Flame", { stepSpeed: -1, damage: 9, cooldownMs: 2500, fx: "firewall" }),
  { ...byId(withCuts(BACK_COMBO), "back_spin"), damage: 14, cooldownMs: 0 },
  kaelAcro("fire_phoenix_backflip", "Phoenix Backflip", 16, CAPOEIRA.backflip, "RightFoot", {
    windupMs: 590, evasionMs: 800, cooldownMs: 900, fx: "pillar", leap: { up: 5.2, forward: -5, ms: 460, delayMs: 220 },
  }),
];

/** Moving right (Wildfire Weave): slipping strikes round the opponent, the sweep, a rising elbow, and a cartwheel of flame across. */
const KAEL_SIDE: MeleeAbility[] = [
  ...withCuts(SIDE_COMBO),
  kaelLib("lib_rising_elbow", "fire_side_elbow", "Rising Elbow", { stepSpeed: 0, stepSide: 1.6, evasionMs: 200, damage: 11 }),
  // (the cartwheel is drawn going left; mirrored when he moves right)
  kaelAcro("fire_flame_wheel_r", "Flame Wheel", 13, CAPOEIRA.au, "LeftFoot", { windupMs: 380, stepSide: 4.2, stepAll: true, evasionMs: 600, mirrorWhen: 1, ignite: 2000 }),
  { ...libraryMove("lib_whirl_kick", "fire", "fire_whirl_ring", "Whirl of Flame"), cooldownMs: 3000, fx: "firering" },
];

/** Moving left (Ember Arc): its own string, the other way: a slipping jab, a looping hook, a snap kick, a whirling kick, and a cartwheel of fire. */
const KAEL_SIDE_LEFT: MeleeAbility[] = [
  kaelLib("lib_quick_jab", "fire_slip_jab", "Slipping Jab", { stepSpeed: 0, stepSide: 2.6, evasionMs: 250, damage: 7 }),
  kaelLib("lib_looping_hook", "fire_arc_hook", "Arcing Hook", { stepSpeed: 0, stepSide: 2.2, damage: 10 }),
  kaelLib("lib_snap_kick", "fire_arc_kick", "Arcing Snap Kick", { stepSpeed: 0, stepSide: 1.4, damage: 10 }),
  kaelLib("lib_whirl_kick", "fire_arc_whirl", "Whirling Kick", { stepSpeed: 0, stepSide: 1.0, damage: 14, cooldownMs: 0 }),
  kaelAcro("fire_comet_wheel", "Comet Wheel", 14, CAPOEIRA.au, "LeftFoot", { windupMs: 380, stepSide: 4.2, stepAll: true, evasionMs: 600, cooldownMs: 800, fx: "pillar" }),
  kaelLib("lib_snap_kick", "fire_fan_kick", "Fan of Embers", { stepSpeed: 0, damage: 12, cooldownMs: 1500, launch: { speed: 26, radius: 0.32, lifetimeMs: 800, fan: 5 } }),
];

/**
 * Standing (Phoenix Fang): jab, cross, front kick, a rising elbow, the
 * roundhouse, then capoeira's spinning armada and a crescent kick that leaves a
 * pillar of fire. One unbroken string: each strike turns the body into the next.
 */
const KAEL_LIGHT: MeleeAbility[] = [
  ...withCuts(FIRE_COMBO).slice(0, 3),
  kaelLib("lib_rising_elbow", "fire_light_elbow", "Rising Elbow", { damage: 9, stepSpeed: 1.2 }),
  { ...withCuts(FIRE_COMBO)[3], cooldownMs: 0 },
  kaelAcro("fire_armada", "Flame Armada", 12, CAPOEIRA.armada, "LeftFoot", { windupMs: 380, recoveryMs: 320, range: 2.6, stepSpeed: 1, cooldownMs: 0 }),
  kaelAcro("fire_meia_lua", "Crescent Flame", 15, CAPOEIRA.meiaLuaFrente, "LeftFoot", { windupMs: 360, recoveryMs: 380, range: 2.6, radius: 1.2, stepSpeed: 1, fx: "pillar" }),
];

// Heavy, with a direction held (right mouse with W, S, A or D).
/** Forward (Tiger Charge): a charging cross, a burning knee, and a leaping tiger kick that throws them across the floor. */
const KAEL_HEAVY_FORWARD: MeleeAbility[] = [
  kaelLib("lib_driving_cross", "fire_hf_cross", "Charging Tiger", { stepSpeed: 3.6, damage: 11 }),
  kaelLib("lib_knee", "fire_hf_knee", "Burning Knee", { stepSpeed: 2, damage: 12, ignite: 1500 }),
  kaelAcro("fire_hf_leap", "Tiger Leap Kick", 17, CAPOEIRA.jumpAttack, "RightFoot", { windupMs: 520, recoveryMs: 380, range: 2.6, radius: 1.2, stepSpeed: 1.2, cooldownMs: 900, push: 13, fx: "pillar" }),
];
/** Back (Dragon's Retreat): a stop kick, raking talons that set them alight, and a rising flip kick that launches whoever followed. */
const KAEL_HEAVY_BACK: MeleeAbility[] = [
  kaelLib("lib_rear_kick", "fire_hb_stop", "Stop Kick", { stepSpeed: -1.6, evasionMs: 250, damage: 10 }),
  kaelLib("lib_claw", "fire_hb_claw", "Raking Talons", { stepSpeed: -0.6, damage: 12, ignite: 2000 }),
  kaelAcro("fire_hb_rising", "Rising Dragon", 15, CAPOEIRA.flipKick, "RightFoot", {
    windupMs: 520, evasionMs: 450, cooldownMs: 900, lift: 9, fx: "pillar", leap: { up: 5.5, forward: 3, ms: 420, delayMs: 140 },
  }),
];
/** Sideways (Burning Circle): a circling hook, a low compass, and a sweep that takes their legs onto burning ground. */
const KAEL_HEAVY_SIDE: MeleeAbility[] = [
  kaelLib("lib_looping_hook", "fire_hs_hook", "Circling Hook", { stepSpeed: 0, stepSide: 2.4, evasionMs: 200, damage: 11 }),
  kaelAcro("fire_hs_compass", "Ember Compass", 13, CAPOEIRA.meiaLuaCompasso, "RightFoot", { windupMs: 400, recoveryMs: 340, stepSide: 1.4, cooldownMs: 0 }),
  kaelAcro("fire_hs_sweep", "Ash Rasteira", 14, CAPOEIRA.rasteira, "LeftFoot", { windupMs: 360, recoveryMs: 380, cooldownMs: 900, floors: true, ignite: 2500 }),
];

/** Fire: Northern Shaolin. Long, fast, linear; big kicks; aggressive pressure. */
export const northernShaolin: StyleDef = {
  id: "northern-shaolin",
  name: "Northern Shaolin",
  art: "Northern Shaolin kung fu",
  element: "fire",
  summary: "Long, fast and linear. Kicks, lunges, flame arcs and relentless pressure.",
  // What each combo is called in the move list.
  comboNames: { light: "Phoenix Fang", heavy: "Tiger's Inferno", heavyForward: "Tiger Charge", heavyBack: "Dragon's Retreat", heavySide: "Burning Circle", forward: "Comet Rush", back: "Smoke Step", side: "Wildfire Weave", sideLeft: "Ember Arc", air: "Falling Sun", slam: "Meteor Drop", shot: "Ember Volley" },
  // How it feels: the standard: long, fast and linear.
  feel: { pace: 1, weight: 1, move: 1, jump: 1 },
  slots: {
    light: KAEL_LIGHT,
    // Hook, Hook, Haymaker, a jumping Spinning Heel, then the Great Circle
    heavy: [
      ...withCuts(TIGER_COMBO).slice(0, 3),
      { ...libraryMove("lib_spin_heel", "fire", "fire_spinning_heel"), ignite: 2500 },
      kaelAcro("fire_chapeu", "Burning Chapeu", 13, CAPOEIRA.chapeuDeCouro, "LeftFoot", { windupMs: 420, recoveryMs: 340, range: 2.6, radius: 1.15, stepSpeed: 0.8, cooldownMs: 0 }),
      ...withCuts(TIGER_COMBO).slice(3),
    ],
    heavyForward: KAEL_HEAVY_FORWARD,
    heavyBack: KAEL_HEAVY_BACK,
    heavySide: KAEL_HEAVY_SIDE,
    air: withCuts(AIR_COMBO),
    // Lunges in, then the comet kick: a leap on a jet of fire that lands in a ring of flame.
    forward: [
      ...withCuts(FORWARD_COMBO),
      kaelAcro("fire_comet_kick", "Comet Kick", 16, CAPOEIRA.flyingKick, "LeftFoot", {
        windupMs: 420, recoveryMs: 360, range: 2.6, radius: 1.2, cooldownMs: 900, leap: { up: 6, forward: 7, ms: 520, delayMs: 60 }, fx: "firering", landFx: true,
      }),
    ],
    back: KAEL_BACK,
    side: KAEL_SIDE,
    sideLeft: KAEL_SIDE_LEFT,
    shot: withCuts(SHOT_CHAIN), // rapid flame shots ending in the great flame
    special: withCut(RISING_PHOENIX, "pillar"),
    // X, held: a stream of fire from his hand that sets the ground alight where it lands.
    bend: {
      id: "fire_stream", name: "Flame Stream", element: "fire", kind: "melee", damage: 8, range: 2.4, radius: 1.0, stepSpeed: 0,
      cooldownMs: 3500, windupMs: 260, activeMs: 80, recoveryMs: 360, anim: CASTS.oneHand, limb: { bone: "mixamorigRightHand", size: 0.6 }, blendMs: 120,
      channel: { holdAt: 0.95, maxMs: 2200, power: "flameStream" },
    },
    evade: withCut(EMBER_DASH), // the Ember Jet, in a dive pose
    followup: withCut(JET_STRIKE),
    ultimate: {
      id: SPECIAL.id,
      name: SPECIAL.name,
      maxCharge: SPECIAL.maxCharge,
      startCharge: SPECIAL.startCharge,
      chargePerDamage: SPECIAL.chargePerDamage,
      rush: withCut(SPECIAL_RUSH),
      flurry: SPECIAL_FLURRY.map((a, i) => withCut(a, i === SPECIAL_FLURRY.length - 1 ? "explosion" : undefined)),
      rushMaxDistance: SPECIAL.rushMaxDistance,
      rushMinDistance: SPECIAL.rushMinDistance,
      explosionRadius: SPECIAL.explosionRadius,
      explosionDamage: SPECIAL.explosionDamage,
    },
  },
  clips: ACROBAT_CLIPS,
  traits: { flight: true },
};

/** Every style the game knows by id. Add a martial art here and characters can use it. */
export const STYLES: Readonly<Record<string, StyleDef>> = {
  [northernShaolin.id]: northernShaolin,
  [taiChi.id]: taiChi,
  [hungGar.id]: hungGar,
  [baguazhang.id]: baguazhang,
  [karate.id]: karate,
  [muayThai.id]: muayThai,
  [kalaripayattu.id]: kalaripayattu,
  [wingChun.id]: wingChun,
  [aikido.id]: aikido,
};

/** The style an element uses unless a character picks another. */
export const ELEMENT_DEFAULT_STYLE: Partial<Record<Element, string>> = {
  fire: northernShaolin.id,
  water: taiChi.id,
  earth: hungGar.id,
  air: baguazhang.id,
};
