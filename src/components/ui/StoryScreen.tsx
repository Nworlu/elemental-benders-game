"use client";

import { useState } from "react";
import { DIFFICULTIES } from "@/game/match/difficulty";
import { matchActions } from "@/game/match/matchStore";
import { ELEMENT_COLOUR, rosterEntry } from "@/game/match/roster";
import { useProgress } from "@/game/progress/progressStore";
import { CAST, CHAPTERS } from "@/game/story/chapters";
import type { Chapter, StoryFight, Twist } from "@/game/story/chapters";
import { registerSevered, SEVERED_CAST } from "@/game/story/severed";
import { arenaById } from "@/game/world/arenas";

// (so the Severed have names and colours on this screen too)
registerSevered();

/** What a twist does to a fight, in a few words. */
function twistTag(t: Twist): string {
  switch (t.kind) {
    case "rage": return "Rises again at half health";
    case "interrupt": return "Interrupted";
    case "timeLimit": return `${t.seconds} seconds`;
    case "hurt": return "You start hurt";
  }
}

/** Who a story fight is against: a hero's card, or one of the Severed. */
function opponentOf(f: StoryFight): { name: string; portrait: string; colour: string } {
  const cast = CAST[SEVERED_CAST[f.opponent] ?? ""];
  if (cast) return { name: cast.name, portrait: cast.portrait, colour: cast.colour };
  const r = rosterEntry(f.opponent);
  return { name: r?.name ?? "?", portrait: r?.portrait ?? "", colour: r ? ELEMENT_COLOUR[r.element] : "#888" };
}

