// Water: Tai Chi. Open palms, pushes, casts and a wave, built from Lian's own
// Mixamo clips. Every move carries its own cut and limb, so this file needs no
// other lookup. (The long Tai Chi mocap, public/animations/water/taichi.fbx, is
// kept for her idle and slow flowing moves; it has no strikes of its own.)

import type { AnimCut, DashAbility, Limb, MeleeAbility, ProjectileAbility } from "../core/abilities";
import type { StyleDef } from "../core/kit";
import { ACROBAT_CLIPS, CAPOEIRA } from "./moveLibrary";

// Lian's own Mixamo clips (rigged on her skeleton). Times are seconds into each file,
// measured from the hands' and feet's reach and speed: start = the move begins,
// peak = the release (the hit), end = recovered.
const F1H = "/animations/lian/magic-1h.fbx"; // one hand thrusts, the other sweeps back
const F2H = "/animations/lian/magic-2h.fbx"; // both hands pull back, then release forward
const FCAST = "/animations/lian/cast-2h.fbx"; // both hands cast out in front
const FDODGE = "/animations/lian/dodge-left.fbx"; // a quick sidestep
const FKICKS = "/animations/lian/kicking.fbx"; // a quick kick, then a spinning kick
const FMEIA = "/animations/lian/meia-lua.fbx"; // a spinning back kick (430 degrees of turn)
const FAU = "/animations/lian/au.fbx"; // a cartwheel kick
const FFLIP = "/animations/lian/backflip.fbx"; // a backflip: crouch, take-off 0.65 s, upside down at 1.1 s, landing 1.35 s
const F2H02 = "/animations/lian/magic-2h-02.fbx"; // arms circle, then both hands drive forward (1.3 s)
const F2H03 = "/animations/lian/magic-2h-03.fbx"; // both hands rise overhead (0.75 s), then thrust (1.0 s)
const FBLOCK = "/animations/lian/block.fbx"; // a guard raised by 0.35 s, held to 1.2 s
const FPUNCH = "/animations/lian/punch-combo.fbx"; // four punches: left 0.70 s, right 0.87 s, left 1.17 s, right 1.37 s
const cut = (file: string, start: number, peak: number, end: number, hips?: "clamp" | "pin"): AnimCut => ({ file, start, peak, end, ...(hips ? { hips } : {}) });

/** Tai Chi flows: ease into each move instead of cutting to it. */
const BLEND = 160;

const R = "mixamorigRightHand";
const L = "mixamorigLeftHand";
const right = (size: number): Limb => ({ bone: R, size });
const left = (size: number): Limb => ({ bone: L, size });
const both = (size: number): Limb => ({ bone: R, also: L, size });
const foot = (size: number): Limb => ({ bone: "mixamorigLeftFoot", size });
const rfoot = (size: number): Limb => ({ bone: "mixamorigRightFoot", size });

type MeleeOpts = { step?: number; cooldown?: number; active?: number; launch?: MeleeAbility["launch"]; leap?: MeleeAbility["leap"]; fx?: MeleeAbility["fx"] };
const melee = (
  id: string, name: string, damage: number, range: number, radius: number,
  windupMs: number, recoveryMs: number, anim: AnimCut, limb: Limb, o: MeleeOpts = {},
): MeleeAbility => ({
  id, name, element: "water", kind: "melee", damage, range, radius,
  stepSpeed: o.step ?? 1.2, cooldownMs: o.cooldown ?? 0, windupMs, activeMs: o.active ?? 80, recoveryMs,
  anim, limb, blendMs: BLEND, ...(o.launch ? { launch: o.launch } : {}), ...(o.leap ? { leap: o.leap } : {}), ...(o.fx ? { fx: o.fx } : {}),
});

const shot = (
  id: string, name: string, damage: number, speed: number, radius: number,
  windupMs: number, recoveryMs: number, anim: AnimCut, limb: Limb, o: { homing?: boolean; cooldown?: number; life?: number } = {},
): ProjectileAbility => ({
  id, name, element: "water", kind: "projectile", damage, speed, radius, lifetimeMs: o.life ?? 1300,
  cooldownMs: o.cooldown ?? 0, windupMs, activeMs: 0, recoveryMs, anim, limb, blendMs: BLEND, ...(o.homing ? { homing: true } : {}),
});

