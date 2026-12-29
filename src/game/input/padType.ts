// Typing with a controller: pressing A on a text field opens an on-screen
// keyboard (components/ui/PadKeyboard.tsx) that types into it. This is which
// field it is open for, and the typing itself.

import { useSyncExternalStore } from "react";

let field: HTMLInputElement | null = null;
const listeners = new Set<() => void>();
function set(next: HTMLInputElement | null): void {
  if (next === field) return;
  field = next;
  for (const l of listeners) l();
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
/** The field being typed into with the on-screen keyboard, or null. */
export function useTyping(): HTMLInputElement | null {
  return useSyncExternalStore(subscribe, () => field, () => null);
}

/** A real key was pressed: the on-screen keyboard makes way, and the key goes into the field. */
const onRealKey = (e: KeyboardEvent) => {
  if (e.isTrusted) closeTyping();
};

export function openTyping(el: HTMLInputElement): void {
  if (el.readOnly) return;
  set(el);
  window.addEventListener("keydown", onRealKey, true);
}

/** Close the keyboard; the field it was for is selected again. */
export function closeTyping(): void {
  if (!field) return;
  window.removeEventListener("keydown", onRealKey, true);
  const el = field;
  set(null);
  if (el.isConnected) el.focus({ preventScroll: true });
}

/** The text with `add` at its end, as far as it fits (maxLength is -1 for a field without a limit). */
export function added(value: string, add: string, maxLength: number): string {
  return maxLength >= 0 && value.length + add.length > maxLength ? value : value + add;
}
/** The text without its last character (a whole one: an accented letter or an emoji can be several units long). */
export function erased(value: string): string {
  return [...value].slice(0, -1).join("");
}

/** Put text in a field as if it had been typed, so React hears of it. */
export function writeField(el: HTMLInputElement, value: string): void {
  if (value === el.value) return;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}
