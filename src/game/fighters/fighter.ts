// A fighter: one character in the arena, human or CPU, with everything the
// game keeps for it: its kit, combat state, movement state, input, physics
// body, its own water spout and ring, and its health in a match.
//
// The combat, movement and animation code was written for one fighter and
// reads "combat", "playerState", "input", getKit() and "playerBody". Each
// fighter's frame starts with bindFighter(f), which points all of those at
// that fighter's own state, so the same code runs once per fighter and two
// fighters never share anything.

import type { RapierRigidBody } from "@react-three/rapier";
import { gameNow } from "../clock";
import type { Kit } from "../core/kit";
import { applyDamage, createHealth, isDefeated } from "../core/health";
import type { Health } from "../core/health";
import { GUARD, HITSTOP, PARRY, bindCombat, createCombat, freeze, gainSpecialFor, holdForHitstop, holdInSpecial, receiveHit, stunFromParry } from "../combat/combatState";
import type { CombatState } from "../combat/combatState";
import { bindFx, createFighterFx } from "../combat/effectsState";
import type { FighterFx } from "../combat/effectsState";
import { holdSlashes } from "../combat/slash";
import { PUNCH, addPunch, addShake, bindDamageScale, emitHit } from "../combat/events";
import { parryFx, spawnProjectile } from "../combat/effectsState";
import { bindAttacker } from "../combat/targets";
import type { HitInfo } from "../combat/targets";
import { bindKit } from "../data/kitStore";
import { bindInput, createInput, humanInput } from "../input/input";
import type { InputState } from "../input/input";
import { rumble } from "../input/rumble";
import { bindPlayerState, createPlayerState } from "../player/playerState";
import type { PlayerStateT } from "../player/playerState";
import { bindPlayerBody } from "../player/playerBody";
import type { Vec3 } from "../core/hits";
import { noteBlock, noteDamageTaken, noteHitLanded, noteParry } from "../progress/matchStats";
import type { HitKind } from "../progress/matchStats";

export type Fighter = {
  id: string;
  human: boolean;
  /** Played by the other player online: its health comes from their game, not from hits seen here. */
  remote: boolean;
  kit: Kit;
  combat: CombatState;
  state: PlayerStateT;
  input: InputState;
  body: { current: RapierRigidBody | null };
  fx: FighterFx;
  health: Health;
  /** Where the fighter starts each round, and which way it faces (model yaw: 0 faces +Z). */
  spawn: readonly [number, number, number];
  spawnYaw: number;
  /** Damage this fighter deals is scaled by this (the CPU's difficulty). */
  damageMul: number;
  /** The ultimate meter at the start of each round (null: the kit's own start). */
  startMeter: number | null;
  /** Bumped when the fighter is put back at its spawn (the model snaps to face the right way). */
  resetSeq: number;
};

/** A fighter's starting health in a match. */
export const FIGHTER_HEALTH = 300;

const fighters = new Map<string, Fighter>();
let current: Fighter | null = null;
let inputsLocked = false;
/** The input a fighter gets while it may not act (between rounds, knocked out): nothing held, nothing pressed. */
const NO_INPUT = createInput();

export function createFighter(opts: {
  id: string; human: boolean; remote?: boolean; kit: Kit; spawn: readonly [number, number, number]; spawnYaw: number; damageMul?: number; health?: number; startMeter?: number;
}): Fighter {
  const combat = createCombat(opts.kit);
  if (opts.startMeter !== undefined) combat.special = opts.startMeter;
  return {
    id: opts.id,
    human: opts.human,
    remote: opts.remote ?? false,
    kit: opts.kit,
    combat,
    state: createPlayerState(),
    input: opts.human ? humanInput : createInput(),
    body: { current: null },
    fx: createFighterFx(),
    health: createHealth(opts.health ?? FIGHTER_HEALTH),
    spawn: opts.spawn,
    spawnYaw: opts.spawnYaw,
    damageMul: opts.damageMul ?? 1,
    startMeter: opts.startMeter ?? null,
    resetSeq: 0,
  };
}