// Each cut starts close to its strike, so a move is quick without being played
// fast: the clip runs at about 1.1-1.3x its natural speed and blends in from the
// stance (BLEND). The moves cost water (see combat/waterSources.ts).
const LASH = (start = 1.0) => cut(F1H, start, 1.3, 1.75); // one hand lashes forward
const PALM = (start = 0.62) => cut(FCAST, start, 0.9, 1.35); // both palms cast out
const PUSH = (start = 0.95) => cut(F2H, start, 1.2, 1.7); // both hands release forward
const SWEEP = cut(F1H, 1.05, 1.4, 2.0); // the other arm sweeps wide
const SNAP_KICK = cut(FKICKS, 1.05, 1.33, 1.6);
const SPIN_KICK = cut(FKICKS, 1.5, 1.8, 2.4);
const CRESCENT = cut(FMEIA, 1.15, 1.67, 2.15);
const CARTWHEEL = cut(FAU, 0.95, 1.4, 2.2);
const BACKFLIP = cut(FFLIP, 0.3, 1.1, 1.9, "clamp");

type Move = {
  step?: number; side?: number; evade?: number; cooldown?: number; freeze?: number; launch?: MeleeAbility["launch"];
  stepAll?: boolean; mirrorWhen?: 1 | -1; leap?: MeleeAbility["leap"]; fx?: MeleeAbility["fx"];
};
const m = (id: string, name: string, damage: number, range: number, radius: number, windupMs: number, recoveryMs: number, anim: AnimCut, limb: Limb, o: Move = {}): MeleeAbility => ({
  ...melee(id, name, damage, range, radius, windupMs, recoveryMs, anim, limb, { step: o.step ?? 1.2, cooldown: o.cooldown, launch: o.launch }),
  ...(o.side ? { stepSide: o.side } : {}),
  ...(o.evade ? { evasionMs: o.evade } : {}),
  ...(o.freeze ? { freezeMs: o.freeze } : {}),
  ...(o.stepAll ? { stepAll: true } : {}),
  ...(o.mirrorWhen ? { mirrorWhen: o.mirrorWhen } : {}),
  ...(o.leap ? { leap: o.leap } : {}),
  ...(o.fx ? { fx: o.fx } : {}),
});

// Standing (left mouse): lash, palm, push, and a kick to finish.
export const WATER_LIGHT: readonly MeleeAbility[] = [
  m("water_lash", "Water Lash", 6, 2.0, 0.75, 260, 220, LASH(), right(0.42)),
  m("water_palm", "Flowing Palm", 7, 2.0, 0.8, 240, 220, PALM(), both(0.42)),
  m("water_push", "Twin Push", 9, 2.4, 0.9, 240, 260, PUSH(), both(0.48), { step: 1.6 }),
  m("water_snap_kick", "Snap Kick", 9, 2.2, 0.9, 260, 260, SNAP_KICK, foot(0.5)),
  m("water_light_spin", "Whirling Kick", 10, 2.4, 1.0, 300, 280, SPIN_KICK, rfoot(0.55)),
  m("water_returning_lash", "Returning Lash", 8, 2.2, 1.0, 280, 260, SWEEP, both(0.5)),
  m("water_crescent", "Crescent Wave", 16, 2.6, 1.25, 400, 360, CRESCENT, foot(0.6), {
    cooldown: 600, launch: { speed: 20, radius: 0.6, lifetimeMs: 700 },
  }),
];

// Moving forward: surge in, and finish with a wave thrown ahead.
export const WATER_FORWARD: readonly MeleeAbility[] = [
  m("water_surge_palm", "Surging Palm", 7, 2.6, 0.85, 240, 230, PALM(), both(0.45), { step: 2.6 }),
  m("water_surge_lash", "Surging Lash", 8, 2.8, 0.85, 260, 240, LASH(), right(0.45), { step: 2.6 }),
  m("water_surge_kick", "Surging Spin Kick", 10, 2.6, 1.0, 280, 280, SPIN_KICK, rfoot(0.55), { step: 2 }),
  m("water_tidal_surge", "Tidal Surge", 16, 2.6, 1.1, 300, 360, PUSH(0.9), both(0.6), {
    step: 1.5, cooldown: 700, launch: { speed: 20, radius: 0.75, lifetimeMs: 900 },
  }),
];

