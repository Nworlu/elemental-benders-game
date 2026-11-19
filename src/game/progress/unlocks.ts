// What progression unlocks, and when. Every unlock is an option to pick, never
// more power, and everything the game had before progression stays free.
//
// - The player's level unlocks things for every fighter: victory poses, and in
//   the creator new colours, gear and moves.
// - A fighter's mastery unlocks its own titles (named after its element) and
//   its mastery badge.
// - Challenges unlock titles anyone can wear.

import type { Element } from "../core/abilities";
import type { Progress } from "./progress";
import { masteryOf, playerLevel } from "./progress";
import { VICTORY_POSES } from "./poses";
import type { Finish, Gear } from "../custom/customCharacter";
import { UNLOCKABLE_MOVES } from "../data/libraryMoves";
import { ALT_SPECIAL_LEVEL, FORM_LEVEL, ULTIMATE_FORM_INFO } from "../custom/specials";
import type { UltimateForm } from "../custom/specials";
import { CHAPTERS } from "../story/chapters";

export type UnlockAt = { level: number } | { mastery: number } | { challenge: string };

export type TitleDef = { id: string; at: UnlockAt; name: (element: Element) => string };

/** The word for a fighter's element in its mastery titles. */
const ELEMENT_WORD: Record<Element, string> = { fire: "Flame", water: "Tide", earth: "Stone", air: "Wind" };

const MASTERY_RANKS: readonly [number, string][] = [[2, "Initiate"], [4, "Adept"], [6, "Expert"], [8, "Master"], [10, "Grandmaster"]];

export const TITLES: readonly TitleDef[] = [
  ...MASTERY_RANKS.map(([m, rank]): TitleDef => ({ id: `mastery-${m}`, at: { mastery: m }, name: (e) => `${ELEMENT_WORD[e]} ${rank}` })),
  ...([[10, "Veteran"], [20, "Champion"], [30, "Legend"]] as const).map(([l, n]): TitleDef => ({ id: `level-${l}`, at: { level: l }, name: () => n })),
  ...([
    ["first-win", "Contender"], ["hits-500", "Relentless"], ["specials-25", "Showstopper"], ["ultimates-10", "Unleashed"],
    ["shots-150", "Sharpshooter"], ["parries-20", "Untouchable"], ["flawless", "Flawless"], ["clutch", "Last Stand"],
    ["comeback", "Comeback Kid"], ["hard-5", "Tested"], ["impossible", "Unbeatable"], ["all-arenas", "Wanderer"],
    ["all-elements", "Elementalist"], ["own-fighter", "Self-Made"], ["online-3", "Rival"], ["story-ch1", "Student of the Four Schools"],
  ] as const).map(([c, n]): TitleDef => ({ id: `challenge-${c}`, at: { challenge: c }, name: () => n })),
  // The story's chapters, each with its own title.
  ...CHAPTERS.filter((c) => !c.comingSoon).map((c): TitleDef => ({ id: `challenge-story-${c.id}`, at: { challenge: `story-${c.id}` }, name: () => c.reward.title })),
];

export const titleById = (id: string) => TITLES.find((t) => t.id === id);

// --- the creator's looks: gear pieces and finishes, by player level -------------------

type GearSlot = keyof Gear;
export type LookUnlock =
  | { kind: "gear"; slot: GearSlot; value: string; name: string; at: { level: number } }
  | { kind: "finish"; value: Finish; name: string; at: { level: number } };

/** What the player's level adds to the creator (everything else in it is free). */
export const LOOK_UNLOCKS: readonly LookUnlock[] = [
  { kind: "finish", value: "silk", name: "Silk finish", at: { level: 2 } },
  { kind: "gear", slot: "arms", value: "armbands", name: "Armbands", at: { level: 3 } },
  { kind: "finish", value: "metallic", name: "Metallic finish", at: { level: 4 } },
  { kind: "gear", slot: "head", value: "circlet", name: "Circlet", at: { level: 5 } },
  { kind: "gear", slot: "arms", value: "gauntlets", name: "Gauntlets", at: { level: 7 } },
  { kind: "finish", value: "glow", name: "Glow finish", at: { level: 8 } },
  { kind: "gear", slot: "waist", value: "tassets", name: "Tassets", at: { level: 10 } },
  { kind: "gear", slot: "shoulders", value: "guards", name: "Shoulder guards", at: { level: 13 } },
];

/** The level a gear piece or finish needs, or null if it is free. */
export function lookLock(kind: "gear" | "finish", value: string, slot?: GearSlot): { level: number } | null {
  const u = LOOK_UNLOCKS.find((x) => x.kind === kind && x.value === value && (x.kind === "finish" || x.slot === slot));
  return u ? u.at : null;
}

