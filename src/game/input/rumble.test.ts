import { afterEach, describe, expect, it, vi } from "vitest";
import { RUMBLE, rumble, setRumblePad, setVibration, takesOver } from "./rumble";
import { setDevice } from "./device";

describe("vibration", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("lets a stronger shake take over, but never cuts one short for a weaker one", () => {
    expect(takesOver(RUMBLE.knockdown, RUMBLE.land, 100, 50)).toBe(true);
    expect(takesOver(RUMBLE.land, RUMBLE.knockdown, 100, 50)).toBe(false);
    expect(takesOver(RUMBLE.land, RUMBLE.knockdown, 100, 100)).toBe(true);
  });

  it("shakes only a controller in use, and only while it is turned on", () => {
    const playEffect = vi.fn(() => Promise.reject(new Error("gone"))); // (a refusal is harmless)
    vi.stubGlobal("navigator", { getGamepads: () => [{ vibrationActuator: { playEffect } }] });
    vi.stubGlobal("document", { documentElement: { dataset: {} } });
    setRumblePad(0);
    rumble("parry");
    expect(playEffect).not.toHaveBeenCalled(); // on the keyboard
    setDevice("playstation");
    rumble("parry");
    expect(playEffect).toHaveBeenCalledTimes(1);
    setVibration(false);
    rumble("knockdown");
    expect(playEffect).toHaveBeenCalledTimes(1);
  });
});
