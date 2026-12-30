// Which combo button to act on next: light or heavy.
//
// A press is remembered for a while and used once. Holding the button down
// repeats the string for as long as it is down, and no longer: a click that is
// still down as its strike starts is one strike, not two.

export type ComboButton = {
  /** When it was last pressed, and whether that press still waits to be used. */
  pressedAt: number;
  waits: boolean;
  /** Down now. */
  held: boolean;
};

/** The press made first goes first; a press goes before a button only held down. */
export function nextPress(light: ComboButton, heavy: ComboButton): "light" | "heavy" | null {
  if (light.waits && heavy.waits) return light.pressedAt < heavy.pressedAt ? "light" : "heavy";
  if (heavy.waits) return "heavy";
  if (light.waits) return "light";
  return heavy.held ? "heavy" : light.held ? "light" : null;
}
