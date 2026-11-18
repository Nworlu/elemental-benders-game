// Health rules. Plain data in, plain data out: no React, Three.js or Rapier,
// so the server can run the same code later.

export type Health = { readonly current: number; readonly max: number };

export function createHealth(max: number): Health {
  if (!(max > 0)) throw new Error("max health must be positive");
  return { current: max, max };
}

export function isDefeated(h: Health): boolean {
  return h.current <= 0;
}

/** Returns the new health. Damage below zero is ignored; health never goes below 0. */
export function applyDamage(h: Health, amount: number): Health {
  if (!(amount > 0) || isDefeated(h)) return h;
  return { ...h, current: Math.max(0, h.current - amount) };
}

export function heal(h: Health, amount: number): Health {
  if (!(amount > 0) || isDefeated(h)) return h;
  return { ...h, current: Math.min(h.max, h.current + amount) };
}
