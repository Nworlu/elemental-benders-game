"use client";

import { useState } from "react";
import { useMyFighters } from "@/game/custom/customRegistry";
import { FEATURES } from "@/game/features";
import { DIFFICULTIES } from "@/game/match/difficulty";
import { matchActions, useMatch } from "@/game/match/matchStore";
import { ELEMENT_COLOUR, ROSTER, rosterEntry } from "@/game/match/roster";
import type { RosterEntry } from "@/game/match/roster";
import { useProgress } from "@/game/progress/progressStore";
import { CHAPTERS, opponentFor, speakerName } from "@/game/story/chapters";
import type { Chapter, StoryFight } from "@/game/story/chapters";
import { arenaById } from "@/game/world/arenas";

/** Story mode: the chapter, the hero you play it with, its fights in order, and the scene before each. */
export function StoryScreen() {
  const chapter = CHAPTERS[0];
  const { progress } = useProgress();
  const { setup } = useMatch();
  const mine = useMyFighters();
  // The hero: one of the player's own fighters first, else one of the four.
  const heroes: RosterEntry[] = [
    ...(FEATURES.customFighters ? mine.flatMap((c) => { const r = rosterEntry(c.id); return r ? [r] : []; }) : []),
    ...ROSTER.filter((r) => r.ready),
  ];
  const [heroId, setHeroId] = useState(() => (heroes.some((h) => h.id === setup.p1) ? setup.p1 : heroes[0]?.id ?? "kael"));
  const hero = heroes.find((h) => h.id === heroId) ?? heroes[0];
  const cleared = progress.story[chapter.id] ?? 0;
  const [scene, setScene] = useState<number | null>(null);

  return (
    <div className="absolute inset-0 overflow-y-auto bg-[#070b16] text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_50%_0%,#1b2a4a_0%,#0b1222_55%,#070b16_100%)]" />
      <div className="relative mx-auto flex min-h-full max-w-4xl flex-col gap-7 px-6 py-6">
        <header className="flex items-center justify-between">
          <button type="button" onClick={() => matchActions.goTitle()} className="text-xs tracking-[0.3em] text-white/55 uppercase hover:text-white">
            ← Back
          </button>
          <h1 className="font-display text-2xl tracking-wide text-[#f1d89a]">Story</h1>
          <span className="w-16" />
        </header>

        <section>
          <p className="text-[10px] tracking-[0.35em] text-[#e3a84a] uppercase">Chapter {chapter.number}</p>
          <h2 className="mt-1 bg-gradient-to-b from-[#fff1c9] via-[#f0c46a] to-[#b9792b] bg-clip-text font-display text-5xl text-transparent">{chapter.title}</h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-white/65">{chapter.blurb}</p>
          <p className="mt-3 text-xs text-white/45">{cleared >= chapter.fights.length ? "Complete. Play any fight again." : `${cleared} of ${chapter.fights.length} fights won`}</p>
        </section>

        <section>
          <h3 className="mb-2 text-xs tracking-[0.3em] text-white/50 uppercase">Your hero</h3>
          <div className="flex flex-wrap gap-2">
            {heroes.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => setHeroId(h.id)}
                className={`flex items-center gap-2 rounded-sm border px-2 py-1.5 text-sm transition ${h.id === hero?.id ? "bg-white/5" : "border-white/12 text-white/65 hover:border-white/40"}`}
                style={h.id === hero?.id ? { borderColor: ELEMENT_COLOUR[h.element] } : undefined}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={h.portrait} alt="" className="h-8 w-8 rounded-sm object-cover object-top" />
                {h.name}
                {h.custom && <span className="text-[10px] tracking-[0.15em] text-white/40 uppercase">yours</span>}
              </button>
            ))}
          </div>
          {FEATURES.customFighters && !mine.length && (
            <p className="mt-2 text-xs text-white/45">
              The story is made for a fighter of your own.{" "}
              <button type="button" onClick={() => matchActions.goCreator()} className="text-[#f1d89a] underline-offset-2 hover:underline">Create one</button>, or play it as one of the four.
            </p>
          )}
        </section>

        <section className="flex flex-col gap-2">
          {chapter.fights.map((f, i) => {
            const opp = hero ? rosterEntry(opponentFor(f, hero.element)) : undefined;
            const state = i < cleared ? "won" : i === cleared ? "next" : "locked";
            return (
              <div key={f.id} className={`flex items-center gap-4 rounded-sm border p-3 ${state === "next" ? "border-[#e3c27a]/60 bg-[#e3c27a]/5" : state === "won" ? "border-white/12" : "border-white/5 opacity-45"}`}>
                <span className="w-6 text-center font-display text-lg text-white/40">{i + 1}</span>
                {opp && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={opp.portrait} alt="" className="h-12 w-12 rounded-sm border-2 object-cover object-top" style={{ borderColor: ELEMENT_COLOUR[opp.element] }} />
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-display text-lg">{f.title}</div>
                  <div className="text-[11px] text-white/45">
                    {opp?.name ?? "?"} · {arenaById(f.arena).name} · {DIFFICULTIES[f.difficulty].label}
                  </div>
                </div>
                {state === "won" && <span className="text-xs text-[#f1d89a]">✓ Won</span>}
                {state !== "locked" && hero && (
                  <button
                    type="button"
                    onClick={() => setScene(i)}
                    className={state === "next" ? "rounded-sm bg-gradient-to-b from-[#f6cf7a] to-[#d99a3a] px-5 py-2 font-display text-[#1a1206]" : "rounded-sm border border-white/20 px-4 py-2 text-xs tracking-[0.2em] uppercase hover:border-white/60"}
                  >
                    {state === "next" ? "Play" : "Replay"}
                  </button>
                )}
                {state === "locked" && <span className="text-xs text-white/35">🔒</span>}
              </div>
            );
          })}
        </section>
      </div>

      {scene !== null && hero && <Scene chapter={chapter} index={scene} hero={hero} onClose={() => setScene(null)} />}
    </div>
  );
}

