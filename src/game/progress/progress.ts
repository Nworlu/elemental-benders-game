// Progression: what a player has earned by fighting. Two kinds of level:
//
// - The player's level, shared by all their fighters. It unlocks looks and
//   moves for the creator, and victory poses.
// - Each fighter's mastery, earned by fighting as that fighter. It unlocks
//   that fighter's titles and its mastery badge.
//
// Everything unlocked is an option, never an advantage: no stat, damage or
// health comes from a level, and everything the game had before progression
// stays free. Experience comes from fights (versus the CPU and online) and
// from challenges. Training earns nothing.
//
// This file is pure (no React, no storage): progressStore.ts keeps the
// player's progress and saves it.

import type { Element } from "../core/abilities";
import { CHALLENGES } from "./challenges";
import type { MatchStats } from "./challenges";

export type FighterProgress = { xp: number; fights: number; wins: number };

/** What a fighter has on (chosen from what it has unlocked); unset means the default. */
export type Equipped = { title?: string; pose?: string };

export type Progress = {
  v: 1;
  /** The player's experience (their level comes from it). */
  xp: number;
  /** Each fighter's mastery experience and record, by fighter id. */
  fighters: Record<string, FighterProgress>;
  /** How far each challenge has come (a count), by challenge id. */
  challenges: Record<string, number>;
  /** The challenges completed. */
  done: string[];
  /** Things kept across matches for the challenges that need them: the arenas won in, the elements won with. */
  arenasWon: string[];
  elementsWon: Element[];
  /** What each fighter has on, by fighter id. */
  equipped: Record<string, Equipped>;
  /** The last matches added to it (their ids), so a match sent twice (a retry, a second tab) counts once. */
  applied: string[];
  /** Story mode: how many fights of each chapter are cleared (they are played in order). */
  story: Record<string, number>;
  updatedAt: number;
};

/** How many applied match ids are kept (plenty to cover retries and other tabs). */
export const APPLIED_KEEP = 40;

export const emptyProgress = (): Progress => ({
  v: 1, xp: 0, fighters: {}, challenges: {}, done: [], arenasWon: [], elementsWon: [], equipped: {}, applied: [], story: {}, updatedAt: 0,
});

// --- levels ------------------------------------------------------------------------

export const PLAYER_MAX_LEVEL = 30;
export const MASTERY_MAX_LEVEL = 10;

/** Experience from one player level to the next: 150 for the first, 50 more for each after. */
const playerStep = (level: number) => 150 + 50 * (level - 1);
/** Experience from one mastery level to the next: 200 for the first, 100 more for each after. */
const masteryStep = (level: number) => 200 + 100 * (level - 1);

export type LevelInfo = {
  level: number;
  /** Experience into this level, and how much the next level needs (0 at the top). */
  into: number;
  need: number;
  max: boolean;
};

function levelOf(xp: number, step: (l: number) => number, maxLevel: number): LevelInfo {
  let level = 1;
  let left = Math.max(0, Math.floor(xp));
  while (level < maxLevel && left >= step(level)) {
    left -= step(level);
    level++;
  }
  const max = level >= maxLevel;
  return { level, into: max ? 0 : left, need: max ? 0 : step(level), max };
}

export const playerLevel = (p: Progress): LevelInfo => levelOf(p.xp, playerStep, PLAYER_MAX_LEVEL);
export const masteryOf = (p: Progress, fighterId: string): LevelInfo =>
  levelOf(p.fighters[fighterId]?.xp ?? 0, masteryStep, MASTERY_MAX_LEVEL);

/** The total experience that reaches a player level (for tests and the progress screen). */
export function playerXpFor(level: number): number {
  let xp = 0;
  for (let l = 1; l < Math.min(level, PLAYER_MAX_LEVEL); l++) xp += playerStep(l);
  return xp;
}

// --- a match's reward ----------------------------------------------------------------

/** How much more a win is worth against a harder CPU. */
export const DIFFICULTY_XP: Record<string, number> = { easy: 0.75, medium: 1, hard: 1.3, impossible: 1.7 };
const ONLINE_XP = 1.25;

export const MATCH_XP = { win: 100, draw: 60, lose: 40, perRound: 20, flawless: 25, storyClear: 60 } as const;

/** One line of the results screen. */
export type XpLine = { label: string; xp: number };

