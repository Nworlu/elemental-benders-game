"use client";

import { useEffect, useState } from "react";
import { matchActions } from "@/game/match/matchStore";
import { useDevice, usePrompts } from "@/game/input/device";
import { STEPS, useTutorial } from "@/game/tutorial/tutorial";

/** "Press [V] to guard": the bracketed keys drawn as key caps. */
function Keys({ text }: { text: string }) {
  const label = usePrompts();
  return (
    <>
      {text.split(/(\[[^\]]+\])/).map((part, i) =>
        part.startsWith("[") ? (
          <kbd key={i} className="mx-0.5 inline-block rounded-[3px] border border-white/30 bg-white/10 px-1.5 py-px font-sans text-[11px] text-white">
            {label(part.slice(1, -1))}
          </kbd>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

/** The tutorial on screen: the step being taught and how far along it is; at the end, where to go next. */
export function TutorialPanel() {
  const t = useTutorial();
  const pad = useDevice() !== "keys";
  const label = usePrompts();
  const step = STEPS[t.step];
  // (the countdown to the dummy's next strike ticks on its own)
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!t.strikeAt) return;
    const id = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(id);
  }, [t.strikeAt]);
  // All done: let go of the mouse so the buttons can be clicked.
  useEffect(() => {
    if (!step && document.pointerLockElement) document.exitPointerLock();
  }, [step]);

  if (!step) {
    return (
      <div className="pointer-events-auto absolute inset-0 grid place-items-center bg-black/55 backdrop-blur-[2px]">
        <div className="fade-up flex max-w-md flex-col items-center gap-4 text-center text-white">
          <p className="text-xs tracking-[0.4em] text-[#e3c27a] uppercase">Tutorial complete</p>
          <h2 className="font-display text-5xl">You&apos;re ready</h2>
          <p className="text-sm leading-relaxed text-white/65">
            Every fighter has these, in their own style: combos that change as you move ({pad ? "try them with the stick held" : "try them with W, A, S or D held"}), a heavy combo, shots, a special, an ultimate. {label("M")} shows a fighter&apos;s moves at any time.
          </p>
          <div className="mt-2 flex gap-3">
            <button type="button" data-pad="default" onClick={() => matchActions.goSelect("versus")} className="border border-[#e3c27a] bg-[#e3c27a] px-8 py-3 font-display tracking-widest text-[#14110a] hover:bg-[#f1d89a]">
              Fight the CPU
            </button>
            <button type="button" onClick={() => matchActions.goTitle()} className="border border-white/25 px-6 py-3 text-xs tracking-[0.25em] uppercase hover:border-white/70">
              Main menu
            </button>
          </div>
        </div>
      </div>
    );
  }

  const countdown = t.strikeAt ? Math.max(0, Math.ceil((t.strikeAt - now) / 1000)) : null;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-4 flex justify-center px-4">
      <div className="w-[min(560px,94vw)] rounded-sm border border-[#e3c27a]/35 bg-[#0b0d12]/85 px-5 py-4 text-white shadow-lg backdrop-blur">
        <div className="flex items-baseline justify-between">
          <span className="text-[10px] tracking-[0.35em] text-[#e3c27a] uppercase">Tutorial · {t.step + 1} of {STEPS.length}</span>
          <span className="text-[10px] tracking-[0.2em] text-white/40 uppercase">{label("Esc")}: pause or skip</span>
        </div>
        <h3 className="mt-1 font-display text-2xl">{step.title}</h3>
        <p className="mt-1 text-sm leading-relaxed text-white/75"><Keys text={pad ? step.howPad ?? step.how : step.how} /></p>
        <div className="mt-3 flex items-center gap-3">
          {step.goal > 1 && (
            <div className="flex gap-1.5">
              {Array.from({ length: step.goal }, (_, i) => (
                <span key={i} className={`h-2 w-2 rotate-45 border ${i < t.count ? "border-[#f1d89a] bg-[#e3c27a]" : "border-white/35"}`} />
              ))}
            </div>
          )}
          {countdown !== null && (
            <span className={`text-xs tracking-[0.15em] uppercase ${countdown <= 1 ? "text-amber-300" : "text-white/55"}`}>
              {countdown <= 0 ? "Now!" : `The dummy strikes in ${countdown}`}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