export function addFighter(f: Fighter): () => void {
  fighters.set(f.id, f);
  return () => {
    if (fighters.get(f.id) === f) fighters.delete(f.id);
  };
}

export function getFighter(id: string): Fighter | undefined {
  return fighters.get(id);
}

export function allFighters(): Fighter[] {
  return [...fighters.values()];
}

export function humanFighter(): Fighter | undefined {
  for (const f of fighters.values()) if (f.human) return f;
  return undefined;
}

/** The other fighter (the one to fight), if there is one. */
export function opponentOf(f: Fighter): Fighter | undefined {
  for (const o of fighters.values()) if (o !== f) return o;
  return undefined;
}

/** The fighter whose body is this rigid body (a shot that struck a fighter's capsule). */
export function fighterByBody(handle: number): Fighter | undefined {
  for (const f of fighters.values()) if (f.body.current && f.body.current.handle === handle) return f;
  return undefined;
}

/** Between rounds and after a knockout nobody can act. */
export function lockInputs(on: boolean): void {
  inputsLocked = on;
}

export function inputsAreLocked(): boolean {
  return inputsLocked;
}

/** Point the shared combat code at this fighter's state (call at the start of each of its frames). */
export function bindFighter(f: Fighter): void {
  current = f;
  bindCombat(f.combat);
  bindPlayerState(f.state);
  bindInput(inputsLocked || f.combat.down ? NO_INPUT : f.input);
  bindKit(f.kit);
  bindPlayerBody(f.body);
  bindFx(f.id, f.kit.element, f.fx);
  bindAttacker(f.id);
  bindDamageScale(f.damageMul);
}

/** The fighter being updated right now. */
export function currentFighter(): Fighter | null {
  return current;
}

