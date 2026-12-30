// Controllers, read every frame through the browser's Gamepad API (it has no
// events for buttons). In a fight the controller writes to the same humanInput
// as the keyboard and mouse; anywhere else it moves through the menus. Both
// can be used at once, and whichever was used last sets the prompts on screen.
// Only controllers the browser knows the layout of ("standard" mapping: Xbox,
// PlayStation, Switch Pro and most others) are used.

import { gameNow } from "../clock";
import { getMatch, matchActions } from "../match/matchStore";
import { isChoice } from "../story/chapters";
import { tutorialDone } from "../tutorial/tutorial";
import { getDevice, setDevice } from "./device";
import { humanInput, look, press, releaseKey, tap } from "./input";
import { BTN, HOLDS, PRESSES, isDown, lookCurve, mainKey, moveKeys, stickPushed } from "./padMap";
import type { Dir } from "./padMap";
import { menuEnsure, menuMove, menuPress, menuPressMarked, menuScroll, menuTab } from "./padMenu";
import { padDevice } from "./prompts";
import { setRumblePad } from "./rumble";

/** How fast the look stick turns the camera at the edge (radians a second). */
const TURN = 3.4, TILT = 2.1;
/** Holding a direction in a menu: it moves again after the first wait, then at the second. */
const REPEAT_FIRST_MS = 380, REPEAT_MS = 130;
const SCROLL_PX = 900;

type Mode = "fight" | "scene" | "menu";

export function currentMode(): Mode {
  const m = getMatch();
  if (m.screen === "versus" && m.phase === "scene") {
    const beat = m.scene?.beats[m.scene.at];
    return beat && isChoice(beat) ? "menu" : "scene";
  }
  const inArena = m.screen === "versus" || m.screen === "training";
  return inArena && m.locked && !(m.tutorial && tutorialDone()) ? "fight" : "menu";
}

/** Press and let go of a key, for the parts of the interface that listen for one. */
function key(code: string): void {
  window.dispatchEvent(new KeyboardEvent("keydown", { code, bubbles: true, cancelable: true }));
  window.dispatchEvent(new KeyboardEvent("keyup", { code, bubbles: true }));
}

