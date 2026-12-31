import { beforeEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import { HITSTOP, createCombat, freeze, holdForHitstop, moveElapsed } from "./combatState";
import { IMPACT, shudder } from "./impact";
import { clearSlashes, createArc, cutSetSlash, holdSlashes, slashAge } from "./slash";

const fresh = () => createCombat({ slots: {}, abilities: new Map() } as never);

describe("the shudder of whoever was struck", () => {
  it("throws them back with the blow first, to and fro, and is over with the freeze", () => {
    expect(shudder(0, HITSTOP.heavy)).toBeGreaterThan(0);
    expect(shudder(IMPACT.shudder.periodMs / 2, HITSTOP.heavy)).toBeLessThan(0);
    expect(shudder(HITSTOP.heavy, HITSTOP.heavy)).toBe(0);
    expect(shudder(HITSTOP.heavy + 500, HITSTOP.heavy)).toBe(0);
    expect(Math.abs(shudder(HITSTOP.heavy - 1, HITSTOP.heavy))).toBeLessThan(0.002); // (no jump as it lets go)
  });
  it("is wider the harder the blow, up to a limit", () => {
    expect(shudder(0, HITSTOP.heavy)).toBeGreaterThan(shudder(0, HITSTOP.light));
    expect(shudder(0, 10_000)).toBe(IMPACT.shudder.most);
  });
  it("is nothing outside a freeze", () => {
    expect(shudder(-1, 40)).toBe(0);
    expect(shudder(0, 0)).toBe(0);
  });
});

describe("a move held in a freeze", () => {
  it("stays exactly where it was, then goes on from there", () => {
    const c = fresh();
    c.actionId = "x"; c.actionStartedAt = 900;
    expect(moveElapsed(c, 1000)).toBe(100);
    holdForHitstop(c, 1000, HITSTOP.heavy, false);
    for (let t = 0; t <= HITSTOP.heavy; t += 5) expect(moveElapsed(c, 1000 + t)).toBe(100); // (never back into its wind-up)
    expect(moveElapsed(c, 1000 + HITSTOP.heavy + 30)).toBe(130);
  });
  it("a freeze cut short by a dodge does not hold the dodge", () => {
    const c = fresh();
    c.actionId = "x"; c.actionStartedAt = 900;
    holdForHitstop(c, 1000, HITSTOP.knockdown, false);
    c.actionId = "dash"; c.actionStartedAt = 1010; c.hitstopUntil = Math.min(c.hitstopUntil, 1010);
    expect(moveElapsed(c, 1010)).toBe(0);
    expect(moveElapsed(c, 1050)).toBe(40);
  });
  it("a leap keeps all of the time it had left in the air", () => {
    const c = fresh();
    c.actionId = "x"; c.leapUntil = 1200;
    holdForHitstop(c, 1000, HITSTOP.heavy, false);
    expect(c.leapUntil).toBe(1200 + HITSTOP.heavy);
  });
  it("only whoever was struck shudders", () => {
    const a = fresh(), b = fresh();
    holdForHitstop(a, 1000, HITSTOP.light, false);
    holdForHitstop(b, 1000, HITSTOP.light, true);
    expect([a.struck, b.struck]).toEqual([false, true]);
    expect([b.frozenAt, b.frozenMs]).toEqual([1000, HITSTOP.light]);
  });
});

describe("a parry's freeze", () => {
  it("holds a move that turns blows aside where it is", () => {
    const c = fresh();
    c.actionId = "cape_spin"; c.actionStartedAt = 900;
    holdForHitstop(c, 1000, HITSTOP.parry, false);
    expect(moveElapsed(c, 1050)).toBe(100);
  });
  it("holds both and gives neither any more time than they had", () => {
    const c = fresh();
    c.hitUntil = 1950; c.parryEndsAt = 1120;
    freeze(c, 1000, HITSTOP.parry, true);
    expect(c.hitstopUntil).toBe(1000 + HITSTOP.parry);
    expect([c.hitUntil, c.parryEndsAt]).toEqual([1950, 1120]);
    expect(HITSTOP.parry).toBeLessThan(120); // (over before the one who parried is free to answer)
  });
});

describe("the slash of a frozen strike", () => {
  beforeEach(clearSlashes);
  const cut = (owner: string) => cutSetSlash(createArc(), { owner, seq: 1, elem: 0, bornAt: 900, sweepMs: 100, burnMs: 200, radius: 1, width: 0.4, at: new THREE.Vector3() });
  it("hangs in the air with them, then burns on from there", () => {
    const s = cut("a");
    holdSlashes("a", 1000, 95, 95);
    for (const t of [1000, 1040, 1095]) expect(slashAge(s, t)).toBe(100);
    expect(slashAge(s, 1135)).toBe(140);
  });
  it("leaves the other fighter's alone", () => {
    const s = cut("b");
    holdSlashes("a", 1000, 95, 95);
    expect(slashAge(s, 1040)).toBe(140);
  });
  it("a new slash in the same place is not held by the last one's freeze", () => {
    cut("a"); holdSlashes("a", 1000, 95, 95); clearSlashes();
    expect(slashAge(cut("a"), 950)).toBe(50);
  });
});

describe("the reactions", () => {
  it("light hits show the fold: it is at its deepest well inside the shortest stagger", () => {
    const deepest = 0.68; // (s of the hit clip, measured)
    const { caught, speed } = IMPACT.reaction.hit;
    expect(caught).toBeLessThan(deepest);
    expect((deepest - caught) / speed).toBeLessThan(0.25);
  });
});
