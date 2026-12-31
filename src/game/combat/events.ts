// A tiny event bus for combat feedback (damage numbers, impact bursts, shake).
// Listeners must be cheap; these fire only when something is hit.

import type { Vec3 } from "../core/hits";
import { playNow } from "../clock";
import { lessMotion } from "../motion";

export type HitEvent = { point: Vec3; damage: number; element: "fire" | "water" | "earth" | "air"; heavy: boolean; /** Text instead of a number ("Parry!"). */ label?: string };

type Listener = (e: HitEvent) => void;
const listeners = new Set<Listener>();

export function onHit(l: Listener): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** The attacker's damage multiplier (a CPU's difficulty): the numbers shown match the damage dealt. */
let damageScale = 1;
export function bindDamageScale(k: number): void {
  damageScale = k;
}

export function emitHit(e: HitEvent): void {
  const shown = damageScale === 1 ? e : { ...e, damage: Math.max(1, Math.round(e.damage * damageScale)) };
  for (const l of listeners) l(shown);
}

/** Camera trauma 0..1: decays over time, drives screen shake (see ThirdPersonCamera). */
export const shake = { trauma: 0 };

export function addShake(amount: number): void {
  shake.trauma = Math.min(1, shake.trauma + amount);
}

/** A camera punch: a quick zoom in on a blow, 0..1 (see ThirdPersonCamera). */
export const punch = { amount: 0, /** It stays in until then (playNow() ms): the hit pause it came with. */ until: 0 };
/** How hard the camera punches in for each kind of blow (1 narrows its field of view by 7%). */
export const PUNCH = { light: 0.24, heavy: 0.55, knockdown: 1, parry: 0.7 } as const;
/** Punch in, and stay there for `holdMs` before easing back out. */
export function addPunch(amount: number, holdMs = 0): void {
  if (lessMotion()) return;
  punch.until = Math.max(punch.until, playNow() + holdMs);
  punch.amount = Math.min(1, Math.max(punch.amount, amount));
}
