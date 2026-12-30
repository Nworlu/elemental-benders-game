"use client";

import { useEffect, useMemo, useState } from "react";
import { gameNow } from "@/game/clock";
import { remainingMs } from "@/game/core/cooldowns";
import { humanFighter } from "@/game/fighters/fighter";
import { MoveList } from "./MoveList";
import { useMatch } from "@/game/match/matchStore";
import { useMoment } from "@/game/camera/moments";
import { ELEMENT_COLOUR } from "@/game/match/roster";
import { useDevice } from "@/game/input/device";
import { humanInput } from "@/game/input/input";
import { Glyph, Prompt } from "./Glyph";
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

// Crosshair (free aim), the controls and what they do, and the flight tank, all
// built from the active kit, so a different character shows their own moves. The
// combat state changes every frame, so it is sampled at about 15 Hz and React state
// changes only when something actually moves.
/** What the Q shots are called for each element (fire throws flames, water freezes ice, ...). */
const SHOT_LABEL: Record<string, string> = { fire: "Flame Shots", water: "Ice Shots", earth: "Stone Shots", air: "Air Blasts" };

export function CombatHud({ showName = true }: { showName?: boolean }) {
  const kit = useKit();
  const pad = useDevice() !== "keys";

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
    out.push({ key: "V", name: "Guard", id: "__parry", cooldownMs: 0 });
    out.push({ key: "G", name: kit.element === "earth" ? "Stone Armour" : "Shield", id: "__shield", cooldownMs: 0 });
    if (pad) out.push({ key: "Space", name: "Jump", id: "__jump", cooldownMs: 0 });
    const ult = kit.slots.ultimate;
    if (ult) out.push({ key: "R", name: ult.name, id: ult.id, cooldownMs: 0, ultimate: { max: ult.maxCharge } });
    return out;
  }, [kit, pad]);

  const [cool, setCool] = useState<number[]>([]);
  /** Which controls are held down, or performing their move. */
  const [held, setHeld] = useState<boolean[]>([]);
  const [fuel, setFuel] = useState(1);
  const [water, setWater] = useState(1);
  const [dry, setDry] = useState(false);
  const [guard, setGuard] = useState(1);
  /** The move being performed, shown by name as it happens (and a counter so the same move shows again). */
  const [callout, setCallout] = useState<{ name: string; hit: number; seq: number } | null>(null);
  /** M shows the move list without pausing. */
  const [showMoves, setShowMoves] = useState(false);
  const { locked, online, tutorial } = useMatch(); // paused: the pause menu has its own move list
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
      const now = gameNow();
      const combat = humanFighter()?.combat;
      if (!combat) return;
      const next = slots.map((s) => {
        if (s.ultimate) return Math.round((1 - Math.min(1, combat.special / s.ultimate.max)) * 50) / 50; // empty fraction
        const left = remainingMs(combat.cooldowns, s.id, now);
        return s.cooldownMs > 0 ? Math.round((left / s.cooldownMs) * 50) / 50 : 0;
      });
      setCool((prev) => (prev.length === next.length && prev.every((v, i) => v === next[i]) ? prev : next));
      const down = slots.map((s) => s.id === combat.actionId || (s.key === "LMB" ? humanInput.attackHeld : s.key === "RMB" ? humanInput.heavyHeld : humanInput.keys.has(s.key === "Space" ? "Space" : `Key${s.key}`)));
      setHeld((prev) => (prev.length === down.length && prev.every((v, i) => v === down[i]) ? prev : down));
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

  const slot = (key: string) => {
    const at = slots.findIndex((s) => s.key === key);
    return at < 0 ? null : { ...slots[at], empty: cool[at] ?? 0, held: held[at] ?? false };
  };
  const gem = (key: string, x: string, y: string, side: Side) => {
    const s = slot(key);
    return s && <Gem key={key} slot={s} x={x} y={y} side={side} />;
  };
  const moment = useMoment();
  if (!locked) return null; // (the pause menu is up)
  const flies = kit.traits.flight;
  const wind = kit.element === "air";
  // How this fighter's own trick works, for the first seconds of a fight (the tutorial teaches it by itself).
  const trick = tutorial ? null
    : kit.element === "water" ? "Water refills fast beside a pool, and slowly from your flask."
    : !flies ? null
    : wind ? "Jump twice and hold Space to fly. Double-tap Space to drop and glide."
    : "Double-tap Space to flip, hold it to fly. Double-tap a direction to boost.";

  return (
    <div className={`pointer-events-none absolute inset-0 font-ui text-white transition-opacity duration-200 select-none ${moment ? "opacity-0" : ""}`} style={{ "--accent": ELEMENT_COLOUR[kit.element] } as React.CSSProperties}>
      {showName && (
        <div className="absolute top-5 left-6 drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">
          <p className="font-display text-3xl leading-none font-bold">{kit.name}</p>
          <p className="mt-1 text-lg font-semibold">{kit.styleName}</p>
        </div>
      )}
      <div className="absolute top-1/2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/90 shadow-[0_0_0_1px_rgba(0,0,0,0.6)]" />

      {trick && (
        <p className="hint-leaves absolute top-[8.8rem] left-1/2 w-[min(60vw,52rem)] -translate-x-1/2 text-center text-xl leading-snug font-semibold drop-shadow-[0_1px_5px_rgba(0,0,0,1)]"><Prompt text={trick} size={1.45} /></p>
      )}

      {/* What this fighter runs on, low in the middle: water, wind or flame, and the guard while it is used. */}
      <div className={`absolute left-1/2 flex w-[24rem] max-w-[60vw] -translate-x-1/2 flex-col items-center gap-2 bottom-3`}>
        {(guard < 1 || guarding) && <Meter label="Guard" value={guard} from="#8f9bb0" to="#ffffff" alarm={guard < 0.25} />}
        {kit.element === "water" && (
          <Meter label={dry ? "No water. Move closer to a pool" : "Water"} value={water} from="#1668a8" to="#7fe3ff" alarm={dry} />
        )}
        {flies && (
          <Meter
            label={wind ? "Wind" : "Flight"} value={fuel} from={wind ? "#7ec7ee" : "#d9480f"} to={wind ? "#ffffff" : "#ffd166"}
          />
        )}
      </div>

      {/* The move being performed, by name: under the player's health, clear of the fighters. */}
      {callout && (
        <div key={callout.seq} className={`move-callout absolute left-[2.5vw] ${tutorial ? "top-[13.5rem]" : "top-[8.4rem]"} font-display text-3xl font-bold whitespace-nowrap drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]`}>
          {callout.name}
          {callout.hit > 1 && <span className="ml-2.5 font-ui text-2xl text-[#f6d98a]">×{callout.hit}</span>}
        </div>
      )}

      {/* The move list, without pausing. */}
      {showMoves ? (
        <div className="absolute top-32 right-6 max-h-[60vh] w-[min(46rem,92vw)] overflow-y-auto bg-[#0b0d12]/90 p-6">
          <MoveList kit={kit} />
          <p className="mt-4 flex items-center gap-2 text-lg text-white/75"><Glyph control="M" /> Close</p>
        </div>
      ) : (
        <div className="hint-leaves absolute top-[7.6rem] right-6 flex flex-col items-end gap-2 text-lg font-semibold drop-shadow-[0_1px_5px_rgba(0,0,0,0.9)]">
          {/* (online the match goes on behind the menu: the other player is still playing) */}
          <span className="flex items-center gap-2">{online ? "Menu" : "Pause"} <Glyph control="Esc" /></span>
          <span className="flex items-center gap-2">Moves <Glyph control="M" /></span>
        </div>
      )}

      {/* The controls. A controller: the face buttons as they sit under the right thumb, the D-pad
          under the left, the shoulder buttons above each. A keyboard: one row along the bottom. */}
      {pad ? (
        <>
          <div className="absolute bottom-[7.4rem] left-[8.6rem] [--gem:3.3rem]">
            {gem("R", "0rem", "-2.7rem", "right")}
            {gem("X", "0rem", "2.7rem", "right")}
            <div className="absolute bottom-[6.4rem] -left-[6.6rem] flex flex-col items-start gap-2">
              <Shoulder slot={slot("G")} /><Shoulder slot={slot("V")} />
            </div>
          </div>
          <div className="absolute right-[10rem] bottom-[7.4rem] [--gem:3.3rem]">
            {gem("RMB", "0rem", "-2.6rem", "above")}
            {gem("LMB", "-2.6rem", "0rem", "left")}
            {gem("C", "2.6rem", "0rem", "right")}
            {gem("Space", "0rem", "2.6rem", "below")}
            <div className="absolute -right-[8rem] bottom-[7.4rem] flex flex-col items-end gap-2">
              <Shoulder slot={slot("E")} right /><Shoulder slot={slot("Q")} right />
            </div>
          </div>
        </>
      ) : (
        <div className="absolute bottom-[6.2rem] left-1/2 [--gem:2.9rem]">
          {slots.map((s, i) => gem(s.key, `${(i - (slots.length - 1) / 2) * 6}rem`, "0rem", "below"))}
        </div>
      )}
    </div>
  );
}