// Moving back: give ground, and freeze whoever follows.
export const WATER_BACK: readonly MeleeAbility[] = [
  // Holding back: a real backflip away from them, kicking at the top.
  // The clip plays at 1.35x, so its 0.52 s in the air (take-off 0.65 s, landing
  // 1.35 s) matches the physics jump (up 5.2 m/s): lifted 260 ms in, landing with it.
  m("water_backflip", "Backflip", 10, 2.2, 1.0, 590, 380, BACKFLIP, rfoot(0.55), {
    step: 0, evade: 850, leap: { up: 5.2, forward: -4.5, ms: 520, delayMs: 260 },
  }),
  m("water_ebb_lash", "Ebbing Lash", 5, 2.0, 0.75, 250, 220, LASH(), right(0.4), { step: -2.2, evade: 220 }),
  // Ice Wall: she raises her guard and three pillars of ice rise in a row in front of her.
  m("water_ice_wall", "Ice Wall", 8, 2.6, 1.3, 280, 420, cut(FBLOCK, 0.05, 0.35, 1.3), both(0.45), { step: -1, cooldown: 1500, evade: 400, fx: "icewall" }),
  m("water_frost_palm", "Frost Palm", 12, 2.4, 1.15, 300, 360, PUSH(), both(0.55), { step: -1.5, cooldown: 800, evade: 300, freeze: 1400 }),
];

// Moving sideways: circle around them like an eddy. To the right it ends by
// raising the water spout; to the left, by gathering the ring of water at her
// waist that fires small blasts.
export const WATER_SIDE: readonly MeleeAbility[] = [
  m("water_eddy_lash", "Eddy Lash", 6, 2.0, 0.8, 250, 230, LASH(), right(0.42), { step: 0, side: 2.6, evade: 250 }),
  m("water_eddy_palm", "Eddy Palm", 7, 2.0, 0.85, 240, 240, PALM(), both(0.42), { step: 0, side: 2.6, evade: 250 }),
  // The cartwheel carries her all the way toward the side she holds (mirrored for the right).
  m("water_cartwheel_side", "Eddy Cartwheel", 9, 2.2, 1.0, 360, 300, CARTWHEEL, rfoot(0.55), { step: 0, side: 4.5, evade: 600, stepAll: true, mirrorWhen: 1 }),
  // Both hands rise and a circle of water swirls in, then the spout lifts her.
  m("water_vortex", "Water Vortex", 8, 2.6, 1.25, 400, 360, cut(F2H03, 0.3, 0.75, 1.2), both(0.55), { step: 0, cooldown: 2500, evade: 300, fx: "vortex" }),
];
export const WATER_SIDE_LEFT: readonly MeleeAbility[] = [
  m("water_eddy_lash_l", "Eddy Lash", 6, 2.0, 0.8, 250, 230, LASH(), right(0.42), { step: 0, side: 2.6, evade: 250 }),
  m("water_eddy_palm_l", "Eddy Palm", 7, 2.0, 0.85, 240, 240, PALM(), both(0.42), { step: 0, side: 2.6, evade: 250 }),
  m("water_cartwheel_l", "Eddy Cartwheel", 9, 2.2, 1.0, 360, 300, CARTWHEEL, rfoot(0.55), { step: 0, side: 4.5, evade: 600, stepAll: true, mirrorWhen: 1 }),
  // Tidal Ring: her arms circle and a ring of water forms at her waist, firing small blasts for a while.
  m("water_tidal_ring", "Tidal Ring", 3, 1.6, 0.8, 400, 380, cut(F2H02, 0.75, 1.3, 2.0), both(0.5), { step: 0, cooldown: 3000, fx: "ring" }),
];