const listeners = new Set<() => void>();
/** Called when any fighter's health changes or one is knocked out. */
export function onFighterChange(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
function changed() {
  for (const l of listeners) l();
}

/**
 * A hit on a fighter (it is the target's onHit). Scaled by the attacker's
 * damage multiplier; a dodge (invulnerable) takes nothing. A fighter brought
 * to zero is knocked out.
 */
/** Is this fighter in the middle of a special: the E move, or the ultimate's rush and flurry? */
export function inSpecial(f: Fighter): boolean {
  const c = f.combat;
  if (c.specialActive) return true;
  const id = c.actionId;
  if (!id) return false;
  const s = f.kit.slots;
  return id === s.special?.id || id === s.ultimate?.rush.id || !!s.ultimate?.flurry.some((a) => a.id === id) ||
    (s.special?.kind === "melee" && !!s.special.then?.some((a) => a.id === id));
}

/** What kind of hit this is, for the player's match record (progress/matchStats.ts). */
function hitKind(by: Fighter, info: HitInfo): HitKind {
  const s = by.kit.slots, id = by.combat.actionId;
  if (by.combat.specialActive || (id && (id === s.ultimate?.rush.id || s.ultimate?.flurry.some((a) => a.id === id)))) return "ultimate";
  if (info.special || (id && id === s.special?.id)) return "special";
  if (info.shot) return "shot";
  return "strike";
}

/** The one who struck holds still at full stretch for as long as their blow is frozen, and the slash they cut hangs with them. */
function holdStriker(by: Fighter, now: number, ms: number): void {
  holdSlashes(by.id, now, ms, holdForHitstop(by.combat, now, ms, false));
}

export function hitFighter(f: Fighter, damage: number, from: Vec3, info: HitInfo = {}): boolean {
  if (f.combat.down || isDefeated(f.health)) return false;
  const now = gameNow();
  // A special that connects holds its victim until it is over: once caught, no
  // parry and no guard (see heldBy in combatState).
  const by = current && current !== f ? current : null;
  const special = !!by && (!!info.special || inSpecial(by));
  const held = special && f.combat.heldBy === by!.id;
  // Parried: nothing gets through, and a strike leaves its attacker reeling.
  if (now < f.combat.parryUntil && !held) {
    f.combat.parriedAt = now;
    f.combat.parryUntil = 0;
    if (f.human) {
      noteParry();
      rumble("parry");
    }
    f.combat.parryEndsAt = now + 120; // free to counter almost at once
    f.combat.invulnerableUntil = Math.max(f.combat.invulnerableUntil, now + 250);
    gainSpecialFor(f.combat, f.kit, PARRY.METER);
    const attacker = current && current !== f ? current : null;
    if (attacker && info.melee) stunFromParry(attacker.combat, now);
    // The parry's own freeze: the two of them locked together for an instant, the attacker jarred by it.
    holdStriker(f, now, HITSTOP.parry); // (a move that turns blows aside waits, like one that lands)
    if (attacker && info.melee) {
      holdSlashes(attacker.id, now, HITSTOP.parry, freeze(attacker.combat, now, HITSTOP.parry, true));
      const far = Math.hypot(from.x, from.z) || 1;
      attacker.combat.knockDirX = -from.x / far; attacker.combat.knockDirZ = -from.z / far; // (jarred back the way they came)
    }
    if (f.human || attacker?.human) addPunch(PUNCH.parry, HITSTOP.parry);
    const p = f.body.current?.translation();
    if (p) {
      parryFx(now, p.x + from.x * -0.4, p.y + 0.4, p.z + from.z * -0.4);
      emitHit({ point: { x: p.x, y: p.y + 0.6, z: p.z }, damage: 0, element: f.kit.element, heavy: true, label: "Parry!" });
    }
    redirect(f, attacker, damage, info, p ?? null);
    addShake(0.35);
    changed();
    return false;
  }
  const heavy = info.heavy ?? damage >= 12;

  const c = f.combat;
  // Stone armour (earth): from any side, a share of the blow gets through and he does not flinch; it wears with
  // every blow, and shatters when it runs out, leaving him reeling a moment.
  if (c.guardMode === "armor" && now >= c.invulnerableUntil && !held) {
    c.guard = info.guardBreak ? 0 : Math.max(0, c.guard - damage * GUARD.ARMOR_WEAR);
    holdForHitstop(c, now, HITSTOP.blocked, true);
    c.struck = false; // (the stone takes it: no shudder)
    if (by && info.melee) holdStriker(by, now, HITSTOP.blocked);
    const broken = c.guard <= 0;
    const p = f.body.current?.translation();
    if (p) emitHit({ point: { x: p.x, y: p.y + 0.6, z: p.z }, damage: 0, element: "earth", heavy: broken, label: broken ? "Armour shattered!" : "Armour" });
    if (broken) {
      c.guardMode = "none";
      c.armorBrokenAt = now;
      stunFromParry(c, now);
      c.hitUntil = now + GUARD.ARMOR_BREAK_STUN_MS;
      c.lockUntil = now + GUARD.ARMOR_BREAK_STUN_MS;
      addShake(0.4);
    }
    if (by?.human) noteHitLanded(hitKind(by, info), now);
    const through = Math.round(damage * GUARD.ARMOR_SHARE * (current && current !== f ? current.damageMul : 1));
    if (through > 0 && !f.remote) {
      f.health = applyDamage(f.health, through);
      if (f.human) noteDamageTaken(through);
      if (isDefeated(f.health)) knockOut(f, now, from);
    }
    changed();
    return true;
  }

  // Blocked: from the front, while guarding. Only part of the damage gets through (none through an element shield).
  const fx = Math.sin(c.bodyYaw), fz = Math.cos(c.bodyYaw);
  const len = Math.hypot(from.x, from.z) || 1;
  const front = (from.x * fx + from.z * fz) / len < GUARD.FRONT; // the blow travels toward its face
  if (c.guardMode !== "none" && front && now >= c.invulnerableUntil && !held) {
    const share = c.guardMode === "element" ? 0 : info.melee ? GUARD.STRIKE_SHARE : GUARD.SHOT_SHARE;
    c.guard = info.guardBreak ? 0 : Math.max(0, c.guard - damage * GUARD.WEAR * (c.guardMode === "element" ? 0.6 : 1));
    c.blockedAt = now;
    if (f.human) noteBlock();
    // A short pause on the block too, for both (a strike only: a shot's thrower is elsewhere by now).
    holdForHitstop(c, now, HITSTOP.blocked, true);
    if (by && info.melee) holdStriker(by, now, HITSTOP.blocked);
    // A little push back from the blow.
    c.knockDirX = from.x / len; c.knockDirZ = from.z / len; c.knockSpeed = heavy ? 4 : 2.5; c.knockUntil = now + 110;
    const p = f.body.current?.translation();
    const label = c.guard <= 0 ? "Guard break!" : "Blocked";
    if (p) emitHit({ point: { x: p.x, y: p.y + 0.6, z: p.z }, damage: 0, element: f.kit.element, heavy: false, label });
    if (c.guard <= 0) {
      // The guard breaks: wide open.
      c.guardMode = "none";
      stunFromParry(c, now);
      c.hitUntil = now + GUARD.BREAK_STUN_MS;
      c.lockUntil = now + GUARD.BREAK_STUN_MS;
      addShake(0.4);
    }
    const chip = Math.round(damage * share * (current && current !== f ? current.damageMul : 1));
    if (chip > 0 && !f.remote) {
      f.health = applyDamage(f.health, chip);
      if (f.human) noteDamageTaken(chip);
      if (isDefeated(f.health)) knockOut(f, now);
    }
    changed();
    return true; // it landed, on the guard
  }

  if (!receiveHit(f.combat, now, heavy, from.x, from.z, info.freezeMs ?? 0, info.push ?? 0, info.lift ?? 0, special, info.floors)) return false;
  // Hit pause: both hold still a moment, longer the harder the blow (the striker only for a strike it is
  // still throwing; a shot or a wave lands while its thrower does something else).
  const knockedDown = f.combat.knockedDownAt === now;
  // The attacker's weight (its style's feel): a heavy style's blows hold longer and throw further.
  const weight = by?.kit.feel?.weight ?? 1;
  if (weight !== 1 && f.combat.knockUntil > now) f.combat.knockSpeed *= weight;
  const stop = (knockedDown ? HITSTOP.knockdown : special ? HITSTOP.special : heavy ? HITSTOP.heavy : HITSTOP.light) * Math.sqrt(weight);
  holdForHitstop(f.combat, now, stop, true);
  if (by && info.melee) holdStriker(by, now, stop);
  // The camera answers every blow the player gives or takes, by how hard it was.
  if (f.human || by?.human) addPunch(knockedDown ? PUNCH.knockdown : heavy ? PUNCH.heavy : PUNCH.light, stop);
  // ...and so does their controller.
  if (heavy || knockedDown) {
    if (f.human) rumble(knockedDown ? "knockdown" : "hurt");
    else if (by?.human) rumble("land");
  }
  if (special) {
    if (!held) {
      const p = f.body.current?.translation();
      if (p) emitHit({ point: { x: p.x, y: p.y + 0.9, z: p.z }, damage: 0, element: by!.kit.element, heavy: true, label: "Caught!" });
    }
    holdInSpecial(f.combat, by!.id, now);
  }
  if (by?.human) noteHitLanded(hitKind(by, info), now);
  // Online, each player's own game decides the hits they take: here the hit only shows.
  if (f.remote) return true;
  const dealt = Math.max(1, Math.round(damage * (current && current !== f ? current.damageMul : 1)));
  f.health = applyDamage(f.health, dealt);
  if (f.human) noteDamageTaken(dealt);
  // Taking a beating charges the meter a little too, so a losing fighter can turn it around.
  gainSpecialFor(f.combat, f.kit, dealt * 0.35);
  if (isDefeated(f.health)) knockOut(f, now, from);
  changed();
  return true;
}

/**
 * A parry turns the attacker's own element back on them. A parried shot flies
 * back at its thrower (homing, a little harder); a parried strike's element is
 * caught and flung back as a bolt while the attacker reels. (This runs in the
 * attacker's frame, so the bolt takes the attacker's element; it belongs to the
 * parrying fighter, so it can only hit the attacker.)
 */
function redirect(f: Fighter, attacker: Fighter | null, damage: number, info: HitInfo, p: { x: number; y: number; z: number } | null): void {
  const target = attacker?.body.current?.translation();
  const now = gameNow();
  if (info.shot) {
    const s = info.shot;
    const speed = Math.max(18, Math.hypot(s.vx, s.vy, s.vz) * 1.1);
    let dx = -s.vx, dy = -s.vy, dz = -s.vz;
    if (target) { dx = target.x - s.x; dy = target.y + 0.1 - s.y; dz = target.z - s.z; }
    const n = Math.hypot(dx, dy, dz) || 1;
    s.vx = (dx / n) * speed; s.vy = (dy / n) * speed; s.vz = (dz / n) * speed;
    s.owner = f.id;
    s.homing = true;
    s.damage = Math.round(s.damage * 1.25);
    s.bornAt = now;
    s.lifetimeMs = Math.max(s.lifetimeMs, 1400);
    return;
  }
  if (!info.melee || !target || !p) return;
  // Thrown back from just in front of the parrying fighter, at chest height.
  const dx = target.x - p.x, dy = target.y + 0.1 - (p.y + 0.3), dz = target.z - p.z;
  const n = Math.hypot(dx, dy, dz) || 1;
  const ox = p.x + (dx / n) * 0.7, oz = p.z + (dz / n) * 0.7;
  spawnProjectile(now, ox, p.y + 0.3, oz, dx / n, dy / n, dz / n, 24, 0.4, 900, Math.max(6, Math.round(damage * 0.8)), true, { owner: f.id });
}

/** Knocked out: thrown back away from the blow, and down for good. */
export function knockOut(f: Fighter, now: number, from: Vec3 = { x: 0, y: 0, z: 0 }): void {
  const c = f.combat;
  c.down = true;
  c.downAt = now;
  c.hitUntil = now + 1e9; // stays down
  c.invulnerableUntil = now + 1e9;
  c.guardMode = "none";
  const len = Math.hypot(from.x, from.z);
  if (len > 0.01) { c.knockDirX = from.x / len; c.knockDirZ = from.z / len; }
  else { c.knockDirX = -Math.sin(c.bodyYaw); c.knockDirZ = -Math.cos(c.bodyYaw); }
  c.knockSpeed = 7;
  c.knockUntil = now + 380;
}

/** Put a fighter back at its spawn, healthy and ready (a new round). */
export function resetFighter(f: Fighter): void {
  Object.assign(f.combat, createCombat(f.kit));
  if (f.startMeter !== null) f.combat.special = f.startMeter;
  Object.assign(f.state, createPlayerState());
  f.health = createHealth(f.health.max);
  f.fx.vortex.alive = false;
  f.fx.waterRing.alive = false;
  f.resetSeq++;
  const rb = f.body.current;
  if (rb) {
    rb.setTranslation({ x: f.spawn[0], y: f.spawn[1], z: f.spawn[2] }, true);
    rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
  }
  if (f.human) {
    // Look the way the fighter faces: the camera sits behind, aiming at the opponent.
    humanInput.yaw = f.spawnYaw + Math.PI;
    humanInput.pitch = 0.18;
  }
  changed();
}
