import { describe, expect, it } from "vitest";
import { cutsSlash, jointOf, sideOf } from "./strikeSlash";
import type { Ability } from "../core/abilities";

const move = (over: Record<string, unknown>) => ({ kind: "melee", element: "fire", ...over }) as unknown as Ability;

describe("the slash of a strike", () => {
  it("swings on the shoulder for an arm and on the hip for a leg, on the side that strikes", () => {
    expect(jointOf("mixamorigRightHand")).toBe("mixamorigRightArm");
    expect(jointOf("mixamorigLeftForeArm")).toBe("mixamorigLeftArm");
    expect(jointOf("mixamorigLeftFoot")).toBe("mixamorigLeftUpLeg");
    expect(jointOf("mixamorigRightLeg")).toBe("mixamorigRightUpLeg");
    expect(jointOf("mixamorigHead")).toBe("mixamorigHips");
  });
  it("knows the side it comes from, and that both hands together have none", () => {
    expect(sideOf({ bone: "mixamorigRightHand" })).toBe(1);
    expect(sideOf({ bone: "mixamorigLeftFoot" })).toBe(-1);
    expect(sideOf({ bone: "mixamorigRightHand", also: "mixamorigLeftHand" })).toBe(0);
    expect(sideOf({ bone: "mixamorigHead" })).toBe(0);
  });
  it("is cut by the blows of fire, water and air, not by stone, a held bend or a throw", () => {
    for (const element of ["fire", "water", "air"]) expect(cutsSlash(move({ element }))).toBe(true);
    expect(cutsSlash(move({ element: "earth" }))).toBe(false);
    expect(cutsSlash(move({ channel: {} }))).toBe(false);
    expect(cutsSlash(move({ launch: {} }))).toBe(false);
    expect(cutsSlash(move({ kind: "projectile" }))).toBe(false);
  });
});
