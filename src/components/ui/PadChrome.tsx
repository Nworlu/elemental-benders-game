"use client";

import { useEffect, useRef, useState } from "react";
import { useDevice } from "@/game/input/device";
import { currentMode } from "@/game/input/gamepad";
import { menuHints } from "@/game/input/padMenu";
import type { MenuHints } from "@/game/input/padMenu";
import { closeTyping } from "@/game/input/padType";
import { Glyph } from "./Glyph";
import { PadKeyboard } from "./PadKeyboard";

const same = (a: MenuHints | null, b: MenuHints | null) => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * What a controller adds to every menu: the selector, a gold frame that glides
 * to whatever is selected, and the bar along the bottom saying what the buttons
 * do right now. Neither is shown with a keyboard and mouse, or in a fight.
 */
export function PadChrome() {
  const pad = useDevice() !== "keys";
  // Back to the mouse and keyboard: the on-screen keyboard has no use.
  useEffect(() => {
    if (!pad) closeTyping();
  }, [pad]);
  return pad ? <><PadKeyboard /><Chrome /></> : null;
}

function Chrome() {
  const frame = useRef<HTMLDivElement>(null);
  const [hints, setHints] = useState<MenuHints | null>(null);

  useEffect(() => {
    let raf = 0, last = performance.now(), nextHints = 0;
    let shown = false;
    const at = { x: 0, y: 0, w: 0, h: 0 };
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const menu = currentMode() === "menu";
      if (now >= nextHints) {
        nextHints = now + 120;
        const h = menu ? menuHints() : null;
        setHints((was) => (same(was, h) ? was : h));
      }
      const box = frame.current;
      if (!box) return;
      const el = document.activeElement as HTMLElement | null;
      const r = menu && el && el !== document.body && !el.matches("canvas") ? el.getBoundingClientRect() : null;
      if (!r || r.width === 0) {
        shown = false;
        box.style.opacity = "0";
        return;
      }
      // It glides from the last selection; on a new screen it is simply there.
      const k = !shown || still.matches ? 1 : 1 - Math.exp(-26 * dt);
      shown = true;
      at.x += (r.left - at.x) * k; at.y += (r.top - at.y) * k; at.w += (r.width - at.w) * k; at.h += (r.height - at.h) * k;
      box.style.opacity = "1";
      box.style.transform = `translate(${at.x}px, ${at.y}px)`;
      box.style.width = `${at.w}px`;
      box.style.height = `${at.h}px`;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <>
      <div ref={frame} aria-hidden className="pad-cursor pointer-events-none fixed top-0 left-0 z-[60] opacity-0">
        <i /><i /><i /><i />
      </div>
      {hints && (
        <div className="pad-bar pointer-events-none fixed inset-x-0 bottom-0 z-[55] flex items-center justify-end gap-7 px-[4vw] font-ui text-base text-white/85">
          {hints.tabs && <Hint controls={["V", "Q"]} label="Switch tab" />}
          {hints.scroll && <Hint controls={["Right stick"]} label="Scroll" />}
          {/* (one label for the two when they do the same, as when paused) */}
          {hints.start && hints.start !== hints.back && <Hint controls={["Esc"]} label={hints.start} />}
          {hints.back && <Hint controls={hints.start === hints.back ? ["Esc", "C"] : ["C"]} label={hints.back} />}
          {hints.adjust && <Hint controls={["A", "D"]} label="Change" />}
          {hints.press && <Hint controls={["Space"]} label={hints.press} />}
        </div>
      )}
    </>
  );
}

function Hint({ controls, label }: { controls: string[]; label: string }) {
  return (
    <span className="flex items-center gap-2">
      {controls.map((c) => <Glyph key={c} control={c} />)}
      {label}
    </span>
  );
}