type Side = "above" | "below" | "left" | "right";
type Live = Slot & { empty: number; held: boolean };

const BESIDE: Record<Side, string> = {
  above: "bottom-[2.6rem] left-0 w-32 -translate-x-1/2 text-center",
  below: "top-[2.3rem] left-0 w-[5.8rem] -translate-x-1/2 text-center",
  left: "right-[2.7rem] top-0 w-24 -translate-y-1/2 text-right",
  right: "left-[2.7rem] top-0 w-[4.9rem] -translate-y-1/2 text-left",
};

/** One control as a diamond: the button in it, what it does beside it, and the cooldown (or the ultimate's charge) as a tide of shadow. */
function Gem({ slot, x, y, side }: { slot: Live; x: string; y: string; side: Side }) {
  const ready = !!slot.ultimate && slot.empty === 0;
  return (
    <div className="absolute" style={{ left: x, top: y }}>
      <div className="gem" data-on={slot.held} data-ready={ready}>
        <div className="absolute top-1/2 left-1/2 grid h-[142%] w-[142%] -translate-x-1/2 -translate-y-1/2 -rotate-45 place-items-center">
          {slot.ultimate && <div className="absolute inset-x-0 bottom-0 bg-[#e3a84a]/55" style={{ height: `${(1 - slot.empty) * 100}%` }} />}
          <Glyph control={slot.key} size={slot.key.length > 1 ? 2 : 1.9} className={`relative ${slot.empty > 0 ? "opacity-70" : ""}`} />
          {!slot.ultimate && slot.empty > 0 && <div className="absolute inset-x-0 bottom-0 bg-black/70" style={{ height: `${slot.empty * 100}%` }} />}
        </div>
      </div>
      <p className={`absolute text-base leading-[1.05] font-semibold drop-shadow-[0_1px_4px_rgba(0,0,0,1)] ${ready ? "text-[#ffdf8f]" : ""} ${BESIDE[side]}`}>{slot.name}</p>
    </div>
  );
}

