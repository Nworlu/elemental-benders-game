"use client";

import { useEffect, useState } from "react";
import { DIFFICULTIES, DIFFICULTY_ORDER } from "@/game/match/difficulty";
import { matchActions, useMatch } from "@/game/match/matchStore";
import { ELEMENT_COLOUR, ROSTER, rosterEntry } from "@/game/match/roster";
import type { RosterEntry } from "@/game/match/roster";
import { ARENAS } from "@/game/world/arenas";
import { useMyFighters } from "@/game/custom/customRegistry";
import { FEATURES } from "@/game/features";
import { masteryOf } from "@/game/progress/progress";
import { useProgress } from "@/game/progress/progressStore";
import { badgeFor } from "@/game/progress/unlocks";
import { BadgeMark } from "./ProgressScreen";

type Side = "p1" | "cpu";

/** Pick your fighter, the CPU's fighter, the difficulty and the arena. */
export function CharacterSelect() {
  const { setup, intent, error } = useMatch();
  const versus = intent === "versus";
  const [side, setSide] = useState<Side>("p1");
  // Load the picked fighters while the rest is chosen, so the fight opens sooner.
  useEffect(() => {
    matchActions.warmFighter(setup.p1);
    if (versus) matchActions.warmFighter(setup.cpu);
  }, [setup.p1, setup.cpu, versus]);
  const choose = (r: RosterEntry) => {
    if (!r.ready) return;
    matchActions.setSetup(side === "p1" ? { p1: r.id } : { cpu: r.id });
    if (side === "p1" && versus) setSide("cpu");
  };
  const randomCpu = () => {
    const ready = ROSTER.filter((r) => r.ready);
    matchActions.setSetup({ cpu: ready[Math.floor(Math.random() * ready.length)].id });
  };
  const mine = useMyFighters();
  const pickedFor = (id: string) => (setup.p1 === id ? ["p1"] : []).concat(versus && setup.cpu === id ? ["cpu"] : []);
  const p1 = rosterEntry(setup.p1);
  const cpu = rosterEntry(setup.cpu);

  return (
    <div className="absolute inset-0 overflow-y-auto bg-[#0b0d12] text-white">
      <div className="mx-auto flex min-h-full max-w-6xl flex-col gap-7 px-6 py-6">
        <header className="flex items-center justify-between">
          <button type="button" data-pad="back" onClick={() => matchActions.goTitle()} className="text-xs tracking-[0.3em] text-white/55 uppercase hover:text-white">
            ← Back
          </button>
          <h1 className="font-display text-2xl tracking-wide">{versus ? "Choose your fighters" : "Choose a fighter to train"}</h1>
          <span className="w-16" />
        </header>

        {/* The two fighters, facing off. */}
        <section className={`grid gap-4 ${versus ? "grid-cols-[1fr_auto_1fr]" : "grid-cols-1 justify-items-center"} items-stretch max-md:grid-cols-1`}>
          <FighterPanel entry={p1} label="You" accent="#4aa3ff" active={side === "p1"} onClick={() => setSide("p1")} />
          {versus && <div className="self-center font-display text-3xl text-white/30">vs</div>}
          {versus && (
            <FighterPanel entry={cpu} label="CPU" accent="#ff4a3d" active={side === "cpu"} onClick={() => setSide("cpu")} mirrored />
          )}
        </section>

        {/* The roster. */}
        <section>
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="text-xs tracking-[0.3em] text-white/50 uppercase">
              Picking for <span className={side === "p1" ? "text-[#7cc0ff]" : "text-[#ff8a80]"}>{side === "p1" ? "you" : "the CPU"}</span>
            </h2>
            {versus && side === "cpu" && (
              <button type="button" onClick={randomCpu} className="text-xs text-white/55 hover:text-white">
                Random
              </button>
            )}
          </div>
          {/* Your own fighters first, then the heroes. */}
          {FEATURES.customFighters && (<>
          <h3 className="mb-2 text-[10px] tracking-[0.3em] text-white/40 uppercase">Your fighters</h3>
          <div className="mb-5 grid grid-cols-4 gap-3 max-sm:grid-cols-2">
            {mine.map((c) => {
              const r = rosterEntry(c.id);
              return r ? <RosterCard key={c.id} r={r} picked={pickedFor(r.id)} onClick={() => choose(r)} onEdit={() => matchActions.goCreator(c.id)} /> : null;
            })}
            <button
              type="button"
              onClick={() => matchActions.goCreator()}
              className="grid aspect-[5/4] place-items-center rounded-sm border border-dashed border-white/20 text-center transition hover:border-[#e3c27a] hover:bg-[#e3c27a]/5"
            >
              <span>
                <span className="block font-display text-3xl text-[#e3c27a]">+</span>
                <span className="mt-1 block text-xs tracking-[0.2em] text-white/70 uppercase">New fighter</span>
              </span>
            </button>
          </div>
          </>)}
          <h3 className="mb-2 text-[10px] tracking-[0.3em] text-white/40 uppercase">Heroes</h3>
          <div className="grid grid-cols-4 gap-3 max-sm:grid-cols-2">
            {ROSTER.map((r) => (
              <RosterCard key={r.id} r={r} picked={pickedFor(r.id)} onClick={() => choose(r)} />
            ))}
          </div>
        </section>

        {versus && (
          <section>
            <h2 className="mb-2 text-xs tracking-[0.3em] text-white/50 uppercase">Difficulty</h2>
            <div className="grid grid-cols-4 gap-2 max-sm:grid-cols-2">
              {DIFFICULTY_ORDER.map((d) => {
                const on = setup.difficulty === d;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => matchActions.setSetup({ difficulty: d })}
                    className={`rounded-sm border px-4 py-3 text-left transition ${on ? "border-[#e3c27a] bg-[#e3c27a]/12" : "border-white/12 hover:border-white/40"}`}
                  >
                    <div className={`font-display text-base ${on ? "text-[#f1d89a]" : ""}`}>{DIFFICULTIES[d].label}</div>
                    <div className="mt-1 text-[11px] leading-snug text-white/55">{DIFFICULTIES[d].blurb}</div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <section>
          <h2 className="mb-2 text-xs tracking-[0.3em] text-white/50 uppercase">Arena</h2>
          <div className="grid grid-cols-4 gap-2 max-md:grid-cols-2">
            {ARENAS.map((a) => {
              const on = setup.arena === a.id;
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => matchActions.setSetup({ arena: a.id })}
                  className={`overflow-hidden rounded-sm border text-left transition ${on ? "border-[#e3c27a]" : "border-white/12 hover:border-white/40"}`}
                >
                  <div className="h-16" style={{ background: `linear-gradient(135deg, ${a.swatch[0]} 0%, ${a.swatch[1]} 60%, ${a.swatch[2]} 100%)` }} />
                  <div className="px-3 py-2">
                    <div className={`font-display text-sm ${on ? "text-[#f1d89a]" : ""}`}>{a.name}</div>
                    <div className="mt-0.5 text-[11px] leading-snug text-white/50">{a.blurb}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {error && <p className="rounded-sm border border-red-400/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">Could not start: {error}</p>}

        <footer className="mt-auto flex items-center justify-end gap-3 pb-2">
          <button
            type="button"
            onClick={() => void (versus ? matchActions.startTraining() : matchActions.startVersus())}
            className="px-4 py-3 text-xs tracking-[0.25em] text-white/55 uppercase hover:text-white"
          >
            {versus ? "Train instead" : "Fight the CPU instead"}
          </button>
          <button
            type="button"
            data-pad="default"
            onClick={() => void (versus ? matchActions.startVersus() : matchActions.startTraining())}
            className="border border-[#e3c27a] bg-[#e3c27a] px-10 py-3 font-display text-lg tracking-widest text-[#14110a] transition hover:bg-[#f1d89a]"
          >
            {versus ? "Fight" : "Train"}
          </button>
        </footer>
      </div>
    </div>
  );
}

function RosterCard({ r, picked, onClick, onEdit }: { r: RosterEntry; picked: string[]; onClick: () => void; onEdit?: () => void }) {
  // Its mastery, once it has fought: the level and its badge.
  const { progress } = useProgress();
  const fought = !!progress.fighters[r.id];
  const badge = badgeFor(progress, r.id);
  return (
    <div className="relative">
      <button
        type="button"
        disabled={!r.ready}
        onClick={onClick}
        className={`group relative block aspect-[5/4] w-full overflow-hidden rounded-sm border text-left transition ${
          r.ready ? "border-white/15 hover:border-white/60" : "cursor-not-allowed border-white/5 opacity-45 grayscale"
        }`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={r.portrait} alt={r.name} className="absolute inset-0 h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-105" />
        <div className="absolute inset-0" style={{ background: `linear-gradient(180deg, transparent 45%, ${ELEMENT_COLOUR[r.element]}cc 100%)` }} />
        <div className="absolute inset-x-0 bottom-0 p-3">
          <div className="flex items-center gap-2">
            <span className="font-display text-lg leading-none">{r.name}</span>
            {badge && <BadgeMark badge={badge} />}
            {fought && <span className="text-[10px] text-white/70 tabular-nums">M{masteryOf(progress, r.id).level}</span>}
          </div>
          <div className="mt-1 text-[10px] tracking-[0.2em] text-white/75 uppercase">
            {r.ready ? `${r.element} · ${r.style}` : "Coming soon"}
          </div>
        </div>
        <div className="absolute top-2 left-2 flex gap-1">
          {picked.map((p) => (
            <span key={p} className={`rounded-sm px-1.5 py-0.5 text-[10px] font-semibold ${p === "p1" ? "bg-[#4aa3ff] text-black" : "bg-[#ff4a3d] text-black"}`}>
              {p === "p1" ? "YOU" : "CPU"}
            </span>
          ))}
        </div>
      </button>
      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          className="absolute top-2 right-2 rounded-sm bg-black/55 px-2 py-0.5 text-[10px] tracking-[0.15em] text-white/80 uppercase backdrop-blur hover:bg-black/80 hover:text-white"
        >
          Edit
        </button>
      )}
    </div>
  );
}

function FighterPanel({ entry, label, accent, active, onClick, mirrored }: {
  entry: RosterEntry | undefined; label: string; accent: string; active: boolean; onClick: () => void; mirrored?: boolean;
}) {
  if (!entry) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative flex h-56 w-full max-w-xl overflow-hidden rounded-sm border text-left transition ${mirrored ? "flex-row-reverse text-right" : ""}`}
      style={{ borderColor: active ? accent : "rgba(255,255,255,0.12)", boxShadow: active ? `0 0 0 1px ${accent}55, 0 10px 40px -12px ${accent}66` : undefined }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={entry.portrait} alt={entry.name} className="h-full w-44 object-cover object-top" />
      <div className="flex flex-1 flex-col justify-end gap-2 p-5" style={{ background: `linear-gradient(${mirrored ? "270deg" : "90deg"}, ${ELEMENT_COLOUR[entry.element]}33, transparent)` }}>
        <div className="text-[10px] font-semibold tracking-[0.3em] uppercase" style={{ color: accent }}>{label}</div>
        <div className="font-display text-4xl leading-none">{entry.name}</div>
        <div className="text-[11px] tracking-[0.2em] text-white/70 uppercase">{entry.element} · {entry.style}</div>
        <p className="text-xs leading-relaxed text-white/55">{entry.tagline}</p>
      </div>
    </button>
  );
}
