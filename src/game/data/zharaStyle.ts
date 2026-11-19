// Fire: Kalaripayattu (Zhara). The fire dancer: wide, leaping and acrobatic,
// changing height all the time, her cape sweeping. Her cape spin turns blows
// aside and sends shots back at the shooter (deflect), and her fire is built
// into her strings the way Lian builds water into hers: her kicks leave rings
// of flame where she lands, she backs off behind a veil of fire, and her leaps
// come down burning. Built from Zhara's own Mixamo clips (her cape re-tied to
// her shoulders: scripts/assets/retie_cape.py), with capoeira's shared cuts.

import type { StyleDef } from "../core/kit";
import { ACROBAT_CLIPS, CAPOEIRA, GINGA_FOOTWORK } from "./moveLibrary";
import { BOTH, cutOf, FEET, L, LF, R, RF, styleMoves } from "./styleKit";

const cut = cutOf("zhara");
const SNAP_KICK = cut("mma-kick", 0.4, 0.73, 1.2);
const CRESCENT = cut("inside-crescent-kick", 0.9, 1.3, 1.9); // a jumping spin, the leg sweeping in
const SWEEP = cut("leg-sweep", 0.9, 1.27, 1.8); // low, round the floor
const SPIN_KICK = cut("spin-kick", 1.2, 1.8, 2.4);
const BUTTERFLY = cut("butterfly-kick", 1.5, 2.0, 2.5); // body flat in the air, legs scissoring
const FLYING_KICK = cut("flying-kick", 0.05, 0.47, 1.1, "clamp"); // a leap, the leg out at the top
const CAPE_SPIN = cut("northern-soul-spin", 0.25, 0.9, 1.7); // a spin on one foot, the cape flaring round
const BACKFLIP = cut("backflip", 0.3, 0.9, 1.6, "clamp");

const { m, shot, dash, flurry, bend } = styleMoves("fire", 150, 0.9);

// Standing: the fire dance: kicks that change height, a cape spin that turns blows aside, and a crescent that throws fire.
const LIGHT = [
  m("zhara_snap", "Snap Kick", 7, 2.3, 0.85, 220, 250, SNAP_KICK, RF(0.45)),
  m("zhara_crescent", "Crescent", 9, 2.4, 1.0, 300, 280, CRESCENT, RF(0.55)),
  m("zhara_sweep", "Floor Sweep", 9, 2.3, 1.1, 280, 290, SWEEP, RF(0.55), { step: 0.6 }),
  m("zhara_spin_kick", "Turning Heel", 11, 2.5, 1.1, 340, 300, SPIN_KICK, RF(0.55)),
  m("zhara_cape_spin", "Cape Spin", 8, 2.0, 1.2, 300, 300, CAPE_SPIN, BOTH(0.6), { step: 0, deflect: 650 }),
  m("zhara_butterfly", "Butterfly", 13, 2.6, 1.2, 380, 360, BUTTERFLY, FEET(0.6), { step: 1.6 }),
  m("zhara_sun_crescent", "Sun Crescent", 15, 2.6, 1.2, 360, 380, CRESCENT, RF(0.65), { cooldown: 700, launch: { speed: 20, radius: 0.7, lifetimeMs: 900, homing: true } }),
];

// Heavy: the cape whirls, a butterfly kick, a turning heel, and the wings of the sun: a spin that leaves a ring of fire round her.
const HEAVY = [
  m("zhara_cape_whirl", "Cape Whirl", 9, 2.2, 1.2, 300, 300, CAPE_SPIN, BOTH(0.6), { step: 0, deflect: 700 }),
  m("zhara_heavy_butterfly", "Butterfly", 13, 2.6, 1.2, 380, 360, BUTTERFLY, FEET(0.6), { step: 1.6 }),
  m("zhara_heavy_heel", "Turning Heel", 14, 2.6, 1.15, 360, 320, SPIN_KICK, RF(0.6)),
  m("zhara_heavy_sweep", "Ash Sweep", 12, 2.4, 1.2, 300, 300, SWEEP, RF(0.6), { ignite: 2000 }),
  m("zhara_wings", "Wings of Flame", 17, 2.4, 1.4, 360, 420, CAPE_SPIN, BOTH(0.75), { step: 0, cooldown: 900, deflect: 500, fx: "firering" }),
];

