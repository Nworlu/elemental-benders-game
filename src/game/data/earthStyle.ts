// Earth: Hung Gar. Low, rooted stances and short, heavy strikes: tiger-claw
// hooks, bridge-hand punches, stomps that shake the ground, and boulders torn
// out of the earth and thrown. Every move draws its rock from the ground (an
// earth bender cannot make stone, only move what is there). Built from Toren's
// own Mixamo clips; each move carries its own cut and limb.

import type { AnimCut, DashAbility, Limb, MeleeAbility, ProjectileAbility } from "../core/abilities";
import type { StyleDef } from "../core/kit";

import { libraryMove } from "./libraryMoves";
import { ACROBAT_CLIPS, CAPOEIRA } from "./moveLibrary";

const T = (f: string) => `/animations/toren/${f}.fbx`;
const cut = (file: string, start: number, peak: number, end: number, hips?: "clamp" | "pin"): AnimCut => ({ file, start, peak, end, ...(hips ? { hips } : {}) });

// Strike times measured from each clip (the hand or foot at its furthest, fastest point).
const CROSS = cut(T("cross-punch"), 0.85, 1.13, 1.55);
const HOOK_PUNCH = cut(T("hook-punch"), 0.78, 1.07, 1.5);
const HOOK = cut(T("hook"), 0.95, 1.23, 1.7);
const UPPERCUT = cut(T("uppercut"), 0.3, 0.57, 0.95);
const BRIDGE_1 = cut(T("uppercut-jab"), 1.15, 1.4, 1.65);
const STOMP = cut(T("stomp"), 0.35, 0.67, 1.3);
const SLAM = cut(T("grab-and-slam"), 2.9, 3.45, 4.1);
const THROW = cut(T("throw-in"), 1.15, 1.65, 2.3);
// Throw Object: he reaches down (about 2.1 s), comes up and hurls with the right hand at 2.53 s.
const TOSS = cut(T("throw-object"), 1.7, 2.53, 3.2);
const ERUPT = cut(T("area-attack"), 0.8, 1.23, 1.9);
const PUSH = cut(T("push"), 0.95, 1.23, 1.75);
const FRONT_KICK = cut(T("mma-kick"), 0.55, 0.87, 1.35);
const ROUNDHOUSE = cut(T("roundhouse-kick"), 0.75, 1.1, 1.6);
// The whole Jump Attack, from the crouch: take-off 0.58 s, legs folded at the top
// (0.9-1.0 s), landing 1.55 s, hands smashing down at 1.7 s. In Falling Mountain
// physics carries him (a pillar launches him), so the clip's own hip height is
// clamped and its speed is set so its jump matches the real one (see below).
const JUMP_SMASH = cut(T("jump-attack"), 0.45, 1.7, 2.1, "clamp");
// The same smash played in place (its own jump), for moves without a launch.
const JUMP_SMASH_IN_PLACE = cut(T("jump-attack"), 0.9, 1.7, 2.4);
const SWEEP = cut(T("leg-sweep"), 0.45, 0.73, 1.2);
const LOW_SWEEP = cut(T("leg-sweep-low"), 0.8, 1.1, 1.6);
// His braced fighting stance, held while he rides a slab of rock (Earth Surf).
const SURF_STANCE = cut(T("fight-idle"), 0.0, 0.5, 1.2, "pin");

const R = (size: number): Limb => ({ bone: "mixamorigRightHand", size });
const L = (size: number): Limb => ({ bone: "mixamorigLeftHand", size });
const BOTH = (size: number): Limb => ({ bone: "mixamorigRightHand", also: "mixamorigLeftHand", size });
const RF = (size: number): Limb => ({ bone: "mixamorigRightFoot", size });
const LF = (size: number): Limb => ({ bone: "mixamorigLeftFoot", size });

/** Hung Gar is rooted: it eases into each move a little. */
const BLEND = 110;
/**
 * The timings below are written as heavy, deliberate strikes; the game plays
 * them this much quicker (wind-up and recovery), so he hits hard without
 * feeling slow.
 */
