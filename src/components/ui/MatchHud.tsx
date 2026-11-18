"use client";

import { useEffect, useState } from "react";
import { allFighters } from "@/game/fighters/fighter";
import { DIFFICULTIES } from "@/game/match/difficulty";
import { WINS_NEEDED, matchActions, useMatch } from "@/game/match/matchStore";
import { useNet } from "@/game/net/net";
import { ELEMENT_COLOUR, rosterEntry } from "@/game/match/roster";
import { MatchRewards } from "./MatchRewards";
import { chapterById, speakerName } from "@/game/story/chapters";
import { BadgeMark } from "./ProgressScreen";
import { useProgress } from "@/game/progress/progressStore";
import { badgeFor, equippedOf } from "@/game/progress/unlocks";
import type { Badge } from "@/game/progress/unlocks";

type Bars = { p1: number; cpu: number; p1Meter: number; cpuMeter: number };

/** Health bars, the round timer, round wins, the big banners, and the result. */
export function MatchHud() {
  const match = useMatch();
  const { setup, wins, timeLeft, round, banner, phase, result, online, story } = match;
  const net = useNet();
  // Online: how the two are linked (straight to each other, or relayed) and the round trip.
  const foeTag = online
    ? `Online${net.link === "relay" ? " · relayed" : net.link === "direct" ? " · direct" : ""}${net.ping !== null ? ` · ${net.ping} ms` : ""}`
    : `CPU · ${DIFFICULTIES[setup.difficulty].label}`;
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
      {/* Top bar: you on the left, the CPU on the right, the clock between. */}
      <div className="absolute inset-x-0 top-0 flex items-start justify-center gap-4 px-4 pt-3">
        <SideBar name={p1?.name ?? "You"} title={myTitle} badge={myBadge} tag="YOU" portrait={p1?.portrait} colour={p1 ? ELEMENT_COLOUR[p1.element] : "#888"} health={bars.p1} meter={bars.p1Meter} wins={wins.p1} />
        <div className="flex w-20 shrink-0 flex-col items-center">
          <div className="font-display text-4xl leading-none tabular-nums drop-shadow-[0_2px_6px_rgba(0,0,0,0.7)]">{timeLeft}</div>
          <div className="mt-1 text-[10px] tracking-[0.25em] text-white/70 uppercase">Round {round}</div>
        </div>
        <SideBar name={cpu?.name ?? "CPU"} title={theirTitle} tag={foeTag} portrait={cpu?.portrait} colour={cpu ? ELEMENT_COLOUR[cpu.element] : "#888"} health={bars.cpu} meter={bars.cpuMeter} wins={wins.cpu} mirrored />
      </div>

      {/* Online: the connection dropped, and is being brought back (the match waits). */}
      {online && net.status === "reconnecting" && (
        <div className="absolute inset-x-0 top-[22%] flex justify-center">
          <div className="flex items-center gap-3 rounded-sm border border-amber-300/40 bg-black/70 px-5 py-3 text-sm text-amber-100 backdrop-blur">
            <span className="h-2 w-2 animate-pulse rounded-full bg-amber-300" />
            Reconnecting to the other player… the match is paused.
          </div>
        </div>
      )}

      {/* Round banners. */}
      {banner && phase !== "over" && (
        <div key={banner.text + round} className="absolute inset-x-0 top-[34%] text-center">
          <div className="banner-in font-display text-7xl font-bold tracking-[0.08em] uppercase drop-shadow-[0_4px_18px_rgba(0,0,0,0.75)] max-md:text-5xl" style={{ color: toneColour }}>
            {banner.text}
          </div>
          {banner.sub && <div className="fade-up mt-3 text-sm tracking-[0.3em] text-white/80 uppercase">{banner.sub}</div>}
        </div>
      )}

      {/* The result. */}
      {phase === "over" && result && (
        <div className="pointer-events-auto absolute inset-0 grid place-items-center bg-black/55 backdrop-blur-[2px]">
          <div className="fade-up flex max-h-full flex-col items-center gap-5 overflow-y-auto py-6 text-center">
            <div className="text-xs tracking-[0.4em] text-white/60 uppercase">
              {wins.p1} – {wins.cpu}
            </div>
            <div className="banner-in font-display text-8xl font-bold tracking-[0.06em] uppercase max-md:text-6xl" style={{ color: toneColour }}>
              {result === "win" ? "Victory" : result === "lose" ? "Defeat" : "Draw"}
            </div>
            <p className="max-w-sm text-sm text-white/65">
              {online
                ? result === "win" ? "You won the match." : result === "lose" ? "Your opponent won this one." : "Neither of you could finish it."
                : result === "win"
                  ? `You beat ${cpu?.name ?? "the CPU"} on ${DIFFICULTIES[setup.difficulty].label}.`
                  : result === "lose"
                    ? `${cpu?.name ?? "The CPU"} wins this one. Try again, or try an easier difficulty.`
                    : "Neither of you could finish it."}
            </p>
            {/* A story fight won: the master's word. */}
            {story && result === "win" && <StoryAfter chapter={story.chapter} fight={story.fight} opponentName={cpu?.name ?? "Master"} />}
            <MatchRewards fighterName={p1?.name ?? "Fighter"} />
            {story ? (
              <div className="mt-2 flex gap-3">
                {result === "win" ? (
                  <button type="button" onClick={() => matchActions.goStory()} className="border border-[#e3c27a] bg-[#e3c27a] px-8 py-3 font-display tracking-widest text-[#14110a] hover:bg-[#f1d89a]">
                    Continue the story
                  </button>
                ) : (
                  <button type="button" onClick={() => { matchActions.rematch(); matchActions.play(); }} className="border border-[#e3c27a] bg-[#e3c27a] px-8 py-3 font-display tracking-widest text-[#14110a] hover:bg-[#f1d89a]">
                    Try again
                  </button>
                )}
                <button type="button" onClick={() => matchActions.goStory()} className="border border-white/25 px-6 py-3 text-xs tracking-[0.25em] uppercase hover:border-white/70">
                  Back to the story
                </button>
              </div>
            ) : (
            <div className="mt-2 flex gap-3">
              {online?.role === "guest" ? (
                <span className="self-center px-4 text-xs tracking-[0.2em] text-white/55 uppercase">The host can start a rematch</span>
              ) : (
              <button
                type="button"
                onClick={() => {
                  matchActions.rematch();
                  matchActions.play();
                }}
                className="border border-[#e3c27a] bg-[#e3c27a] px-8 py-3 font-display tracking-widest text-[#14110a] hover:bg-[#f1d89a]"
              >
                Rematch
              </button>
              )}
              <button type="button" onClick={() => (online ? matchActions.goOnline() : matchActions.goSelect("versus"))} className="border border-white/25 px-6 py-3 text-xs tracking-[0.25em] uppercase hover:border-white/70">
                Change fighters
              </button>
              <button type="button" onClick={() => matchActions.goTitle()} className="border border-white/25 px-6 py-3 text-xs tracking-[0.25em] uppercase hover:border-white/70">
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

/** After a story fight is won: what the master (or the narrator) says. */
function StoryAfter({ chapter, fight, opponentName }: { chapter: string; fight: number; opponentName: string }) {
  const f = chapterById(chapter)?.fights[fight];
  if (!f) return null;
  return (
    <div className="fade-up w-[min(92vw,520px)] space-y-2 border-l-2 border-[#e3c27a]/60 bg-black/40 px-5 py-3 text-left">
      {f.after.map((l, i) => (
        <p key={i} className={`text-sm leading-relaxed ${l.speaker === "Narrator" ? "text-white/65 italic" : "text-white/90"}`}>
          {l.speaker !== "Narrator" && <span className="mr-2 font-display text-[#f1d89a]">{speakerName(l, opponentName)}</span>}
          {l.text}
        </p>
      ))}
    </div>
  );
}

function SideBar({ name, title, badge, tag, portrait, colour, health, meter, wins, mirrored }: {
  name: string; title?: string | null; badge?: Badge | null; tag: string; portrait?: string; colour: string; health: number; meter: number; wins: number; mirrored?: boolean;
}) {
  const low = health < 0.25;
  return (
    <div className={`flex w-[min(40vw,460px)] items-center gap-3 ${mirrored ? "flex-row-reverse" : ""}`}>
      {portrait && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={portrait} alt="" className="h-14 w-14 shrink-0 rounded-sm border-2 object-cover object-top" style={{ borderColor: colour }} />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className={`flex items-baseline justify-between gap-2 ${mirrored ? "flex-row-reverse" : ""}`}>
          <span className={`flex min-w-0 items-baseline gap-2 ${mirrored ? "flex-row-reverse" : ""}`}>
            <span className="truncate font-display text-lg leading-none drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]">{name}</span>
            {badge && <BadgeMark badge={badge} />}
            {title && <span className="truncate text-[11px] text-[#f1d89a] drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]">{title}</span>}
          </span>
          <span className="text-[10px] tracking-[0.2em] text-white/70 uppercase">{tag}</span>
        </div>
        {/* Health drains from the inside edge toward the portrait. */}
        <div className="relative h-4 overflow-hidden rounded-[2px] border border-black/70 bg-black/60">
          <div className={`health-trail absolute inset-y-0 bg-white/70 ${mirrored ? "right-0" : "left-0"}`} style={{ width: `${health * 100}%` }} />
          <div
            className={`health-fill absolute inset-y-0 ${mirrored ? "right-0" : "left-0"}`}
            style={{ width: `${health * 100}%`, background: low ? "linear-gradient(180deg,#ff8a6a,#c8281c)" : "linear-gradient(180deg,#ffe58a,#e0a21c)" }}
          />
        </div>
        <div className={`flex items-center gap-2 ${mirrored ? "flex-row-reverse" : ""}`}>
          {/* The ultimate meter. */}
          <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-black/50">
            <div className={`absolute inset-y-0 ${mirrored ? "right-0" : "left-0"} ${meter >= 1 ? "animate-pulse" : ""}`} style={{ width: `${meter * 100}%`, background: colour }} />
          </div>
          {/* Rounds won. */}
          <div className={`flex gap-1 ${mirrored ? "flex-row-reverse" : ""}`}>
            {Array.from({ length: WINS_NEEDED }, (_, i) => (
              <span key={i} className={`h-2.5 w-2.5 rotate-45 border ${i < wins ? "border-[#f1d89a] bg-[#e3c27a]" : "border-white/40 bg-black/40"}`} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
