"use client";

import { useEffect, useRef, useState } from "react";
import { DIFFICULTIES, DIFFICULTY_ORDER } from "@/game/match/difficulty";
import { matchActions, useMatch } from "@/game/match/matchStore";
import { ELEMENT_COLOUR, ROSTER, rosterEntry } from "@/game/match/roster";
import type { RosterEntry } from "@/game/match/roster";
import { ARENAS } from "@/game/world/arenas";
import type { ArenaId } from "@/game/world/arenas";
import { useMyFighters } from "@/game/custom/customRegistry";
import { FEATURES } from "@/game/features";
import { masteryOf } from "@/game/progress/progress";
import { useProgress } from "@/game/progress/progressStore";
import { badgeFor } from "@/game/progress/unlocks";
import { BadgeMark } from "./ProgressScreen";

type Step = "p1" | "cpu" | "arena";

const YOU = "#4aa3ff", CPU = "#ff5a4d";
const TITLE: Record<Step, string> = { p1: "Choose your fighter", cpu: "Choose the opponent", arena: "Choose the arena" };

function anyFighter(): RosterEntry {
  const ready = ROSTER.filter((r) => r.ready);
  return ready[Math.floor(Math.random() * ready.length)];
}

/**
 * Three quick choices, each a screen of its own: your fighter, the CPU's, then
 * the arena and how hard the CPU fights. The two fighters stand at the sides
 * all the while, and whoever is under the selection is shown there at once.
 */