/** The scene before a fight, line by line; the last button starts it. */
function Scene({ chapter, index, hero, onClose }: { chapter: Chapter; index: number; hero: RosterEntry; onClose: () => void }) {
  const fight: StoryFight = chapter.fights[index];
  const opponentId = opponentFor(fight, hero.element);
  const opp = rosterEntry(opponentId);
  const [line, setLine] = useState(0);
  const l = fight.before[line];
  const last = line >= fight.before.length - 1;
  const who = speakerName(l, opp?.name ?? "Master");
  const speaker = ROSTER.find((r) => r.name === who);
  const start = () => void matchActions.startStory(chapter.id, index, hero.id, opponentId, fight.arena, fight.difficulty);
  return (
    <div className="absolute inset-0 grid place-items-end bg-black/70 p-6 backdrop-blur-[2px]" onClick={() => (last ? undefined : setLine(line + 1))}>
      <div className="fade-up mx-auto mb-[8vh] w-[min(720px,100%)]" onClick={(e) => e.stopPropagation()}>
        <p className="mb-2 text-[10px] tracking-[0.35em] text-[#e3a84a] uppercase">Chapter {chapter.number} · {fight.title}</p>
        <div className="flex gap-4 rounded-sm border border-[#e3c27a]/30 bg-[#0b0d12]/95 p-5">
          {speaker && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={speaker.portrait} alt="" className="h-20 w-20 shrink-0 rounded-sm border-2 object-cover object-top" style={{ borderColor: ELEMENT_COLOUR[speaker.element] }} />
          )}
          <div className="flex-1">
            <p className={`font-display text-lg ${l.speaker === "Narrator" ? "text-white/50" : "text-[#f1d89a]"}`}>{l.speaker === "Narrator" ? "" : who}</p>
            <p className={`mt-1 leading-relaxed ${l.speaker === "Narrator" ? "text-white/70 italic" : "text-white/90"}`}>{l.text}</p>
            <div className="mt-4 flex items-center justify-between">
              <button type="button" onClick={onClose} className="text-[11px] tracking-[0.2em] text-white/40 uppercase hover:text-white">Back</button>
              {last ? (
                <button type="button" onClick={start} className="rounded-sm bg-gradient-to-b from-[#f6cf7a] to-[#d99a3a] px-6 py-2 font-display text-lg text-[#1a1206]">
                  Fight
                </button>
              ) : (
                <button type="button" onClick={() => setLine(line + 1)} className="text-sm text-[#f1d89a] hover:underline">Continue ›</button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
