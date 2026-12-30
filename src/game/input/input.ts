// Input state. Read every frame by the player and camera; it lives outside
// React so key and mouse events never cause re-renders.
//
// Every fighter has an input: the human's is written by the keyboard and mouse,
// or a controller (humanInput; see gamepad.ts), a CPU's by its brain (fighters/cpuBrain.ts). "input" is the
// one of the fighter being updated right now (see fighters/fighter.ts).

import { gameNow } from "../clock";

export function createInput() {
  return {
  keys: new Set<string>(),
  yaw: 0, // radians around Y; 0 looks down -Z
  pitch: 0.35, // radians; positive looks down at the player
  /** When the mouse last turned the camera (gameNow() ms): the camera frames the fight only when it has not. */
  lastLookAt: 0,
  jumpQueued: false,
  // Combat presses. "Queued" is set once per press and cleared by the combat
  // system; "held" follows the button.
  attackQueued: false,
  attackHeld: false,
  heavyQueued: false, // right mouse: the second combo chain
  heavyHeld: false,
  specialQueued: false, // E
  ultQueued: false, // R: the signature special
  /** Set when Space or a movement key is pressed twice quickly; the player consumes it. */
  doubleTap: null as string | null,
  boltQueued: false,
  dashQueued: false,
  /** Parry (V). */
  parryQueued: false,
  /** Dev-only Step 1.9: one-shot grounded left sidestep trial (T). */
  sidestepTrialQueued: false,
  /** Lock-on: F or the middle mouse button toggles it (the camera reads and clears it). */
  lockToggle: false,
  /** The target locked on to (a target id), or null. */
  lockTarget: null as string | null,
  };
}

export type InputState = ReturnType<typeof createInput>;

export const humanInput: InputState = createInput();
export let input: InputState = humanInput;
export function bindInput(i: InputState): void {
  input = i;
}

/** Forget every press and held button (between rounds, so nothing fires the moment a fight starts). */
export function clearPresses(i: InputState): void {
  i.attackQueued = false; i.heavyQueued = false; i.specialQueued = false; i.ultQueued = false;
  i.boltQueued = false; i.dashQueued = false; i.jumpQueued = false; i.doubleTap = null; i.parryQueued = false;
  i.sidestepTrialQueued = false;
}

const MOUSE_SENSITIVITY = 0.0025;
const DOUBLE_TAP_MS = 280;
const PITCH_MIN = -1.05; // negative = camera below, looking up (for flying)
const PITCH_MAX = 1.2;

export function isLocked(): boolean {
  return document.pointerLockElement !== null;
}

/**
 * The game is being played: presses count and the mouse turns the camera.
 * Normally the pointer is locked too, but if the browser refuses the lock the
 * game still plays (with the cursor showing).
 */
let active = false;
export function setInputActive(on: boolean): void {
  active = on;
}
function isActive(): boolean {
  return active || isLocked();
}

/** Told about every press the human makes (online play sends them to the other player). */
let onPress: ((kind: string) => void) | null = null;
export function setPressListener(fn: ((kind: string) => void) | null): void {
  onPress = fn;
}

/** Called when Esc is pressed while playing without a pointer lock (with a lock, the browser releases it instead). */
let onEscape: (() => void) | null = null;
export function setEscapeHandler(fn: (() => void) | null): void {
  onEscape = fn;
}

/** The buttons that act once per press (a press is also told to the other player online). */
const QUEUED = {
  attack: "attackQueued", heavy: "heavyQueued", bolt: "boltQueued", special: "specialQueued",
  ult: "ultQueued", dash: "dashQueued", parry: "parryQueued", jump: "jumpQueued",
} as const;
export type Press = keyof typeof QUEUED;

/** The human pressed one of the action buttons. */
export function press(kind: Press): void {
  humanInput[QUEUED[kind]] = true;
  if (isActive()) onPress?.(kind);
}

