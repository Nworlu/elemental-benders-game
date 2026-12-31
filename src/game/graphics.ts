// Graphics quality, chosen by the player (pause menu) and remembered in this
// browser: "high" has ambient occlusion, bloom and soft shadows; "low" leaves
// the costly parts out for slower machines.

import { useSyncExternalStore } from "react";
import { lessMotion } from "./motion";

export type Quality = "high" | "low";
const KEY = "elemental-benders.graphics";
let quality: Quality = "high";
try {
  if (typeof localStorage !== "undefined" && localStorage.getItem(KEY) === "low") quality = "low";
} catch {
  // storage blocked: high
}
const listeners = new Set<() => void>();

export function getQuality(): Quality {
  return quality;
}
export function setQuality(q: Quality): void {
  quality = q;
  try {
    localStorage.setItem(KEY, q);
  } catch {
    // not remembered
  }
  for (const l of listeners) l();
}
export function useQuality(): Quality {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    getQuality,
    () => "high" as Quality,
  );
}

const BLUR_KEY = "elemental-benders.motion-blur";
let blur: boolean | null = null; // (null: not chosen)
try {
  const kept = typeof localStorage !== "undefined" ? localStorage.getItem(BLUR_KEY) : null;
  if (kept) blur = kept === "on";
} catch {
  // storage blocked: not chosen
}

/** Whether fast movement leaves a streak (on high graphics). Until it is chosen: yes, unless their computer is set to less motion. */
export function getMotionBlur(): boolean {
  return blur ?? !lessMotion();
}
/** Turn motion blur on or off, and remember it in this browser. */
export function setMotionBlur(on: boolean): void {
  blur = on;
  try {
    localStorage.setItem(BLUR_KEY, on ? "on" : "off");
  } catch {
    // not remembered
  }
  for (const l of listeners) l();
}
/** getMotionBlur for the interface and the picture: kept up to date. */
export function useMotionBlur(): boolean {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, getMotionBlur, () => true);
}
