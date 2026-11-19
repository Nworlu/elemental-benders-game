// Water: Wing Chun (Mei). Close, very fast, straight down the centre line. Her
// chain punches run on and on, and the water she bends rides them: the last of
// a string throws a bolt of water, her trapping hand (bong sau) turns a blow
// aside (deflect), and her strings end in water built into the fight the way
// Lian's do: a geyser burst up under them as she drives in, a wall of ice as she backs
// off, a ring of water at her waist firing blasts as she circles, and the spout
// rising under her. Built from Mei's own Mixamo clips, and Lian's for casting.

import type { StyleDef } from "../core/kit";
import { ACROBAT_CLIPS } from "./moveLibrary";
import { BOTH, cutOf, L, LF, R, RE, RF, styleMoves } from "./styleKit";

const cut = cutOf("mei");
const lian = cutOf("lian");
// The chain punch (Quad Punch): left, right, left, right.
const CHAIN_1 = cut("quad-punch", 0.36, 0.5, 0.6);
const CHAIN_2 = cut("quad-punch", 0.6, 0.7, 0.82);
const CHAIN_3 = cut("quad-punch", 0.82, 0.93, 1.05);
const CHAIN_4 = cut("quad-punch", 1.05, 1.17, 1.4);
const STRAIGHT = cut("punching", 0.15, 0.4, 0.7);
const JAB = cut("uppercut-jab", 0.55, 0.8, 1.0);
const UPPERCUT = cut("uppercut-jab", 1.15, 1.4, 1.6);
const ELBOW = cut("elbow-punch", 0.3, 0.63, 1.05);
const LOW_KICK = cut("kicking", 0.85, 1.1, 1.25); // a low front kick
const FRONT_KICK = cut("kicking", 1.2, 1.37, 1.8);
const SIDE_KICK = cut("side-kick", 0.35, 0.7, 1.2);
const COMPASSO = cut("meia-lua-de-compasso", 0.6, 1.17, 1.6); // a spin, a hand on the floor
const BONG_SAU = cut("center-block", 0.05, 0.4, 1.0); // the trapping, deflecting arm
// Lian's casting, for the water she raises.
const RAISE = lian("magic-2h-03", 0.3, 0.75, 1.2); // both hands rise
const RING = lian("magic-2h-02", 0.75, 1.3, 2.0); // the arms circle
const PALM = lian("cast-2h", 0.62, 0.9, 1.35);
const DODGE = lian("dodge-left", 0, 0.4, 0.9, "pin");

const { m, shot, dash, flurry, bend } = styleMoves("water", 70, 0.9);
const BOLT = { speed: 30, radius: 0.3, lifetimeMs: 900 };

// Standing: the centre line: a run of chain punches, an uppercut, an elbow, a kick, and a bolt of water off the last straight punch.
const LIGHT = [
  m("mei_chain1", "Chain Punch", 4, 1.7, 0.7, 130, 120, CHAIN_1, L(0.38)),
  m("mei_chain2", "Chain Punch", 4, 1.7, 0.7, 120, 120, CHAIN_2, R(0.38)),
  m("mei_chain3", "Chain Punch", 5, 1.7, 0.7, 120, 120, CHAIN_3, L(0.38)),
  m("mei_chain4", "Chain Punch", 5, 1.7, 0.7, 120, 160, CHAIN_4, R(0.4)),
  m("mei_uppercut", "Rising Fist", 9, 1.7, 0.8, 220, 260, UPPERCUT, R(0.45), { step: 1.2 }),
  m("mei_elbow", "Elbow", 10, 1.6, 0.8, 230, 260, ELBOW, RE(0.45), { step: 1.4 }),
  m("mei_kick", "Centre Kick", 10, 2.2, 0.9, 220, 260, FRONT_KICK, RF(0.5), { step: 1.2 }),
  m("mei_torrent", "Torrent Fist", 14, 2.0, 0.9, 240, 340, STRAIGHT, R(0.55), { cooldown: 600, launch: { ...BOLT, radius: 0.5, speed: 26 } }),
];

