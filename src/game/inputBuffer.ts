// How long a button pressed a little early is remembered (the input buffer),
// chosen by the player (pause menu) and remembered in this browser. Short suits
// players who want exactly what they press, when they press it; Long forgives
// presses made well before a move can follow. The combat system scales all its
// buffers by this (see CombatSystem: queued, specialQueued).

import { useSyncExternalStore } from "react";

export type BufferSetting = "short" | "normal" | "long";
export const BUFFER_SETTINGS: readonly BufferSetting[] = ["short", "normal", "long"];
export const BUFFER_SCALE: Record<BufferSetting, number> = { short: 0.5, normal: 1, long: 1.75 };
export const BUFFER_LABEL: Record<BufferSetting, string> = { short: "Short", normal: "Normal", long: "Long" };

const KEY = "elemental-benders.input-buffer";
let setting: BufferSetting = "normal";
try {
  const v = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
  if (v === "short" || v === "long") setting = v;
} catch {
  // storage blocked: normal
}
const listeners = new Set<() => void>();

export function getBuffer(): BufferSetting {
  return setting;
}
/** The factor every input buffer is multiplied by. */
export function bufferScale(): number {
  return BUFFER_SCALE[setting];
}
export function setBuffer(b: BufferSetting): void {
  setting = b;
  try {
    localStorage.setItem(KEY, b);
  } catch {
    // not remembered
  }
  for (const l of listeners) l();
}
export function useBuffer(): BufferSetting {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    getBuffer,
    () => "normal" as BufferSetting,
  );
}