export function CharacterSelect() {
  const { setup, intent, error } = useMatch();
  const versus = intent === "versus";
  const [step, setStep] = useState<Step>("p1");
  /** The fighter or arena under the selection (not picked yet). */
  const [hot, setHot] = useState<string | null>(null);
  const start = useRef<HTMLButtonElement>(null);
  const mine = useMyFighters();
  // Load the picked fighters while the rest is chosen, so the fight opens sooner.
  useEffect(() => {
    matchActions.warmFighter(setup.p1);
    if (versus) matchActions.warmFighter(setup.cpu);
  }, [setup.p1, setup.cpu, versus]);

  const steps: Step[] = versus ? ["p1", "cpu", "arena"] : ["p1", "arena"];
  const at = steps.indexOf(step);
  const go = (to: Step) => {
    setHot(null);
    setStep(to);
  };
  const back = () => (at > 0 ? go(steps[at - 1]) : matchActions.goTitle());
  const choose = (r: RosterEntry) => {
    if (!r.ready || step === "arena") return;
    matchActions.setSetup(step === "p1" ? { p1: r.id } : { cpu: r.id });
    go(steps[at + 1]);
  };
  const begin = () => void (versus ? matchActions.startVersus() : matchActions.startTraining());

  const p1 = rosterEntry(step === "p1" && hot ? hot : setup.p1) ?? ROSTER[0];
  const cpu = rosterEntry(step === "cpu" && hot ? hot : setup.cpu) ?? ROSTER[1];
  const arena = ARENAS.find((a) => a.id === (step === "arena" && hot ? hot : setup.arena)) ?? ARENAS[0];
  const picked = step === "cpu" ? setup.cpu : setup.p1;
  const watch = (id: string) => ({ onFocus: () => setHot(id), onMouseEnter: () => setHot(id), onMouseLeave: () => setHot(null) });
  const accent = step === "cpu" ? CPU : YOU;

  return (
    <div className="absolute inset-0 overflow-hidden bg-[#0b0d12] font-ui text-white">
      {/* The arena behind everything: faint while the fighters are chosen, then the picture itself. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img key={arena.id} src={`/arenas/${arena.id}.jpg`} alt="" className={`fade-up absolute inset-0 h-full w-full object-cover transition-[filter] duration-500 ${step === "arena" ? "brightness-75" : "brightness-[0.28] saturate-50"}`} />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(7,9,14,0.75)_0%,rgba(7,9,14,0.05)_24%,rgba(7,9,14,0.35)_44%,rgba(7,9,14,0.9)_100%)]" />

      <Standing entry={p1} who="You" colour={YOU} active={step === "p1"} slim={step === "arena"} />
      {versus && <Standing entry={cpu} who="CPU" colour={CPU} active={step === "cpu"} waiting={step === "p1"} slim={step === "arena"} right />}

      <button type="button" data-pad="back skip" onClick={back} className="absolute top-6 left-[3vw] z-20 bg-black/55 px-4 py-2 text-lg font-semibold text-white/85 transition hover:bg-black/80 hover:text-white">
        Back
      </button>

      <div key={step} className={`pad-room absolute inset-y-0 z-10 flex flex-col items-center gap-5 pt-6 pb-6 max-md:inset-x-3 max-md:top-[36vh] ${step === "arena" ? (versus ? "inset-x-[25vw]" : "right-[12vw] left-[32vw]") : versus ? "inset-x-[32vw]" : "right-[10vw] left-[38vw]"}`}>
        <header className="fade-up shrink-0 text-center">
          <h1 className="font-display text-4xl leading-none font-bold drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)] max-md:text-3xl">{TITLE[step]}</h1>
          <div className="mt-4 flex justify-center gap-3" role="img" aria-label={`Choice ${at + 1} of ${steps.length}`}>
            {steps.map((s, i) => <span key={s} className={`h-2.5 w-2.5 rotate-45 ${i <= at ? "bg-[#f1d89a]" : "bg-white/25"}`} />)}
          </div>
        </header>

        {step !== "arena" ? (
          <div className="fade-up flex min-h-0 w-full flex-1 flex-col gap-4 overflow-y-auto p-2" style={{ animationDelay: "60ms" }}>
            <div className="grid shrink-0 grid-cols-4 gap-2 max-md:grid-cols-3">
              {/* Your own fighters first, then the heroes. */}
              {FEATURES.customFighters && mine.map((c) => {
                const r = rosterEntry(c.id);
                return r ? <Card key={c.id} r={r} accent={accent} start={picked === r.id} onClick={() => choose(r)} onEdit={() => matchActions.goCreator(c.id)} {...watch(r.id)} /> : null;
              })}
              {ROSTER.map((r) => <Card key={r.id} r={r} accent={accent} start={picked === r.id} onClick={() => choose(r)} {...watch(r.id)} />)}
              {step === "cpu" ? <Other sign="?" label="Surprise me" onFocus={() => setHot(null)} onClick={() => choose(anyFighter())} />
                : FEATURES.customFighters && <Other sign="+" label="New fighter" onFocus={() => setHot(null)} onClick={() => matchActions.goCreator()} />}
            </div>
          </div>
        ) : (
          <div className="fade-up flex min-h-0 w-full flex-1 flex-col justify-end gap-4 overflow-y-auto p-2" style={{ animationDelay: "60ms" }}>
            <div className="shrink-0 text-center drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
              <h2 className="font-display text-3xl font-bold">{arena.name}</h2>
              <p className="mx-auto mt-1 min-h-[2.6em] max-w-[34rem] text-lg leading-snug text-balance font-medium text-white/95">{arena.blurb}</p>
            </div>
            <div className="flex shrink-0 flex-wrap justify-center gap-2.5">
              {ARENAS.map((a) => (
                <ArenaCard key={a.id} id={a.id} name={a.name} on={setup.arena === a.id} onClick={() => { matchActions.setSetup({ arena: a.id }); start.current?.focus(); }} {...watch(a.id)} />
              ))}
            </div>
            {versus && (
              <div className="shrink-0">
                <div role="group" aria-label="Difficulty" className="grid grid-cols-4 gap-1.5">
                  {DIFFICULTY_ORDER.map((d) => {
                    const on = setup.difficulty === d;
                    return (
                      <button key={d} type="button" aria-pressed={on} onFocus={() => setHot(null)} onClick={() => matchActions.setSetup({ difficulty: d })} className={`px-2 py-2.5 text-xl leading-none font-semibold transition-colors ${on ? "bg-[#f1d89a] text-[#171106]" : "bg-black/65 text-white/85 hover:bg-black/85 hover:text-white"}`}>
                        {DIFFICULTIES[d].label}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-center text-lg leading-snug font-medium text-white/90 drop-shadow-[0_1px_5px_rgba(0,0,0,0.95)]">{DIFFICULTIES[setup.difficulty].blurb}</p>
              </div>
            )}
            {error && <p role="alert" className="shrink-0 bg-red-950/90 px-4 py-2 text-lg text-red-100">Could not start: {error}</p>}
            <div className="flex shrink-0 items-center justify-center gap-3">
              <button ref={start} type="button" data-pad="start" data-pad-label={versus ? "Fight" : "Train"} onFocus={() => setHot(null)} onClick={begin} className="act px-14 py-3.5 text-[1.7rem] leading-none font-bold">
                {versus ? "Fight" : "Train"}
              </button>
              <button type="button" onFocus={() => setHot(null)} onClick={() => void (versus ? matchActions.startTraining() : matchActions.startVersus())} className="row px-4 py-3 text-lg font-semibold text-white/85">
                {versus ? "Train instead" : "Fight the CPU instead"}
              </button>
            </div>
          </div>
        )}
        {step !== "arena" && error && <p role="alert" className="shrink-0 bg-red-950/90 px-4 py-2 text-lg text-red-100">Could not start: {error}</p>}
      </div>
    </div>
  );
}

type Watch = { onFocus: () => void; onMouseEnter: () => void; onMouseLeave: () => void };

/** One of the two fighters, the height of the screen at its side. */
function Standing({ entry, who, colour, active, waiting, slim, right }: { entry: RosterEntry; who: string; colour: string; active: boolean; waiting?: boolean; slim?: boolean; right?: boolean }) {
  const element = ELEMENT_COLOUR[entry.element];
  return (
    <div
      className={`absolute top-0 h-full transition-[width,opacity,filter] duration-300 ease-out ${slim ? "w-[24vw]" : "w-[33vw]"} max-md:h-[34vh] max-md:w-1/2 ${right ? "right-0" : "left-0"} ${waiting ? "opacity-40 grayscale" : ""}`}
      style={{ clipPath: right ? "polygon(0 0, 100% 0, 100% 100%, 22% 100%)" : "polygon(0 0, 100% 0, 78% 100%, 0 100%)" }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img key={entry.id} src={entry.portrait} alt="" className={`fade-up absolute inset-0 h-full w-full ${entry.custom ? "object-contain p-[4vw]" : "object-cover object-top"}`} />
      <div className="absolute inset-0" style={{ background: `linear-gradient(180deg, transparent 42%, ${element}aa 78%, #0b0d12 112%)` }} />
      {/* (whose turn it is to be chosen: a bright edge in their colour) */}
      <div className="absolute inset-0 transition-opacity duration-300" style={{ opacity: active ? 1 : 0, background: right ? `linear-gradient(to left, transparent 88%, ${colour})` : `linear-gradient(to right, transparent 88%, ${colour})` }} />
      <div className={`absolute bottom-20 w-[68%] drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)] max-md:bottom-3 ${right ? "right-[3vw] text-right" : "left-[3vw]"}`}>
        <p className="inline-block px-2 py-0.5 text-lg leading-tight font-bold text-[#0b0d12]" style={{ background: colour }}>{who}</p>
        <p className="mt-2 font-display text-6xl leading-none font-bold max-md:text-3xl">{entry.name}</p>
        <p className="mt-2 text-xl leading-tight font-semibold">{entry.style}</p>
        {!slim && <p className="mt-1.5 min-h-[5.2em] text-lg leading-snug font-medium text-white/90 max-md:hidden">{entry.tagline}</p>}
      </div>
    </div>
  );
}

function Card({ r, accent, start, onClick, onEdit, ...watch }: { r: RosterEntry; accent: string; start: boolean; onClick: () => void; onEdit?: () => void } & Watch) {
  // Its mastery, once it has fought: the level and its badge.
  const { progress } = useProgress();
  const fought = !!progress.fighters[r.id];
  const badge = badgeFor(progress, r.id);
  return (
    <div className="relative">
      <button
        type="button"
        data-pad={start ? "default" : undefined}
        disabled={!r.ready}
        onClick={onClick}
        {...watch}
        className={`group relative block h-[10.6rem] w-full overflow-hidden bg-[#151923] text-left ${r.ready ? "" : "cursor-not-allowed opacity-45 grayscale"}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={r.portrait} alt="" className={`absolute inset-0 h-full w-full transition-transform duration-300 group-hover:scale-107 group-focus:scale-107 ${r.custom ? "object-contain p-6" : "object-cover object-[50%_8%]"}`} />
        <span className="absolute inset-0" style={{ background: `linear-gradient(180deg, transparent 52%, ${ELEMENT_COLOUR[r.element]} 118%)` }} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/emblems/${r.element}.svg`} alt={r.element} className="absolute top-1.5 right-1.5 h-6 w-6 drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]" />
        <span className="absolute inset-x-2.5 bottom-1.5 flex items-center gap-2 text-2xl leading-tight font-bold drop-shadow-[0_1px_5px_rgba(0,0,0,0.9)]">
          {r.name}
          {badge && <BadgeMark badge={badge} />}
          {fought && <span className="ml-auto text-base font-semibold tabular-nums" title="Mastery level">{masteryOf(progress, r.id).level}</span>}
          {!r.ready && <span className="text-base">Coming soon</span>}
        </span>
        {start && <span className="absolute inset-0" style={{ boxShadow: `inset 0 0 0 0.2rem ${accent}` }} />}
      </button>
      {onEdit && (
        <button type="button" onClick={onEdit} className="absolute top-1.5 left-1.5 bg-black/75 px-2.5 py-0.5 text-base font-semibold text-white/90 hover:bg-black hover:text-white">
          Edit
        </button>
      )}
    </div>
  );
}

/** The last card: not a fighter, but a way to get one. */
function Other({ sign, label, onClick, onFocus }: { sign: string; label: string; onClick: () => void; onFocus: () => void }) {
  return (
    <button type="button" onClick={onClick} onFocus={onFocus} className="grid h-[10.6rem] place-items-center bg-black/50 text-center text-lg leading-tight font-semibold text-white/85 transition hover:bg-black/75 hover:text-white focus:bg-black/75">
      <span><span className="mb-1 block font-display text-5xl leading-none text-[#f1d89a]">{sign}</span>{label}</span>
    </button>
  );
}

function ArenaCard({ id, name, on, onClick, ...watch }: { id: ArenaId; name: string; on: boolean; onClick: () => void } & Watch) {
  return (
    <button type="button" data-pad={on ? "default" : undefined} aria-pressed={on} aria-label={name} onClick={onClick} {...watch} className="relative h-[5.1rem] w-[8.8rem] overflow-hidden bg-black shadow-[0_0.2rem_1rem_rgba(0,0,0,0.6)] transition hover:brightness-115">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/arenas/${id}.jpg`} alt="" className="h-full w-full object-cover" />
      <span className="absolute inset-0" style={{ boxShadow: on ? "inset 0 0 0 0.2rem #f1d89a" : "inset 0 0 0 0.08rem rgba(255,255,255,0.3)" }} />
    </button>
  );
}