const PACE = 0.76;
const quick = (ms: number) => Math.round(ms * PACE);

type Opts = {
  step?: number; side?: number; evade?: number; cooldown?: number; active?: number; freeze?: number; stepAll?: boolean; mirrorWhen?: 1 | -1;
  fx?: MeleeAbility["fx"]; leap?: MeleeAbility["leap"]; launch?: MeleeAbility["launch"];
};
const m = (id: string, name: string, damage: number, range: number, radius: number, windupMs: number, recoveryMs: number, anim: AnimCut, limb: Limb, o: Opts = {}): MeleeAbility => ({
  id, name, element: "earth", kind: "melee", damage, range, radius,
  stepSpeed: o.step ?? 0.8, cooldownMs: o.cooldown ?? 0, windupMs: quick(windupMs), activeMs: o.active ?? 90, recoveryMs: quick(recoveryMs),
  anim, limb, blendMs: BLEND,
  ...(o.side ? { stepSide: o.side } : {}), ...(o.evade ? { evasionMs: o.evade } : {}),
  ...(o.fx ? { fx: o.fx } : {}), ...(o.leap ? { leap: o.leap } : {}), ...(o.launch ? { launch: o.launch } : {}),
  ...(o.freeze ? { freezeMs: o.freeze } : {}), ...(o.stepAll ? { stepAll: true } : {}), ...(o.mirrorWhen ? { mirrorWhen: o.mirrorWhen } : {}),
});
/** Rock shrapnel: three stones torn up and punched forward, fanned. */
const SHRAPNEL = { speed: 24, radius: 0.32, lifetimeMs: 800, fan: 3 };
const shot = (id: string, name: string, damage: number, speed: number, radius: number, windupMs: number, recoveryMs: number, anim: AnimCut, limb: Limb, o: { homing?: boolean; cooldown?: number; life?: number } = {}): ProjectileAbility => ({
  id, name, element: "earth", kind: "projectile", damage, speed, radius, lifetimeMs: o.life ?? 1300,
  cooldownMs: o.cooldown ?? 0, windupMs: quick(windupMs), activeMs: 0, recoveryMs: quick(recoveryMs), anim, limb, blendMs: BLEND, ...(o.homing ? { homing: true } : {}),
});

// Standing (left mouse): stone-fisted punches, a pillar under them, and a stomp that shakes the ground.
export const EARTH_LIGHT: readonly MeleeAbility[] = [
  m("earth_jab", "Stone Fist", 7, 2.0, 0.8, 300, 260, CROSS, R(0.4)),
  m("earth_hook_punch", "Tiger Claw", 9, 2.0, 0.85, 290, 280, HOOK_PUNCH, R(0.45)),
  m("earth_rising_pillar", "Rising Pillar", 11, 2.6, 1.0, 260, 320, UPPERCUT, L(0.5), { fx: "pillar" }),
  // Close in: an elbow and a knee, Hung Gar's short power.
  libraryMove("lib_elbow", "earth", "earth_elbow", "Iron Elbow"),
  libraryMove("lib_knee", "earth", "earth_knee", "Stone Knee"),
  m("earth_light_kick", "Rooted Kick", 9, 2.4, 0.9, 320, 300, FRONT_KICK, RF(0.5), { step: 1.6 }),
  m("earth_stomp", "Earthshaker", 15, 2.6, 1.2, 340, 420, STOMP, RF(0.6), { step: 0, cooldown: 600, fx: "quake" }),
];

