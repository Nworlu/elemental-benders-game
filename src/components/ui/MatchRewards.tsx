"use client";

import { useEffect } from "react";
import { useProgress } from "@/game/progress/progressStore";
import { sfxSting } from "@/game/audio/audio";
import { useAccount } from "@/game/account/account";
import { matchActions } from "@/game/match/matchStore";
import type { LevelInfo } from "@/game/progress/progress";

/** What the match earned: experience line by line, the player's level and the fighter's mastery, challenges done, and anything unlocked. */
export function MatchRewards({ fighterName }: { fighterName: string }) {
  const { lastReward: r, saved } = useProgress();
  const account = useAccount();
  // A level gained: a rising run of notes, a moment after the result's own sting.
  const levelledUp = !!r && r.player.after.level > r.player.before.level;
  useEffect(() => {
    if (!levelledUp) return;
    const t = setTimeout(() => sfxSting("level"), 1300);
    return () => clearTimeout(t);
  }, [levelledUp, r]);
  if (!r) return null;
  return (
    <div className="fade-up w-[min(92vw,440px)] border border-white/12 bg-black/45 px-5 py-4 text-left">
      <div className="flex items-baseline justify-between">
        <span className="text-[10px] tracking-[0.3em] text-white/55 uppercase">Experience</span>
        <span className="font-display text-2xl text-[#f1d89a] tabular-nums">+{r.total}</span>
      </div>
      <ul className="mt-2 space-y-0.5 text-xs text-white/70">
        {r.lines.map((l) => (
          <li key={l.label} className="flex justify-between"><span>{l.label}</span><span className="tabular-nums">+{l.xp}</span></li>
        ))}
        {r.completed.map((c) => (
          <li key={c.id} className="flex justify-between text-[#f1d89a]"><span>Challenge done: {c.name}</span><span className="tabular-nums">+{c.xp}</span></li>
        ))}
      </ul>
      <div className="mt-4 space-y-3">
        <LevelBar label="Player level" before={r.player.before} after={r.player.after} />
        <LevelBar label={`${fighterName} mastery`} before={r.mastery.before} after={r.mastery.after} />
      </div>
      {r.unlocked.length > 0 && (
        <div className="mt-4">
          <div className="text-[10px] tracking-[0.3em] text-white/55 uppercase">Unlocked</div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {r.unlocked.map((u) => (
              <span key={u} className="border border-[#e3c27a]/60 bg-[#e3c27a]/10 px-2 py-0.5 text-[11px] text-[#f1d89a]">{u}</span>
            ))}
          </div>
          <div className="mt-1.5 text-[11px] text-white/45">Put them on from Progress on the main menu.</div>
        </div>
      )}
      {/* A guest's progress lasts this visit only: signing in now keeps it. */}
      {!saved && account.status !== "off" && (
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/10 pt-3">
          <span className="text-xs text-white/60">Not saved: you are playing as a guest.</span>
          <button type="button" onClick={() => matchActions.goAccount()} className="shrink-0 border border-[#e3c27a]/70 px-3 py-1.5 text-[11px] tracking-[0.15em] text-[#f1d89a] uppercase hover:bg-[#e3c27a]/10">
            Sign in to keep it
          </button>
        </div>
      )}
    </div>
  );
}

function LevelBar({ label, before, after }: { label: string; before: LevelInfo; after: LevelInfo }) {
  const up = after.level > before.level;
  const pct = after.max ? 100 : (100 * after.into) / after.need;
  return (
    <div>
      <div className="flex items-baseline justify-between text-xs">
        <span className="text-white/75">{label} <span className="font-display text-base text-white">{after.level}</span></span>
        {up ? (
          <span className="banner-in text-[11px] tracking-[0.2em] text-[#f1d89a] uppercase">Level up!</span>
        ) : (
          <span className="text-[11px] text-white/45 tabular-nums">{after.max ? "Top level" : `${after.into} / ${after.need}`}</span>
        )}
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
        <div className="h-full bg-gradient-to-r from-[#e0a21c] to-[#f1d89a] transition-[width] duration-700" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
