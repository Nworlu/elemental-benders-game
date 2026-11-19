// Fire: Muay Thai (Rin). The art of eight limbs, burning. Forward and
// relentless up close: elbows and knees that set the ground under them alight
// (ignite), shin kicks, and fire built into her strings the way Lian builds
// water into hers: back away and she leaves a wall of flame between you; circle
// right and her round kick closes a ring of fire around her; circle left and her
// path burns. Built from Rin's own Mixamo clips (strike times measured with
// scripts/assets/strike_times.py; elbows and knees with STRIKE_LIMBS).

import type { StyleDef } from "../core/kit";
import { ACROBAT_CLIPS, CAPOEIRA } from "./moveLibrary";
import { BOTH, cutOf, L, LF, LK, R, RE, RF, RK, styleMoves } from "./styleKit";

const cut = cutOf("rin");
const JAB = cut("flying-knee-punch-combo", 0.05, 0.2, 0.36); // the lead hand
const CROSS = cut("flying-knee-punch-combo", 0.42, 0.7, 0.86); // the rear hand
const RISING_KNEE = cut("flying-knee-punch-combo", 0.95, 1.2, 1.45); // a jumping knee
const DROP_FIST = cut("flying-knee-punch-combo", 1.5, 1.77, 2.2); // the fist driven down after it
const HOOK = cut("hook", 0.85, 1.2, 1.6);
const ELBOW = cut("elbow-punch", 0.3, 0.63, 1.05);
const SPEAR_ELBOW = cut("illegal-elbow-punch", 0.35, 0.7, 1.2); // the elbow driven down from above
const KNEE = cut("knee-kick-lead", 0.45, 0.8, 1.3);
const LOW_KICK = cut("low-kick", 0.3, 0.6, 1.05);
const BODY_KICK = cut("mma-kick", 0.5, 0.83, 1.3);
const TEEP = cut("pontera", 0.2, 0.53, 1.0); // the push kick
const STANCE = cut("boxing-idle", 0, 0.6, 1.4, "pin");

const { m, shot, dash, flurry, bend } = styleMoves("fire", 90, 0.92);

// Standing: the long string of eight limbs: fists, an elbow, a knee, the low kick and the body kick, burning.
const LIGHT = [
  m("rin_jab", "Jab", 6, 1.8, 0.7, 190, 210, JAB, L(0.4)),
  m("rin_cross", "Cross", 7, 1.9, 0.75, 200, 220, CROSS, R(0.45), { step: 1.4 }),
  m("rin_hook", "Hook", 9, 1.8, 0.85, 260, 260, HOOK, L(0.5)),
  m("rin_elbow", "Sok Elbow", 10, 1.6, 0.8, 230, 260, ELBOW, RE(0.45), { step: 1.4, ignite: 1500 }),
  m("rin_knee", "Khao Knee", 11, 1.6, 0.85, 280, 280, KNEE, LK(0.45), { step: 1.6 }),
  m("rin_low_kick", "Burning Shin", 10, 2.1, 0.9, 240, 260, LOW_KICK, RF(0.5), { ignite: 1500 }),
  m("rin_body_kick", "Teh Body Kick", 14, 2.4, 1.0, 320, 340, BODY_KICK, RF(0.55), { step: 1, cooldown: 600, fx: "pillar" }),
];

// Heavy: the clinch on fire: elbows and knees, one after another, the last knee leaving them in a ring of flame.
const HEAVY = [
  m("rin_heavy_elbow", "Elbow", 10, 1.6, 0.8, 230, 260, ELBOW, RE(0.45), { step: 1.4 }),
  m("rin_spear_elbow", "Spear Elbow", 12, 1.7, 0.85, 300, 300, SPEAR_ELBOW, RE(0.5), { step: 1.2, ignite: 2000 }),
  m("rin_heavy_knee", "Knee", 12, 1.6, 0.85, 280, 280, KNEE, LK(0.5), { step: 1.6 }),
  m("rin_rising_knee", "Rising Knee", 13, 1.8, 0.9, 260, 300, RISING_KNEE, RK(0.5), { step: 1.8 }),
  m("rin_drop_fist", "Falling Fist", 12, 1.8, 0.9, 260, 300, DROP_FIST, R(0.5), { step: 1 }),
  m("rin_clinch_finish", "Eight Limbs", 17, 2.2, 1.2, 340, 420, BODY_KICK, RF(0.65), { step: 0.6, cooldown: 900, fx: "firering" }),
];