const lastTap = new Map<string, number>();
/** A movement key or Space went down: two quick taps of the same one make a double tap. */
export function tap(code: string): void {
  if (!isActive()) return;
  const now = performance.now();
  if (now - (lastTap.get(code) ?? -1e9) < DOUBLE_TAP_MS) {
    humanInput.doubleTap = code;
    onPress?.(`tap:${code}`);
    lastTap.set(code, -1e9); // a triple tap is not two double taps
  } else {
    lastTap.set(code, now);
  }
}

/** Turn the camera by these angles (radians). Locked on, it turns to the target by itself: only the tilt is the player's. */
export function look(dYaw: number, dPitch: number): void {
  if (!humanInput.lockTarget) humanInput.yaw += dYaw;
  humanInput.pitch = Math.min(PITCH_MAX, Math.max(PITCH_MIN, humanInput.pitch + dPitch));
}

/** Keys down on the keyboard itself, so a controller letting go of one does not release a key still held. */
const physicalKeys = new Set<string>();
/** Let go of a key a controller was holding. */
export function releaseKey(code: string): void {
  if (!physicalKeys.has(code)) humanInput.keys.delete(code);
}

/** Attach window listeners. Returns a cleanup function. */
export function attachInput(): () => void {
  const TAP_KEYS = new Set(["Space", "KeyW", "KeyA", "KeyS", "KeyD"]);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.repeat) return;
    physicalKeys.add(e.code);
    humanInput.keys.add(e.code);
    if (e.code === "Escape" && !isLocked() && active) onEscape?.();
    if (TAP_KEYS.has(e.code)) tap(e.code);
    if (isActive()) {
      // (only in a fight: in a menu, Space types a space or presses a button)
      if (e.code === "Space") {
        press("jump");
        e.preventDefault();
      }
      if (e.code === "KeyQ") press("bolt");
      if (e.code === "KeyE") press("special");
      if (e.code === "KeyR") press("ult");
      if (e.code === "KeyC") press("dash");
      if (e.code === "KeyF") humanInput.lockToggle = true;
      if (e.code === "KeyV") press("parry");
    }
    // Step 1.9 combat trial (dev): T queues even before pointer-lock, so the harness is easy to fire.
    if (e.code === "KeyT") {
      humanInput.sidestepTrialQueued = true;
      if (isActive()) onPress?.("sidestepTrial");
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    physicalKeys.delete(e.code);
    humanInput.keys.delete(e.code);
  };
  const onBlur = () => {
    physicalKeys.clear();
    humanInput.keys.clear();
    humanInput.attackHeld = false;
    humanInput.heavyHeld = false;
  };
  const onMouseMove = (e: MouseEvent) => {
    if (!isActive()) return;
    if (Math.abs(e.movementX) > 1 || Math.abs(e.movementY) > 1) humanInput.lastLookAt = gameNow();
    look(-e.movementX * MOUSE_SENSITIVITY, e.movementY * MOUSE_SENSITIVITY);
  };

  const onMouseDown = (e: MouseEvent) => {
    if (!isActive()) return;
    if (e.button === 0) { humanInput.attackHeld = true; press("attack"); }
    if (e.button === 2) { humanInput.heavyHeld = true; press("heavy"); }
    if (e.button === 1) { humanInput.lockToggle = true; e.preventDefault(); }
  };
  const onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) humanInput.attackHeld = false;
    if (e.button === 2) humanInput.heavyHeld = false;
  };
  const onContextMenu = (e: MouseEvent) => {
    if (isActive()) e.preventDefault();
  };

  window.addEventListener("contextmenu", onContextMenu);
  window.addEventListener("mousedown", onMouseDown);
  window.addEventListener("mouseup", onMouseUp);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  window.addEventListener("mousemove", onMouseMove);
  return () => {
    window.removeEventListener("contextmenu", onContextMenu);
    window.removeEventListener("mousedown", onMouseDown);
    window.removeEventListener("mouseup", onMouseUp);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", onBlur);
    window.removeEventListener("mousemove", onMouseMove);
    humanInput.keys.clear();
  };
}
