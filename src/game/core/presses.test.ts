import { describe, expect, it } from "vitest";
import { nextPress } from "./presses";

const up = { pressedAt: -1e9, waits: false, held: false };
const pressed = (at: number, held = false) => ({ pressedAt: at, waits: true, held });
const held = { pressedAt: -1e9, waits: false, held: true };

describe("which combo button is acted on", () => {
  it("does nothing with nothing pressed", () => expect(nextPress(up, up)).toBeNull());
  it("plays light then heavy in the order they were pressed", () => {
    expect(nextPress(pressed(100), pressed(160))).toBe("light");
    expect(nextPress(pressed(160), pressed(100))).toBe("heavy");
  });
  it("does not play a click twice: once used, and let go, it is over", () => {
    expect(nextPress({ pressedAt: -1e9, waits: false, held: false }, up)).toBeNull();
  });
  it("repeats for as long as a button is held", () => {
    expect(nextPress(held, up)).toBe("light");
    expect(nextPress(up, held)).toBe("heavy");
  });
  it("lets a press cut into a string that is only held down", () => {
    expect(nextPress(held, pressed(200))).toBe("heavy");
    expect(nextPress(pressed(200), held)).toBe("light");
  });
});