/** Start reading controllers. Returns a cleanup function. */
export function attachGamepad(): () => void {
  let raf = 0;
  let last = performance.now();
  let mode: Mode = "menu";
  /** The controller being played with (its index), or null. */
  let active: number | null = null;
  let wasDown = new Set<number>();
  /** Buttons held since before the last change of mode: the press that closed a menu must not also jump. */
  let stale = new Set<number>();
  let staleStick = false;
  let pushed = false;
  let sprint = false;
  /** The keys, and the attack buttons, the controller is holding. */
  let held = new Set<string>();
  let attack = false, heavy = false;
  let menuDir: Dir | null = null;
  let repeatAt = 0;

  /** Hold exactly these keys (and let go of the rest that the controller held). */
  const hold = (want: Set<string>) => {
    for (const k of held) if (!want.has(k)) releaseKey(k);
    for (const k of want) humanInput.keys.add(k); // (again each frame: losing focus or a key let go clears it)
    held = want;
  };
  const release = () => {
    hold(new Set());
    if (attack) humanInput.attackHeld = false;
    if (heavy) humanInput.heavyHeld = false;
    attack = heavy = sprint = pushed = false;
    menuDir = null;
  };

  const fight = (gp: Gamepad, down: Set<number>, pressed: (b: number) => boolean, dt: number) => {
    if (pressed(BTN.MENU)) {
      release();
      matchActions.pause();
      return;
    }
    if (pressed(BTN.VIEW) || (pressed(BTN.TOUCHPAD) && getDevice() === "playstation")) key("KeyM");
    if (pressed(BTN.R3)) humanInput.lockToggle = true;

    const want = new Set<string>();
    const [lx = 0, ly = 0, rx = 0, ry = 0] = gp.axes;
    const was = pushed;
    pushed = stickPushed(lx, ly, pushed);
    if (!pushed) staleStick = false;
    if (pushed && !staleStick) {
      if (!was) tap(mainKey(lx, ly)); // two quick flicks: a double tap
      for (const k of moveKeys(lx, ly)) want.add(k);
      if (pressed(BTN.L3)) sprint = !sprint;
      if (sprint) want.add("ShiftLeft");
    } else sprint = false; // (letting go of the stick ends the sprint)

    for (const b of down) {
      if (HOLDS[b]) want.add(HOLDS[b]);
      if (pressed(b)) {
        if (b === BTN.A) tap("Space");
        if (PRESSES[b]) press(PRESSES[b]);
      }
    }
    hold(want);
    // (set only as they change, so a mouse button held is left alone)
    if (down.has(BTN.X) !== attack) humanInput.attackHeld = attack = down.has(BTN.X);
    if (down.has(BTN.Y) !== heavy) humanInput.heavyHeld = heavy = down.has(BTN.Y);

    const [yaw, pitch] = lookCurve(rx, ry);
    if (yaw || pitch) {
      look(-yaw * TURN * dt, pitch * TILT * dt);
      if (Math.abs(yaw) > 0.02 || Math.abs(pitch) > 0.02) humanInput.lastLookAt = gameNow();
    }
  };

  const menu = (gp: Gamepad, down: Set<number>, pressed: (b: number) => boolean, dt: number, now: number) => {
    if (getDevice() === "keys") return; // (nothing is selected until the controller is used)
    if (menuEnsure()) return;
    const [lx = 0, ly = 0, , ry = 0] = gp.axes;
    pushed = stickPushed(lx, ly, pushed);
    if (!pushed) staleStick = false;
    let dir: Dir | null = down.has(BTN.UP) ? "up" : down.has(BTN.DOWN) ? "down" : down.has(BTN.LEFT) ? "left" : down.has(BTN.RIGHT) ? "right" : null;
    if (!dir && pushed && !staleStick) dir = Math.abs(lx) > Math.abs(ly) ? (lx < 0 ? "left" : "right") : ly < 0 ? "up" : "down";
    if (dir && (dir !== menuDir || now >= repeatAt)) {
      repeatAt = now + (dir !== menuDir ? REPEAT_FIRST_MS : REPEAT_MS);
      menuMove(dir);
    }
    menuDir = dir;
    const [, scroll] = lookCurve(0, ry);
    if (scroll) menuScroll(scroll * SCROLL_PX * dt);
    if (pressed(BTN.A)) menuPress();
    else if (pressed(BTN.B)) menuPressMarked("back");
    else if (pressed(BTN.MENU)) menuPressMarked("start");
    else if (pressed(BTN.LB)) menuTab(-1);
    else if (pressed(BTN.RB)) menuTab(1);
    else if (pressed(BTN.X)) menuPressMarked("erase");
    else if (pressed(BTN.Y)) menuPressMarked("space");
    else if (pressed(BTN.LT)) menuPressMarked("shift");
  };

  /** The controller to read: one just used, or the one used last. */
  const pick = (): Gamepad | null => {
    const pads = [...(navigator.getGamepads?.() ?? [])].filter((g): g is Gamepad => !!g && g.connected && g.mapping === "standard");
    const used = pads.find((g) => g.buttons.some((b, i) => isDown(b, i)) || g.axes.slice(0, 4).some((a) => Math.abs(a) > 0.5));
    const mine = pads.find((g) => g.index === active);
    // (another controller takes over only while the one in use is idle)
    const mineBusy = !!mine && (mine.buttons.some((b, i) => isDown(b, i)) || mine.axes.slice(0, 4).some((a) => Math.abs(a) > 0.5));
    const gp = mineBusy ? mine : used ?? mine ?? null;
    if (used && gp) {
      active = gp.index;
      setRumblePad(active);
      setDevice(padDevice(gp.id));
    }
    return gp;
  };

  const frame = () => {
    raf = requestAnimationFrame(frame);
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    // (another window in front: some browsers still report the controller)
    const gp = document.hasFocus() ? pick() : null;
    if (!gp) {
      if (held.size || attack || heavy) release();
      wasDown = new Set();
      return;
    }
    const down = new Set<number>();
    gp.buttons.forEach((b, i) => { if (isDown(b, i)) down.add(i); });
    const next = currentMode();
    if (next !== mode) {
      release();
      mode = next;
      stale = new Set(wasDown);
      staleStick = true;
    }
    for (const b of stale) if (!down.has(b)) stale.delete(b);
    const pressed = (b: number) => down.has(b) && !wasDown.has(b);
    const live = new Set([...down].filter((b) => !stale.has(b)));
    if (mode === "fight") fight(gp, live, pressed, dt);
    else if (mode === "menu") menu(gp, live, pressed, dt, now);
    else if (pressed(BTN.A)) key("Enter"); // a scene: finish the line, then the next
    else if (pressed(BTN.MENU)) key("Escape"); // skip it
    wasDown = down;
  };
  raf = requestAnimationFrame(frame);

  // The controller in use was unplugged (or its battery died) mid-fight: hold everything still.
  const onGone = (e: GamepadEvent) => {
    if (e.gamepad.index !== active) return;
    active = null;
    setRumblePad(null);
    release();
    const m = getMatch();
    if (getDevice() !== "keys" && currentMode() === "fight" && !m.online) matchActions.pause();
  };
  // The keyboard or mouse used again: its prompts come back.
  const onKeys = (e: Event) => {
    if (e.isTrusted) setDevice("keys");
  };
  const onMouse = (e: MouseEvent) => {
    if (e.isTrusted && Math.hypot(e.movementX, e.movementY) > 3) setDevice("keys");
  };
  window.addEventListener("gamepaddisconnected", onGone);
  window.addEventListener("keydown", onKeys);
  window.addEventListener("mousedown", onKeys);
  window.addEventListener("mousemove", onMouse);
  return () => {
    cancelAnimationFrame(raf);
    setRumblePad(null);
    release();
    window.removeEventListener("gamepaddisconnected", onGone);
    window.removeEventListener("keydown", onKeys);
    window.removeEventListener("mousedown", onKeys);
    window.removeEventListener("mousemove", onMouse);
  };
}
