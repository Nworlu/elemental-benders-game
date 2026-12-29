// Menus with a controller: the stick or the D-pad moves between the buttons on
// screen, A presses one, B goes back. It works on whatever the screen shows,
// so a new menu needs nothing special; two optional marks on a button help:
//   data-pad="default"  where the selection starts, and what Menu/Start presses
//   data-pad="back"     what B presses

import { nextBox } from "./padMap";
import type { Dir } from "./padMap";

const FOCUSABLE = "button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href]";

/** The buttons and fields that can be reached: shown, and not covered by something in front of them (an open menu). */
function choices(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === "hidden") return false;
    const x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2;
    // (scrolled out of view: it can be moved to, and scrolls in)
    if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) return true;
    const top = document.elementFromPoint(x, y);
    return !top || el.contains(top) || top.contains(el) || !!el.closest("label")?.contains(top);
  });
}

function marked(list: readonly HTMLElement[], mark: string): HTMLElement | undefined {
  return list.find((el) => el.dataset.pad === mark);
}

function select(el: HTMLElement): void {
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: "nearest", inline: "nearest" });
}

/** What is selected now; if nothing is (a new screen), the screen's default is selected. */
function selected(list: readonly HTMLElement[]): { el: HTMLElement | undefined; fresh: boolean } {
  const now = document.activeElement as HTMLElement | null;
  if (now && list.includes(now)) return { el: now, fresh: false };
  const el = marked(list, "default") ?? list.find((b) => b.dataset.pad !== "back") ?? list[0];
  if (el) select(el);
  return { el, fresh: true };
}

/** Make sure something is selected on this screen. True if nothing was, so a first press only shows where the selection is. */
export function menuEnsure(): boolean {
  const now = document.activeElement;
  // (cheap while the selection stands: this runs every frame)
  if (now && now !== document.body && now.isConnected) return false;
  return selected(choices()).fresh;
}

/** Left and right on a slider or a list change its value. */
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
  return false;
}

export function menuMove(dir: Dir): void {
  const list = choices();
  const { el, fresh } = selected(list);
  if (!el || fresh || nudge(el, dir)) return;
  const at = nextBox(el.getBoundingClientRect(), list.map((b) => b.getBoundingClientRect()), dir);
  if (at >= 0) select(list[at]);
}

export function menuPress(): void {
  const { el, fresh } = selected(choices());
  if (el && !fresh) el.click();
}

export function menuPressMarked(mark: "default" | "back"): void {
  marked(choices(), mark)?.click();
}

/** The right stick scrolls what the selection is in. */
export function menuScroll(dy: number): void {
  for (let el = document.activeElement?.parentElement; el; el = el.parentElement) {
    if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) {
      el.scrollTop += dy;
      return;
    }
  }
}