// Heavy, with a direction held (right mouse with W, S, A or D).
// Forward (Burning Charge): the teep, a spear elbow that splits any guard, and a
// rising knee that launches them off a column of fire.
const HEAVY_FORWARD = [
  m("rin_hf_teep", "Driving Teep", 10, 2.6, 0.9, 230, 260, TEEP, RF(0.5), { step: 2.6 }),
  m("rin_hf_spear", "Splitting Elbow", 13, 1.8, 0.9, 280, 300, SPEAR_ELBOW, RE(0.55), { step: 3, guardBreak: true, ignite: 1500 }),
  m("rin_hf_knee", "Skyward Knee", 15, 1.9, 1.0, 280, 380, RISING_KNEE, RK(0.6), { step: 2, cooldown: 900, fx: "pillar", lift: 9 }),
];
// Back (Counter Fire): a checking kick that turns their blow aside as she gives
// ground, a counter hook that sets them alight, and a fist driven down that floors them.
const HEAVY_BACK = [
  m("rin_hb_check", "Check", 9, 2.0, 0.9, 220, 250, LOW_KICK, RF(0.5), { step: -1.6, evade: 250, deflect: 400 }),
  m("rin_hb_hook", "Counter Hook", 12, 1.9, 0.9, 250, 280, HOOK, L(0.55), { step: 1, ignite: 1500 }),
  m("rin_hb_hammer", "Hammer of Embers", 15, 1.9, 1.0, 280, 400, DROP_FIST, R(0.6), { step: 1, cooldown: 900, fx: "firering", floors: true }),
];
// Sideways (Dump): a turning knee, a body kick, and the dump: a sweep that drops them onto burning ground.
const HEAVY_SIDE = [
  m("rin_hs_knee", "Turning Knee", 11, 1.6, 0.85, 270, 260, KNEE, LK(0.5), { step: 0, side: 2.2, evade: 200 }),
  m("rin_hs_body", "Turning Body Kick", 13, 2.4, 1.0, 320, 320, BODY_KICK, RF(0.55), { step: 0.4, side: 1.4 }),
  m("rin_hs_dump", "Burning Dump", 12, 2.1, 1.1, 260, 360, LOW_KICK, RF(0.6), { step: 0.6, cooldown: 800, ignite: 3000, floors: true }),
];

// Forward: the teep, a burning cross, and a flying knee that comes down in flames.
const FORWARD = [
  m("rin_teep", "Teep", 9, 2.6, 0.9, 220, 260, TEEP, RF(0.5), { step: 2.4 }),
  m("rin_fwd_cross", "Driving Cross", 9, 2.0, 0.8, 220, 240, CROSS, R(0.45), { step: 2.6 }),
  m("rin_fwd_elbow", "Diving Elbow", 11, 1.8, 0.85, 250, 280, SPEAR_ELBOW, RE(0.5), { step: 3, ignite: 1500 }),
  m("rin_flying_knee", "Flying Knee", 16, 2.4, 1.1, 520, 380, RISING_KNEE, RK(0.6), {
    step: 0, cooldown: 900, leap: { up: 6, forward: 6.5, ms: 520, delayMs: 120 }, fx: "firering", landFx: true,
  }),
];

// Back: she gives ground, and leaves a wall of fire between you.
const BACK = [
  m("rin_back_teep", "Push Teep", 8, 2.6, 0.9, 220, 260, TEEP, RF(0.5), { step: -1.6, evade: 200 }),
  m("rin_back_low", "Checking Kick", 9, 2.0, 0.9, 230, 250, LOW_KICK, RF(0.5), { step: -1.6, evade: 200 }),
  m("rin_back_hook", "Burning Hook", 9, 1.8, 0.85, 240, 260, HOOK, L(0.5), { step: -1.2, ignite: 2000 }),
  m("rin_fire_line", "Fire Line", 10, 2.2, 1.0, 280, 380, HOOK, L(0.55), { step: -1.2, cooldown: 2500, fx: "firewall" }),
  m("rin_ember_teep", "Ember Teep", 12, 2.4, 0.9, 240, 320, TEEP, RF(0.55), { step: -0.6, cooldown: 900, launch: { speed: 24, radius: 0.55, lifetimeMs: 650 } }),
];