// In the air: lash, palm, and crash down.
export const WATER_AIR: readonly MeleeAbility[] = [
  m("water_air_lash", "Air Lash", 6, 2.0, 0.8, 220, 220, LASH(), right(0.42), { step: 1.5 }),
  m("water_air_palm", "Air Palm", 7, 2.0, 0.85, 220, 230, PALM(), both(0.42), { step: 1.5 }),
  m("water_falling_torrent", "Falling Torrent", 14, 2.4, 1.15, 300, 340, PUSH(), both(0.6), { step: 1.5, cooldown: 700 }),
];

// On the water spout (left mouse, hold to keep firing): rapid punches, left and
// right (the Punch Combo clip), each throwing a blast of water pulled up out of
// the column. The four punches loop for as long as the button is held.
const spoutPunch = (id: string, start: number, peak: number, end: number, limb: Limb): MeleeAbility =>
  m(id, "Spout Punch", 5, 1.6, 0.6, 110, 60, cut(FPUNCH, start, peak, end), limb, {
    step: 0, launch: { speed: 30, radius: 0.32, lifetimeMs: 900 },
  });
export const WATER_SPOUT: readonly MeleeAbility[] = [
  spoutPunch("water_spout_1", 0.52, 0.7, 0.82, left(0.4)),
  spoutPunch("water_spout_2", 0.74, 0.87, 1.0, right(0.4)),
  spoutPunch("water_spout_3", 1.02, 1.17, 1.28, left(0.4)),
  spoutPunch("water_spout_4", 1.22, 1.37, 1.55, right(0.4)),
];

// Circles (right mouse): wide arcs that end by throwing a great wave.
export const WATER_HEAVY: readonly MeleeAbility[] = [
  m("water_sweep", "Cloud Sweep", 9, 2.4, 1.1, 320, 300, SWEEP, both(0.5)),
  m("water_roll", "Rolling Push", 10, 2.4, 1.0, 260, 300, PUSH(), both(0.5), { step: 1.6 }),
  // Capoeira's armada, the heel sweeping round like a whirlpool.
  m("water_armada", "Whirlpool Armada", 11, 2.6, 1.1, 380, 320, CAPOEIRA.armada, foot(0.55), { step: 0.8 }),
  m("water_spin_crescent", "Spinning Crescent", 13, 2.6, 1.2, 400, 340, CRESCENT, foot(0.6)),
  m("water_compass", "Tidal Compass", 13, 2.6, 1.2, 420, 360, CAPOEIRA.meiaLuaCompasso, rfoot(0.6), { step: 0.4 }),
  // Both hands rise and lift a wave that rolls forward over everything in front of her.
  { ...m("water_great_tide", "Great Tide", 18, 2.4, 1.0, 420, 460, cut(FCAST, 0.5, 0.9, 1.5), both(0.65), { step: 0, cooldown: 900 }), fx: "wave" as const },
];

