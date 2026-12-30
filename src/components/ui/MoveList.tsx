"use client";

import type { Kit } from "@/game/core/kit";
import { Prompt } from "./Glyph";

/**
 * One line of a move list: the input, what kind of move it is, and its name. A
 * combo shows the combo's own name and how many hits it is, not the moves inside.
 */
type Row = { input: string; label: string; moves: string[]; hits?: number };

/** The fighter's moves, from its kit, grouped the way a fighting game's move list is. */
export function moveRows(kit: Kit): { title: string; rows: Row[] }[] {
  const s = kit.slots;
  const n = kit.comboNames;
  const air = s.air ?? [];
  const combo = (input: string, label: string, chain: readonly { name: string }[] | undefined, name: string | undefined): Row[] =>
    chain?.length ? [{ input, label, moves: [name ?? label], hits: chain.length }] : [];
  const combos: Row[] = [
    ...combo("Left click", "Combo", s.light, n.light),
    ...combo("W + Left click", "Advancing", s.forward, n.forward),
    ...combo("S + Left click", "Retreating", s.back, n.back),
    ...combo("D + Left click", "Moving right", s.side, n.side),
    ...combo("A + Left click", "Moving left", s.sideLeft ?? s.side, s.sideLeft ? n.sideLeft : n.side),
    ...combo("Right click", "Heavy", s.heavy, n.heavy),
    ...combo("W + Right click", "Heavy, advancing", s.heavyForward, n.heavyForward),
    ...combo("S + Right click", "Heavy, retreating", s.heavyBack, n.heavyBack),
    ...combo("D + Right click", "Heavy, moving right", s.heavySide, n.heavySide),
    ...combo("A + Right click", "Heavy, moving left", s.heavySideLeft ?? s.heavySide, s.heavySideLeft ? n.heavySideLeft : n.heavySide),
    ...combo("In the air: Left click", "Air combo", air, n.air),
    ...(air.length ? [{ input: "In the air: Right click", label: "Dive slam", moves: [n.slam ?? air[air.length - 1].name] }] : []),
    ...combo("On the water spout: Left click", "Rapid palms", s.spout, n.spout),
  ];

  const specials: Row[] = [];
  if (s.shot?.length) specials.push({ input: "Q", label: "Shots", moves: [n.shot ?? s.shot[s.shot.length - 1].name], hits: s.shot.length });
  if (s.special) specials.push({ input: "E", label: "Special", moves: [s.special.name] });
  if (s.evade) specials.push({ input: "C", label: "Evade", moves: [s.evade.name] });
  if (s.bend) specials.push({ input: "X (hold)", label: "Bend", moves: [s.bend.name] });
  if (s.followup) specials.push({ input: "C, then Left click", label: "Follow-up", moves: [s.followup.name] });
  if (s.ultimate) specials.push({ input: "R (meter full)", label: "Ultimate", moves: [s.ultimate.name] });
  specials.push({ input: "V (tap / hold)", label: "Parry / Guard", moves: ["Parry: turns their element back on them", "Guard"] });
  specials.push({ input: "G (hold)", label: "Element shield", moves: [shieldName(kit.element)] });

  const movement: Row[] = [];
  const t = kit.traits;
  movement.push({ input: "Double-tap Space", label: "Front flip", moves: [kit.element === "air" ? "Off a burst of wind (higher)" : kit.element === "fire" ? "Off a burst of fire" : kit.element === "water" ? "Off a splash of water" : "Off a kick of dust"] });
  if (t.levitate) movement.push({ input: "Flip, then hold Space", label: "Flight", moves: ["Levitate on the wind", "Double-tap Space to let go"] });
  else if (t.flight) movement.push({ input: "Flip, then hold Space", label: "Flight", moves: ["Rocket off on fire jets", "Double-tap a direction to boost"] });
  if (t.glide || kit.element === "fire") movement.push({ input: "Hold Space while falling", label: "Slow fall", moves: [kit.element === "fire" ? "Fire blasted down from the hands" : "Air blown down from the hands"] });
  movement.push({
    input: "Locked on (F)",
    label: "Footwork",
    moves: [kit.footwork ? "Steps and circles facing the target" : "Walks while facing the target"],
  });
  if (kit.element === "water") movement.push({ input: "Near a pool", label: "Water", moves: ["Draws water for every move; refills fast by a pool"] });

  return [
    { title: "Combos", rows: combos },
    { title: "Specials", rows: specials },
    ...(movement.length ? [{ title: "Moving", rows: movement }] : []),
  ];
}

function shieldName(element: string): string {
  return element === "fire" ? "Wall of fire" : element === "water" ? "Sheet of water" : element === "earth" ? "Slab of rock" : "Wall of wind";
}

/** A fighter's move list, laid out like a fighting game's command list. */
export function MoveList({ kit }: { kit: Kit }) {
  return (
    <div className="flex flex-col gap-5 text-left font-ui">
      <div className="flex items-baseline gap-2">
        <span className="font-display text-3xl">{kit.name}</span>
        <span className="text-lg font-medium text-white/70 capitalize">{kit.element}, {kit.styleName}</span>
      </div>
      {moveRows(kit).map((section) => (
        <section key={section.title}>
          <h3 className="mb-1 text-lg font-semibold text-[#f1d89a]">{section.title}</h3>
          <div className="flex flex-col divide-y divide-white/10">
            {section.rows.map((r) => (
              <div key={r.input + r.label} className="grid grid-cols-[12.5rem_10.5rem_1fr] items-center gap-3 py-1.5 text-lg leading-tight font-medium max-sm:grid-cols-1 max-sm:gap-0.5">
                <span className="flex flex-wrap items-center gap-x-1.5 whitespace-pre-wrap text-white/85"><Prompt text={r.input} /></span>
                <span className="text-white/65">{r.label}</span>
                <span className="flex flex-wrap gap-y-0.5 text-white">
                  {r.moves.map((m, i) => (
                    <span key={i} className="whitespace-nowrap">
                      {i > 0 && <span className="px-1.5 text-white/30">›</span>}
                      {section.title === "Moving" ? <Prompt text={m} size={1.5} /> : m}
                    </span>
                  ))}
                  {r.hits && r.hits > 1 && <span className="pl-3 text-white/60 tabular-nums">{r.hits} hits</span>}
                </span>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