// Heavy: the trap. The arm turns their blow aside, then straight punches and an elbow, and a palm that freezes.
const HEAVY = [
  m("mei_bong_sau", "Bong Sau", 6, 1.7, 0.9, 220, 220, BONG_SAU, BOTH(0.45), { step: 0, deflect: 600 }),
  m("mei_trap_punch", "Trapping Punch", 9, 1.8, 0.8, 180, 220, STRAIGHT, R(0.45), { step: 1.4 }),
  m("mei_trap_chain", "Chain Punch", 7, 1.7, 0.75, 130, 160, CHAIN_3, L(0.4), { step: 1 }),
  m("mei_trap_elbow", "Elbow", 11, 1.6, 0.85, 220, 260, ELBOW, RE(0.5), { step: 1.2 }),
  m("mei_frozen_palm", "Frozen Palm", 14, 2.0, 1.0, 260, 360, PALM, BOTH(0.55), { step: 0.8, cooldown: 800, freeze: 1300 }),
];

// Forward: chain punches driving in, a side kick, and a fist that bursts a geyser up under them.
const FORWARD = [
  m("mei_fwd_chain1", "Driving Chain", 5, 1.8, 0.7, 130, 130, CHAIN_1, L(0.4), { step: 2.8 }),
  m("mei_fwd_chain2", "Driving Chain", 5, 1.8, 0.7, 120, 130, CHAIN_2, R(0.4), { step: 2.8 }),
  m("mei_fwd_side_kick", "Side Kick", 11, 2.5, 0.9, 260, 300, SIDE_KICK, RF(0.55), { step: 2 }),
  m("mei_fwd_bolt", "Water Bolt", 10, 2.0, 0.8, 200, 280, STRAIGHT, R(0.5), { step: 1.6, launch: { speed: 30, radius: 0.35, lifetimeMs: 900 } }),
  m("mei_geyser_fist", "Geyser Fist", 14, 2.2, 1.0, 260, 380, STRAIGHT, R(0.6), { step: 0.8, cooldown: 900, fx: "geyser" }),
];

// Heavy, with a direction held (right mouse with W, S, A or D).
// Forward (Straight Blast): chain punches run straight down the centre line,
// each one a step deeper, then an ice-cased fist that blows them away.
const HEAVY_FORWARD = [
  m("mei_hf_blast1", "Straight Blast", 5, 1.8, 0.7, 120, 110, CHAIN_1, L(0.4), { step: 3.2 }),
  m("mei_hf_blast2", "Straight Blast", 5, 1.8, 0.7, 110, 110, CHAIN_2, R(0.4), { step: 3.2 }),
  m("mei_hf_blast3", "Straight Blast", 5, 1.8, 0.7, 110, 110, CHAIN_3, L(0.4), { step: 3.2 }),
  m("mei_hf_blast4", "Straight Blast", 6, 1.8, 0.7, 110, 140, CHAIN_4, R(0.42), { step: 3.2 }),
  m("mei_hf_ram", "Ice Ram", 14, 2.0, 0.95, 260, 380, STRAIGHT, R(0.6), { step: 2, cooldown: 900, guardBreak: true, push: 15 }),
];
// Back (Sticky Hands): the trapping arm turns their blow aside, a whip of water
// from her sleeve drags them back in, a freezing elbow, and the rising fist that launches them.
const HEAVY_BACK = [
  m("mei_hb_bong", "Sticky Hands", 6, 1.7, 0.9, 200, 220, BONG_SAU, BOTH(0.45), { step: -1.4, deflect: 700 }),
  m("mei_hb_whip", "Sleeve Whip", 8, 3.4, 0.8, 200, 220, CHAIN_4, R(0.45), { step: -0.2, pull: 8 }),
  m("mei_hb_elbow", "Frozen Elbow", 11, 1.6, 0.85, 220, 260, ELBOW, RE(0.5), { step: 1.2, freeze: 700 }),
  m("mei_hb_rise", "Rising Fist", 13, 1.8, 0.9, 220, 340, UPPERCUT, R(0.55), { step: 1, cooldown: 900, lift: 9 }),
];
// Sideways (Tidal Pivot): a turning wheel round them, a stopping side kick, and a sweep on ice that floors them.
const HEAVY_SIDE = [
  m("mei_hs_wheel", "Pivoting Wheel", 11, 2.4, 1.1, 380, 320, COMPASSO, RF(0.6), { step: 0, side: 1.8 }),
  m("mei_hs_side", "Stopping Side Kick", 12, 2.5, 0.9, 260, 300, SIDE_KICK, RF(0.55), { step: 0.6, side: 1 }),
  m("mei_hs_sweep", "Ice Sweep", 12, 2.2, 1.0, 220, 340, LOW_KICK, LF(0.55), { step: 0.6, cooldown: 800, freeze: 600, floors: true }),
];

