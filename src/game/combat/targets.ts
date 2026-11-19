// Anything an attack can hit registers here: training dummies and fighters.
// The combat system only sees this interface.

import type { Vec3 } from "../core/hits";
import type { ProjectileFx } from "./effectsState";

/** How a hit landed, for targets that react to more than the damage (fighters). */
export type HitInfo = {
  heavy?: boolean;
  freezeMs?: number;
  /** A strike (it can be parried into a stun). */
  melee?: boolean;
  /** The shot that hit (a parry sends it back). */
  shot?: ProjectileFx;
  /** A strong push (m/s), for a gust of wind; and a throw upward (m/s), for a tornado. */
  push?: number;
  lift?: number;
  /** Part of a special that outlives its move (a tornado, a tidal wave): it holds whoever it catches. */
  special?: boolean;
  /** Breaks a guard outright (a fully charged kime). */
  guardBreak?: boolean;
  /** Floors them at once, however few hits came before (a sweep, a slam). */
  floors?: boolean;
};

export type Target = {
  id: string;
  /** The fighter this target is (a fighter's own attacks never hit it). */
  owner?: string;
  /** Centre of the hit sphere, in world space. */
  center(): Vec3;
  radius: number;
  isAlive(): boolean;
  /** Called once per landed hit. `from` is the attacker's direction of travel. Returns false if the hit was dodged. */
  onHit(damage: number, point: Vec3, from: Vec3, info?: HitInfo): boolean | void;
};

const targets = new Map<string, Target>();

/** The fighter whose attacks are being worked out right now (see fighters/fighter.ts). */
let attacker = "";
export function bindAttacker(id: string): void {
  attacker = id;
}

export function registerTarget(t: Target): () => void {
  targets.set(t.id, t);
  return () => {
    if (targets.get(t.id) === t) targets.delete(t.id);
  };
}

/** Everything the current attacker can hit (never itself). */
export function* allTargets(): IterableIterator<Target> {
  for (const t of targets.values()) if (t.owner === undefined || t.owner !== attacker) yield t;
}

/** A target by id (the CPU looks up its opponent). */
export function getTarget(id: string): Target | undefined {
  return targets.get(id);
}

/** Everything a given fighter could hit (for lock-on, outside any fighter's frame). */
export function targetsFor(owner: string): Target[] {
  return [...targets.values()].filter((t) => t.owner !== owner);
}
