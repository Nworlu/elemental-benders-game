// Water: Aikido (Isen). Calm, patient, turning the other fighter's force back
// on them. Few strikes of his own: most of his moves turn blows aside and send
// shots back (deflect), he slips and pivots round an attack, and his water does
// the rest the way Lian's does in her strings: a disc of water hurled from a
// turn, a whirlpool rising under him, a ring of water at his waist, a palm that
// freezes. Built from Isen's own Mixamo clips (blocks, a dodge, a pivot, a
// throw, a jab and uppercut string), and Lian's for the water he bends.

import type { StyleDef } from "../core/kit";
import { ACROBAT_CLIPS } from "./moveLibrary";
import { BOTH, cutOf, L, LF, R, RF, styleMoves } from "./styleKit";

const cut = cutOf("isen");
const lian = cutOf("lian");
const TURN_ASIDE = cut("center-block", 0.05, 0.4, 1.1); // the arms meet the blow and turn it
const DODGE = cut("dodging", 0.2, 0.6, 1.5);
const PIVOT = cut("pivot", 0.4, 0.9, 1.6); // a full turn on the spot: the redirect
const DISC = cut("frisbee-throw", 1.0, 1.47, 2.0); // a disc of water flung from the turn
// The jab and uppercut string, one blow at a time.
const J1 = cut("uppercut-jab", 0.55, 0.8, 1.0);
const J2 = cut("uppercut-jab", 1.15, 1.4, 1.6);
const J3 = cut("uppercut-jab", 1.6, 1.77, 1.9);
const J4 = cut("uppercut-jab", 1.9, 2.03, 2.2);
const J5 = cut("uppercut-jab", 2.2, 2.3, 2.42);
const J6 = cut("uppercut-jab", 2.42, 2.53, 2.9);
// Lian's casting, for the water.
const LASH = lian("magic-1h", 1.0, 1.3, 1.75);
const PUSH = lian("magic-2h", 0.95, 1.2, 1.7);
const PALM = lian("cast-2h", 0.62, 0.9, 1.35);
const RAISE = lian("magic-2h-03", 0.3, 0.75, 1.2);
const RING = lian("magic-2h-02", 0.75, 1.3, 2.0);
const CRESCENT = lian("meia-lua", 1.15, 1.67, 2.15);
const SNAP_KICK = lian("kicking", 1.05, 1.33, 1.6);

const { m, shot, dash, flurry, bend } = styleMoves("water", 160, 0.95);

// Standing: still water. Two blows, a turn that takes theirs aside, two more, and the ground under them bursting into a geyser.
const LIGHT = [
  m("isen_jab", "Jab", 6, 1.8, 0.7, 200, 220, J1, L(0.4)),
  m("isen_uppercut", "Rising Palm", 7, 1.8, 0.8, 220, 240, J2, R(0.45)),
  m("isen_turn_aside", "Turn Aside", 6, 1.8, 1.0, 220, 240, TURN_ASIDE, BOTH(0.5), { step: 0, deflect: 550 }),
  m("isen_jab2", "Flowing Jab", 7, 1.8, 0.75, 160, 200, J3, L(0.4)),
  m("isen_cross", "Returning Fist", 8, 1.8, 0.75, 160, 220, J4, R(0.45)),
  m("isen_lash", "Water Lash", 9, 2.4, 0.9, 260, 260, LASH, R(0.5)),
  m("isen_turning_tide", "Turning Tide", 14, 2.4, 1.1, 340, 400, PIVOT, BOTH(0.6), { step: 0, cooldown: 800, deflect: 400, fx: "geyser" }),
];