// Right: slipping strikes round them, then the round kick closes a ring of fire around her.
const SIDE = [
  m("rin_slip_hook", "Slipping Hook", 8, 1.8, 0.85, 240, 240, HOOK, L(0.45), { step: 0, side: 2.6, evade: 220 }),
  m("rin_slip_elbow", "Slipping Elbow", 9, 1.6, 0.8, 230, 240, ELBOW, RE(0.45), { step: 0, side: 2.4, evade: 200 }),
  m("rin_slip_knee", "Turning Knee", 10, 1.6, 0.85, 270, 260, KNEE, LK(0.5), { step: 0, side: 2.2 }),
  m("rin_ring_of_fire", "Ring of Fire", 13, 2.4, 1.2, 320, 380, BODY_KICK, RF(0.6), { step: 0, cooldown: 3000, fx: "firering" }),
];
// Left: a cartwheel that burns the ground it crosses, into a shin kick that sets them alight.
const SIDE_LEFT = [
  m("rin_slip_cross", "Slipping Cross", 8, 1.9, 0.8, 220, 240, CROSS, R(0.45), { step: 0, side: 2.6, evade: 220 }),
  m("rin_burning_wheel", "Burning Wheel", 10, 2.2, 1.0, 360, 300, CAPOEIRA.au, LF(0.55), { step: 0, side: 4.2, stepAll: true, evade: 600, ignite: 2500 }),
  m("rin_slip_shin", "Wildfire Shin", 12, 2.1, 1.0, 260, 300, LOW_KICK, RF(0.55), { step: 0, side: 1.6, ignite: 2500 }),
  m("rin_slip_elbow_l", "Slipping Elbow", 10, 1.6, 0.8, 230, 240, ELBOW, RE(0.45), { step: 0, side: 2 }),
  m("rin_ember_fan", "Ember Fan", 12, 2.0, 0.9, 260, 320, HOOK, L(0.55), { step: 0, cooldown: 1500, launch: { speed: 26, radius: 0.32, lifetimeMs: 800, fan: 3 } }),
];

// In the air: a jab, a cross, and the knee dropped from above.
const AIR = [
  m("rin_air_jab", "Air Jab", 6, 1.8, 0.8, 190, 220, JAB, L(0.4), { step: 1.5 }),
  m("rin_air_cross", "Air Cross", 8, 1.9, 0.85, 200, 230, CROSS, R(0.45), { step: 1.5 }),
  m("rin_falling_knee", "Falling Knee", 15, 2.4, 1.1, 320, 340, RISING_KNEE, RK(0.6), { step: 1.2, cooldown: 800, fx: "firering" }),
];

// Shots (Q): fire snapped off the fists, then a teep that kicks a fireball.
const SHOTS = [
  shot("rin_ember_jab", "Ember Jab", 6, 30, 0.28, 190, 150, JAB, L(0.4)),
  shot("rin_ember_cross", "Ember Cross", 7, 30, 0.3, 200, 150, CROSS, R(0.4)),
  shot("rin_fire_teep", "Fire Teep", 18, 22, 0.6, 260, 380, TEEP, RF(0.55), { homing: true, cooldown: 1000, life: 1300 }),
];

/**
 * Clinch of Fire (E): she lunges in and takes hold. If it lands she keeps them
 * in the clinch: three burning knees, an elbow driven down, and a kick that
 * throws them out into a ring of fire.
 */
const CLINCH = (id: string, name: string, damage: number, windupMs: number, anim: typeof KNEE, l: ReturnType<typeof LK>, o: Parameters<typeof m>[9] = {}) =>
  ({ ...m(id, name, damage, 2.0, 1.1, windupMs, 120, anim, l, { step: 0.4, ...o }) });
