"use client";

import { useState } from "react";
import { useAccount } from "@/game/account/account";
import { useMyFighters } from "@/game/custom/customRegistry";
import { FEATURES } from "@/game/features";
import { matchActions } from "@/game/match/matchStore";
import { ELEMENT_COLOUR, ROSTER, rosterEntry } from "@/game/match/roster";
import type { RosterEntry } from "@/game/match/roster";
import { CHALLENGES, challengeById } from "@/game/progress/challenges";
import { VICTORY_POSES } from "@/game/progress/poses";
import { masteryOf, playerLevel } from "@/game/progress/progress";
import type { LevelInfo, Progress } from "@/game/progress/progress";
import { progressActions, useProgress } from "@/game/progress/progressStore";
import { LOOK_UNLOCKS, TITLES, badgeFor, equippedOf, howToUnlock, reached } from "@/game/progress/unlocks";
import type { Badge, UnlockAt } from "@/game/progress/unlocks";

const BADGE_COLOUR: Record<Badge, string> = { bronze: "#c98a52", silver: "#cfd6de", gold: "#f1d89a" };

/** The player's level, each fighter's mastery (and what it wears), and the challenges. */
export function ProgressScreen() {
  const { progress } = useProgress();
  const account = useAccount();
  const mine = useMyFighters();
  const [tab, setTab] = useState<"fighters" | "challenges">("fighters");
  const fighters: RosterEntry[] = [
    ...(FEATURES.customFighters ? mine.flatMap((c) => { const r = rosterEntry(c.id); return r ? [r] : []; }) : []),
    ...ROSTER.filter((r) => r.ready),
  ];
  const lv = playerLevel(progress);
  const done = progress.done.length;
  return (
    <div className="absolute inset-0 overflow-y-auto bg-[#0b0d12] text-white">
      <div className="mx-auto flex min-h-full max-w-3xl flex-col gap-7 px-6 py-6">
        <header className="flex items-center justify-between">
          <button type="button" onClick={() => matchActions.goTitle()} className="text-xs tracking-[0.3em] text-white/55 uppercase hover:text-white">
            ← Back
          </button>
          <h1 className="font-display text-2xl tracking-wide">Progress</h1>
          <span className="w-16" />
        </header>

        <section className="border border-white/10 bg-white/[0.03] p-5">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-[10px] tracking-[0.3em] text-[#e3c27a] uppercase">Player level</p>
              <p className="mt-1 font-display text-5xl leading-none">{lv.level}</p>
            </div>
            <div className="text-right text-xs text-white/55">
              <p>{progress.xp.toLocaleString()} experience</p>
              <p>{done} of {CHALLENGES.length} challenges done</p>
            </div>
          </div>
          <Bar info={lv} className="mt-4" />
          {/* What the level opens up, in order: poses (below, per fighter) and the creator's gear and finishes. */}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {[...LOOK_UNLOCKS.map((u) => ({ name: u.name, at: u.at.level })), ...VICTORY_POSES.flatMap((v) => (v.at && "level" in v.at ? [{ name: `${v.name} pose`, at: v.at.level }] : []))]
              .sort((a, b) => a.at - b.at)
              .map((u) => (
                <span key={u.name} className={`border px-2 py-0.5 text-[11px] ${lv.level >= u.at ? "border-[#e3c27a]/50 text-[#f1d89a]" : "border-white/10 text-white/35"}`}>
                  {lv.level >= u.at ? "" : `${u.at} · `}{u.name}
                </span>
              ))}
          </div>
          <p className="mt-3 text-xs leading-relaxed text-white/50">
            Your level unlocks victory poses for every fighter, and new gear and finishes in the creator. Fighting as a fighter raises its mastery, which earns it titles and a badge.
            Nothing here makes anyone stronger: it is all for show.
            {account.status === "guest" && " Kept in this browser; sign in to keep it in your account."}
          </p>
        </section>

        <div className="flex gap-1 border-b border-white/10">
          {(["fighters", "challenges"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`-mb-px border-b-2 px-4 py-2 text-xs tracking-[0.25em] uppercase ${tab === t ? "border-[#e3c27a] text-white" : "border-transparent text-white/50 hover:text-white"}`}
            >
              {t}
            </button>
          ))}
        </div>

        {tab === "fighters" ? (
          <div className="flex flex-col gap-3">
            {fighters.map((r) => <FighterRow key={r.id} r={r} p={progress} />)}
          </div>
        ) : (
          <ChallengeList p={progress} />
        )}
      </div>
    </div>
  );
}

function Bar({ info, className = "" }: { info: LevelInfo; className?: string }) {
  const pct = info.max ? 100 : (100 * info.into) / info.need;
  return (
    <div className={className}>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
        <div className="h-full bg-gradient-to-r from-[#e0a21c] to-[#f1d89a]" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-right text-[11px] text-white/40 tabular-nums">{info.max ? "Top level" : `${info.into} / ${info.need} to the next level`}</p>
    </div>
  );
}

