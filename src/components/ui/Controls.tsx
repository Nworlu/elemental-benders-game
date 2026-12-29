import { useDevice } from "@/game/input/device";
import { Prompt } from "./Glyph";

/** The keys, for the title screen and the pause menu. */
const KEYS: readonly [string, string][] = [
  ["W A S D", "Move (and choose the combo while attacking)"],
  ["Shift", "Sprint"],
  ["Space", "Jump. Again in the air to flip, and hold it to fly (fire and air)"],
  ["Mouse", "Look and aim"],
  ["Left click", "Combo. Move in any direction for other chains"],
  ["Right click", "Heavy combo. In the air: a slam, your element erupting where you land"],
  ["Q", "Shots"],
  ["E", "Special move"],
  ["C", "Evade (hold to keep sliding)"],
  ["V", "Tap just before a hit to parry. Hold to guard"],
  ["G (hold)", "Element shield. Blocks everything from the front"],
  ["R", "Ultimate, once the meter is full"],
  ["F / middle click", "Lock on to the nearest target (again to let go)"],
  ["X (hold)", "Bend: work your element for as long as it is held"],
  ["M", "Move list"],
  ["Esc", "Pause"],
];
/** The rows that read differently on a controller; the others only change the control's name. */
const ON_PAD: Readonly<Record<string, readonly [string, string]>> = {
  "W A S D": ["Left stick", "Move (and choose the combo while attacking)"],
  Shift: ["Shift", "Sprint (click; ends when you let go of the stick)"],
  Mouse: ["Right stick", "Look and aim"],
  "F / middle click": ["F", "Lock on to the nearest target (again to let go)"],
};

export function Controls() {
  const pad = useDevice() !== "keys";
  const rows = KEYS.map(([k, v]) => (pad && ON_PAD[k]) || [k, v]);
  return (
    <dl className="grid max-w-3xl grid-cols-[auto_1fr] items-center gap-x-5 gap-y-2.5 font-ui text-lg leading-snug font-medium">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="flex items-center gap-1.5 whitespace-nowrap text-white/70"><Prompt text={k} /></dt>
          <dd className="text-white/85">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
