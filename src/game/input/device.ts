// What the player last used: the keyboard and mouse, or a controller (and
// whose button names to show). The prompts on screen follow it.

import { useSyncExternalStore } from "react";
import { keyLabel } from "./prompts";
import type { Device } from "./prompts";

let device: Device = "keys";
const listeners = new Set<() => void>();

export const getDevice = (): Device => device;
export function setDevice(d: Device): void {
  if (d === device) return;
  device = d;
  document.documentElement.dataset.input = d === "keys" ? "keys" : "pad"; // (see globals.css: the focus ring)
  for (const l of listeners) l();
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
export function useDevice(): Device {
  return useSyncExternalStore(subscribe, getDevice, () => "keys" as Device);
}
/** Turns text about keys ("W + Left click") into the names on what the player is holding. */
export function usePrompts(): (text: string) => string {
  const d = useDevice();
  return (text) => keyLabel(text, d);
}
