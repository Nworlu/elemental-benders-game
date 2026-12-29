import { useDevice, usePrompts } from "@/game/input/device";

/** The keys, for the title screen and the pause menu. */
const KEYS: readonly [string, string][] = [
  ["WASD", "Move (and choose the combo while attacking)"],
  ["Shift", "Sprint"],
  ["Space", "Jump · Kael: tap in the air to fly"],
  ["Mouse", "Look and aim"],
  ["Left click", "Combo · hold W, S, A or D for other chains"],
  ["Right click", "Heavy combo · in the air: ground slam (your element erupts where you land)"],
  ["Q", "Shots"],
  ["E", "Special move"],
  ["C", "Evade (hold to keep sliding)"],
  ["V", "Tap just before a hit to parry (no damage, stuns a striker) · hold to guard"],
  ["G (hold)", "Element shield: fire wall, water sheet or rock slab. Blocks everything from the front"],
  ["R", "Ultimate, once the meter is full"],
  ["F / middle click", "Lock on to the nearest target (again to let go)"],
  ["X (hold)", "Bend: work your element for as long as it is held"],
  ["M", "Move list"],
  ["Esc", "Pause"],
];
/** The rows that read differently on a controller; the others only change the control's name. */
const ON_PAD: Readonly<Record<string, readonly [string, string]>> = {
  WASD: ["Left stick", "Move (and choose the combo while attacking)"],
  Shift: ["Shift", "Sprint (click; ends when you let go of the stick)"],
  Mouse: ["Right stick", "Look and aim"],
  "F / middle click": ["F", "Lock on to the nearest target (again to let go)"],
};

export function Controls() {
  const pad = useDevice() !== "keys";
  const label = usePrompts();
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-1.5 text-xs">
      {KEYS.map(([k, v]) => (pad && ON_PAD[k]) || [k, v]).map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="font-mono text-[#e3c27a]">{label(k)}</dt>
          <dd className="text-white/70">{k === "Left click" ? label(v) : v}</dd>
        </div>
      ))}
    </dl>
  );
}
