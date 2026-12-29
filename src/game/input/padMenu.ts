// Menus with a controller: the stick or the D-pad moves between the buttons on
// screen, A presses one, B goes back, the bumpers turn through tabs. It works
// on whatever the screen shows, so a new menu needs nothing special. Optional
// marks on a button (data-pad="...", more than one with spaces) help:
//   default  where the selection starts
//   back     what B presses
//   start    what Menu/Options presses (data-pad-label names it in the prompt bar)
//   tab      turned through with the bumpers (aria-selected on the open one)
//   option   left and right change it (it gets the arrow keys)
//   skip     never selected (it has a button of its own, or the mouse)
//   erase, space, shift   X, Y and the left trigger (the on-screen keyboard)
// Something marked data-pad-modal is all there is while it is up. A on a text
// field opens the on-screen keyboard (padType.ts).
// components/ui/PadChrome.tsx draws the selection and the prompt bar.

import { sfxFocus } from "../audio/audio";
import { nextBox } from "./padMap";
import type { Dir } from "./padMap";
import { openTyping } from "./padType";

/** How far up or down moves a page that has nothing to select (px). */
const PAGE_STEP = 140;

const FOCUSABLE = "button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href]";

const has = (el: HTMLElement, mark: string) => (el.dataset.pad ?? "").split(" ").includes(mark);

/** What the controller reaches: the page, or only what is up in front of it. */
const scope = (): ParentNode => document.querySelector("[data-pad-modal]") ?? document;

const isText = (el: Element): el is HTMLInputElement => el instanceof HTMLInputElement && !/range|color|checkbox/.test(el.type);

/** The buttons and fields that can be reached: shown, and not covered by something in front of them (an open menu). */
function choices(): HTMLElement[] {
  return [...scope().querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === "hidden") return false;
    const x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2;
    // (scrolled out of view: it can be moved to, and scrolls in)
    if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) return true;
    const top = document.elementFromPoint(x, y);
    return !top || el.contains(top) || top.contains(el) || !!el.closest("label")?.contains(top);
  });
}

/** What the stick moves between: not the tabs, nor what has a button of its own. */
const selectable = () => choices().filter((el) => !has(el, "tab") && !has(el, "skip"));

function select(el: HTMLElement): void {
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: "nearest", inline: "nearest" });
}

/** What is selected now; if nothing is (a new screen), the screen's default is selected. */
function selected(list: readonly HTMLElement[]): { el: HTMLElement | undefined; fresh: boolean } {
  const now = document.activeElement as HTMLElement | null;
  if (now && list.includes(now)) return { el: now, fresh: false };
  // (not a text field, if there is anything else)
  const el = list.find((b) => has(b, "default")) ?? list.find((b) => !has(b, "back") && !isText(b)) ?? list[0];
  if (el) select(el);
  return { el, fresh: true };
}

/** Make sure something is selected on this screen. True if nothing was, so a first press only shows where the selection is. */
export function menuEnsure(): boolean {
  const now = document.activeElement;
  // (cheap while the selection stands: this runs every frame)
  if (now && now !== document.body && now.isConnected && scope().contains(now)) return false;
  // (a page with nothing to select has nothing to show: its presses all count)
  const { el, fresh } = selected(selectable());
  return fresh && !!el;
}

/** Left and right on a slider, a list or an option change its value. */
function nudge(el: HTMLElement, dir: Dir): boolean {
  if (dir !== "left" && dir !== "right") return false;
  if (el instanceof HTMLInputElement && el.type === "range") {
    if (dir === "right") el.stepUp();
    else el.stepDown();
    el.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }
  if (el instanceof HTMLSelectElement) {
    const at = el.selectedIndex + (dir === "right" ? 1 : -1);
    if (at >= 0 && at < el.options.length) {
      el.selectedIndex = at;
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }
    return true;
  }
  if (has(el, "option")) {
    const key = dir === "right" ? "ArrowRight" : "ArrowLeft";
    el.dispatchEvent(new KeyboardEvent("keydown", { key, code: key, bubbles: true, cancelable: true }));
    el.dispatchEvent(new KeyboardEvent("keyup", { key, code: key, bubbles: true }));
    return true;
  }
  return false;
}

export function menuMove(dir: Dir): void {
  const list = selectable();
  const { el, fresh } = selected(list);
  if (!el) menuScroll(dir === "up" ? -PAGE_STEP : dir === "down" ? PAGE_STEP : 0);
  if (!el || fresh) return;
  if (nudge(el, dir)) {
    sfxFocus();
    return;
  }
  const at = nextBox(el.getBoundingClientRect(), list.map((b) => b.getBoundingClientRect()), dir);
  if (at < 0) return;
  select(list[at]);
  sfxFocus();
}

export function menuPress(): void {
  const { el, fresh } = selected(selectable());
  if (!el || fresh) return;
  if (isText(el)) openTyping(el);
  else el.click();
}

export function menuPressMarked(mark: "back" | "start" | "erase" | "space" | "shift"): void {
  choices().find((el) => has(el, mark))?.click();
}

/** The bumpers: the tab before or after the open one (round at the ends). */
export function menuTab(by: 1 | -1): void {
  const tabs = choices().filter((el) => has(el, "tab"));
  if (tabs.length < 2) return;
  const at = tabs.findIndex((el) => el.getAttribute("aria-selected") === "true");
  tabs[(at + by + tabs.length) % tabs.length].click();
}

/** The right stick scrolls what the selection is in, or else the panel marked for it (data-pad-scroll). */
export function menuScroll(dy: number): void {
  const scrolls = (el: Element) => el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY);
  for (let el = document.activeElement?.parentElement; el; el = el.parentElement) {
    if (scrolls(el)) {
      el.scrollTop += dy;
      return;
    }
  }
  const panel = document.querySelector("[data-pad-scroll]");
  if (panel) panel.scrollTop += dy;
}

/** What the prompt bar offers right now. */
export type MenuHints = { press: string | null; adjust: boolean; back: string | null; start: string | null; tabs: boolean; scroll: boolean };

export function menuHints(): MenuHints {
  const now = document.activeElement as HTMLElement | null;
  const on = now && now !== document.body && now.matches(FOCUSABLE) ? now : null;
  const adjust = !!on && ((on instanceof HTMLInputElement && on.type === "range") || on instanceof HTMLSelectElement || has(on, "option"));
  const label = (mark: string, otherwise: string | null) => {
    const el = scope().querySelector<HTMLElement>(`[data-pad~="${mark}"]`);
    return el ? el.dataset.padLabel ?? otherwise : null;
  };
  const panel = scope().querySelector("[data-pad-scroll]");
  return {
    press: !on || adjust ? null : isText(on) ? "Type" : "Select",
    adjust,
    back: label("back", "Back"),
    start: label("start", null),
    tabs: scope().querySelectorAll('[data-pad~="tab"]').length > 1,
    scroll: !!panel && panel.scrollHeight > panel.clientHeight + 1,
  };
}
