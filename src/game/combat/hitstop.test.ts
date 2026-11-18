import { describe, expect, it } from "vitest";
import { HITSTOP, createCombat, holdForHitstop, receiveHit } from "./combatState";
import { BUFFER_SCALE } from "../inputBuffer";

const fresh = () => createCombat({ slots: {}, abilities: new Map() } as never);

describe("hit pause", () => {
  it("holds the victim still and adds the pause to its stagger and knockback, so neither is cut short", () => {
    const c = fresh();
    receiveHit(c, 1000, false, 1, 0);
    const { hitUntil, knockUntil } = c;
    holdForHitstop(c, 1000, HITSTOP.light, true);
    expect(c.hitstopUntil).toBe(1000 + HITSTOP.light);
    expect(c.hitUntil).toBe(hitUntil + HITSTOP.light);
    expect(c.knockUntil).toBe(knockUntil + HITSTOP.light);
  });
  it("holds the striker's move where it was (its timing waits the same time)", () => {
    const c = fresh();
    c.actionId = "fire_jab";
    c.actionStartedAt = 900;
    holdForHitstop(c, 1000, HITSTOP.heavy, false);
    expect(c.actionStartedAt).toBe(900 + HITSTOP.heavy);
  });
  it("never stacks: a pause during a pause only adds what goes past the first", () => {
    const c = fresh();
    c.actionId = "x";
    c.actionStartedAt = 0;
    holdForHitstop(c, 1000, 100, false);
    holdForHitstop(c, 1050, 100, false); // (50 ms into the first: 50 ms more)
    expect(c.hitstopUntil).toBe(1150);
    expect(c.actionStartedAt).toBe(150);
    holdForHitstop(c, 1100, 20, false); // (inside the pause: nothing more)
    expect(c.actionStartedAt).toBe(150);
  });
  it("pushes even a light hit's victim a little", () => {
    const c = fresh();
    receiveHit(c, 1000, false, 0, 1);
    expect(c.knockUntil).toBeGreaterThan(1000);
    expect(c.knockSpeed).toBeGreaterThan(0);
  });
});

describe("the input buffer setting", () => {
  it("is shorter on Short and longer on Long, Normal as it was", () => {
    expect(BUFFER_SCALE.short).toBeLessThan(1);
    expect(BUFFER_SCALE.normal).toBe(1);
    expect(BUFFER_SCALE.long).toBeGreaterThan(1);
  });
});
