// Shared helpers for writing a fighting style: a move (melee or shot) of an
// element, from a clip cut, with the options a style needs, so a style file is
// mostly its moves and their story. (The older styles have their own copies.)

import type { AnimCut, DashAbility, Element, Limb, MeleeAbility, ProjectileAbility } from "../core/abilities";

export const cutOf = (dir: string) => (file: string, start: number, peak: number, end: number, hips?: "clamp" | "pin"): AnimCut =>
  ({ file: `/animations/${dir}/${file}.fbx`, start, peak, end, ...(hips ? { hips } : {}) });

const bone = (name: string) => `mixamorig${name}`;
export const limb = (name: string, size: number, also?: string): Limb => ({ bone: bone(name), size, ...(also ? { also: bone(also) } : {}) });
export const R = (s: number) => limb("RightHand", s);
export const L = (s: number) => limb("LeftHand", s);
export const BOTH = (s: number) => limb("RightHand", s, "LeftHand");
export const RF = (s: number) => limb("RightFoot", s);
export const LF = (s: number) => limb("LeftFoot", s);
export const FEET = (s: number) => limb("RightFoot", s, "LeftFoot");
export const RE = (s: number) => limb("RightForeArm", s); // an elbow
export const RK = (s: number) => limb("RightLeg", s); // a knee
export const LK = (s: number) => limb("LeftLeg", s);

export type MoveOpts = {
  step?: number; side?: number; evade?: number; cooldown?: number; active?: number; stepAll?: boolean; mirrorWhen?: 1 | -1;
  fx?: MeleeAbility["fx"]; leap?: MeleeAbility["leap"]; launch?: MeleeAbility["launch"]; freeze?: number;
  deflect?: number; ignite?: number; guardBreak?: boolean; landFx?: boolean;
  /** On the victim: launched up (m/s), driven away (m/s), floored at once. */
  lift?: number; push?: number; floors?: boolean;
  /** Yanks whoever it hits in toward her (m/s): a water whip, a vacuum. */
  pull?: number;
};

/** The move makers of a style: its element, how it blends into moves, and how quick it plays (a share of the written timings). */
export function styleMoves(element: Element, blendMs: number, pace = 1) {
  const q = (ms: number) => Math.round(ms * pace);
  const m = (id: string, name: string, damage: number, range: number, radius: number, windupMs: number, recoveryMs: number, anim: AnimCut, l: Limb, o: MoveOpts = {}): MeleeAbility => ({
    id, name, element, kind: "melee", damage, range, radius,
    stepSpeed: o.step ?? 1.2, cooldownMs: o.cooldown ?? 0, windupMs: q(windupMs), activeMs: o.active ?? 80, recoveryMs: q(recoveryMs),
    anim, limb: l, blendMs,
    ...(o.side ? { stepSide: o.side } : {}), ...(o.evade ? { evasionMs: o.evade } : {}), ...(o.stepAll ? { stepAll: true } : {}),
    ...(o.mirrorWhen ? { mirrorWhen: o.mirrorWhen } : {}), ...(o.fx ? { fx: o.fx } : {}), ...(o.leap ? { leap: o.leap } : {}),
    ...(o.launch ? { launch: o.launch } : {}), ...(o.freeze ? { freezeMs: o.freeze } : {}), ...(o.deflect ? { deflectMs: o.deflect } : {}),
    ...(o.ignite ? { ignite: o.ignite } : {}), ...(o.guardBreak ? { guardBreak: true } : {}), ...(o.landFx ? { landFx: true } : {}),
    ...(o.lift ? { lift: o.lift } : {}), ...(o.push || o.pull ? { push: o.pull ? -o.pull : o.push } : {}), ...(o.floors ? { floors: true } : {}),
  });
  const shot = (id: string, name: string, damage: number, speed: number, radius: number, windupMs: number, recoveryMs: number, anim: AnimCut, l: Limb, o: { homing?: boolean; cooldown?: number; life?: number; ice?: boolean } = {}): ProjectileAbility => ({
    id, name, element, kind: "projectile", damage, speed, radius, lifetimeMs: o.life ?? 1200,
    cooldownMs: o.cooldown ?? 0, windupMs: q(windupMs), activeMs: 0, recoveryMs: q(recoveryMs), anim, limb: l, blendMs,
    ...(o.homing ? { homing: true } : {}), ...(o.ice ? { ice: true } : {}),
  });
  const dash = (id: string, name: string, damage: number, distance: number, anim: AnimCut, l: Limb, o: { cooldown?: number; followup?: number; invulnerable?: number } = {}): DashAbility => ({
    id, name, element, kind: "dash", damage, distance, invulnerableShare: o.invulnerable ?? 0.6, followupWindowMs: o.followup ?? 650, ground: true,
    cooldownMs: o.cooldown ?? 2600, windupMs: 0, activeMs: 240, recoveryMs: 140, anim, limb: l, blendMs,
  });
  /** One step of an ultimate's flurry. */
  const flurry = (id: string, name: string, windupMs: number, anim: AnimCut, l: Limb, damage = 9): MeleeAbility => ({
    id, name, element, kind: "melee", damage, range: 2.6, radius: 1.2, stepSpeed: 1.4,
    cooldownMs: 0, windupMs, activeMs: 70, recoveryMs: 90, anim, limb: l, blendMs,
  });
  /** A held bend (X) on a move. */
  const bend = (move: MeleeAbility, power: NonNullable<MeleeAbility["channel"]>["power"], maxMs: number): MeleeAbility => ({ ...move, channel: { holdAt: 0.95, maxMs, power } });
  return { m, shot, dash, flurry, bend };
}