const lockText = (at: UnlockAt) => howToUnlock(at, "challenge" in at ? challengeById(at.challenge)?.name : undefined);

function FighterRow({ r, p }: { r: RosterEntry; p: Progress }) {
  const [open, setOpen] = useState(false);
  const m = masteryOf(p, r.id);
  const badge = badgeFor(p, r.id);
  const rec = p.fighters[r.id];
  const worn = equippedOf(p, r.id, r.element);
  const chosenTitle = p.equipped[r.id]?.title;
  return (
    <div className="border border-white/10 bg-white/[0.02]">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-4 p-3 text-left hover:bg-white/[0.03]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={r.portrait} alt="" className="h-14 w-14 shrink-0 rounded-sm border-2 object-cover object-top" style={{ borderColor: ELEMENT_COLOUR[r.element] }} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className="truncate font-display text-lg">{r.name}</span>
            {badge && <BadgeMark badge={badge} />}
            {worn.title && <span className="truncate text-xs text-[#f1d89a]">{worn.title}</span>}
          </div>
          <div className="text-[11px] text-white/45">
            Mastery {m.level} · {rec ? `${rec.wins} win${rec.wins === 1 ? "" : "s"} in ${rec.fights} fight${rec.fights === 1 ? "" : "s"}` : "not fought yet"}
          </div>
          <Bar info={m} className="mt-1.5" />
        </div>
        <span className="text-xs text-white/40">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div className="grid gap-5 border-t border-white/10 p-4 md:grid-cols-2">
          <div>
            <p className="mb-2 text-[10px] tracking-[0.3em] text-white/55 uppercase">Title</p>
            <div className="flex flex-col gap-1">
              <Choice on={!chosenTitle || !worn.title} onClick={() => progressActions.equip(r.id, { title: undefined })} label="No title" />
              {TITLES.map((t) => {
                const ok = reached(p, r.id, t.at);
                return <Choice key={t.id} on={ok && chosenTitle === t.id} locked={!ok && lockText(t.at)} onClick={() => progressActions.equip(r.id, { title: t.id })} label={t.name(r.element)} />;
              })}
            </div>
          </div>
          <div>
            <p className="mb-2 text-[10px] tracking-[0.3em] text-white/55 uppercase">Victory pose</p>
            <div className="flex flex-col gap-1">
              {VICTORY_POSES.map((v) => {
                const ok = !v.at || reached(p, r.id, v.at);
                return <Choice key={v.id} on={ok && worn.pose === v.id} locked={!ok && v.at && lockText(v.at)} onClick={() => progressActions.equip(r.id, { pose: v.id })} label={v.name} />;
              })}
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-white/40">Played when this fighter wins a round or the match.</p>
          </div>
        </div>
      )}
    </div>
  );
}

function Choice({ label, on, locked, onClick }: { label: string; on: boolean; locked?: string | false; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={!!locked}
      onClick={onClick}
      className={`flex items-center justify-between gap-3 border px-3 py-1.5 text-left text-sm ${
        on ? "border-[#e3c27a] bg-[#e3c27a]/10 text-[#f1d89a]" : locked ? "cursor-default border-white/5 text-white/30" : "border-white/10 hover:border-white/40"
      }`}
    >
      <span>{label}</span>
      {locked && <span className="text-[10px] tracking-wide text-white/35">🔒 {locked}</span>}
    </button>
  );
}

/** A fighter's mastery badge: a small diamond in bronze, silver or gold. */
export function BadgeMark({ badge }: { badge: Badge }) {
  return (
    <span title={`${badge[0].toUpperCase()}${badge.slice(1)} mastery`} className="inline-block h-2.5 w-2.5 shrink-0 rotate-45 border" style={{ background: BADGE_COLOUR[badge], borderColor: BADGE_COLOUR[badge] }} />
  );
}

function ChallengeList({ p }: { p: Progress }) {
  return (
    <div className="flex flex-col gap-2">
      {CHALLENGES.map((c) => {
        const done = p.done.includes(c.id);
        const n = Math.min(c.goal, p.challenges[c.id] ?? 0);
        const title = TITLES.find((t) => "challenge" in t.at && t.at.challenge === c.id);
        return (
          <div key={c.id} className={`border p-3 ${done ? "border-[#e3c27a]/50 bg-[#e3c27a]/5" : "border-white/10 bg-white/[0.02]"}`}>
            <div className="flex items-baseline justify-between gap-3">
              <span className={`font-display text-base ${done ? "text-[#f1d89a]" : ""}`}>{done ? "✓ " : ""}{c.name}</span>
              <span className="text-[11px] whitespace-nowrap text-white/50">+{c.xp} XP{title ? ` · title “${title.name("fire")}”` : ""}</span>
            </div>
            <p className="mt-0.5 text-xs text-white/55">{c.detail}</p>
            {c.goal > 1 && (
              <div className="mt-2 flex items-center gap-3">
                <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full bg-[#e3c27a]" style={{ width: `${(100 * n) / c.goal}%` }} />
                </div>
                <span className="text-[11px] text-white/45 tabular-nums">{n} / {c.goal}</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

