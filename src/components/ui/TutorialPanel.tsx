"use client";

import { useEffect, useState } from "react";
import { gameNow } from "@/game/clock";
import { matchActions, useMatch } from "@/game/match/matchStore";
import { useDevice } from "@/game/input/device";
import { Glyph, Prompt } from "./Glyph";
import { STEPS, useTutorial } from "@/game/tutorial/tutorial";

/** "Press [V] to guard": the bracketed keys drawn as key caps. */
function Keys({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\[[^\]]+\])/).map((part, i) =>
        part.startsWith("[") ? (
          <span key={i} className="mx-0.5"><Prompt text={part.slice(1, -1)} /></span>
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
  const { locked } = useMatch();
  const pad = useDevice() !== "keys";
  const step = STEPS[t.step];
  // (the countdown to the dummy's next strike ticks on its own)
  const [now, setNow] = useState(gameNow);
  useEffect(() => {
    if (!t.strikeAt) return;
    const id = setInterval(() => setNow(gameNow()), 100);
    return () => clearInterval(id);
  }, [t.strikeAt]);
  // All done: let go of the mouse so the buttons can be clicked.
  useEffect(() => {
    if (!step && document.pointerLockElement) document.exitPointerLock();
  }, [step]);

  if (!step) {
    return (
      <div className="pointer-events-auto absolute inset-0 grid place-items-center bg-[linear-gradient(180deg,rgba(7,9,14,0.62),rgba(7,9,14,0.93))]">
        <div className="fade-up flex max-w-2xl flex-col items-center gap-4 px-6 text-center font-ui text-white">
          <p className="text-xl font-semibold text-[#f1d89a]">Tutorial complete</p>
          <h2 className="font-display text-7xl leading-none font-bold">You&apos;re ready</h2>
          <p className="text-xl leading-snug font-medium text-white/85">
            Every fighter has these, in their own style: combos that change as you move ({pad ? "try them with the stick held" : "try them with W, A, S or D held"}), a heavy combo, shots, a special, an ultimate. <Glyph control="M" /> shows a fighter&apos;s moves at any time.
          </p>
          <div className="mt-2 flex gap-3">
            <button type="button" data-pad="default" onClick={() => matchActions.goSelect("versus")} className="act px-8 py-3 font-ui text-xl font-bold">
              Fight the CPU
            </button>
            <button type="button" onClick={() => matchActions.goTitle()} className="row px-6 py-3 font-ui text-xl font-semibold text-white/80">
              Main menu
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!locked) return null; // (the pause menu is up)
  const countdown = t.strikeAt ? Math.max(0, Math.ceil((t.strikeAt - now) / 1000)) : null;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-4 flex justify-center px-4">
      <div className="w-[min(42rem,94vw)] border-t-[0.2rem] border-[#e3c27a] bg-[#0b0d12]/90 px-6 py-4 font-ui text-white">
        <div className="flex items-center justify-between">
          <span className="text-base font-semibold text-[#f1d89a]">Step {t.step + 1} of {STEPS.length}</span>
          <span className="flex items-center gap-2 text-base font-medium text-white/65"><Glyph control="Esc" /> Pause or skip</span>
        </div>
        <h3 className="mt-1 font-display text-3xl">{step.title}</h3>
        <p className="mt-1.5 text-xl leading-snug font-medium text-white/90"><Keys text={pad ? step.howPad ?? step.how : step.how} /></p>
        <div className="mt-3 flex items-center gap-3">
          {step.goal > 1 && (
            <div className="flex gap-1.5">
              {Array.from({ length: step.goal }, (_, i) => (
                <span key={i} className={`h-2 w-2 rotate-45 border ${i < t.count ? "border-[#f1d89a] bg-[#e3c27a]" : "border-white/35"}`} />
              ))}
            </div>
          )}
          {countdown !== null && (
            <span className={`text-xl font-semibold ${countdown <= 1 ? "text-amber-300" : "text-white/55"}`}>
              {countdown <= 0 ? "Now!" : `The dummy strikes in ${countdown}`}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
