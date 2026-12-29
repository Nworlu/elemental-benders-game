// The names of the controls on screen, for the keyboard or a controller.

export type Device = "keys" | "xbox" | "playstation" | "nintendo";

/**
 * Whose names to show for a controller, from the id the browser gives it. The maker is in it as a number:
 * Chrome writes Sony's as "Vendor: 054c", Firefox as "54c-" at the start (Nintendo's is 057e).
 */
export function padDevice(id: string): Device {
  return /054c|^0?54c-|dualshock|dualsense|playstation|ps[345]/i.test(id) ? "playstation" : /057e|^0?57e-|nintendo|pro controller|joy-con/i.test(id) ? "nintendo" : "xbox";
}

/** Each control: its keyboard name, then its Xbox, PlayStation and Nintendo ones (the same place on each). */
const NAMES: readonly (readonly [string, string, string, string])[] = [
  ["Left click", "X", "Square", "Y"],
  ["Right click", "Y", "Triangle", "X"],
  ["LMB", "X", "□", "Y"],
  ["RMB", "Y", "△", "X"],
  ["Space", "A", "Cross", "B"],
  ["Shift", "L3", "L3", "L3"],
  ["Esc", "Menu", "Options", "+"],
  ["W", "↑", "↑", "↑"],
  ["A", "←", "←", "←"],
  ["S", "↓", "↓", "↓"],
  ["D", "→", "→", "→"],
  ["Q", "RB", "R1", "R"],
  ["E", "RT", "R2", "ZR"],
  ["C", "B", "Circle", "A"],
  ["V", "LB", "L1", "L"],
  ["G", "LT", "L2", "ZL"],
  ["X", "D-pad ↓", "D-pad ↓", "D-pad ↓"],
  ["R", "D-pad ↑", "D-pad ↑", "D-pad ↑"],
  ["F", "R3", "R3", "R3"],
  ["M", "View", "Create", "−"],
  ["Left stick", "Left stick", "Left stick", "Left stick"],
  ["Right stick", "Right stick", "Right stick", "Right stick"],
];
const COLUMN = { xbox: 1, playstation: 2, nintendo: 3 } as const;
const BY_KEY = new Map(NAMES.map((n) => [n[0], n]));
const ANY = /Left stick|Right stick|Left click|Right click|\b(?:LMB|RMB|Space|Shift|Esc|[WASDQECVGXRFM])\b/g;

/**
 * Text naming keyboard controls, with each control's name swapped for the
 * device's. Only for short labels of controls: in a sentence, "A" is a word.
 */
export function keyLabel(text: string, device: Device): string {
  if (device === "keys") return text;
  return text.replace(ANY, (k) => BY_KEY.get(k)?.[COLUMN[device]] ?? k);
}

/** A piece of a prompt: plain text, or a control (by its keyboard name) to draw as a button. */
export type PromptPart = { text: string } | { control: string };

/** Text naming keyboard controls, cut into its words and its controls ("W + Left click" is W, " + ", Left click). */
export function promptParts(text: string): PromptPart[] {
  const out: PromptPart[] = [];
  let at = 0;
  for (const m of text.matchAll(ANY)) {
    if (m.index > at) out.push({ text: text.slice(at, m.index) });
    out.push({ control: m[0] });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}
