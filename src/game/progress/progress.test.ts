import { describe, expect, it } from "vitest";
import type { MatchStats } from "./challenges";
import { CHALLENGES } from "./challenges";
import { awardMatch, emptyProgress, masteryOf, matchXp, mergeProgress, parseProgress, playerLevel, playerXpFor, PLAYER_MAX_LEVEL } from "./progress";
import { LOOK_UNLOCKS, badgeFor, equippedOf, lookLock, newlyUnlocked, posesFor, titlesFor } from "./unlocks";
import { FINISHES, GEAR } from "../custom/customCharacter";

const match = (o: Partial<MatchStats> = {}): MatchStats => ({
  fighterId: "kael", element: "fire", custom: false, arena: "ring", difficulty: "medium", online: false, result: "win",
  roundsWon: 2, roundsLost: 0, flawlessRounds: 0, clutchRounds: 0, lostFirstRound: false,
  hits: 30, specials: 2, ultimates: 0, shots: 10, parries: 1, blocks: 4, damageTaken: 120, ...o,
});

describe("levels", () => {
  it("starts at level 1 and climbs as experience adds up", () => {
    expect(playerLevel(emptyProgress())).toMatchObject({ level: 1, into: 0, need: 150 });
    expect(playerLevel({ ...emptyProgress(), xp: 150 }).level).toBe(2);
    expect(playerLevel({ ...emptyProgress(), xp: playerXpFor(10) }).level).toBe(10);
    expect(playerLevel({ ...emptyProgress(), xp: playerXpFor(10) - 1 }).level).toBe(9);
  });
  it("stops at the top level", () => {
    const top = playerLevel({ ...emptyProgress(), xp: 10_000_000 });
    expect(top).toMatchObject({ level: PLAYER_MAX_LEVEL, max: true, need: 0 });
  });
});

describe("a match's reward", () => {
  it("pays more for a win, for rounds, and against a harder CPU", () => {
    const sum = (s: MatchStats) => matchXp(s).reduce((a, l) => a + l.xp, 0);
    expect(sum(match())).toBeGreaterThan(sum(match({ result: "lose", roundsWon: 1, roundsLost: 2 })));
    expect(sum(match({ difficulty: "impossible" }))).toBeGreaterThan(sum(match({ difficulty: "easy" })));
    expect(sum(match({ result: "lose", roundsWon: 0, roundsLost: 2 }))).toBeGreaterThan(0); // a loss still earns something
  });
  it("gives the experience to the player and to the fighter used, and keeps the record", () => {
    const { next, reward } = awardMatch(emptyProgress(), match());
    expect(next.xp).toBe(reward.total);
    expect(next.fighters.kael).toEqual({ xp: reward.total, fights: 1, wins: 1 });
    expect(masteryOf(next, "lian").level).toBe(1); // another fighter's mastery is untouched
  });
  it("completes a challenge once, paying its bonus once", () => {
    const first = awardMatch(emptyProgress(), match());
    expect(first.reward.completed.map((c) => c.id)).toContain("first-win");
    const second = awardMatch(first.next, match());
    expect(second.reward.completed.map((c) => c.id)).not.toContain("first-win");
  });
  it("adds up challenges across matches", () => {
    let p = emptyProgress();
    for (let i = 0; i < 12; i++) p = awardMatch(p, match({ specials: 2 })).next;
    expect(p.challenges["specials-25"]).toBe(24);
    expect(p.done).not.toContain("specials-25");
    const r = awardMatch(p, match({ specials: 3 }));
    expect(r.reward.completed.map((c) => c.id)).toContain("specials-25");
  });
  it("counts arenas and elements won in, across matches", () => {
    let p = emptyProgress();
    for (const [arena, element] of [["ring", "fire"], ["frozen-lake", "water"], ["ring", "earth"]] as const) p = awardMatch(p, match({ arena, element })).next;
    expect(p.challenges["all-arenas"]).toBe(2);
    expect(p.challenges["all-elements"]).toBe(3);
    p = awardMatch(p, match({ result: "lose", arena: "cliff-temple", element: "air" })).next; // a loss does not count
    expect(p.challenges["all-elements"]).toBe(3);
  });
  it("does not count CPU-only challenges online", () => {
    const { next } = awardMatch(emptyProgress(), match({ online: true, difficulty: undefined }));
    expect(next.challenges["online-3"]).toBe(1);
    expect(next.challenges["hard-5"]).toBe(0);
  });
  it("gives every challenge an id of its own and a goal", () => {
    expect(new Set(CHALLENGES.map((c) => c.id)).size).toBe(CHALLENGES.length);
    for (const c of CHALLENGES) expect(c.goal, c.id).toBeGreaterThan(0);
  });
});

