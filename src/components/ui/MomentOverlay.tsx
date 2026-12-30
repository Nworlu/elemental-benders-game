"use client";

// An ultimate being let loose: black bars close in and its name goes up, while
// the camera is on the fighter (see camera/moments.ts). The rest of the
// interface leaves the screen for it.

import { useMoment } from "@/game/camera/moments";
import { getFighter } from "@/game/fighters/fighter";
import { ELEMENT_COLOUR } from "@/game/match/roster";

export function MomentOverlay() {
  const moment = useMoment();
  const f = moment?.kind === "ultimate" ? getFighter(moment.subject ?? "") : undefined;
  const ultimate = f?.kit.slots.ultimate;
  if (!moment || !f || !ultimate) return null;
  // (the player's on the left, the opponent's on the right, as their health bars are)
  const right = !f.human;
  return (
    <div key={moment.id} className="pointer-events-none absolute inset-0 text-white select-none">
      <div className="bar-in absolute inset-x-0 top-0 h-[10vh] origin-top bg-black" />
      <div className="bar-in absolute inset-x-0 bottom-0 h-[10vh] origin-bottom bg-black" />
      <div className={`absolute bottom-[15vh] ${right ? "name-in-right right-[6vw] text-right" : "name-in-left left-[6vw]"}`}>
        <p className="font-ui text-3xl font-semibold drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">{f.kit.name}</p>
        <p className="font-display text-8xl leading-none font-bold drop-shadow-[0_4px_18px_rgba(0,0,0,0.85)] max-md:text-5xl">{ultimate.name}</p>
        <span className={`mt-4 block h-1.5 w-[22rem] max-w-[60vw] -skew-x-[24deg] ${right ? "ml-auto" : ""}`} style={{ background: ELEMENT_COLOUR[f.kit.element] }} />
      </div>
    </div>
  );
}