// Heavy: redirection. Every step turns their blow aside before it answers; the last freezes them.
const HEAVY = [
  m("isen_heavy_aside", "Turn Aside", 7, 1.8, 1.0, 220, 240, TURN_ASIDE, BOTH(0.5), { step: 0, deflect: 700 }),
  m("isen_pivot", "Pivot", 10, 2.2, 1.1, 320, 300, PIVOT, BOTH(0.55), { step: 0, deflect: 500 }),
  m("isen_heavy_push", "Returning Push", 12, 2.4, 1.0, 280, 320, PUSH, BOTH(0.55), { step: 1 }),
  m("isen_heavy_crescent", "Crescent", 12, 2.5, 1.1, 340, 320, CRESCENT, LF(0.6)),
  m("isen_frozen_return", "Frozen Return", 16, 2.2, 1.1, 300, 420, PALM, BOTH(0.65), { step: 0.6, cooldown: 900, deflect: 300, freeze: 1600 }),
];

// Forward: a jab in, a lash, a whip that draws them back onto him, and a disc of water hurled from the turn, homing.
const FORWARD = [
  m("isen_fwd_jab", "Stepping Jab", 6, 1.9, 0.7, 180, 200, J5, L(0.4), { step: 2.6 }),
  m("isen_fwd_lash", "Surging Lash", 9, 2.6, 0.9, 240, 260, LASH, R(0.5), { step: 2.4 }),
  m("isen_fwd_aside", "Turn Aside", 6, 1.8, 1.0, 220, 240, TURN_ASIDE, BOTH(0.5), { step: 1, deflect: 550 }),
  m("isen_fwd_current", "Returning Current", 10, 3.6, 0.9, 280, 300, LASH, R(0.55), { step: 0.4, cooldown: 600, pull: 9 }),
  m("isen_tide_disc", "Tide Disc", 15, 2.4, 1.0, 340, 380, DISC, R(0.6), { step: 0.6, cooldown: 900, launch: { speed: 22, radius: 0.6, lifetimeMs: 1200, homing: true, ice: true } }),
];

// Heavy, with a direction held (right mouse with W, S, A or D).
// Forward (Irimi, entering): he turns their blow aside as he steps in, pushes
// through them, and pivots into a throw that drives them to the floor.
const HEAVY_FORWARD = [
  m("isen_hf_aside", "Entering Turn", 7, 1.8, 1.0, 220, 240, TURN_ASIDE, BOTH(0.5), { step: 2, deflect: 600 }),
  m("isen_hf_push", "Entering Push", 12, 2.4, 1.0, 280, 300, PUSH, BOTH(0.55), { step: 2.2 }),
  m("isen_hf_throw", "Irimi Throw", 15, 2.2, 1.1, 320, 420, PIVOT, BOTH(0.6), { step: 0.6, cooldown: 900, floors: true, push: 9 }),
];
// Back (Tenkan, turning): he slips away, a whip of water draws whoever follows
// in after him, and the ground under them answers with a geyser.
const HEAVY_BACK = [
  m("isen_hb_slip", "Turning Away", 6, 1.8, 0.9, 260, 240, DODGE, BOTH(0.45), { step: -2, evade: 450 }),
  m("isen_hb_whip", "Drawing Whip", 9, 3.6, 0.9, 260, 280, LASH, R(0.55), { step: 0, pull: 9 }),
  m("isen_hb_geyser", "Geyser Return", 14, 2.4, 1.0, 300, 400, PALM, BOTH(0.6), { step: 0, cooldown: 1000, deflect: 300, fx: "geyser" }),
];
// Sideways (Whirlpool Turn): a pivot round them that turns their blow aside, a
// crescent, and a wrist turn that throws them down, frozen.
const HEAVY_SIDE = [
  m("isen_hs_pivot", "Circling Pivot", 10, 2.2, 1.1, 320, 300, PIVOT, BOTH(0.55), { step: 0, side: 1.8, deflect: 500 }),
  m("isen_hs_crescent", "Turning Crescent", 12, 2.5, 1.1, 340, 320, CRESCENT, LF(0.6), { step: 0.4, side: 1.2 }),
  m("isen_hs_kote", "Wrist Turn", 13, 2.0, 1.0, 260, 380, TURN_ASIDE, BOTH(0.55), { step: 0.6, cooldown: 800, freeze: 800, floors: true }),
];