// Heavy, with a direction held (right mouse with W, S, A or D).
// Forward (Sunfall): a running crescent, the butterfly, and a flying kick that
// throws them across the floor and leaves a wall of fire where she lands.
const HEAVY_FORWARD = [
  m("zhara_hf_crescent", "Running Crescent", 11, 2.5, 1.0, 300, 280, CRESCENT, RF(0.55), { step: 2.4 }),
  m("zhara_hf_butterfly", "Driving Butterfly", 13, 2.6, 1.2, 380, 340, BUTTERFLY, FEET(0.6), { step: 2 }),
  m("zhara_hf_sunfall", "Sunfall", 16, 2.6, 1.2, 420, 380, FLYING_KICK, LF(0.65), {
    step: 0, cooldown: 900, push: 14, fx: "firewall", landFx: true, leap: { up: 5, forward: 5, ms: 480, delayMs: 60 },
  }),
];
// Back (Rising Sun): the cape turns their blow aside as she gives ground, an ash
// sweep sets the floor burning, and a rising crescent launches them off a pillar of fire.
const HEAVY_BACK = [
  m("zhara_hb_veil", "Cape Veil", 8, 2.2, 1.2, 300, 300, CAPE_SPIN, BOTH(0.6), { step: -1.4, deflect: 700 }),
  m("zhara_hb_sweep", "Ash Sweep", 11, 2.4, 1.2, 280, 300, SWEEP, RF(0.6), { step: -0.4, ignite: 2000 }),
  m("zhara_hb_rising", "Rising Sun", 15, 2.5, 1.1, 340, 380, CRESCENT, RF(0.65), { step: 2.4, cooldown: 900, fx: "pillar", lift: 9 }),
];
// Sideways (Cape Wrap): a turning heel round them, then the cape's fire spun
// out into a long whip that cracks across in front and drags whoever it
// catches in, and a sweep onto burning ground.
const HEAVY_SIDE = [
  m("zhara_hs_heel", "Circling Heel", 11, 2.5, 1.1, 340, 300, SPIN_KICK, RF(0.55), { step: 0, side: 2, evade: 200 }),
  m("zhara_hs_wrap", "Whip of the Sun", 10, 2.8, 1.3, 300, 300, CAPE_SPIN, BOTH(0.6), { step: 0, side: 1.2, deflect: 400, pull: 7, fx: "whip", ignite: 1800 }),
  m("zhara_hs_floor", "Floor of Embers", 13, 2.4, 1.2, 300, 360, SWEEP, RF(0.6), { step: 0.4, cooldown: 800, ignite: 3000, floors: true }),
];

// Forward: a snap kick in, then the phoenix leap: up and over, coming down in a ring of fire.
const FORWARD = [
  m("zhara_fwd_snap", "Stepping Kick", 8, 2.4, 0.9, 220, 250, SNAP_KICK, RF(0.5), { step: 2.4 }),
  m("zhara_fwd_crescent", "Running Crescent", 10, 2.5, 1.0, 300, 280, CRESCENT, RF(0.55), { step: 2 }),
  m("zhara_sun_arc", "Sun Arc", 11, 2.4, 1.0, 300, 300, SPIN_KICK, RF(0.55), { step: 1.4, launch: { speed: 24, radius: 0.55, lifetimeMs: 650 } }),
  m("zhara_floor_fire", "Floor of Fire", 11, 2.4, 1.1, 280, 300, SWEEP, RF(0.55), { step: 1, ignite: 2500 }),
  m("zhara_phoenix_leap", "Phoenix Leap", 16, 2.6, 1.2, 420, 360, FLYING_KICK, LF(0.65), {
    step: 0, cooldown: 900, leap: { up: 7, forward: 6, ms: 560, delayMs: 60 }, fx: "firering", landFx: true,
  }),
];