// Back: the trapping arm as she gives ground, a low kick, and a wall of ice between you.
const BACK = [
  m("mei_back_bong", "Bong Sau", 5, 1.7, 0.9, 200, 220, BONG_SAU, BOTH(0.45), { step: -1.6, deflect: 500 }),
  m("mei_back_low", "Stopping Kick", 8, 2.0, 0.85, 200, 240, LOW_KICK, LF(0.45), { step: -1.6, evade: 200 }),
  m("mei_back_freeze_chain", "Freezing Chain", 6, 1.7, 0.75, 130, 180, CHAIN_4, R(0.4), { step: -1, freeze: 600 }),
  m("mei_ice_wall", "Ice Wall", 8, 2.6, 1.3, 260, 400, BONG_SAU, BOTH(0.45), { step: -1, cooldown: 1500, evade: 400, fx: "icewall" }),
  m("mei_back_frost", "Frost Palm", 12, 2.2, 1.0, 260, 340, PALM, BOTH(0.55), { step: -1.2, cooldown: 800, freeze: 1300 }),
];

// Right: slipping chain punches round them, a spin on one hand, and a ring of water at her waist that fires on its own.
const SIDE = [
  m("mei_slip_chain1", "Slipping Chain", 5, 1.7, 0.7, 130, 140, CHAIN_1, L(0.4), { step: 0, side: 2.6, evade: 200 }),
  m("mei_slip_chain2", "Slipping Chain", 5, 1.7, 0.7, 120, 140, CHAIN_2, R(0.4), { step: 0, side: 2.6, evade: 200 }),
  m("mei_compasso", "Turning Wheel", 11, 2.4, 1.1, 380, 320, COMPASSO, RF(0.6), { step: 0, side: 1.6 }),
  m("mei_side_spray", "Ice Spray", 10, 2.0, 0.9, 200, 300, CHAIN_3, L(0.5), { step: 0, cooldown: 1200, launch: { speed: 30, radius: 0.24, lifetimeMs: 800, fan: 3, ice: true } }),
  m("mei_tidal_ring", "Tidal Ring", 3, 1.6, 0.8, 380, 380, RING, BOTH(0.5), { step: 0, cooldown: 3000, fx: "ring" }),
];
// Left: slipping punches the other way, an uppercut, and the water rising under her into a spout.
const SIDE_LEFT = [
  m("mei_slip_jab", "Slipping Jab", 6, 1.8, 0.7, 180, 200, JAB, L(0.4), { step: 0, side: 2.6, evade: 220 }),
  m("mei_slip_upper", "Slipping Uppercut", 9, 1.7, 0.8, 220, 240, UPPERCUT, R(0.45), { step: 0, side: 2.2 }),
  m("mei_side_compasso", "Turning Wheel", 11, 2.4, 1.1, 380, 320, COMPASSO, RF(0.6), { step: 0, side: 1.4 }),
  m("mei_ice_spray", "Ice Spray", 10, 2.0, 0.9, 200, 300, CHAIN_4, R(0.5), { step: 0, cooldown: 1200, launch: { speed: 30, radius: 0.24, lifetimeMs: 800, fan: 3, ice: true } }),
  // ...then the water at her feet driven out ahead along the ground, freezing into a path of ice spikes.
  m("mei_frozen_path", "Frozen Path", 10, 2.6, 1.0, 300, 380, RAISE, BOTH(0.55), { step: 0, cooldown: 2500, evade: 200, freeze: 1100, fx: "icespikes" }),
];

// In the air: two chain punches and a falling elbow.
const AIR = [
  m("mei_air_chain1", "Air Chain", 5, 1.8, 0.8, 130, 160, CHAIN_1, L(0.4), { step: 1.5 }),
  m("mei_air_chain2", "Air Chain", 5, 1.8, 0.8, 120, 160, CHAIN_2, R(0.4), { step: 1.5 }),
  m("mei_falling_elbow", "Falling Elbow", 13, 2.0, 1.0, 260, 320, ELBOW, RE(0.55), { step: 1.2, cooldown: 700, freeze: 900 }),
];