describe("unlocks", () => {
  it("unlocks mastery titles for that fighter only, named after its element", () => {
    let p = emptyProgress();
    for (let i = 0; i < 6; i++) p = awardMatch(p, match({ fighterId: "lian", element: "water" })).next;
    const names = titlesFor(p, "lian").map((t) => t.name("water"));
    expect(names).toContain("Tide Initiate");
    expect(titlesFor(p, "kael").some((t) => t.id.startsWith("mastery-"))).toBe(false);
  });
  it("gives a badge from mastery 3", () => {
    expect(badgeFor(emptyProgress(), "kael")).toBeNull();
    const p = { ...emptyProgress(), fighters: { kael: { xp: 200 + 300, fights: 5, wins: 5 } } };
    expect(badgeFor(p, "kael")).toBe("bronze");
  });
  it("always offers the stance, and poses by level", () => {
    expect(posesFor(emptyProgress(), "kael").map((v) => v.id)).toEqual(["stance"]);
    expect(posesFor({ ...emptyProgress(), xp: playerXpFor(3) }, "kael").map((v) => v.id)).toContain("backflip");
  });
  it("wears only what is still unlocked", () => {
    const p = { ...emptyProgress(), equipped: { kael: { title: "challenge-impossible", pose: "flourish" } } };
    expect(equippedOf(p, "kael", "fire")).toEqual({ title: null, pose: "stance" });
    const q = { ...p, done: ["impossible"], xp: playerXpFor(18) };
    expect(equippedOf(q, "kael", "fire")).toEqual({ title: "Unbeatable", pose: "flourish" });
  });
  it("unlocks only real gear and finishes, and leaves what was there before free", () => {
    for (const u of LOOK_UNLOCKS) {
      if (u.kind === "gear") expect((GEAR[u.slot] as readonly string[]).includes(u.value), u.name).toBe(true);
      else expect(FINISHES.includes(u.value), u.name).toBe(true);
    }
    for (const g of ["none", "headband", "bandana", "bracers", "wraps", "sash"]) expect(lookLock("gear", g, g === "sash" ? "waist" : g === "headband" || g === "bandana" ? "head" : "arms"), g).toBeNull();
    expect(lookLock("finish", "matte")).toBeNull();
  });
  it("lists what a match newly unlocked", () => {
    const { next } = awardMatch(emptyProgress(), match());
    expect(newlyUnlocked(emptyProgress(), next, "kael", "fire")).toContain("Title: Contender");
  });
});

describe("saved progress", () => {
  it("remembers which matches it has added (so one sent twice counts once), keeping the last ones", async () => {
    const { APPLIED_KEEP } = await import("./progress");
    let p = emptyProgress();
    for (let i = 0; i < APPLIED_KEEP + 5; i++) p = awardMatch(p, match(), i, `m${i}`).next;
    expect(p.applied.length).toBe(APPLIED_KEEP);
    expect(p.applied.at(-1)).toBe(`m${APPLIED_KEEP + 4}`);
    expect(parseProgress(JSON.parse(JSON.stringify(p))).applied).toEqual(p.applied);
  });
  it("reads back what it wrote", () => {
    const { next } = awardMatch(emptyProgress(), match());
    expect(parseProgress(JSON.parse(JSON.stringify(next)))).toEqual(next);
  });
  it("drops what is malformed instead of trusting it", () => {
    const p = parseProgress({ xp: -5, fighters: { kael: { xp: "lots" }, lian: { xp: 40 } }, done: ["first-win", "made-up"], challenges: { "made-up": 3 }, elementsWon: ["fire", "plasma"] });
    expect(p.xp).toBe(0);
    expect(Object.keys(p.fighters)).toEqual(["lian"]);
    expect(p.done).toEqual(["first-win"]);
    expect(p.challenges).toEqual({});
    expect(p.elementsWon).toEqual(["fire"]);
    expect(parseProgress("nonsense")).toEqual(emptyProgress());
  });
  it("merges a guest's progress into the account's, losing nothing", () => {
    const a = awardMatch(emptyProgress(), match(), 1000).next;
    const b = awardMatch(awardMatch(emptyProgress(), match({ fighterId: "lian", element: "water" }), 2000).next, match({ fighterId: "lian", element: "water" }), 2000).next;
    const m = mergeProgress(a, b);
    expect(m.xp).toBe(Math.max(a.xp, b.xp));
    expect(Object.keys(m.fighters).sort()).toEqual(["kael", "lian"]);
    expect(m.elementsWon.sort()).toEqual(["fire", "water"]);
  });
});

describe("story progress", () => {
  const story = (fight: number, last = false) => match({ story: { chapter: "ch1", fight, last } });
  it("moves the chapter on and pays a bonus the first time a fight is won, not on a replay", () => {
    const a = awardMatch(emptyProgress(), story(0));
    expect(a.next.story.ch1).toBe(1);
    expect(a.reward.lines.some((l) => l.label === "Story fight cleared")).toBe(true);
    const b = awardMatch(a.next, story(0));
    expect(b.next.story.ch1).toBe(1);
    expect(b.reward.lines.some((l) => l.label === "Story fight cleared")).toBe(false);
  });
  it("does not move on for a loss", () => {
    expect(awardMatch(emptyProgress(), { ...story(0), result: "lose" }).next.story.ch1).toBeUndefined();
  });
  it("finishing the chapter completes its challenge and unlocks its title", () => {
    const r = awardMatch(emptyProgress(), story(4, true));
    expect(r.reward.completed.map((c) => c.id)).toContain("story-ch1");
    expect(titlesFor(r.next, "kael").some((t) => t.id === "challenge-story-ch1")).toBe(true);
  });
  it("keeps story progress through a save and a merge", () => {
    const a = awardMatch(emptyProgress(), story(0)).next;
    expect(parseProgress(JSON.parse(JSON.stringify(a))).story).toEqual({ ch1: 1 });
    expect(mergeProgress(a, { ...emptyProgress(), story: { ch1: 3 } }).story.ch1).toBe(3);
  });
});