// Back: a dodge away, a turn that catches what follows, and a wall of ice.
const BACK = [
  m("isen_back_dodge", "Slip Away", 5, 1.8, 0.9, 260, 240, DODGE, BOTH(0.45), { step: -2.2, evade: 450 }),
  m("isen_back_aside", "Turn Aside", 6, 1.8, 1.0, 220, 240, TURN_ASIDE, BOTH(0.5), { step: -1, deflect: 600 }),
  m("isen_ice_wall", "Ice Wall", 8, 2.6, 1.3, 260, 420, TURN_ASIDE, BOTH(0.45), { step: -1, cooldown: 1500, evade: 400, fx: "icewall" }),
  m("isen_frost_palm", "Frost Palm", 12, 2.4, 1.15, 280, 360, PALM, BOTH(0.55), { step: -1.4, cooldown: 800, evade: 300, freeze: 1400 }),
];

// Right: a dodge round them, a pivot that turns their blow, and the whirlpool rising under him into a spout.
const SIDE = [
  m("isen_side_dodge", "Circling Slip", 5, 1.8, 0.9, 260, 240, DODGE, BOTH(0.45), { step: 0, side: 3, evade: 450 }),
  m("isen_side_pivot", "Pivot Round", 10, 2.2, 1.1, 320, 300, PIVOT, BOTH(0.55), { step: 0, side: 1.6, deflect: 500 }),
  m("isen_side_snap", "Snap Kick", 9, 2.2, 0.9, 260, 260, SNAP_KICK, LF(0.5), { step: 0, side: 1.8 }),
  m("isen_side_frost", "Frost Palm", 12, 2.2, 1.0, 280, 340, PALM, BOTH(0.55), { step: 0, side: 1, cooldown: 800, freeze: 1300 }),
  // ...and the water drawn out into a long whip that cracks across and reels them in to him.
  m("isen_water_lash", "Returning Lash", 11, 2.6, 1.1, 300, 340, TURN_ASIDE, BOTH(0.55), { step: 0, cooldown: 1800, evade: 250, pull: 9, fx: "whip" }),
];
// Left: a slip the other way, a snap kick, a spinning crescent, and a ring of water at his waist.
const SIDE_LEFT = [
  m("isen_side_jab", "Slipping Jab", 6, 1.8, 0.7, 180, 200, J1, L(0.4), { step: 0, side: 2.6, evade: 220 }),
  m("isen_side_kick", "Snap Kick", 9, 2.2, 0.9, 260, 260, SNAP_KICK, LF(0.5), { step: 0, side: 1.8 }),
  m("isen_side_crescent", "Spinning Crescent", 12, 2.5, 1.1, 340, 320, CRESCENT, LF(0.6), { step: 0, side: 1.4 }),
  m("isen_ice_spray", "Ice Spray", 10, 2.0, 0.9, 240, 300, LASH, R(0.5), { step: 0, cooldown: 1200, launch: { speed: 30, radius: 0.24, lifetimeMs: 800, fan: 3, ice: true } }),
  m("isen_tide_ring", "Tide Ring", 3, 1.6, 0.8, 380, 380, RING, BOTH(0.5), { step: 0, cooldown: 3000, fx: "ring" }),
];

// In the air: a lash, a palm, and the water driven down.
const AIR = [
  m("isen_air_lash", "Air Lash", 6, 2.0, 0.8, 220, 220, LASH, R(0.42), { step: 1.5 }),
  m("isen_air_palm", "Air Palm", 7, 2.0, 0.85, 220, 230, PALM, BOTH(0.42), { step: 1.5 }),
  m("isen_falling_tide", "Falling Tide", 14, 2.4, 1.15, 300, 340, PUSH, BOTH(0.6), { step: 1.5, cooldown: 700, freeze: 900 }),
];

// Shots (Q): shards of ice, then a disc of water from the turn.
const SHOTS = [
  shot("isen_shard1", "Ice Shard", 6, 32, 0.24, 200, 140, LASH, R(0.4), { ice: true }),
  shot("isen_shard2", "Ice Shard", 7, 32, 0.26, 200, 140, PALM, BOTH(0.4), { ice: true }),
  shot("isen_disc", "Water Disc", 16, 22, 0.55, 340, 380, DISC, R(0.55), { homing: true, ice: true, cooldown: 1000, life: 1400 }),
];