export type MatchReward = {
  /** The match's experience, line by line (before the challenges). */
  lines: XpLine[];
  /** All the experience gained (the match and any challenges completed). */
  total: number;
  /** Challenges completed by this match, with their bonus. */
  completed: { id: string; name: string; xp: number }[];
  player: { before: LevelInfo; after: LevelInfo };
  mastery: { before: LevelInfo; after: LevelInfo };
};

/** The experience a match is worth, before challenges. */
export function matchXp(s: MatchStats): XpLine[] {
  const lines: XpLine[] = [];
  const mul = s.online ? ONLINE_XP : (DIFFICULTY_XP[s.difficulty ?? "medium"] ?? 1);
  const base = s.result === "win" ? MATCH_XP.win : s.result === "draw" ? MATCH_XP.draw : MATCH_XP.lose;
  lines.push({ label: s.result === "win" ? "Victory" : s.result === "draw" ? "Draw" : "Fought to the end", xp: Math.round(base * mul) });
  if (s.roundsWon > 0) lines.push({ label: `Rounds won × ${s.roundsWon}`, xp: Math.round(MATCH_XP.perRound * s.roundsWon * mul) });
  if (s.flawlessRounds > 0) lines.push({ label: `Flawless rounds × ${s.flawlessRounds}`, xp: Math.round(MATCH_XP.flawless * s.flawlessRounds * mul) });
  return lines;
}

/** A story fight won for the first time pays a bonus (and moves the chapter on). */
const clearsStory = (p: Progress, s: MatchStats) => !!s.story && s.result === "win" && s.story.fight >= (p.story[s.story.chapter] ?? 0);

/**
 * Add a finished match to the player's progress: the experience (to the
 * player and to the fighter they used), the record, and the challenges.
 * Returns the new progress and what to show on the results screen.
 */
export function awardMatch(prev: Progress, s: MatchStats, now = Date.now(), matchId?: string): { next: Progress; reward: MatchReward } {
  const next: Progress = structuredClone(prev);
  if (matchId) next.applied = [...next.applied.filter((x) => x !== matchId), matchId].slice(-APPLIED_KEEP);
  const lines = matchXp(s);
  // The story's choices: the first answer to each is the one the story remembers.
  if (s.story?.flags) for (const [flag, v] of Object.entries(s.story.flags)) if (next.story[`flag:${flag}`] === undefined) next.story[`flag:${flag}`] = v;
  if (s.story && clearsStory(prev, s)) {
    lines.push({ label: "Story fight cleared", xp: MATCH_XP.storyClear });
    next.story[s.story.chapter] = s.story.fight + 1;
  }
  let total = lines.reduce((a, l) => a + l.xp, 0);

  // The record kept for challenges that span matches.
  if (s.result === "win") {
    if (s.arena && !next.arenasWon.includes(s.arena)) next.arenasWon.push(s.arena);
    if (!next.elementsWon.includes(s.element)) next.elementsWon.push(s.element);
  }

  // Challenges: each moves on by what this match did; one that reaches its goal pays its bonus once.
  const completed: MatchReward["completed"] = [];
  for (const c of CHALLENGES) {
    if (next.done.includes(c.id)) continue;
    const count = c.count(s, next, next.challenges[c.id] ?? 0);
    next.challenges[c.id] = Math.min(c.goal, count);
    if (count >= c.goal) {
      next.done.push(c.id);
      completed.push({ id: c.id, name: c.name, xp: c.xp });
      total += c.xp;
    }
  }

  const before = { player: playerLevel(prev), mastery: masteryOf(prev, s.fighterId) };
  next.xp += total;
  const f = next.fighters[s.fighterId] ?? { xp: 0, fights: 0, wins: 0 };
  next.fighters[s.fighterId] = { xp: f.xp + total, fights: f.fights + 1, wins: f.wins + (s.result === "win" ? 1 : 0) };
  next.updatedAt = now;
  return {
    next,
    reward: {
      lines, total, completed,
      player: { before: before.player, after: playerLevel(next) },
      mastery: { before: before.mastery, after: masteryOf(next, s.fighterId) },
    },
  };
}

// --- reading saved progress ----------------------------------------------------------