// Heavy (right mouse): the tiger hook, bridge-hand strikes, a push of spikes, and the mountain slam.
export const EARTH_HEAVY: readonly MeleeAbility[] = [
  m("earth_tiger_hook", "Tiger Hook", 10, 2.1, 0.9, 300, 300, HOOK, L(0.5)),
  m("earth_bridge_hand", "Bridge Hand", 9, 2.1, 0.9, 260, 280, BRIDGE_1, R(0.45)),
  m("earth_iron_cross", "Iron Cross", 9, 2.0, 0.85, 300, 280, CROSS, R(0.45)),
  // A low spin with one hand on the ground (capoeira's meia lua de compasso): Hung Gar rooted, turning.
  m("earth_compass", "Rooted Compass", 13, 2.6, 1.2, 420, 380, CAPOEIRA.meiaLuaCompasso, LF(0.6), { step: 0.6 }),
  m("earth_heavy_round", "Stone Roundhouse", 11, 2.4, 1.0, 350, 320, ROUNDHOUSE, LF(0.55), { step: 1.2 }),
  m("earth_spike_push", "Spike Push", 14, 2.4, 1.0, 300, 380, PUSH, BOTH(0.55), { step: 0, cooldown: 700, fx: "spikes" }),
  // Earth Grip: the ground closes round their legs and holds them for the slam.
  m("earth_grip", "Earth Grip", 10, 2.4, 1.1, 300, 320, STOMP, RF(0.55), { step: 0.4, fx: "entomb", freeze: 1100 }),
  m("earth_mountain_slam", "Mountain Slam", 18, 2.6, 1.3, 520, 480, SLAM, BOTH(0.65), { step: 0, cooldown: 1000, fx: "quake" }),
];

// Heavy, with a direction held (right mouse with W, S, A or D).
// Forward (Bull of the Mountain): a bridge hand in, a shoulder charge that
// breaks any guard, and an uppercut that drives a pillar up under them and
// launches them for him to meet in the air.
export const EARTH_HEAVY_FORWARD: readonly MeleeAbility[] = [
  m("earth_hf_bridge", "Iron Bridge", 11, 2.1, 0.9, 260, 280, BRIDGE_1, R(0.5), { step: 2.6 }),
  { ...m("earth_hf_shoulder", "Shoulder of the Mountain", 13, 2.4, 1.1, 320, 340, PUSH, BOTH(0.6), { step: 4, cooldown: 600 }), guardBreak: true },
  { ...m("earth_hf_pillar", "Pillar Uppercut", 15, 2.4, 1.0, 300, 380, UPPERCUT, L(0.6), { step: 1, cooldown: 900, fx: "pillar" }), lift: 9 },
];
// Back (Rock Gloves): as he gives ground, stone closes over each fist and he
// fires it after them, one then the other, then stamps a field of spikes up
// toward whoever is still coming.
const GLOVE = { speed: 24, radius: 0.55, lifetimeMs: 950, homing: true };
export const EARTH_HEAVY_BACK: readonly MeleeAbility[] = [
  m("earth_hb_glove1", "Rock Glove", 10, 2.2, 0.9, 300, 260, HOOK, L(0.55), { step: -1.4, evade: 220, launch: GLOVE }),
  m("earth_hb_glove2", "Rock Glove", 11, 2.2, 0.9, 280, 280, CROSS, R(0.55), { step: -1, launch: GLOVE }),
  m("earth_hb_spikes", "Spike Field", 14, 2.4, 1.1, 320, 400, STOMP, RF(0.6), { step: 0, cooldown: 1000, fx: "spikes" }),
];
// Sideways (Shifting Ground): a rooted sweep round them, a tiger claw that turns
// them, and he takes hold and slams them into the ground.
export const EARTH_HEAVY_SIDE: readonly MeleeAbility[] = [
  m("earth_hs_sweep", "Rooted Sweep", 10, 2.2, 1.0, 320, 300, LOW_SWEEP, RF(0.55), { step: 0, side: 2.2, evade: 220 }),
  m("earth_hs_claw", "Turning Claw", 11, 2.1, 0.9, 290, 300, HOOK_PUNCH, R(0.5), { step: 0.4, side: 1.6 }),
  { ...m("earth_hs_slam", "Earthen Throw", 17, 2.4, 1.2, 480, 460, SLAM, BOTH(0.65), { step: 0.6, cooldown: 1000, fx: "quake" }), floors: true },
];

