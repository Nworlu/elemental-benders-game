import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clockHeld, gameNow, holdClock, playNow, setClockRate } from "./clock";
import { isPaused } from "./match/matchStore";

describe("the fight's clock", () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ["performance"] }));
  afterEach(() => {
    holdClock(false);
    setClockRate(1);
    vi.useRealTimers();
  });

  it("stands still in a pause, and runs on from where it stopped", () => {
    const start = gameNow();
    vi.advanceTimersByTime(100);
    holdClock(true);
    expect(clockHeld()).toBe(true);
    vi.advanceTimersByTime(60_000);
    expect(gameNow() - start).toBeCloseTo(100);
    holdClock(false);
    expect(gameNow() - start).toBeCloseTo(100);
    vi.advanceTimersByTime(50);
    expect(gameNow() - start).toBeCloseTo(150);
  });

  it("does not mind being told twice, and adds up several pauses", () => {
    const start = gameNow();
    for (let i = 0; i < 3; i++) {
      holdClock(true);
      vi.advanceTimersByTime(1000);
      holdClock(true);
      vi.advanceTimersByTime(1000);
      holdClock(false);
      holdClock(false);
      vi.advanceTimersByTime(10);
    }
    expect(gameNow() - start).toBeCloseTo(30);
  });

  it("goes slower in slow motion without a jump, while the camera's time runs on", () => {
    const start = gameNow(), played = playNow();
    vi.advanceTimersByTime(100);
    setClockRate(0.2);
    expect(gameNow() - start).toBeCloseTo(100);
    vi.advanceTimersByTime(500);
    expect(gameNow() - start).toBeCloseTo(200);
    expect(playNow() - played).toBeCloseTo(600);
    setClockRate(1);
    vi.advanceTimersByTime(50);
    expect(gameNow() - start).toBeCloseTo(250);
  });

  it("can be paused in the middle of slow motion", () => {
    const start = gameNow(), played = playNow();
    setClockRate(0.5);
    vi.advanceTimersByTime(100);
    holdClock(true);
    vi.advanceTimersByTime(9000);
    expect(gameNow() - start).toBeCloseTo(50);
    expect(playNow() - played).toBeCloseTo(100);
    holdClock(false);
    vi.advanceTimersByTime(100);
    expect(gameNow() - start).toBeCloseTo(100);
  });
});

describe("when the fight is paused", () => {
  const fighting = { screen: "versus", phase: "fight", locked: true, begun: true, online: null } as const;
  it("is when the player leaves it for the menu, in any part of a round or in training", () => {
    expect(isPaused(fighting)).toBe(false);
    for (const phase of ["intro", "fight", "ko"] as const) expect(isPaused({ ...fighting, phase, locked: false })).toBe(true);
    expect(isPaused({ ...fighting, screen: "training", locked: false })).toBe(true);
  });
  it("is not before the first press, in a story scene, at the result, online or outside the arena", () => {
    const left = { ...fighting, locked: false };
    expect(isPaused({ ...left, begun: false })).toBe(false);
    expect(isPaused({ ...left, phase: "scene" })).toBe(false);
    expect(isPaused({ ...left, phase: "over" })).toBe(false);
    expect(isPaused({ ...left, online: { role: "host" } })).toBe(false);
    expect(isPaused({ ...left, screen: "title" })).toBe(false);
  });
});