// Heavy, with a direction held (right mouse with W, S, A or D).
// Forward (Octopus Reach): her water stretched into long whips: one lashes out
// and drags them in, both hands drive a torrent into them, and the ground under
// them erupts in a geyser that throws them up for her to follow.
export const WATER_HEAVY_FORWARD: readonly MeleeAbility[] = [
  { ...m("water_hf_whip", "Water Whip", 10, 3.4, 0.85, 280, 260, LASH(), right(0.5), { step: 1.6 }), push: -8 },
  m("water_hf_torrent", "Twin Torrent", 12, 2.6, 1.0, 260, 300, PUSH(), both(0.55), { step: 1.8 }),
  m("water_hf_geyser", "Geyser Palm", 15, 2.6, 1.1, 320, 380, PALM(0.5), both(0.65), { step: 0.4, cooldown: 900, fx: "geyser" }),
];
// Back (Undertow): her guard turns their blow aside as she gives ground, a
// freezing whip pulls whoever follows into reach, and a crescent of ice locks them.
export const WATER_HEAVY_BACK: readonly MeleeAbility[] = [
  { ...m("water_hb_ebb", "Ebbing Guard", 6, 2.0, 1.0, 240, 260, cut(FBLOCK, 0.05, 0.35, 1.3), both(0.45), { step: -1.8, evade: 300 }), deflectMs: 500 },
  { ...m("water_hb_whip", "Freezing Whip", 9, 3.6, 0.85, 280, 260, LASH(), right(0.5), { step: -0.4, freeze: 700 }), push: -9 },
  m("water_hb_crescent", "Frozen Crescent", 15, 2.6, 1.2, 400, 380, CRESCENT, foot(0.6), { step: 2, cooldown: 900, freeze: 1600 }),
];
// Sideways (Riptide): a cartwheel round them, a sweeping arm whose water
// drags them off their line, and a low sweep that takes their legs.
export const WATER_HEAVY_SIDE: readonly MeleeAbility[] = [
  m("water_hs_wheel", "Riptide Wheel", 9, 2.2, 1.0, 360, 300, CARTWHEEL, rfoot(0.55), { step: 0, side: 4.5, evade: 600, stepAll: true, mirrorWhen: 1 }),
  { ...m("water_hs_drag", "Riptide", 11, 3.0, 1.1, 300, 300, SWEEP, both(0.55), { step: 0, side: 1.2 }), push: -6 },
  { ...m("water_hs_sweep", "Tidal Sweep", 13, 2.4, 1.2, 340, 360, CAPOEIRA.rasteira, foot(0.6), { step: 0.4, cooldown: 800 }), floors: true },
];

// Ice shots (Q): water drawn from the source freezes into shards as it leaves her
// hands. Two quick shards, then a great spear that freezes what it hits.
export const WATER_SHOTS: readonly ProjectileAbility[] = [
  { ...shot("water_ice_shard1", "Ice Shard", 6, 32, 0.24, 200, 140, LASH(), right(0.4)), ice: true },
  { ...shot("water_ice_shard2", "Ice Shard", 7, 32, 0.26, 200, 140, PALM(), both(0.4)), ice: true },
  { ...shot("water_ice_spear", "Ice Spear", 22, 30, 0.45, 300, 380, PUSH(0.9), both(0.55), { homing: true, cooldown: 1100, life: 1400 }), ice: true, freezeMs: 1600 },
];

/** Tidal Wave (E): she raises both hands and lifts a great wall of water that rolls over the field. */
export const WATER_TIDAL_WAVE: MeleeAbility = melee(
  "water_tidal_wave", "Tidal Wave", 24, 2.4, 1.4, 480, 520, cut(FCAST, 0.3, 0.9, 1.6), both(0.7),
  { step: 0, cooldown: 4500, active: 120, fx: "wave" },
);

/** Ice Slide: she freezes the ground under her and slides across it. */
export const WATER_ICE_SLIDE: DashAbility = {
  id: "water_ice_slide", name: "Ice Slide", element: "water", kind: "dash",
  // Long, and it goes wherever she aims: look up and she builds a ramp of ice into the air.
  damage: 8, distance: 18, invulnerableShare: 0.5, followupWindowMs: 700,
  cooldownMs: 2500, windupMs: 0, activeMs: 850, recoveryMs: 160,
  anim: cut(FDODGE, 0.0, 0.4, 0.95, "pin"), limb: foot(0.5), blendMs: BLEND,
};

export const WATER_TIDE_STRIKE: MeleeAbility = melee(
  "water_tide_strike", "Tide Strike", 14, 3.4, 1.0, 220, 360, LASH(), right(0.55), { step: 6, active: 100 },
);

const rush: DashAbility = {
  id: "tsunami_rush", name: "Tsunami Rush", element: "water", kind: "dash",
  damage: 16, distance: 9, invulnerableShare: 1, cooldownMs: 0, windupMs: 0, activeMs: 260, recoveryMs: 40, ground: true,
  // (on her ice slide, low along the ground: a dive roll held at standing height hangs her upside down in the air)
  anim: WATER_ICE_SLIDE.anim, limb: both(0.55), blendMs: BLEND,
};

const flurryStep = (id: string, windupMs: number, anim: AnimCut, limb: Limb, damage = 10): MeleeAbility => ({
  id, name: "Frozen Tide", element: "water", kind: "melee", damage, range: 2.7, radius: 1.25, stepSpeed: 1.5,
  cooldownMs: 0, windupMs, activeMs: 70, recoveryMs: 90, anim, limb, blendMs: BLEND,
});

