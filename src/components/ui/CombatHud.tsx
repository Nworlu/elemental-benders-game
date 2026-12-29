"use client";

import { useEffect, useMemo, useState } from "react";
import { remainingMs } from "@/game/core/cooldowns";
import { humanFighter } from "@/game/fighters/fighter";
import { MoveList } from "./MoveList";
import { useMatch } from "@/game/match/matchStore";
import { usePrompts } from "@/game/input/device";
import { useKit } from "@/game/data/kitStore";

type Slot = {
  key: string;
  name: string;
  /** The move whose cooldown the slot shows. */
  id: string;
  cooldownMs: number;
  /** An ultimate shows its charge meter instead of a cooldown. */
  ultimate?: { max: number };
};

// Crosshair (free aim), the ability bar and the flight tank, all built from
// the active kit, so a different character shows their own moves. The combat
// state changes every frame, so it is sampled at about 15 Hz and React state
// changes only when something actually moves.
/** What the Q shots are called for each element (fire throws flames, water freezes ice, ...). */
const SHOT_LABEL: Record<string, string> = { fire: "Flame Shots", water: "Ice Shots", earth: "Stone Shots", air: "Air Blasts" };

export function CombatHud({ showName = true }: { showName?: boolean }) {
  const kit = useKit();
  const label = usePrompts();

  const slots = useMemo<Slot[]>(() => {
    const out: Slot[] = [];
    const last = <T extends { id: string; name: string; cooldownMs: number }>(c?: readonly T[]) => (c && c.length ? c[c.length - 1] : undefined);
    const chain = (key: string, c?: readonly { id: string; name: string; cooldownMs: number }[], label?: string) => {
      const m = last(c);
      if (m) out.push({ key, name: label ?? m.name, id: m.id, cooldownMs: m.cooldownMs });
    };
    chain("LMB", kit.slots.light, "Combo");
    chain("RMB", kit.slots.heavy, "Heavy");
    chain("Q", kit.slots.shot, (kit.comboNames.shot && kit.characterId.startsWith("c-") ? kit.comboNames.shot : SHOT_LABEL[kit.element]));
    const sp = kit.slots.special;
    if (sp) out.push({ key: "E", name: sp.name, id: sp.id, cooldownMs: sp.cooldownMs });
    const ev = kit.slots.evade;
    if (ev) out.push({ key: "C", name: ev.name, id: ev.id, cooldownMs: ev.cooldownMs });
    const bend = kit.slots.bend;
    if (bend) out.push({ key: "X", name: bend.name, id: bend.id, cooldownMs: bend.cooldownMs });
    out.push({ key: "V", name: "Parry / Guard", id: "__parry", cooldownMs: 0 });
    out.push({ key: "G", name: kit.element === "earth" ? "Stone Armour" : "Shield", id: "__shield", cooldownMs: 0 });
    const ult = kit.slots.ultimate;
    if (ult) out.push({ key: "R", name: ult.name, id: ult.id, cooldownMs: 0, ultimate: { max: ult.maxCharge } });
    return out;
  }, [kit]);

  const [cool, setCool] = useState<number[]>([]);
  const [fuel, setFuel] = useState(1);
  const [water, setWater] = useState(1);
  const [dry, setDry] = useState(false);
  const [guard, setGuard] = useState(1);
  /** The move being performed, shown by name as it happens (and a counter so the same move shows again). */
  const [callout, setCallout] = useState<{ name: string; hit: number; seq: number } | null>(null);
  /** M shows the move list without pausing. */
  const [showMoves, setShowMoves] = useState(false);
  const { locked, online } = useMatch(); // paused: the pause menu has its own move list
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "KeyM" && !e.repeat) setShowMoves((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const [guarding, setGuarding] = useState(false);

  useEffect(() => {
    let raf = 0;
    let last = 0;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      if (t - last < 66) return;
      last = t;
      const now = performance.now();
      const combat = humanFighter()?.combat;
      if (!combat) return;
      const next = slots.map((s) => {
        if (s.ultimate) return Math.round((1 - Math.min(1, combat.special / s.ultimate.max)) * 50) / 50; // empty fraction
        const left = remainingMs(combat.cooldowns, s.id, now);
        return s.cooldownMs > 0 ? Math.round((left / s.cooldownMs) * 50) / 50 : 0;
      });
      setCool((prev) => (prev.length === next.length && prev.every((v, i) => v === next[i]) ? prev : next));
      setFuel(Math.round(combat.fuel * 50) / 50);
      setWater(Math.round(combat.water * 50) / 50);
      setDry(now - combat.dryAt < 500);
      setGuard(Math.round(combat.guard * 40) / 40);
      const act = combat.actionId ? kit.abilities.get(combat.actionId) : undefined;
      if (act) {
        // A combo's move shows under the combo's name and which hit of it this is ("Phoenix Fang ×3");
        // anything else (a special, the evade, the ultimate) under its own name.
        const inCombo = combat.comboActionSeq === combat.actionSeq && combat.comboChain;
        const comboName = inCombo ? kit.comboNames?.[combat.comboChain as keyof typeof kit.comboNames] : undefined;
        const name = comboName ?? act.name;
        const hit = comboName ? combat.comboStep + 1 : 0;
        setCallout((c) => (c && c.seq === combat.actionSeq ? c : { name, hit, seq: combat.actionSeq }));
      }
      setGuarding(combat.guardMode !== "none");
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [slots, kit]);

  return (
    <div className="pointer-events-none absolute inset-0 select-none">
      {showName && (
        <div className="absolute left-3 top-3 rounded-md bg-black/45 px-3 py-1.5 text-xs text-white">
          <span className="font-semibold">{kit.name}</span>
          <span className="opacity-70"> · {kit.styleName}</span>
        </div>
      )}
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
        <div className="h-1.5 w-1.5 rounded-full bg-white/90 shadow-[0_0_0_1px_rgba(0,0,0,0.6)]" />
      </div>
      {kit.element === "water" && (
        <div className="absolute bottom-24 left-1/2 w-44 -translate-x-1/2">
          <div className={`h-1.5 overflow-hidden rounded-full border bg-black/50 ${dry ? "border-red-400" : "border-black/60"}`}>
            <div className="h-full bg-gradient-to-r from-sky-700 to-cyan-300" style={{ width: `${water * 100}%` }} />
          </div>
          <div className={`mt-0.5 text-center text-[10px] tracking-wide ${dry ? "text-red-300" : "text-cyan-100/90"}`}>
            {dry ? "NO WATER · move closer to a pool" : "WATER · refills fast beside a pool, slowly from your flask"}
          </div>
        </div>
      )}
      {kit.traits.flight && kit.element === "air" && (
        <div className="absolute bottom-24 left-1/2 w-44 -translate-x-1/2">
          <div className="h-1.5 overflow-hidden rounded-full border border-black/60 bg-black/50">
            <div className="h-full bg-gradient-to-r from-sky-300 to-white" style={{ width: `${fuel * 100}%` }} />
          </div>
          <div className="mt-0.5 text-center text-[10px] tracking-wide text-sky-100/90">{label("WIND · jump twice and hold Space to fly · move to fly where you look, Space rises · double-tap Space to drop and glide")}</div>
        </div>
      )}
      {kit.traits.flight && kit.element !== "air" && (
        <div className="absolute bottom-24 left-1/2 w-44 -translate-x-1/2">
          <div className="h-1.5 overflow-hidden rounded-full border border-black/60 bg-black/50">
            <div className="h-full bg-gradient-to-r from-orange-600 to-amber-300" style={{ width: `${fuel * 100}%` }} />
          </div>
          <div className="mt-0.5 text-center text-[10px] tracking-wide text-amber-200/90">{label("FLIGHT · double-tap Space to flip, hold it to light the jets · double-tap a direction or Space to boost")}</div>
        </div>
      )}
      {(guard < 1 || guarding) && (
        <div className="absolute bottom-[5.6rem] left-1/2 w-32 -translate-x-1/2">
          <div className={`h-1 overflow-hidden rounded-full border bg-black/50 ${guard < 0.25 ? "border-red-400" : "border-black/60"}`}>
            <div className="h-full bg-gradient-to-r from-slate-300 to-white" style={{ width: `${guard * 100}%` }} />
          </div>
          <div className="mt-0.5 text-center text-[9px] tracking-[0.2em] text-white/80 uppercase">Guard</div>
        </div>
      )}
      {/* The move being performed, by name. */}
      {callout && (
        <div key={callout.seq} className="move-callout absolute bottom-[8.2rem] left-1/2 font-display text-xl tracking-wide whitespace-nowrap text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]">
          {callout.name}
          {callout.hit > 1 && <span className="ml-2 text-base text-[#f1d89a]">×{callout.hit}</span>}
        </div>
      )}
      {/* M: the move list, without pausing. */}
      {!locked ? null : showMoves ? (
        <div className="absolute top-20 right-4 max-h-[70vh] w-[min(560px,92vw)] overflow-y-auto rounded-sm border border-white/10 bg-black/70 p-4 text-white backdrop-blur-sm">
          <MoveList kit={kit} />
          <div className="mt-3 text-[10px] tracking-[0.2em] text-white/40 uppercase">{label("M")} to close</div>
        </div>
      ) : (
        <div className="absolute top-20 right-4 flex flex-col items-end gap-1.5">
          {/* (online the match goes on behind the menu: the other player is still playing) */}
          <div className="rounded-sm bg-black/40 px-2.5 py-1 text-[10px] tracking-[0.2em] text-white/60 uppercase">{label("Esc")} · {online ? "Menu" : "Pause"}</div>
          <div className="rounded-sm bg-black/40 px-2.5 py-1 text-[10px] tracking-[0.2em] text-white/60 uppercase">{label("M")} · Move list</div>
        </div>
      )}
      <div className="absolute bottom-6 left-1/2 flex -translate-x-1/2 gap-3">
        {slots.map((s, i) => {
          const empty = cool[i] ?? 0;
          const ready = s.ultimate && empty === 0;
          return (
            <div
              key={s.key}
              className={`relative h-14 w-14 overflow-hidden rounded-lg border bg-black/55 text-center text-white ${ready ? "border-amber-300 shadow-[0_0_10px_rgba(255,170,40,0.8)]" : "border-white/30"}`}
            >
              <div className="mt-1 text-[10px] font-semibold tracking-wide text-amber-300">{label(s.key)}</div>
              <div className="px-0.5 text-[10px] leading-tight">{s.name}</div>
              {empty > 0 && <div className="absolute inset-x-0 bottom-0 bg-black/65" style={{ height: `${empty * 100}%` }} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}