/** The level a creator move needs, or null if it is free. */
export function moveLock(id: string): { level: number } | null {
  const base = id.split("@")[0]; // (a move given to another element: "lib_down_chop@earth")
  const u = UNLOCKABLE_MOVES.find((x) => x.move.id === base);
  return u ? { level: u.level } : null;
}

/** Everything the player's level opens up, in order (for the Progress screen and the results). */
export function levelUnlocks(): { name: string; level: number }[] {
  return [
    ...LOOK_UNLOCKS.map((u) => ({ name: u.name, level: u.at.level })),
    ...VICTORY_POSES.flatMap((v) => (v.at && "level" in v.at ? [{ name: `${v.name} pose`, level: v.at.level }] : [])),
    ...UNLOCKABLE_MOVES.map((u) => ({ name: `Move: ${u.move.name}`, level: u.level })),
    { name: "Alternate specials", level: ALT_SPECIAL_LEVEL },
    ...formUnlocks().map((f) => ({ name: `Ultimate: ${f.name}`, level: f.level })),
  ].sort((a, b) => a.level - b.level);
}

/** The ultimate forms the player's level unlocks. */
function formUnlocks(): { form: UltimateForm; name: string; level: number }[] {
  return (Object.entries(FORM_LEVEL) as [UltimateForm, number][]).map(([form, level]) => ({ form, name: ULTIMATE_FORM_INFO[form].name, level }));
}

/** Has this player (and, for mastery, this fighter) reached it? */
export function reached(p: Progress, fighterId: string, at: UnlockAt): boolean {
  if ("level" in at) return playerLevel(p).level >= at.level;
  if ("mastery" in at) return masteryOf(p, fighterId).level >= at.mastery;
  return p.done.includes(at.challenge);
}

/** How to earn it, in a few words (for a locked option). */
export function howToUnlock(at: UnlockAt, challengeName?: string): string {
  if ("level" in at) return `Player level ${at.level}`;
  if ("mastery" in at) return `Mastery ${at.mastery}`;
  return `Challenge: ${challengeName ?? at.challenge}`;
}

/** The titles this fighter can wear. */
export function titlesFor(p: Progress, fighterId: string): TitleDef[] {
  return TITLES.filter((t) => reached(p, fighterId, t.at));
}

/** The victory poses this player can pick (the stance is always there). */
export function posesFor(p: Progress, fighterId: string) {
  return VICTORY_POSES.filter((v) => !v.at || reached(p, fighterId, v.at));
}

/** A fighter's mastery badge: none until mastery 3, then bronze, silver at 6, gold at 10. */
export type Badge = "bronze" | "silver" | "gold";
export function badgeFor(p: Progress, fighterId: string): Badge | null {
  const m = masteryOf(p, fighterId).level;
  return m >= 10 ? "gold" : m >= 6 ? "silver" : m >= 3 ? "bronze" : null;
}

/** What a fighter wears now: its chosen title (if it still has it) and pose. */
export function equippedOf(p: Progress, fighterId: string, element: Element): { title: string | null; pose: string } {
  const e = p.equipped[fighterId] ?? {};
  const t = e.title ? titleById(e.title) : undefined;
  const title = t && reached(p, fighterId, t.at) ? t.name(element) : null;
  const pose = e.pose && posesFor(p, fighterId).some((v) => v.id === e.pose) ? e.pose : "stance";
  return { title, pose };
}

/** Everything a match just unlocked (to show on the results screen): titles and poses newly reached. */
export function newlyUnlocked(before: Progress, after: Progress, fighterId: string, element: Element): string[] {
  const out: string[] = [];
  for (const t of TITLES) if (!reached(before, fighterId, t.at) && reached(after, fighterId, t.at)) out.push(`Title: ${t.name(element)}`);
  for (const v of VICTORY_POSES) if (v.at && !reached(before, fighterId, v.at) && reached(after, fighterId, v.at)) out.push(`Victory pose: ${v.name}`);
  for (const u of LOOK_UNLOCKS) if (!reached(before, fighterId, u.at) && reached(after, fighterId, u.at)) out.push(`${u.kind === "gear" ? "Gear" : "Look"}: ${u.name}`);
  for (const u of UNLOCKABLE_MOVES) if (!reached(before, fighterId, { level: u.level }) && reached(after, fighterId, { level: u.level })) out.push(`Move: ${u.move.name}`);
  if (!reached(before, fighterId, { level: ALT_SPECIAL_LEVEL }) && reached(after, fighterId, { level: ALT_SPECIAL_LEVEL })) out.push("Alternate specials");
  for (const f of formUnlocks()) if (!reached(before, fighterId, { level: f.level }) && reached(after, fighterId, { level: f.level })) out.push(`Ultimate: ${f.name}`);
  return out;
}
