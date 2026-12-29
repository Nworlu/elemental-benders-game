// Controller vibration for the big moments: a heavy blow given or taken, a
// knockdown, a parry. Only on the controller being played with, only while it
// is what the player is using, and it can be turned off (pause menu,
// remembered in this browser). Browsers and controllers without it stay still.

import { useSyncExternalStore } from "react";
import { getDevice } from "./device";

type Shake = {
  ms: number;
  /** The slow, heavy motor, and the quick, light one (0 to 1). */
  strong: number; weak: number;
};

/** What each moment feels like. Taking a blow is felt more than giving one; a parry is a short, sharp crack. */
export const RUMBLE = {
  land: { ms: 110, strong: 0.45, weak: 0.3 },
  hurt: { ms: 200, strong: 0.8, weak: 0.4 },
  knockdown: { ms: 320, strong: 1, weak: 0.6 },
  parry: { ms: 90, strong: 0.25, weak: 1 },
} as const satisfies Record<string, Shake>;
export type RumbleKind = keyof typeof RUMBLE;

const power = (s: Shake) => Math.max(s.strong, s.weak);

/** Whether a new shake replaces the one playing: a weaker one must not cut a stronger one short. */
export function takesOver(next: Shake, playing: Shake | null, endsAt: number, now: number): boolean {
  return !playing || now >= endsAt || power(next) >= power(playing);
}

let pad: number | null = null;
/** The controller being played with (its index), or null. */
export function setRumblePad(index: number | null): void {
  pad = index;
}

let playing: Shake | null = null;
let endsAt = 0;

export function rumble(kind: RumbleKind): void {
  if (!on || pad === null || getDevice() === "keys") return;
  const actuator = navigator.getGamepads?.()[pad]?.vibrationActuator;
  if (!actuator?.playEffect) return;
  const now = performance.now();
  const s = RUMBLE[kind];
  if (!takesOver(s, playing, endsAt, now)) return;
  playing = s;
  endsAt = now + s.ms;
  // (refused, or the controller just went away: nothing to feel, nothing to do)
  actuator.playEffect("dual-rumble", { startDelay: 0, duration: s.ms, strongMagnitude: s.strong, weakMagnitude: s.weak })?.catch?.(() => {});
}

// --- on or off, chosen by the player -----------------------------------------------

const KEY = "elemental-benders.vibration";
let on = true;
try {
  if (typeof localStorage !== "undefined" && localStorage.getItem(KEY) === "off") on = false;
} catch {
  // storage blocked: on
}
const listeners = new Set<() => void>();

export function setVibration(v: boolean): void {
  on = v;
  try {
    localStorage.setItem(KEY, v ? "on" : "off");
  } catch {
    // not remembered
  }
  for (const l of listeners) l();
  rumble("land"); // (turned on: a taste of it)
}
export function useVibration(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => on,
    () => true,
  );
}