/** Story mode: the chapters of "The Severed", each played as a different hero, and the chosen chapter's fights. */
export function StoryScreen() {
  const { progress } = useProgress();
  const cleared = (c: Chapter) => progress.story[c.id] ?? 0;
  const finished = (c: Chapter) => c.fights.length > 0 && cleared(c) >= c.fights.length;
  // A chapter opens when the one before it is finished (the first is always open).
  const open = (i: number) => !CHAPTERS[i].comingSoon && (i === 0 || finished(CHAPTERS[i - 1]));
  const firstUnfinished = CHAPTERS.findIndex((c, i) => open(i) && !finished(c));
  const [picked, setPicked] = useState(Math.max(0, firstUnfinished));
  const chapter = CHAPTERS[picked];
  const hero = rosterEntry(chapter.hero) ?? chapter.preview;
  const won = cleared(chapter);

  return (
    <div className="absolute inset-0 overflow-y-auto bg-[#06080f] text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_90%_60%_at_50%_0%,#2a1c3c_0%,#0d0f1c_55%,#06080f_100%)]" />
      <div className="relative mx-auto flex min-h-full max-w-5xl flex-col gap-7 px-6 py-6">
        <header className="flex items-center justify-between">
          <button type="button" data-pad="back" onClick={() => matchActions.goTitle()} className="text-xs tracking-[0.3em] text-white/55 uppercase hover:text-white">
            ← Back
          </button>
          <div className="text-center">
            <p className="text-[10px] tracking-[0.45em] text-[#9b6bff] uppercase">Story</p>
            <h1 className="font-display text-3xl tracking-wide text-[#f1d89a]">The Severed</h1>
          </div>
          <span className="w-16" />
        </header>

        {/* The chapters. */}
        <section className="grid grid-cols-3 gap-3 max-md:grid-cols-1">
          {CHAPTERS.map((c, i) => {
            const h = rosterEntry(c.hero) ?? c.preview;
            const isOpen = open(i);
            const on = i === picked;
            return (
              <button
                key={c.id}
                type="button"
                disabled={!isOpen}
                onClick={() => setPicked(i)}
                className={`group relative h-44 overflow-hidden rounded-sm border text-left transition ${on ? "border-[#e3c27a]" : "border-white/10 hover:border-white/40"} disabled:cursor-not-allowed`}
              >
                {h && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={h.portrait} alt="" className={`absolute inset-0 h-full w-full object-cover object-top transition duration-500 ${isOpen ? "group-hover:scale-105" : "opacity-30 grayscale"}`} />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/55 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-3">
                  <p className="text-[10px] tracking-[0.3em] uppercase" style={{ color: h ? ELEMENT_COLOUR[h.element] : "#aaa" }}>
                    Chapter {c.number} · {h?.name ?? c.hero}
                  </p>
                  <p className="font-display text-xl leading-tight">{c.title}</p>
                  <p className="mt-1 text-[11px] text-white/55">
                    {c.comingSoon ? "Coming soon" : !isOpen ? "Finish the chapter before" : finished(c) ? "✓ Complete" : `${cleared(c)} of ${c.fights.length} fights`}
                  </p>
                </div>
              </button>
            );
          })}
        </section>

        {/* The chapter picked. */}
        <section className="grid grid-cols-[1fr_1.4fr] gap-6 max-md:grid-cols-1">
          <div>
            <p className="text-[10px] tracking-[0.35em] text-[#e3a84a] uppercase">Chapter {chapter.number} · played as {hero?.name}</p>
            <h2 className="mt-1 bg-gradient-to-b from-[#fff1c9] via-[#f0c46a] to-[#b9792b] bg-clip-text font-display text-4xl text-transparent">{chapter.title}</h2>
            <p className="mt-3 text-sm leading-relaxed text-white/70">{chapter.blurb}</p>
            <div className="mt-4 rounded-sm border border-white/10 bg-white/[0.03] p-3">
              <p className="text-[10px] tracking-[0.3em] text-white/45 uppercase">Reward</p>
              <p className="mt-1 font-display text-lg text-[#f1d89a]">Title: {chapter.reward.title}</p>
              <p className="text-[11px] text-white/45">and a bonus of experience for every fight won the first time.</p>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            {chapter.comingSoon && (
              <p className="rounded-sm border border-white/10 p-4 text-sm text-white/55">This chapter comes when {hero?.name ?? "its hero"} joins the roster.</p>
            )}
            {chapter.fights.map((f, i) => {
              const opp = opponentOf(f);
              const state = i < won ? "won" : i === won ? "next" : "locked";
              return (
                <div key={f.id} className={`flex items-center gap-4 rounded-sm border p-3 ${state === "next" ? "border-[#e3c27a]/60 bg-[#e3c27a]/5" : state === "won" ? "border-white/12" : "border-white/5 opacity-45"}`}>
                  <span className="w-6 text-center font-display text-lg text-white/40">{i + 1}</span>
                  {opp.portrait ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={opp.portrait} alt="" className="h-12 w-12 rounded-sm border-2 object-cover object-top" style={{ borderColor: opp.colour }} />
                  ) : (
                    <div className="grid h-12 w-12 place-items-center rounded-sm border-2 font-display" style={{ borderColor: opp.colour, color: opp.colour }}>{opp.name.slice(0, 1)}</div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="font-display text-lg">{f.title}</div>
                    <div className="text-[11px] text-white/45">
                      vs {opp.name} · {arenaById(f.arena).name} · {DIFFICULTIES[f.difficulty].label}
                    </div>
                    {!!f.twists?.length && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {f.twists.map((t, k) => (
                          <span key={k} className="rounded-sm border border-[#9b6bff]/40 px-1.5 py-0.5 text-[10px] tracking-wide text-[#c8b0ff]">{twistTag(t)}</span>
                        ))}
                      </div>
                    )}
                  </div>
                  {state === "won" && <span className="text-xs text-[#f1d89a]">✓</span>}
                  {state !== "locked" ? (
                    <button
                      type="button"
                      data-pad={state === "next" ? "default" : undefined}
                      onClick={() => void matchActions.startStory(chapter.id, i)}
                      className={state === "next" ? "rounded-sm bg-gradient-to-b from-[#f6cf7a] to-[#d99a3a] px-5 py-2 font-display text-[#1a1206]" : "rounded-sm border border-white/20 px-4 py-2 text-xs tracking-[0.2em] uppercase hover:border-white/60"}
                    >
                      {state === "next" ? "Play" : "Replay"}
                    </button>
                  ) : (
                    <span className="text-xs text-white/35">🔒</span>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