// Moving forward: kicks that advance, then a leaping smash that lands as a quake.
export const EARTH_FORWARD: readonly MeleeAbility[] = [
  m("earth_front_kick", "Rooted Kick", 9, 2.4, 0.9, 320, 300, FRONT_KICK, RF(0.5), { step: 2.2 }),
  m("earth_roundhouse", "Stone Roundhouse", 11, 2.4, 1.0, 350, 320, ROUNDHOUSE, LF(0.55), { step: 1.5 }),
  // Three rocks torn out of the ground as he drives in, punched forward in a fan.
  m("earth_shrapnel", "Shrapnel Fist", 12, 2.2, 0.9, 300, 320, CROSS, R(0.5), { step: 1.6, launch: SHRAPNEL }),
  // A charging shoulder behind a line of spikes ripping up ahead.
  m("earth_charge", "Avalanche Charge", 14, 2.6, 1.1, 320, 360, PUSH, BOTH(0.6), { step: 5, cooldown: 900, fx: "spikes" }),
  // A pillar of rock bursts up under him and launches him about 3 m; he comes down
  // in the smash and the ground erupts the moment he lands (landFx).
  // Timing: the physics jump (up 11 m/s) is 1.1 s in the air, the clip's is 0.97 s
  // (0.58 -> 1.55), so it plays at 0.88x: wind-up (0.45 -> 1.7) = 1.42 s (1868 x
  // PACE), and the pillar launches him at the clip's take-off, 150 ms in.
  { ...m("earth_falling_mountain", "Falling Mountain", 18, 2.6, 1.3, 1868, 360, JUMP_SMASH, BOTH(0.7), {
    step: 0, cooldown: 1100, fx: "quake", leap: { up: 11, forward: 5.5, ms: 950, delayMs: 150 },
  }), landFx: true },
];

// Moving back: sweeps that give ground, then a pillar to keep them off.
export const EARTH_BACK: readonly MeleeAbility[] = [
  m("earth_sweep", "Ground Sweep", 7, 2.2, 1.0, 300, 300, SWEEP, RF(0.5), { step: -1.8, evade: 220 }),
  m("earth_low_sweep", "Low Sweep", 8, 2.2, 1.0, 320, 320, LOW_SWEEP, RF(0.5), { step: -1.5, evade: 220 }),
  m("earth_guard_pillar", "Guarding Pillar", 12, 2.6, 1.0, 280, 340, UPPERCUT, L(0.5), { step: -1, cooldown: 600, fx: "pillar" }),
  // A wall of stone torn up between you (it stops shots for a while).
  m("earth_back_wall", "Stone Wall", 6, 2.2, 1.2, 320, 400, ERUPT, BOTH(0.6), { step: -0.8, cooldown: 2500, evade: 300, fx: "stonewall" }),
  m("earth_back_grip", "Earth Grip", 10, 2.4, 1.1, 300, 340, STOMP, RF(0.55), { step: -0.4, cooldown: 1200, fx: "entomb", freeze: 1300 }),
];

// Moving sideways. To the right: slipping punches, then the ground erupts around
// him. To the left: a sweep and a hook as he slips aside, then he tears a rock
// out of the ground and hurls it.
export const EARTH_SIDE: readonly MeleeAbility[] = [
  m("earth_slip_hook", "Slipping Claw", 8, 2.0, 0.85, 290, 280, HOOK_PUNCH, R(0.45), { step: 0, side: 2.4, evade: 220 }),
  m("earth_slip_cross", "Slipping Fist", 8, 2.0, 0.85, 300, 280, CROSS, R(0.45), { step: 0, side: 2.4, evade: 220 }),
  // Low and turning, a hand on the ground: the stone answers under the heel.
  m("earth_side_compass", "Rooted Compass", 12, 2.6, 1.2, 420, 360, CAPOEIRA.meiaLuaCompasso, LF(0.6), { step: 0, side: 1.4, fx: "pillar" }),
  m("earth_side_shrapnel", "Shrapnel Fist", 11, 2.2, 0.9, 300, 300, HOOK_PUNCH, R(0.5), { step: 0, side: 1.6, launch: SHRAPNEL }),
  m("earth_eruption", "Eruption", 14, 2.6, 1.2, 420, 420, ERUPT, BOTH(0.6), { step: 0, cooldown: 800, fx: "quake" }),
];
export const EARTH_SIDE_LEFT: readonly MeleeAbility[] = [
  m("earth_slip_sweep", "Slipping Sweep", 8, 2.2, 1.0, 320, 300, LOW_SWEEP, RF(0.5), { step: 0, side: 2.4, evade: 220 }),
  m("earth_slip_tiger", "Slipping Tiger", 9, 2.1, 0.9, 300, 300, HOOK, L(0.5), { step: 0, side: 2.4, evade: 220 }),
  m("earth_rock_toss", "Rock Toss", 16, 2.4, 1.1, 840, 420, TOSS, R(0.6), {
    step: 0, cooldown: 900, launch: { speed: 20, radius: 0.7, lifetimeMs: 1300, homing: true },
  }),
  m("earth_rock_fan", "Rock Fan", 12, 2.2, 1.0, 340, 340, PUSH, BOTH(0.55), { step: 0, side: 1, cooldown: 1200, launch: { ...SHRAPNEL, fan: 5, radius: 0.36 } }),
  m("earth_side_grip", "Earth Grip", 10, 2.4, 1.1, 300, 340, STOMP, RF(0.55), { step: 0, cooldown: 1200, fx: "entomb", freeze: 1200 }),
];

