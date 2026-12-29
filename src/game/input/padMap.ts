// What each part of a controller does, as plain functions (no browser here, so
// it can be tested; gamepad.ts reads the real controller every frame).
//
// A controller plays through the same input as the keyboard: its stick holds
// the movement keys and its buttons hold or press the same keys and actions,
// so combos, the tutorial and online play all work the same.

import type { Press } from "./input";

/** Buttons of a "standard" controller, by position (Xbox names). */
export const BTN = {
  A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15,
  /** Clicking a PlayStation controller's touchpad (another button on other makes). */
  TOUCHPAD: 17,
} as const;

/** The keys a button holds down while it is held. */
export const HOLDS: Readonly<Record<number, string>> = {
  [BTN.A]: "Space", [BTN.B]: "KeyC", [BTN.LB]: "KeyV", [BTN.RB]: "KeyQ", [BTN.LT]: "KeyG", [BTN.DOWN]: "KeyX",
};

/** The action a button starts when it is pressed. */
export const PRESSES: Readonly<Record<number, Press>> = {
  [BTN.A]: "jump", [BTN.B]: "dash", [BTN.X]: "attack", [BTN.Y]: "heavy", [BTN.LB]: "parry", [BTN.RB]: "bolt", [BTN.RT]: "special", [BTN.UP]: "ult",
};

/** How far a trigger is pulled before it counts. */
const TRIGGER_AT = 0.4;
export function isDown(b: { pressed: boolean; value: number } | undefined, index: number): boolean {
  if (!b) return false;
  return index === BTN.LT || index === BTN.RT ? b.value > TRIGGER_AT : b.pressed;
}

/** The stick counts as pushed past this, and as let go below the second (so it does not flicker at the edge). */
const STICK_ON = 0.4, STICK_OFF = 0.28;
export function stickPushed(x: number, y: number, was: boolean): boolean {
  return Math.hypot(x, y) > (was ? STICK_OFF : STICK_ON);
}

/** The movement keys for a pushed stick: one of eight directions (the stick's y is positive toward the player). */
export function moveKeys(x: number, y: number): string[] {
  const len = Math.hypot(x, y);
  if (len === 0) return [];
  const nx = x / len, ny = y / len;
  const EDGE = Math.sin(Math.PI / 8);
  const keys: string[] = [];
  if (ny < -EDGE) keys.push("KeyW");
  if (ny > EDGE) keys.push("KeyS");
  if (nx < -EDGE) keys.push("KeyA");
  if (nx > EDGE) keys.push("KeyD");
  return keys;
}

/** The one movement key nearest to where the stick points (for a double flick). */
export function mainKey(x: number, y: number): string {
  return Math.abs(x) > Math.abs(y) ? (x < 0 ? "KeyA" : "KeyD") : y < 0 ? "KeyW" : "KeyS";
}

/** The look stick's response: nothing inside the dead zone, then gentle near the middle and quick at the edge. */
const LOOK_DEAD = 0.14;
export function lookCurve(x: number, y: number): [number, number] {
  const len = Math.hypot(x, y);
  if (len <= LOOK_DEAD) return [0, 0];
  const t = Math.min(1, (len - LOOK_DEAD) / (1 - LOOK_DEAD));
  const k = (t * t) / len;
  return [x * k, y * k];
}

export type Dir = "up" | "down" | "left" | "right";
export type Box = { left: number; top: number; right: number; bottom: number };

/** Moving through a menu: which box is the next one in a direction from `from` (-1 if there is none that way). */
export function nextBox(from: Box, boxes: readonly Box[], dir: Dir): number {
  const vertical = dir === "up" || dir === "down";
  const sign = dir === "down" || dir === "right" ? 1 : -1;
  const mid = (b: Box, v: boolean) => (v ? (b.top + b.bottom) / 2 : (b.left + b.right) / 2);
  let best = -1, bestScore = Infinity;
  boxes.forEach((b, i) => {
    const centre = (mid(b, vertical) - mid(from, vertical)) * sign;
    if (centre < 4) return;
    // The gap to it, and how far it is to the side (nothing when the two overlap that way).
    const ahead = Math.max(0, vertical ? (sign > 0 ? b.top - from.bottom : from.top - b.bottom) : (sign > 0 ? b.left - from.right : from.left - b.right));
    const aside = Math.max(0, vertical ? Math.max(b.left - from.right, from.left - b.right) : Math.max(b.top - from.bottom, from.top - b.bottom));
    // (sideways, something on the same row comes first; off it, only what is wholly past this one, as a panel beside a list)
    const offRow = !vertical && aside > 0;
    if (offRow && (sign > 0 ? b.left < from.right : b.right > from.left)) return;
    const score = (offRow ? 10000 : 0) + ahead + aside * 2 + centre * 0.05 + Math.abs(mid(b, !vertical) - mid(from, !vertical)) * 0.1;
    if (score < bestScore) { bestScore = score; best = i; }
  });
  return best;
}
