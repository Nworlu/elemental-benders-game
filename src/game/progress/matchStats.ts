// Counts what the player does in a versus or online match, for the challenges
// and the results screen. The fight calls in here (fighters/fighter.ts for the
// hits, match/matchStore.ts for the rounds); training records nothing.

import type { MatchStats } from "./challenges";

type Live = Omit<MatchStats, "fighterId" | "element" | "custom" | "arena" | "difficulty" | "online" | "result">;

const fresh = (): Live => ({
  roundsWon: 0, roundsLost: 0, flawlessRounds: 0, clutchRounds: 0, lostFirstRound: false,
  hits: 0, specials: 0, ultimates: 0, shots: 0, parries: 0, blocks: 0, damageTaken: 0,
});

let live = fresh();
let recording = false;
let roundDamage = 0;
// (a special or ultimate counts once however many hits it lands: one within this long of the last is the same one)
const SAME_MOVE_MS = 2500;
let lastSpecialAt = -Infinity;
let lastUltimateAt = -Infinity;

/** A new match: counts from zero. `on` is false for training. */
export function startMatchStats(on: boolean): void {
  live = fresh();
  recording = on;
  roundDamage = 0;
  lastSpecialAt = lastUltimateAt = -Infinity;
}

/** A new round. */
export function startRoundStats(): void {
  roundDamage = 0;
}

export type HitKind = "strike" | "shot" | "special" | "ultimate";

/** The player landed a hit. */
export function noteHitLanded(kind: HitKind, now: number): void {
  if (!recording) return;
  live.hits++;
  if (kind === "shot") live.shots++;
  else if (kind === "special" && now - lastSpecialAt > SAME_MOVE_MS) live.specials++;
  else if (kind === "ultimate" && now - lastUltimateAt > SAME_MOVE_MS) live.ultimates++;
  if (kind === "special") lastSpecialAt = now;
  if (kind === "ultimate") lastUltimateAt = now;
}

/** The player took damage, parried, or blocked. */
export function noteDamageTaken(amount: number): void {
  if (!recording) return;
  live.damageTaken += amount;
  roundDamage += amount;
}
export function noteParry(): void {
  if (recording) live.parries++;
}
export function noteBlock(): void {
  if (recording) live.blocks++;
}

/** A round is over: who won it, and how much health the player had left (0 to 1). */
export function noteRoundEnd(winner: "p1" | "cpu" | null, round: number, healthLeft: number): void {
  if (!recording) return;
  if (winner === "p1") {
    live.roundsWon++;
    if (roundDamage === 0) live.flawlessRounds++;
    if (healthLeft > 0 && healthLeft < 0.1) live.clutchRounds++;
  } else if (winner === "cpu") {
    live.roundsLost++;
    if (round === 1) live.lostFirstRound = true;
  }
}

/** The match is over: everything counted, with what the match was. Null if nothing was being recorded. */
export function finishMatchStats(m: Pick<MatchStats, "fighterId" | "element" | "custom" | "arena" | "difficulty" | "online" | "result">): MatchStats | null {
  if (!recording) return null;
  recording = false;
  return { ...m, ...live };
}