// Octopus Form (R): she dives in on a slide of ice, unloads a rapid punch combo
// and a spinning kick, then raises both hands: the water rises round her into
// eight arms that lash out again and again, turning blows aside, and all strike
// at once to end it, freezing whatever they land on.
const TSUNAMI_FLURRY: readonly MeleeAbility[] = [
  flurryStep("tsunami_1", 120, cut(FPUNCH, 0.55, 0.7, 0.8), left(0.5)),
  flurryStep("tsunami_2", 120, cut(FPUNCH, 0.74, 0.87, 1.0), right(0.5)),
  flurryStep("tsunami_3", 120, cut(FPUNCH, 1.04, 1.17, 1.28), left(0.5)),
  flurryStep("tsunami_4", 130, cut(FPUNCH, 1.22, 1.37, 1.55), right(0.55), 12),
  flurryStep("tsunami_5", 300, SPIN_KICK, rfoot(0.6), 12),
  { ...flurryStep("tsunami_finisher", 480, cut(F2H03, 0.3, 1.0, 1.6), both(0.8), 24), name: "Octopus Form", range: 3, radius: 1.4, activeMs: 130, recoveryMs: 520, fx: "tentacles" },
];

/** Water: Tai Chi. Flowing circles, open palms, pushes and a great wave. */
export const taiChi: StyleDef = {
  id: "tai-chi",
  name: "Tai Chi",
  art: "Yang-style Tai Chi",
  element: "water",
  summary: "Flowing and circular. Bends water from pools or a flask (never from nothing): lashes, pushes, waves, and ice that freezes, slides and spears.",
  // What each combo is called in the move list.
  comboNames: { light: "Flowing River", heavy: "Crashing Tide", heavyForward: "Octopus Reach", heavyBack: "Undertow Guard", heavySide: "Riptide", forward: "Rising Current", back: "Ebbing Tide", side: "Whirlpool Step", sideLeft: "Undertow", air: "Falling Rain", slam: "Waterfall Drop", spout: "Geyser Barrage", shot: "Frost Shards" },
  // How it feels: flowing: unhurried, a light touch.
  feel: { pace: 0.95, weight: 0.85, move: 1, jump: 1 },
  // Her stance between moves: a posture from the Tai Chi form, the weight sunk
  // over wide feet and both hands raised in front, palms out, ready to draw the
  // water (19.75-22.75 s of the form), breathing forward and back.
  stance: "/animations/water/taichi.fbx",
  stanceCut: { start: 19.75, end: 22.75 },
  slots: {
    light: WATER_LIGHT,
    heavy: WATER_HEAVY,
    heavyForward: WATER_HEAVY_FORWARD,
    heavyBack: WATER_HEAVY_BACK,
    heavySide: WATER_HEAVY_SIDE,
    forward: WATER_FORWARD,
    back: WATER_BACK,
    side: WATER_SIDE,
    sideLeft: WATER_SIDE_LEFT,
    air: WATER_AIR,
    spout: WATER_SPOUT,
    shot: WATER_SHOTS,
    special: WATER_TIDAL_WAVE,
    // X, held: a current of water drags them in toward her; let go and it freezes around them.
    bend: { ...m("water_undertow", "Undertow", 10, 2.6, 1.2, 260, 380, PUSH(), both(0.6), { step: 0, cooldown: 4500 }), channel: { holdAt: 0.95, maxMs: 2000, power: "undertow" } },
    evade: WATER_ICE_SLIDE,
    followup: WATER_TIDE_STRIKE,
    ultimate: {
      id: "frozen_tide", name: "Frozen Tide", maxCharge: 100, startCharge: 100, chargePerDamage: 1.6,
      rush, flurry: TSUNAMI_FLURRY, rushMaxDistance: 9, rushMinDistance: 1.4, explosionRadius: 6, explosionDamage: 45,
    },
  },
  clips: ACROBAT_CLIPS,
  traits: { flight: false },
};
