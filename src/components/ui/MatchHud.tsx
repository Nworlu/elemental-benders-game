"use client";

import { useEffect, useState } from "react";
import { allFighters } from "@/game/fighters/fighter";
import { DIFFICULTIES } from "@/game/match/difficulty";
import { useMoment } from "@/game/camera/moments";
import { WINS_NEEDED, matchActions, useMatch } from "@/game/match/matchStore";
import { useNet } from "@/game/net/net";
import { ELEMENT_COLOUR, rosterEntry } from "@/game/match/roster";
import { MatchRewards } from "./MatchRewards";
import { BadgeMark } from "./ProgressScreen";
import { useProgress } from "@/game/progress/progressStore";
import { badgeFor, equippedOf } from "@/game/progress/unlocks";
import type { Badge } from "@/game/progress/unlocks";

type Bars = { p1: number; cpu: number; p1Meter: number; cpuMeter: number };

/** Health bars, the round timer, round wins, the big banners, and the result. */
export function MatchHud() {
  const match = useMatch();
  const { setup, wins, timeLeft, round, banner, phase, result, online, story, locked } = match;
  const paused = !locked && phase !== "over"; // the pause menu is up
  const casting = useMoment()?.kind === "ultimate"; // (an ultimate has the screen)
  const net = useNet();
  // Online: how the two are linked (straight to each other, or relayed) and the round trip.
  const foeTag = online
    ? `Online${net.link === "relay" ? ", relayed" : net.link === "direct" ? ", direct" : ""}${net.ping !== null ? `, ${net.ping} ms` : ""}`
    : `CPU, ${DIFFICULTIES[setup.difficulty].label}`;
  const [bars, setBars] = useState<Bars>({ p1: 1, cpu: 1, p1Meter: 0, cpuMeter: 0 });

  // Health changes every hit: sample it about 15 times a second.
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      if (t - last < 66) return;
      last = t;
      const list = allFighters();
      const p1 = list.find((f) => f.human);
      const cpu = list.find((f) => !f.human);
      if (!p1 || !cpu) return;
      const meter = (f: typeof p1) => {
        const u = f.kit.slots.ultimate;
        return u ? Math.min(1, f.combat.special / u.maxCharge) : 0;
      };
      const next = {
        p1: p1.health.current / p1.health.max,
        cpu: cpu.health.current / cpu.health.max,
        p1Meter: Math.round(meter(p1) * 40) / 40,
        cpuMeter: Math.round(meter(cpu) * 40) / 40,
      };
      setBars((b) => (b.p1 === next.p1 && b.cpu === next.cpu && b.p1Meter === next.p1Meter && b.cpuMeter === next.cpuMeter ? b : next));
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const p1 = rosterEntry(setup.p1);
  const cpu = rosterEntry(setup.cpu);
  // What each wears: the player's own title and badge, and online the other player's title.
  const { progress } = useProgress();
  const myTitle = p1 ? equippedOf(progress, p1.id, p1.element).title : null;
  const myBadge = p1 ? badgeFor(progress, p1.id) : null;
  const theirTitle = online ? net.remoteWear.title : null;
  const toneColour = banner?.tone === "win" ? "#f1d89a" : banner?.tone === "lose" ? "#ff8a80" : "#ffffff";

  return (
    <div className="pointer-events-none absolute inset-0 select-none text-white">
      {/* Top bar: you on the left, the CPU on the right, the clock between, on a shade that keeps it readable against any sky. */}
      <div className={`transition-opacity duration-200 ${locked ? (casting ? "opacity-0" : "") : "hidden"}`}>
      <div className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-[#05070c]/80 to-transparent" />
      <div className="absolute inset-x-0 top-0 flex items-start justify-center gap-2 px-[2.5vw] pt-4">
        <SideBar name={p1?.name ?? "You"} title={myTitle} badge={myBadge} tag="You" portrait={p1?.portrait} colour={p1 ? ELEMENT_COLOUR[p1.element] : "#888"} health={bars.p1} meter={bars.p1Meter} wins={wins.p1} />
        <div className="flex w-28 shrink-0 flex-col items-center font-ui">
          <div className="relative grid h-[5.4rem] w-[5.4rem] place-items-center">
            <span className="absolute h-[3.8rem] w-[3.8rem] rotate-45 bg-[#0b0d12]/90 shadow-[inset_0_0_0_0.14rem_#e3c27a,0_0_1.2rem_rgba(0,0,0,0.7)]" />
            <span className={`relative text-[2.5rem] leading-none font-bold tabular-nums ${timeLeft <= 10 ? "text-[#ff8a80]" : ""}`}>{timeLeft}</span>
          </div>
          <div className="mt-0.5 text-lg leading-none font-semibold drop-shadow-[0_1px_4px_rgba(0,0,0,1)]">Round {round}</div>
        </div>
        <SideBar name={cpu?.name ?? "CPU"} title={theirTitle} tag={foeTag} portrait={cpu?.portrait} colour={cpu ? ELEMENT_COLOUR[cpu.element] : "#888"} health={bars.cpu} meter={bars.cpuMeter} wins={wins.cpu} mirrored />
      </div>
      </div>

      {/* Online: the connection dropped, and is being brought back (the match waits). */}
      {online && net.status === "reconnecting" && (
        <div className="absolute inset-x-0 top-[22%] flex justify-center">
          <div className="flex items-center gap-3 bg-[#0b0d12]/92 px-6 py-4 font-ui text-xl font-medium text-amber-100">
            <span className="h-2 w-2 animate-pulse rounded-full bg-amber-300" />
            Reconnecting to the other player… the match is paused.
          </div>
        </div>
      )}

      {/* Round banners. (A knockout's stands low, clear of the fall and the winner above it.) */}
      {banner && phase !== "over" && !paused && !casting && (
        <div key={banner.text + round} className={`absolute ${phase === "ko" ? "bottom-[9vh] left-[6vw]" : "inset-x-0 top-[24%] text-center"}`}>
          <div className="banner-in font-display text-8xl font-bold tracking-[0.08em] drop-shadow-[0_4px_18px_rgba(0,0,0,0.75)] max-md:text-5xl" style={{ color: toneColour }}>
            {banner.text}
          </div>
          {banner.sub && <div className="fade-up mt-3 font-ui text-2xl font-semibold drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">{banner.sub}</div>}
        </div>
      )}

      {/* The result. */}
      {phase === "over" && result && (
        <div className="pointer-events-auto absolute inset-0 grid place-items-center bg-[linear-gradient(180deg,rgba(7,9,14,0.62),rgba(7,9,14,0.93))]">
          <div className="fade-up pad-room flex max-h-screen w-full flex-col items-center gap-4 overflow-y-auto py-6 text-center font-ui">
            <div className="text-2xl font-semibold tabular-nums">
              {wins.p1} – {wins.cpu}
            </div>
            <div className="banner-in font-display text-8xl leading-none font-bold tracking-[0.06em] max-md:text-6xl" style={{ color: toneColour }}>
              {result === "win" ? "Victory" : result === "lose" ? "Defeat" : "Draw"}
            </div>
            <p className="max-w-xl text-xl font-medium text-white/85">
              {online
                ? result === "win" ? "You won the match." : result === "lose" ? "Your opponent won this one." : "Neither of you could finish it."
                : result === "win"
                  ? `You beat ${cpu?.name ?? "the CPU"} on ${DIFFICULTIES[setup.difficulty].label}.`
                  : result === "lose"
                    ? `${cpu?.name ?? "The CPU"} wins this one. Try again, or try an easier difficulty.`
                    : "Neither of you could finish it."}
            </p>
            <MatchRewards fighterName={p1?.name ?? "Fighter"} />
            {story ? (
              <div className="mt-2 flex gap-3">
                {result === "win" ? (
                  <button type="button" data-pad="default" onClick={() => matchActions.goStory()} className="act px-10 py-3.5 text-2xl leading-none font-bold">
                    Continue the story
                  </button>
                ) : (
                  <button type="button" data-pad="default" onClick={() => { matchActions.rematch(); matchActions.play(); }} className="act px-10 py-3.5 text-2xl leading-none font-bold">
                    Try again
                  </button>
                )}
                <button type="button" data-pad="back" data-pad-label="Story" onClick={() => matchActions.goStory()} className="row px-5 py-3.5 text-xl leading-none font-semibold text-white/85">
                  Back to the story
                </button>
              </div>
            ) : (
            <div className="mt-2 flex gap-3">
              {online?.role === "guest" ? (
                <span className="self-center px-4 text-xl text-white/80">The host can start a rematch</span>
              ) : (
              <button
                type="button"
                data-pad="default"
                onClick={() => {
                  matchActions.rematch();
                  matchActions.play();
                }}
                className="act px-10 py-3.5 text-2xl leading-none font-bold"
              >
                Rematch
              </button>
              )}
              <button type="button" data-pad="back" data-pad-label={online ? "Leave" : "Change fighters"} onClick={() => (online ? matchActions.goOnline() : matchActions.goSelect("versus"))} className="row px-5 py-3.5 text-xl leading-none font-semibold text-white/85">
                Change fighters
              </button>
              <button type="button" onClick={() => matchActions.goTitle()} className="row px-5 py-3.5 text-xl leading-none font-semibold text-white/85">
                Main menu
              </button>
            </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function SideBar({ name, title, badge, tag, portrait, colour, health, meter, wins, mirrored }: {
  name: string; title?: string | null; badge?: Badge | null; tag: string; portrait?: string; colour: string; health: number; meter: number; wins: number; mirrored?: boolean;
}) {
  const low = health < 0.25;
  // The bars lean away from the clock; health drains from there toward the portrait.
  const lean = mirrored ? "skew-x-[24deg]" : "-skew-x-[24deg]";
  const from = mirrored ? "right-0" : "left-0";
  return (
    <div className={`flex min-w-0 flex-1 items-start gap-4 font-ui ${mirrored ? "flex-row-reverse" : ""}`}>
      {portrait && (
        <div className="h-[5.6rem] w-[5rem] shrink-0 p-[0.16rem] max-md:hidden" style={{ background: colour, clipPath: mirrored ? CUT_RIGHT : CUT_LEFT }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={portrait} alt="" className="h-full w-full bg-[#0b0d12] object-cover object-top" style={{ clipPath: mirrored ? CUT_RIGHT : CUT_LEFT }} />
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className={`flex items-baseline justify-between gap-3 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)] ${mirrored ? "flex-row-reverse" : ""}`}>
          <span className={`flex min-w-0 items-baseline gap-2.5 ${mirrored ? "flex-row-reverse" : ""}`}>
            <span className="truncate font-display text-[1.9rem] leading-none font-bold">{name}</span>
            {badge && <BadgeMark badge={badge} />}
            {title && <span className="truncate text-base font-semibold text-[#f6d98a]">{title}</span>}
          </span>
          <span className="shrink-0 text-lg leading-none font-semibold text-white/85">{tag}</span>
        </div>
        <div className={`relative h-[1.5rem] overflow-hidden bg-black/75 shadow-[0_0_0_0.12rem_rgba(255,255,255,0.75),0_0.2rem_1rem_rgba(0,0,0,0.6)] ${lean}`}>
          <div className={`health-trail absolute inset-y-0 bg-[#ff6b57] ${from}`} style={{ width: `${health * 100}%` }} />
          <div
            className={`health-fill absolute inset-y-0 ${from} ${low ? "animate-pulse" : ""}`}
            style={{ width: `${health * 100}%`, background: low ? "linear-gradient(180deg,#ff9a7a,#d3281a)" : "linear-gradient(180deg,#fff0b0 0%,#f2c648 45%,#cf8d14 100%)" }}
          />
        </div>
        <div className={`flex items-center gap-4 ${mirrored ? "flex-row-reverse pl-1 pr-3" : "pl-3 pr-1"}`}>
          {/* The ultimate meter. */}
          <div className={`relative h-[0.65rem] flex-1 overflow-hidden bg-black/70 shadow-[0_0_0_0.08rem_rgba(255,255,255,0.35)] ${lean}`}>
            <div className={`absolute inset-y-0 ${from} ${meter >= 1 ? "animate-pulse" : ""}`} style={{ width: `${meter * 100}%`, background: `linear-gradient(180deg, color-mix(in srgb, ${colour} 55%, white), ${colour})` }} />
          </div>
          {/* Rounds won. */}
          <div className={`flex gap-2 ${mirrored ? "flex-row-reverse" : ""}`}>
            {Array.from({ length: WINS_NEEDED }, (_, i) => (
              <span key={i} className={`h-3.5 w-3.5 rotate-45 border-[0.13rem] ${i < wins ? "border-[#fff0c0] bg-[#e3a84a] shadow-[0_0_0.7rem_#e3a84a]" : "border-white/70 bg-black/60"}`} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** A portrait with two corners cut, leaning the way its bars do. */
const CUT_LEFT = "polygon(0 0, 100% 0, 100% 78%, 78% 100%, 0 100%)";
const CUT_RIGHT = "polygon(0 0, 100% 0, 100% 100%, 22% 100%, 0 78%)";
