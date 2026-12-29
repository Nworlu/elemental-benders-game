import { describe, expect, it } from "vitest";
import { BTN, isDown, lookCurve, mainKey, moveKeys, nextBox, stickPushed } from "./padMap";
import { keyLabel, padDevice, promptParts } from "./prompts";
import { added, erased } from "./padType";

describe("controller stick", () => {
  it("holds the movement keys for the eight directions", () => {
    expect(moveKeys(0, -1)).toEqual(["KeyW"]);
    expect(moveKeys(1, 0)).toEqual(["KeyD"]);
    expect(moveKeys(0.2, 1)).toEqual(["KeyS"]); // a little off straight is still straight
    expect(moveKeys(-0.7, -0.7)).toEqual(["KeyW", "KeyA"]);
    expect(mainKey(-0.9, 0.3)).toBe("KeyA");
  });
  it("ignores drift, and does not flicker at the edge", () => {
    expect(stickPushed(0.1, 0.1, false)).toBe(false);
    expect(stickPushed(0.35, 0, false)).toBe(false);
    expect(stickPushed(0.35, 0, true)).toBe(true);
  });
  it("looks slowly near the middle and at full speed at the edge", () => {
    expect(lookCurve(0.1, 0)).toEqual([0, 0]);
    expect(lookCurve(1, 0)[0]).toBeCloseTo(1);
    expect(lookCurve(0.5, 0)[0]).toBeLessThan(0.25);
    expect(lookCurve(0, -1)[1]).toBeCloseTo(-1);
  });
  it("counts a trigger only once it is pulled", () => {
    expect(isDown({ pressed: true, value: 0.1 }, BTN.RT)).toBe(false);
    expect(isDown({ pressed: true, value: 0.8 }, BTN.RT)).toBe(true);
    expect(isDown({ pressed: true, value: 1 }, BTN.A)).toBe(true);
  });
});

describe("controller menus", () => {
  const box = (left: number, top: number, w = 100, h = 40) => ({ left, top, right: left + w, bottom: top + h });
  const grid = [box(0, 0), box(120, 0), box(0, 60), box(120, 60)];
  it("moves to the nearest button that way, and stays put at the edge", () => {
    expect(nextBox(grid[0], grid, "right")).toBe(1);
    expect(nextBox(grid[0], grid, "down")).toBe(2);
    expect(nextBox(grid[3], grid, "up")).toBe(1);
    expect(nextBox(grid[0], grid, "left")).toBe(-1);
  });
  it("crosses to a panel beside a list when nothing is on the same row", () => {
    const list = [box(0, 0), box(0, 60), box(300, 200), box(300, 260)];
    expect(nextBox(list[0], list, "right")).toBe(2);
    expect(nextBox(list[3], list, "left")).toBe(1);
    // ...but the same row always comes first
    expect(nextBox(list[0], [...list, box(500, 0)], "right")).toBe(4);
  });
});

describe("control names", () => {
  it("names the controls for what is being held", () => {
    expect(keyLabel("W + Left click", "keys")).toBe("W + Left click");
    expect(keyLabel("W + Left click", "xbox")).toBe("↑ + X");
    expect(keyLabel("C, then Left click", "playstation")).toBe("Circle, then Square");
    expect(keyLabel("X (hold)", "xbox")).toBe("D-pad ↓ (hold)");
    expect(keyLabel("Space", "nintendo")).toBe("B");
  });
  it("cuts a prompt into its words and its controls", () => {
    expect(promptParts("W + Left click")).toEqual([{ control: "W" }, { text: " + " }, { control: "Left click" }]);
    expect(promptParts("Near a pool")).toEqual([{ text: "Near a pool" }]);
  });
  it("tells the makes apart", () => {
    expect(padDevice("DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)")).toBe("playstation");
    expect(padDevice("54c-ce6-Wireless Controller")).toBe("playstation"); // (Firefox)
    expect(padDevice("DualSense Wireless Controller Extended Gamepad")).toBe("playstation"); // (Safari)
    expect(padDevice("Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)")).toBe("nintendo");
    expect(padDevice("Xbox 360 Controller (XInput STANDARD GAMEPAD)")).toBe("xbox");
  });
});

describe("typing with a controller", () => {
  it("adds to the end, and stops at the field's limit", () => {
    expect(added("Big", " ", -1)).toBe("Big ");
    expect(added("ABCD", "E", 5)).toBe("ABCDE");
    expect(added("ABCDE", "F", 5)).toBe("ABCDE");
    expect(added("me@site", ".com", 9)).toBe("me@site"); // (all of it or none)
  });
  it("erases one whole character", () => {
    expect(erased("Kael")).toBe("Kae");
    expect(erased("")).toBe("");
    expect(erased("fire🔥")).toBe("fire");
  });
});