/** A shoulder button: the button and what it does, with its cooldown as a line under the name. */
function Shoulder({ slot, right }: { slot: Live | null; right?: boolean }) {
  if (!slot) return null;
  return (
    <div className={`flex items-center gap-2.5 bg-gradient-to-r ${right ? "flex-row-reverse from-transparent to-black/60 pr-1.5 pl-8" : "from-black/60 to-transparent pr-8 pl-1.5"} py-1 ${slot.held ? "brightness-150" : ""}`}>
      <Glyph control={slot.key} size={1.9} />
      <span className={`relative text-lg leading-tight font-semibold whitespace-nowrap drop-shadow-[0_1px_4px_rgba(0,0,0,1)] ${slot.empty > 0 ? "text-white/60" : ""}`}>
        {slot.name}
        {slot.empty > 0 && <span className={`absolute -bottom-1 h-[0.2rem] bg-[var(--accent)] ${right ? "right-0" : "left-0"}`} style={{ width: `${(1 - slot.empty) * 100}%` }} />}
      </span>
    </div>
  );
}

function Meter({ label, value, from, to, alarm }: { label: string; value: number; from: string; to: string; alarm?: boolean }) {
  return (
    <div className="flex items-center justify-center gap-2.5">
      <span className={`text-base leading-none font-semibold whitespace-nowrap drop-shadow-[0_1px_4px_rgba(0,0,0,1)] ${alarm ? "text-[#ffaaa2]" : ""}`}>{label}</span>
      <span className="block h-2 w-[13rem] -skew-x-[24deg] overflow-hidden bg-black/65 shadow-[0_0_0_0.1rem_rgba(255,255,255,0.22)]">
        <span className="block h-full" style={{ width: `${value * 100}%`, background: alarm ? "#ff5a4d" : `linear-gradient(90deg, ${from}, ${to})` }} />
      </span>
    </div>
  );
}
