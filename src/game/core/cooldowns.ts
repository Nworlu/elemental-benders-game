// Cooldowns store when each ability is next ready, in milliseconds. The
// current time is always passed in, never read from a clock, so the rules are
// deterministic and testable.

export type Cooldowns = Readonly<Record<string, number>>;

export const noCooldowns: Cooldowns = {};

export function isReady(c: Cooldowns, id: string, nowMs: number): boolean {
  return nowMs >= (c[id] ?? 0);
}

export function remainingMs(c: Cooldowns, id: string, nowMs: number): number {
  return Math.max(0, (c[id] ?? 0) - nowMs);
}

export function startCooldown(c: Cooldowns, id: string, nowMs: number, cooldownMs: number): Cooldowns {
  return { ...c, [id]: nowMs + cooldownMs };
}
