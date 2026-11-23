// Input state. Read every frame by the player and camera; it lives outside
// React so key and mouse events never cause re-renders.
//
// Every fighter has an input: the human's is written by the keyboard and mouse
// (humanInput), a CPU's by its brain (fighters/cpuBrain.ts). "input" is the
// one of the fighter being updated right now (see fighters/fighter.ts).

export function createInput() {
  return {
  keys: new Set<string>(),
  yaw: 0, // radians around Y; 0 looks down -Z
  pitch: 0.35, // radians; positive looks down at the player
  /** When the mouse last turned the camera (performance.now() ms): the camera frames the fight only when it has not. */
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

/** Attach window listeners. Returns a cleanup function. */
export function attachInput(): () => void {
  const lastTap = new Map<string, number>();
  const TAP_KEYS = new Set(["Space", "KeyW", "KeyA", "KeyS", "KeyD"]);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.repeat) return;
    humanInput.keys.add(e.code);
    if (e.code === "Escape" && !isLocked() && active) onEscape?.();
    if (TAP_KEYS.has(e.code) && isActive()) {
      const now = performance.now();
      const prev = lastTap.get(e.code) ?? -1e9;
      if (now - prev < DOUBLE_TAP_MS) {
        humanInput.doubleTap = e.code;
        onPress?.(`tap:${e.code}`);
        lastTap.set(e.code, -1e9); // a triple tap is not two double taps
      } else {
        lastTap.set(e.code, now);
      }
    }
    if (e.code === "Space") {
      humanInput.jumpQueued = true;
      if (isActive()) onPress?.("jump");
      e.preventDefault();
    }
    if (isActive()) {
      if (e.code === "KeyQ") { humanInput.boltQueued = true; onPress?.("bolt"); }
      if (e.code === "KeyE") { humanInput.specialQueued = true; onPress?.("special"); }
      if (e.code === "KeyR") { humanInput.ultQueued = true; onPress?.("ult"); }
      if (e.code === "KeyC") { humanInput.dashQueued = true; onPress?.("dash"); }
      if (e.code === "KeyF") humanInput.lockToggle = true;
      if (e.code === "KeyV") { humanInput.parryQueued = true; onPress?.("parry"); }
    }
    // Step 1.9 combat trial (dev): T queues even before pointer-lock, so the harness is easy to fire.
    if (e.code === "KeyT") {
      humanInput.sidestepTrialQueued = true;
      if (isActive()) onPress?.("sidestepTrial");
    }
  };
  const onKeyUp = (e: KeyboardEvent) => humanInput.keys.delete(e.code);
  const onBlur = () => {
    humanInput.keys.clear();
    humanInput.attackHeld = false;
    humanInput.heavyHeld = false;
  };
  const onMouseMove = (e: MouseEvent) => {
    if (!isActive()) return;
    // Locked on: the camera turns to the target by itself; the mouse only tilts it.
    if (!humanInput.lockTarget) humanInput.yaw -= e.movementX * MOUSE_SENSITIVITY;
    if (Math.abs(e.movementX) > 1) humanInput.lastLookAt = performance.now();
    humanInput.pitch = Math.min(
      PITCH_MAX,
      Math.max(PITCH_MIN, humanInput.pitch + e.movementY * MOUSE_SENSITIVITY),
    );
  };

  const onMouseDown = (e: MouseEvent) => {
    if (!isActive()) return;
    if (e.button === 0) { humanInput.attackQueued = true; humanInput.attackHeld = true; onPress?.("attack"); }
    if (e.button === 2) { humanInput.heavyQueued = true; humanInput.heavyHeld = true; onPress?.("heavy"); }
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