// Back: a backflip away, a low sweep, and a veil of fire thrown up between you.
const BACK = [
  m("zhara_backflip", "Backflip", 10, 2.2, 1.0, 560, 380, BACKFLIP, RF(0.55), { step: 0, evade: 850, leap: { up: 5.2, forward: -4.5, ms: 520, delayMs: 240 } }),
  m("zhara_back_sweep", "Retreating Sweep", 9, 2.3, 1.1, 280, 280, SWEEP, RF(0.55), { step: -1.4, evade: 200 }),
  m("zhara_ember_arc", "Ember Arc", 10, 2.4, 1.0, 300, 300, CRESCENT, RF(0.55), { step: -0.8, launch: { speed: 24, radius: 0.55, lifetimeMs: 650 } }),
  m("zhara_ash_kick", "Ash Kick", 9, 2.2, 0.9, 220, 260, SNAP_KICK, RF(0.5), { step: -1, ignite: 2000 }),
  m("zhara_fire_veil", "Fire Veil", 9, 2.2, 1.2, 300, 360, CAPE_SPIN, BOTH(0.6), { step: -1, cooldown: 2500, deflect: 600, fx: "firewall" }),
];

// Right: a cartwheel of flame across, a turning heel, and the cape spun into a ring of fire.
const SIDE = [
  m("zhara_flame_wheel", "Flame Wheel", 10, 2.2, 1.0, 360, 300, CAPOEIRA.au, LF(0.55), { step: 0, side: 4.4, stepAll: true, evade: 600, ignite: 2500, mirrorWhen: 1 }),
  m("zhara_side_snap", "Slipping Kick", 7, 2.3, 0.85, 220, 240, SNAP_KICK, RF(0.45), { step: 0, side: 2.4, evade: 200 }),
  m("zhara_side_heel", "Turning Heel", 11, 2.5, 1.1, 340, 300, SPIN_KICK, RF(0.55), { step: 0, side: 1.6 }),
  m("zhara_flame_spiral", "Flame Spiral", 12, 2.6, 1.2, 380, 340, BUTTERFLY, FEET(0.6), { step: 0, side: 1.2, ignite: 2500 }),
  m("zhara_side_ring", "Ring of the Sun", 13, 2.4, 1.3, 320, 380, CAPE_SPIN, BOTH(0.65), { step: 0, cooldown: 3000, deflect: 500, fx: "firering" }),
];
// Left: an aerial away, a crescent across, and a butterfly that sets the ground alight.
const SIDE_LEFT = [
  m("zhara_aerial", "Aerial", 10, 2.4, 1.1, 640, 340, CAPOEIRA.aerialEvade, FEET(0.55), { step: 0, side: 4.4, stepAll: true, evade: 700, mirrorWhen: -1 }),
  m("zhara_side_crescent", "Crescent Across", 11, 2.4, 1.0, 300, 280, CRESCENT, RF(0.55), { step: 0, side: 1.6 }),
  m("zhara_side_spin", "Turning Heel", 11, 2.5, 1.1, 340, 300, SPIN_KICK, RF(0.55), { step: 0, side: 1.2 }),
  m("zhara_cape_fan", "Cape of Embers", 10, 2.0, 1.1, 300, 320, CAPE_SPIN, BOTH(0.55), { step: 0, deflect: 400, cooldown: 1500, launch: { speed: 24, radius: 0.32, lifetimeMs: 800, fan: 5 } }),
  m("zhara_burning_butterfly", "Burning Butterfly", 14, 2.6, 1.2, 380, 360, BUTTERFLY, FEET(0.6), { step: 0, side: 1.2, ignite: 3000, cooldown: 800 }),
];

// In the air: a snap kick, a crescent, and the flying kick driven down.
const AIR = [
  m("zhara_air_snap", "Air Kick", 7, 2.2, 0.9, 200, 230, SNAP_KICK, RF(0.45), { step: 1.5 }),
  m("zhara_air_crescent", "Air Crescent", 9, 2.4, 1.0, 260, 260, CRESCENT, RF(0.55), { step: 1.5 }),
  m("zhara_falling_star", "Falling Star", 15, 2.4, 1.1, 320, 340, FLYING_KICK, LF(0.6), { step: 1.2, cooldown: 800, fx: "firering" }),
];

// Shots (Q): fire flicked off the cape's hem, then a crescent of flame.
const SHOTS = [
  shot("zhara_cape_flick", "Cape Flick", 6, 28, 0.3, 200, 150, CAPE_SPIN, R(0.4)),
  shot("zhara_cape_flick2", "Cape Flick", 7, 28, 0.3, 200, 150, CAPE_SPIN, L(0.4)),
  shot("zhara_fire_crescent", "Fire Crescent", 18, 22, 0.7, 300, 380, CRESCENT, RF(0.55), { homing: true, cooldown: 1000, life: 1300 }),
];