// In the air: punches, then he slams down into a quake.
export const EARTH_AIR: readonly MeleeAbility[] = [
  m("earth_air_claw", "Air Claw", 7, 2.0, 0.85, 260, 260, HOOK_PUNCH, R(0.45), { step: 1.2 }),
  m("earth_air_fist", "Air Fist", 8, 2.0, 0.85, 260, 260, CROSS, R(0.45), { step: 1.2 }),
  m("earth_air_rock", "Falling Rock", 10, 2.2, 0.9, 280, 280, HOOK, L(0.5), { step: 1, launch: { speed: 24, radius: 0.5, lifetimeMs: 900 } }),
  m("earth_meteor", "Meteor Slam", 15, 2.6, 1.2, 420, 420, SLAM, BOTH(0.6), { step: 0, cooldown: 800, fx: "quake" }),
];

// Stone shots (Q): rocks torn from the ground and punched forward, then a boulder heaved overhead.
export const EARTH_SHOTS: readonly ProjectileAbility[] = [
  shot("earth_stone_shot1", "Stone Shot", 7, 26, 0.3, 280, 160, CROSS, R(0.4)),
  shot("earth_stone_shot2", "Stone Shot", 8, 26, 0.32, 280, 160, HOOK_PUNCH, R(0.4)),
  shot("earth_boulder", "Boulder Throw", 24, 18, 0.8, 460, 420, THROW, BOTH(0.6), { homing: true, cooldown: 1100, life: 1600 }),
];

/** Earth Spikes (E): he drives both hands down and a line of stone spikes erupts toward the aim. */
export const EARTH_SPIKES: MeleeAbility = m("earth_spikes", "Earth Spikes", 20, 2.4, 1.2, 440, 460, ERUPT, BOTH(0.6), { step: 0, cooldown: 4000, active: 120, fx: "spikes" });

/**
 * Earth Surf (C): he stands braced on a slab of rock that tears along the ground,
 * leaving a furrow of broken stone. Tap for a surge; hold to keep surfing (up
 * to as long as a tank of flight) and steer with the keys and camera.
 */
export const EARTH_SURGE: DashAbility = {
  id: "earth_surge", name: "Earth Surf", element: "earth", kind: "dash",
  damage: 10, distance: 11, invulnerableShare: 0.5, followupWindowMs: 700, ground: true,
  cooldownMs: 2500, windupMs: 0, activeMs: 520, recoveryMs: 160, anim: SURF_STANCE, limb: RF(0.5), blendMs: BLEND,
};

export const EARTH_FOLLOWUP: MeleeAbility = m("earth_surge_hook", "Surging Hook", 14, 3.2, 1.0, 240, 360, HOOK, L(0.5), { step: 5 });