const SPECIAL = {
  ...m("rin_clinch", "Clinch of Fire", 12, 3.2, 1.1, 300, 160, ELBOW, RE(0.6), { step: 8, cooldown: 5000, active: 120, guardBreak: true }),
  then: [
    CLINCH("rin_clinch_knee1", "Burning Knee", 8, 220, KNEE, LK(0.55), { ignite: 1500 }),
    CLINCH("rin_clinch_knee2", "Burning Knee", 8, 200, RISING_KNEE, RK(0.55)),
    CLINCH("rin_clinch_knee3", "Burning Knee", 9, 200, KNEE, LK(0.55)),
    CLINCH("rin_clinch_elbow", "Falling Elbow", 11, 240, SPEAR_ELBOW, RE(0.6), { ignite: 2500 }),
    { ...CLINCH("rin_clinch_throw", "Out of the Clinch", 14, 300, BODY_KICK, RF(0.7), { fx: "firering" }), recoveryMs: 420 },
  ],
};

/** Fire Step (C): a quick step in, low, along the ground. */
const EVADE = dash("rin_fire_step", "Fire Step", 9, 6, STANCE, RF(0.45));
const FOLLOWUP = m("rin_step_knee", "Rising Knee", 14, 2.6, 0.9, 200, 340, RISING_KNEE, RK(0.55), { step: 6 });

/** Eight Limbs Inferno (R). */
const RUSH = { ...dash("rin_inferno_rush", "Eight Limbs Inferno", 14, 9, STANCE, BOTH(0.55)), invulnerableShare: 1, cooldownMs: 0, recoveryMs: 40, activeMs: 260 };

export const muayThai: StyleDef = {
  id: "muay-thai",
  name: "Muay Thai",
  art: "Muay Thai",
  element: "fire",
  summary: "The art of eight limbs, burning: elbows and knees that set the ground alight, shin kicks, and fire built into her strings (a wall of flame as she backs off, a ring of fire as she circles).",
  stance: "/animations/rin/boxing-idle.fbx",
  clips: ACROBAT_CLIPS,
  comboNames: { light: "Eight Limbs", heavy: "Burning Clinch", heavyForward: "Burning Charge", heavyBack: "Counter Fire", heavySide: "Burning Dump", forward: "Flying Fire", back: "Fire Line", side: "Ring of Fire", sideLeft: "Wildfire Path", air: "Falling Knee", slam: "Meteor Knee", shot: "Ember Snap" },
  // How it feels: relentless and hard, always coming forward.
  feel: { pace: 1.12, weight: 1.15, move: 1.08, jump: 1 },
  slots: {
    light: LIGHT, heavy: HEAVY, heavyForward: HEAVY_FORWARD, heavyBack: HEAVY_BACK, heavySide: HEAVY_SIDE, forward: FORWARD, back: BACK, side: SIDE, sideLeft: SIDE_LEFT, air: AIR, shot: SHOTS,
    special: SPECIAL, evade: EVADE, followup: FOLLOWUP,
    // X, held: fire gathered into her fists, elbows, knees and shins; for a while after, every strike burns.
    bend: bend(m("rin_burning_limbs", "Burning Limbs", 1, 1.6, 0.8, 300, 300, ELBOW, RE(0.6), { step: 0, cooldown: 9000 }), "imbue", 1600),
    ultimate: {
      id: "eight_limbs_inferno", name: "Eight Limbs Inferno", maxCharge: 100, startCharge: 100, chargePerDamage: 1.5,
      rush: RUSH,
      flurry: [
        flurry("inferno_jab", "Eight Limbs Inferno", 150, JAB, L(0.5), 8),
        flurry("inferno_cross", "Eight Limbs Inferno", 160, CROSS, R(0.5), 8),
        flurry("inferno_elbow", "Eight Limbs Inferno", 190, ELBOW, RE(0.55), 10),
        flurry("inferno_knee", "Eight Limbs Inferno", 220, KNEE, LK(0.55), 10),
        { ...flurry("inferno_spear", "Eight Limbs Inferno", 240, SPEAR_ELBOW, RE(0.6), 11), ignite: 2500 },
        { ...flurry("inferno_rising", "Eight Limbs Inferno", 240, RISING_KNEE, RK(0.6), 12), fx: "firering" as const },
        { ...flurry("inferno_finish", "Eight Limbs Inferno", 400, BODY_KICK, RF(0.85), 26), range: 3, radius: 1.6, activeMs: 140, recoveryMs: 560, fx: "firering" as const, ignite: 4000 },
      ],
      rushMaxDistance: 9, rushMinDistance: 1.4, explosionRadius: 6, explosionDamage: 45,
    },
  },
  traits: { flight: false },
};
