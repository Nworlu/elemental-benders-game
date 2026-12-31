import { describe, expect, it } from "vitest";
import { FOOTFALL, followFoot, footInAir, newFoot } from "./footfall";

/** A foot going up and down `lift` metres above an ankle's height, `hz` times a second, seen 60 times a second. */
function walk(lift: number, hz: number, seconds: number, ankle = 0.09): number[] {
  const f = newFoot(), heard: number[] = [];
  for (let i = 0; i <= seconds * 60; i++) {
    const t = i / 60;
    const hard = followFoot(f, ankle + lift * Math.max(0, Math.sin(2 * Math.PI * hz * t)), t * 1000, 1 / 60);
    if (hard > 0) heard.push(hard);
  }
  return heard;
}

describe("footfall", () => {
  it("test_follow_foot_one_step_each_time_it_comes_down", () => {
    expect(walk(0.14, 1, 4)).toHaveLength(4);
    expect(walk(0.3, 1.6, 5)).toHaveLength(8);
  });

  it("test_follow_foot_a_foot_at_rest_or_shuffling_is_silent", () => {
    expect(walk(0, 1, 3)).toEqual([]);
    expect(walk(FOOTFALL.lifted * 0.8, 1, 3)).toEqual([]);
  });

  it("test_follow_foot_lifted_higher_lands_harder", () => {
    expect(walk(0.3, 1, 1)[0]).toBeGreaterThan(walk(0.1, 1, 1)[0]);
    expect(walk(2, 0.5, 2)[0]).toBeGreaterThan(0.9);
  });

  it("test_follow_foot_works_whatever_the_ankle_height", () => {
    expect(walk(0.14, 1, 3, 0.2)).toHaveLength(3);
  });

  it("test_follow_foot_is_not_put_off_by_a_body_not_yet_in_its_place", () => {
    const f = newFoot();
    followFoot(f, -0.8, 0, 1 / 60); // (the first frame of a round)
    let heard = 0;
    for (let i = 1; i <= 120; i++) if (followFoot(f, 0.1 + 0.3 * Math.max(0, Math.sin((2 * Math.PI * i) / 60)), i * 16.7, 1 / 60) > 0) heard++;
    expect(heard).toBe(2);
  });

  it("test_follow_foot_a_foot_that_was_in_the_air_does_not_step", () => {
    const f = newFoot();
    for (let i = 0; i < 10; i++) followFoot(f, 0.1 + i * 0.05, i * 16, 0.016);
    footInAir(f, 160);
    expect([0.3, 0.2, 0.1, 0.1, 0.1].map((h, i) => followFoot(f, h, 176 + i * 16, 0.016)).some((x) => x > 0)).toBe(false);
  });

  it("test_follow_foot_does_not_land_twice_at_once", () => {
    const f = newFoot();
    const heights = [0.1, 0.2, 0.1, 0.1, 0.2, 0.1, 0.1];
    const heard = heights.map((h, i) => followFoot(f, h, i * 20, 0.02)).filter((x) => x > 0);
    expect(heard).toHaveLength(1);
  });
});