const rush: DashAbility = {
  id: "mountain_rush", name: "Mountain Rush", element: "earth", kind: "dash",
  damage: 16, distance: 9, invulnerableShare: 1, cooldownMs: 0, windupMs: 0, activeMs: 280, recoveryMs: 40, ground: true,
  anim: SURF_STANCE, limb: BOTH(0.55), blendMs: BLEND, // he surfs in on a slab of rock
};
const flurryStep = (id: string, windupMs: number, anim: AnimCut, limb: Limb, damage = 10): MeleeAbility => ({
  id, name: "Mountain's Wrath", element: "earth", kind: "melee", damage, range: 2.7, radius: 1.25, stepSpeed: 1.2,
  cooldownMs: 0, windupMs, activeMs: 70, recoveryMs: 100, anim, limb, blendMs: BLEND,
});

/** Hung Gar. Low, rooted and heavy, bending stone torn from the ground. */
export const hungGar: StyleDef = {
  id: "hung-gar",
  name: "Hung Gar",
  art: "Hung Gar kung fu",
  element: "earth",
  summary: "Low, rooted and heavy. Tiger claws and bridge hands, stomps that shake the ground, and stone torn from the earth: pillars, spikes and boulders.",
  // What each combo is called in the move list.
  comboNames: { light: "Iron Fist", heavy: "Mountain Breaker", heavyForward: "Bull of the Mountain", heavyBack: "Rock Gloves", heavySide: "Shifting Ground", forward: "Landslide", back: "Rooted Retreat", side: "Shifting Stone", sideLeft: "Fault Line", air: "Meteor Fist", slam: "Meteor Slam", shot: "Stone Volley" },
  // How it feels: slow, rooted and crushing: every blow holds and throws.
  feel: { pace: 0.82, weight: 1.5, move: 0.86, jump: 0.88 },
  // His own rooted stance between moves.
  stance: "/animations/toren/fight-idle.fbx",
  slots: {
    light: EARTH_LIGHT,
    heavy: EARTH_HEAVY,
    heavyForward: EARTH_HEAVY_FORWARD,
    heavyBack: EARTH_HEAVY_BACK,
    heavySide: EARTH_HEAVY_SIDE,
    forward: EARTH_FORWARD,
    back: EARTH_BACK,
    side: EARTH_SIDE,
    sideLeft: EARTH_SIDE_LEFT,
    air: EARTH_AIR,
    shot: EARTH_SHOTS,
    special: EARTH_SPIKES,
    // X, held: a wall of stone torn up in front of him (it stops shots); let go and it breaks forward as spikes.
    bend: { ...m("earth_wall", "Stone Wall", 18, 2.4, 1.2, 340, 420, ERUPT, BOTH(0.6), { step: 0, cooldown: 4500 }), channel: { holdAt: 0.95, maxMs: 3000, power: "stoneWall" } },
    evade: EARTH_SURGE,
    followup: EARTH_FOLLOWUP,
    ultimate: {
      id: "mountains_wrath", name: "Mountain's Wrath", maxCharge: 100, startCharge: 100, chargePerDamage: 1.5,
      rush,
      // Its own sequence (nothing here is in the other combos): surf in, a pillar
      // uppercut, a spinning roundhouse, a leaping smash into a quake, then he
      // heaves both arms up and the ground under them splits: lava erupts and
      // throws them, and the pool it leaves burns whoever stands in it.
      flurry: [
        { ...flurryStep("wrath_pillar", 220, UPPERCUT, L(0.6), 12), fx: "pillar" as const },
        flurryStep("wrath_roundhouse", 260, ROUNDHOUSE, LF(0.6), 12),
        { ...flurryStep("wrath_smash", 380, JUMP_SMASH_IN_PLACE, BOTH(0.7), 14), fx: "quake" as const },
        { ...flurryStep("wrath_finisher", 480, THROW, BOTH(0.85), 30), name: "Molten Core", range: 3, radius: 1.6, activeMs: 140, recoveryMs: 560, fx: "lava" as const },
      ],
      rushMaxDistance: 9, rushMinDistance: 1.4, explosionRadius: 6, explosionDamage: 45,
    },
  },
  clips: ACROBAT_CLIPS,
  traits: { flight: false },
};
