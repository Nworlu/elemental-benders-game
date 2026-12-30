import { describe, expect, it } from "vitest";
import { knockoutClip } from "../animation/clips";
import { KO, rateIn, shotIn } from "./moments";

describe("the pace of a big moment", () => {
  it("slows a knockout down, then lets it back to full speed without ever going backwards", () => {
    expect(rateIn("ko", 0)).toBeLessThan(0.3);
    expect(rateIn("ko", 5000)).toBe(1);
    let last = 0;
    for (let t = 0; t <= 3000; t += 20) {
      const rate = rateIn("ko", t);
      expect(rate).toBeGreaterThan(0); // never quite still: the fall goes on
      expect(rate).toBeGreaterThanOrEqual(last);
      expect(rate).toBeLessThanOrEqual(1);
      last = rate;
    }
  });
  it("keeps full speed when the time ran out and nobody fell", () => {
    expect(rateIn("ko", 0, false)).toBe(1);
  });
  it("all but stops the fight for an ultimate, for less than a second", () => {
    expect(rateIn("ultimate", 100)).toBeLessThan(0.1);
    expect(rateIn("ultimate", 1000)).toBe(1);
  });
});

describe("what the camera shows", () => {
  const ko = { kind: "ko", subject: "cpu", winner: "me" } as const;
  it("shows the fall until the fight is back at full speed, then the winner", () => {
    expect(shotIn(ko, 0)).toBe("fall");
    for (let t = 0; rateIn("ko", t) < 1; t += 20) expect(shotIn(ko, t)).toBe("fall");
    expect(shotIn(ko, 3000)).toBe("winner");
  });
  it("does not leave before the body is on the floor, whichever way they fall", () => {
    let fight = 0; // the fight's own time gone by when the camera cuts to the winner
    for (let t = 0; t < KO.winnerMs; t++) fight += rateIn("ko", t);
    for (const downAt of [1000, 1001]) expect(knockoutClip(downAt).floorMs).toBeLessThan(fight);
  });
  it("stays on the fall after a double knockout, and on the winner when the time ran out", () => {
    expect(shotIn({ ...ko, winner: null }, 3000)).toBe("fall");
    expect(shotIn({ ...ko, subject: null }, 0)).toBe("winner");
  });
  it("shows whoever lets an ultimate loose, then goes back to the player", () => {
    const m = { kind: "ultimate", subject: "me", winner: null } as const;
    expect(shotIn(m, 100)).toBe("caster");
    expect(shotIn(m, 1000)).toBeNull();
  });
});