/** Still Water (E): he stands and waits, turning aside anything that comes for a long moment, then freezes whoever is close. */
const SPECIAL = m("isen_still_water", "Still Water", 18, 2.6, 1.4, 700, 420, TURN_ASIDE, BOTH(0.65), { step: 0, cooldown: 4500, deflect: 900, freeze: 1600, fx: "ring" });

/** Slip (C): a quick dodge along the ground. */
const EVADE = dash("isen_slip", "Slip", 7, 6.5, DODGE, BOTH(0.4));
const FOLLOWUP = m("isen_step_palm", "Returning Palm", 13, 2.6, 0.9, 200, 320, PALM, BOTH(0.5), { step: 5, freeze: 700 });

const RUSH = { ...dash("isen_still_rush", "Maelstrom", 14, 9, DODGE, BOTH(0.55)), invulnerableShare: 1, cooldownMs: 0, recoveryMs: 40, activeMs: 260 };

export const aikido: StyleDef = {
  id: "aikido",
  name: "Aikido",
  art: "Aikido",
  element: "water",
  summary: "Calm and patient: most of his moves turn the other fighter's blows aside and send their shots back, and his water answers: a hurled disc, a whirlpool, a ring of water, ice.",
  clips: ACROBAT_CLIPS,
  comboNames: { light: "Still Water", heavy: "Redirection", heavyForward: "Irimi", heavyBack: "Tenkan", heavySide: "Whirlpool Turn", forward: "Tide Disc", back: "Slip Away", side: "Whirlpool", sideLeft: "Tide Ring", air: "Falling Tide", slam: "Frozen Fall", shot: "Water Disc" },
  // How it feels: patient: he waits, and his throws hurl you.
  feel: { pace: 0.88, weight: 1.3, move: 0.95, jump: 1 },
  // Calm and open-palmed between moves (until his own idle: Aera's circling stance).
  stance: "/animations/aera/fight-idle.fbx",
  slots: {
    light: LIGHT, heavy: HEAVY, heavyForward: HEAVY_FORWARD, heavyBack: HEAVY_BACK, heavySide: HEAVY_SIDE, forward: FORWARD, back: BACK, side: SIDE, sideLeft: SIDE_LEFT, air: AIR, shot: SHOTS,
    special: SPECIAL, evade: EVADE, followup: FOLLOWUP,
    // X, held: still as a pool, every blow turned aside while he waits; let go and the pool erupts under them as a geyser.
    bend: bend(m("isen_mirror_pool", "Mirror Pool", 14, 2.4, 1.2, 240, 380, TURN_ASIDE, BOTH(0.6), { step: 0, cooldown: 5000 }), "spinGuard", 2600),
    ultimate: {
      // Maelstrom: he closes in still and turning, then raises both hands and a
      // great whirlpool tears up under them alone: it carries them high and holds
      // them spinning while he stands calm below, then collapses and drives them
      // down into the floor. He never leaves the ground.
      id: "still_water_ult", name: "Maelstrom", maxCharge: 100, startCharge: 100, chargePerDamage: 1.6,
      rush: RUSH,
      flurry: [
        flurry("still_1", "Maelstrom", 160, J1, L(0.5), 7),
        flurry("still_2", "Maelstrom", 170, J2, R(0.5), 8),
        { ...flurry("still_turn", "Maelstrom", 260, PIVOT, BOTH(0.6), 9), deflectMs: 300 },
        flurry("still_3", "Maelstrom", 140, J3, L(0.5), 7),
        flurry("still_4", "Maelstrom", 140, J6, R(0.5), 8),
        { ...flurry("still_finish", "Maelstrom", 460, RAISE, BOTH(0.85), 18), range: 3, radius: 1.6, activeMs: 140, recoveryMs: 700, fx: "maelstrom" as const },
      ],
      rushMaxDistance: 9, rushMinDistance: 1.4, explosionRadius: 6, explosionDamage: 42,
    },
  },
  traits: { flight: false },
};