const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0;
const isStr = (x: unknown): x is string => typeof x === "string" && x.length > 0 && x.length <= 64;
const ELEMENTS: readonly Element[] = ["fire", "water", "earth", "air"];

/** Saved progress, checked (anything malformed is dropped, not trusted). */
export function parseProgress(raw: unknown): Progress {
  const p = emptyProgress();
  if (!raw || typeof raw !== "object") return p;
  const r = raw as Record<string, unknown>;
  if (isNum(r.xp)) p.xp = Math.floor(r.xp);
  if (isNum(r.updatedAt)) p.updatedAt = r.updatedAt;
  if (r.fighters && typeof r.fighters === "object") {
    for (const [id, v] of Object.entries(r.fighters as Record<string, unknown>)) {
      const f = v as Record<string, unknown> | null;
      if (isStr(id) && f && isNum(f.xp)) p.fighters[id] = { xp: Math.floor(f.xp), fights: isNum(f.fights) ? Math.floor(f.fights) : 0, wins: isNum(f.wins) ? Math.floor(f.wins) : 0 };
    }
  }
  if (r.challenges && typeof r.challenges === "object") {
    for (const [id, v] of Object.entries(r.challenges as Record<string, unknown>)) if (CHALLENGES.some((c) => c.id === id) && isNum(v)) p.challenges[id] = Math.floor(v);
  }
  if (Array.isArray(r.done)) p.done = [...new Set(r.done.filter((id): id is string => CHALLENGES.some((c) => c.id === id)))];
  if (r.story && typeof r.story === "object") {
    for (const [ch, n] of Object.entries(r.story as Record<string, unknown>)) if (isStr(ch) && isNum(n)) p.story[ch] = Math.floor(n);
  }
  if (Array.isArray(r.applied)) p.applied = r.applied.filter(isStr).slice(-APPLIED_KEEP);
  if (Array.isArray(r.arenasWon)) p.arenasWon = [...new Set(r.arenasWon.filter(isStr))];
  if (Array.isArray(r.elementsWon)) p.elementsWon = [...new Set(r.elementsWon.filter((e): e is Element => ELEMENTS.includes(e as Element)))];
  if (r.equipped && typeof r.equipped === "object") {
    for (const [id, v] of Object.entries(r.equipped as Record<string, unknown>)) {
      const e = v as Record<string, unknown> | null;
      if (!isStr(id) || !e) continue;
      p.equipped[id] = { ...(isStr(e.title) ? { title: e.title } : {}), ...(isStr(e.pose) ? { pose: e.pose } : {}) };
    }
  }
  return p;
}

/**
 * Two copies of the same player's progress (this browser's, and the
 * account's when they sign in): the larger of each count, everything either
 * has completed, and the newer choices of what to wear.
 */
export function mergeProgress(a: Progress, b: Progress): Progress {
  const newer = a.updatedAt >= b.updatedAt ? a : b;
  const out = emptyProgress();
  out.xp = Math.max(a.xp, b.xp);
  for (const id of new Set([...Object.keys(a.fighters), ...Object.keys(b.fighters)])) {
    const x = a.fighters[id], y = b.fighters[id];
    out.fighters[id] = { xp: Math.max(x?.xp ?? 0, y?.xp ?? 0), fights: Math.max(x?.fights ?? 0, y?.fights ?? 0), wins: Math.max(x?.wins ?? 0, y?.wins ?? 0) };
  }
  for (const id of new Set([...Object.keys(a.challenges), ...Object.keys(b.challenges)])) out.challenges[id] = Math.max(a.challenges[id] ?? 0, b.challenges[id] ?? 0);
  out.done = [...new Set([...a.done, ...b.done])];
  out.arenasWon = [...new Set([...a.arenasWon, ...b.arenasWon])];
  out.elementsWon = [...new Set([...a.elementsWon, ...b.elementsWon])];
  out.equipped = { ...(newer === a ? b : a).equipped, ...newer.equipped };
  out.applied = [...new Set([...a.applied, ...b.applied])].slice(-APPLIED_KEEP);
  for (const ch of new Set([...Object.keys(a.story), ...Object.keys(b.story)])) out.story[ch] = Math.max(a.story[ch] ?? 0, b.story[ch] ?? 0);
  out.updatedAt = Math.max(a.updatedAt, b.updatedAt);
  return out;
}