// Shots (Q): chain punches each throwing a shard of ice, then a spear of it.
const SHOTS = [
  shot("mei_shard1", "Ice Shard", 4, 32, 0.22, 130, 100, CHAIN_1, L(0.38), { ice: true }),
  shot("mei_shard2", "Ice Shard", 4, 32, 0.22, 120, 100, CHAIN_2, R(0.38), { ice: true }),
  shot("mei_shard3", "Ice Shard", 5, 32, 0.24, 120, 100, CHAIN_3, L(0.38), { ice: true }),
  shot("mei_ice_spear", "Ice Spear", 16, 26, 0.5, 240, 360, STRAIGHT, R(0.55), { homing: true, ice: true, cooldown: 1000, life: 1300 }),
];

/** Thousand Drops (E): a straight punch that throws a fist of water, freezing whoever it hits. */
const SPECIAL = m("mei_thousand_drops", "Water Fist", 20, 2.4, 1.0, 260, 420, STRAIGHT, R(0.65), {
  step: 1, cooldown: 4000, active: 100, freeze: 1100, launch: { speed: 26, radius: 0.85, lifetimeMs: 1000, ice: true },
});

/** Ripple Step (C): a quick slip along the ground. */
const EVADE = dash("mei_ripple_step", "Ripple Step", 8, 6.5, DODGE, BOTH(0.4));
const FOLLOWUP = m("mei_step_chain", "Straight Punch", 13, 2.6, 0.8, 160, 300, STRAIGHT, R(0.5), { step: 6 });

const RUSH = { ...dash("mei_drops_rush", "Thousand Drops", 14, 9, DODGE, BOTH(0.55)), invulnerableShare: 1, cooldownMs: 0, recoveryMs: 40, activeMs: 260 };

export const wingChun: StyleDef = {
  id: "wing-chun",
  name: "Wing Chun",
  art: "Wing Chun",
  element: "water",
  summary: "Close, fast and straight: long runs of chain punches with water riding them, a trapping hand that turns blows aside, and strings that end in water: a geyser, a wall of ice, a ring of water, a spout.",
  clips: ACROBAT_CLIPS,
  comboNames: { light: "Centre Line", heavy: "Trapping Hands", heavyForward: "Straight Blast", heavyBack: "Sticky Hands", heavySide: "Tidal Pivot", forward: "Driving Tide", back: "Still Pool", side: "Tidal Ring", sideLeft: "Rising Spout", air: "Falling Rain", slam: "Ice Drop", shot: "Ice Shards" },
  // How it feels: a blur of light, quick hits.
  feel: { pace: 1.35, weight: 0.6, move: 1.05, jump: 1 },
  // A tight guard on the centre line between moves (until her own idle: a boxer's guard).
  stance: "/animations/rin/boxing-idle.fbx",
  slots: {
    light: LIGHT, heavy: HEAVY, heavyForward: HEAVY_FORWARD, heavyBack: HEAVY_BACK, heavySide: HEAVY_SIDE, forward: FORWARD, back: BACK, side: SIDE, sideLeft: SIDE_LEFT, air: AIR, shot: SHOTS,
    special: SPECIAL, evade: EVADE, followup: FOLLOWUP,
    // X, held: water drawn up her arms and frozen round her fists; for a while after, every strike freezes.
    bend: bend(m("mei_ice_fists", "Ice Fists", 1, 1.6, 0.8, 260, 300, BONG_SAU, BOTH(0.6), { step: 0, cooldown: 9000 }), "imbue", 1600),
    ultimate: {
      id: "thousand_drops", name: "Thousand Drops", maxCharge: 100, startCharge: 100, chargePerDamage: 1.6,
      rush: RUSH,
      flurry: [
        flurry("drops_1", "Thousand Drops", 110, CHAIN_1, L(0.5), 6),
        flurry("drops_2", "Thousand Drops", 110, CHAIN_2, R(0.5), 6),
        flurry("drops_3", "Thousand Drops", 110, CHAIN_3, L(0.5), 6),
        flurry("drops_4", "Thousand Drops", 110, CHAIN_4, R(0.5), 6),
        flurry("drops_upper", "Thousand Drops", 200, UPPERCUT, R(0.55), 10),
        flurry("drops_elbow", "Thousand Drops", 210, ELBOW, RE(0.55), 10),
        { ...flurry("drops_finish", "Thousand Drops", 380, PALM, BOTH(0.85), 24), range: 3, radius: 1.6, activeMs: 140, recoveryMs: 560, freezeMs: 1600, fx: "ring" as const },
      ],
      rushMaxDistance: 9, rushMinDistance: 1.4, explosionRadius: 6, explosionDamage: 42,
    },
  },
  traits: { flight: false },
};
