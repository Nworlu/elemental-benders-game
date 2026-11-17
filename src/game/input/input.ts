// Shared input state. Read every frame by the player and camera; it lives
// outside React so key and mouse events never cause re-renders.

export const input = {
  keys: new Set<string>(),
  yaw: 0, // radians around Y; 0 looks down -Z
  pitch: 0.35, // radians; positive looks down at the player
  jumpQueued: false,
};

const MOUSE_SENSITIVITY = 0.0025;
const PITCH_MIN = -0.2;
const PITCH_MAX = 1.2;

export function isLocked(): boolean {
  return document.pointerLockElement !== null;
}

/** Attach window listeners. Returns a cleanup function. */
export function attachInput(): () => void {
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.repeat) return;
    input.keys.add(e.code);
    if (e.code === "Space") {
      input.jumpQueued = true;
      e.preventDefault();
    }
  };
  const onKeyUp = (e: KeyboardEvent) => input.keys.delete(e.code);
  const onBlur = () => input.keys.clear();
  const onMouseMove = (e: MouseEvent) => {
    if (!isLocked()) return;
    input.yaw -= e.movementX * MOUSE_SENSITIVITY;
    input.pitch = Math.min(
      PITCH_MAX,
      Math.max(PITCH_MIN, input.pitch + e.movementY * MOUSE_SENSITIVITY),
    );
  };

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  window.addEventListener("mousemove", onMouseMove);
  return () => {
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", onBlur);
    window.removeEventListener("mousemove", onMouseMove);
    input.keys.clear();
  };
}
