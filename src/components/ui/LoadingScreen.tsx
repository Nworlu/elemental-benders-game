"use client";

import { useMatch } from "@/game/match/matchStore";
import type { MatchState } from "@/game/match/matchStore";
import { ELEMENT_COLOUR, rosterEntry } from "@/game/match/roster";
import type { RosterEntry } from "@/game/match/roster";
import { ARENAS } from "@/game/world/arenas";

/** While the fight loads: who is fighting, where, and how much of the fighters' models and moves has arrived. `bare` is the arena alone, behind a menu. */
export function LoadingScreen({ progress, bare }: { progress: MatchState["loadProgress"]; bare?: boolean }) {
  const { setup, intent, story, online, tutorial } = useMatch();
  const pct = progress && progress.total ? (100 * progress.done) / progress.total : 0;
  const versus = (intent === "versus" || !!story || !!online) && !tutorial;
  const p1 = rosterEntry(setup.p1), cpu = versus ? rosterEntry(setup.cpu) : undefined;
  const arena = ARENAS.find((a) => a.id === setup.arena) ?? ARENAS[0];
  return (
    <div className="absolute inset-0 overflow-hidden bg-[#0b0d12] font-ui text-white">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/arenas/${arena.id}.jpg`} alt="" className="absolute inset-0 h-full w-full object-cover brightness-[0.55]" />
      {!bare && p1 && <Slash entry={p1} />}
      {!bare && cpu && <Slash entry={cpu} right />}
      {!bare && cpu && <p className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 font-display text-7xl font-bold drop-shadow-[0_3px_16px_rgba(0,0,0,0.95)]">vs</p>}
      <div className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#05070c] via-[#05070c]/85 to-transparent px-[5vw] pt-12 pb-10 ${bare ? "hidden" : ""}`}>
        <div className="flex items-baseline justify-between gap-6">
          <p className="font-display text-3xl font-bold">{arena.name}</p>
          <p role="status" className="text-xl font-semibold text-white/85">Entering the arena</p>
        </div>
        <div className="mt-3 h-1.5 -skew-x-[24deg] overflow-hidden bg-white/20">
          <div className="h-full bg-[#f1d89a] transition-[width] duration-200" style={{ width: `${pct}%` }} />
        </div>
      </div>
    </div>
  );
}

function Slash({ entry, right }: { entry: RosterEntry; right?: boolean }) {
  return (
    <div className={`absolute inset-y-0 w-[42vw] ${right ? "right-0" : "left-0"}`} style={{ clipPath: right ? "polygon(24% 0, 100% 0, 100% 100%, 0 100%)" : "polygon(0 0, 100% 0, 76% 100%, 0 100%)" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={entry.portrait} alt="" className={`h-full w-full ${entry.custom ? "object-contain p-[5vw]" : "object-cover object-top"}`} />
      <div className="absolute inset-0" style={{ background: `linear-gradient(180deg, transparent 35%, ${ELEMENT_COLOUR[entry.element]}cc 100%)` }} />
      <div className={`absolute bottom-44 drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)] ${right ? "right-[5vw] text-right" : "left-[5vw]"}`}>
        <p className="font-display text-7xl leading-none font-bold max-md:text-4xl">{entry.name}</p>
        <p className="mt-2 text-2xl font-semibold max-md:text-lg">{entry.style}</p>
      </div>
    </div>
  );
}
