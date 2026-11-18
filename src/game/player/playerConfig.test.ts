import { describe, expect, it } from "vitest";
import { BOOST, FLIGHT, PLAYER } from "./playerConfig";

describe("flight boost", () => {
  it("is much faster than normal flight and normal running", () => {
    expect(BOOST.speed).toBeGreaterThan(PLAYER.sprintSpeed * 2);
    expect(BOOST.verticalSpeed).toBeGreaterThan(FLIGHT.riseSpeed * 2.5);
  });
  it("costs fuel and has a cooldown, so it cannot be spammed", () => {
    expect(BOOST.cost).toBeGreaterThan(0);
    expect(BOOST.cost).toBeLessThan(0.5);
    expect(BOOST.cooldownMs).toBeGreaterThan(BOOST.ms);
  });
  it("leaves enough tank for several boosts", () => {
    expect(Math.floor(1 / BOOST.cost)).toBeGreaterThanOrEqual(3);
  });
  it("covers a real distance (a super boost)", () => {
    expect((BOOST.speed * BOOST.ms) / 1000).toBeGreaterThan(8);
  });
});