/**
 * Cape of the Sun (E): she spins, her cape turning everything that comes at
 * her aside, and flings it open: seven blades of fire fan out and home in.
 */
const SPECIAL = m("zhara_cape_of_the_sun", "Cape of the Sun", 14, 2.6, 1.4, 700, 420, CAPE_SPIN, BOTH(0.7), {
  step: 0, cooldown: 4500, deflect: 1300, launch: { speed: 22, radius: 0.45, lifetimeMs: 1300, homing: true, fan: 7 },
});

/** Dancer's Step (C): a quick glide along the ground. */
const EVADE = dash("zhara_dancer_step", "Dancer's Step", 8, 7, CAPE_SPIN, BOTH(0.45));
const FOLLOWUP = m("zhara_step_crescent", "Crescent", 14, 3, 1.1, 220, 340, CRESCENT, RF(0.6), { step: 6 });

const RUSH = { ...dash("zhara_wings_rush", "Wings of the Sun", 14, 9, CAPE_SPIN, BOTH(0.55)), invulnerableShare: 1, cooldownMs: 0, recoveryMs: 40, activeMs: 260 };

export const kalaripayattu: StyleDef = {
  id: "kalaripayattu",
  name: "Kalaripayattu",
  art: "Kalaripayattu",
  element: "fire",
  summary: "The fire dancer: leaping, spinning kicks that change height all the time, a cape spin that turns blows aside and sends shots back, and rings and veils of flame left where she lands.",
  clips: ACROBAT_CLIPS,
  // She never stands still: the swaying dance steps of the ginga, facing her opponent.
  footwork: GINGA_FOOTWORK,
  comboNames: { light: "Fire Dance", heavy: "Wings of Flame", heavyForward: "Sunfall", heavyBack: "Rising Sun", heavySide: "Cape Wrap", forward: "Phoenix Leap", back: "Fire Veil", side: "Ring of the Sun", sideLeft: "Burning Butterfly", air: "Falling Star", slam: "Comet Fall", shot: "Cape Fire" },
  // How it feels: a leaping dancer: high jumps, wide sweeping kicks.
  feel: { pace: 0.95, weight: 1, move: 1.1, jump: 1.22 },
  slots: {
    light: LIGHT, heavy: HEAVY, heavyForward: HEAVY_FORWARD, heavyBack: HEAVY_BACK, heavySide: HEAVY_SIDE, forward: FORWARD, back: BACK, side: SIDE, sideLeft: SIDE_LEFT, air: AIR, shot: SHOTS,
    special: SPECIAL, evade: EVADE, followup: FOLLOWUP,
    // X, held: a cyclone of fire round her spinning cape; it turns everything aside, and bursts into a ring of fire.
    bend: bend(m("zhara_cyclone", "Fire Cyclone", 12, 2.4, 1.2, 260, 380, CAPE_SPIN, BOTH(0.6), { step: 0, cooldown: 5000 }), "spinGuard", 2200),
    ultimate: {
      id: "wings_of_the_sun", name: "Wings of the Sun", maxCharge: 100, startCharge: 100, chargePerDamage: 1.5,
      rush: RUSH,
      flurry: [
        flurry("sun_snap", "Wings of the Sun", 170, SNAP_KICK, RF(0.55), 8),
        flurry("sun_crescent", "Wings of the Sun", 230, CRESCENT, RF(0.6), 10),
        { ...flurry("sun_spin", "Wings of the Sun", 240, CAPE_SPIN, BOTH(0.6), 9), fx: "firering" as const },
        flurry("sun_heel", "Wings of the Sun", 260, SPIN_KICK, RF(0.65), 11),
        flurry("sun_butterfly", "Wings of the Sun", 300, BUTTERFLY, FEET(0.65), 12),
        { ...flurry("sun_finish", "Wings of the Sun", 440, FLYING_KICK, LF(0.85), 26), range: 3, radius: 1.6, activeMs: 140, recoveryMs: 560, fx: "firering" as const, deflectMs: 400 },
      ],
      rushMaxDistance: 9, rushMinDistance: 1.4, explosionRadius: 6, explosionDamage: 45,
    },
  },
  traits: { flight: false },
};
