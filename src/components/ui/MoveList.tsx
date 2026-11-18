"use client";

import type { Kit } from "@/game/core/kit";

/** One line of a move list: the input, what it is called, and the moves it plays in order. */
type Row = { input: string; label: string; moves: string[] };

const names = (list?: readonly { name: string }[]) => (list ? list.map((m) => m.name) : []);

/** The fighter's moves, from its kit, grouped the way a fighting game's move list is. */
export function moveRows(kit: Kit): { title: string; rows: Row[] }[] {
  const s = kit.slots;
  const air = s.air ?? [];
  const combos: Row[] = [
    { input: "Left click", label: "Combo", moves: names(s.light) },
    { input: "W + Left click", label: "Advancing", moves: names(s.forward) },
    { input: "S + Left click", label: "Retreating", moves: names(s.back) },
    { input: "D + Left click", label: "Moving right", moves: names(s.side) },
    { input: "A + Left click", label: "Moving left", moves: names(s.sideLeft ?? s.side) },
    { input: "Right click", label: "Heavy", moves: names(s.heavy) },
    { input: "In the air: Left click", label: "Air combo", moves: names(air) },
    ...(air.length ? [{ input: "In the air: Right click", label: "Dive slam", moves: [air[air.length - 1].name] }] : []),
  ].filter((r) => r.moves.length);
  if (s.spout) combos.push({ input: "On the water spout: Left click", label: "Rapid palms", moves: names(s.spout) });

  const specials: Row[] = [];
  if (s.shot?.length) specials.push({ input: "Q", label: "Shots", moves: names(s.shot) });
  if (s.special) specials.push({ input: "E", label: "Special", moves: [s.special.name] });
  if (s.evade) specials.push({ input: "C", label: "Evade", moves: [s.evade.name] });
  if (s.followup) specials.push({ input: "C, then Left click", label: "Follow-up", moves: [s.followup.name] });
  if (s.ultimate) specials.push({ input: "R (meter full)", label: "Ultimate", moves: [s.ultimate.name, ...s.ultimate.flurry.map((m) => m.name)].filter((n, i, a) => a.indexOf(n) === i) });
  specials.push({ input: "V (tap / hold)", label: "Parry / Guard", moves: ["Parry: turns their element back on them", "Guard"] });
  specials.push({ input: "G (hold)", label: "Element shield", moves: [shieldName(kit.element)] });

  const movement: Row[] = [];
  const t = kit.traits;
  if (t.levitate) movement.push({ input: "Jump twice, hold Space", label: "Flight", moves: ["Levitate on the wind", "Double-tap Space to let go"] });
  else if (t.flight) movement.push({ input: "Space in the air, hold", label: "Flight", moves: ["Fire jets", "Double-tap a direction to boost"] });
  if (t.doubleJump) movement.push({ input: "Space in the air", label: "Double jump", moves: ["A burst of wind"] });
  if (t.glide || kit.element === "fire") movement.push({ input: "Hold Space while falling", label: "Slow fall", moves: [kit.element === "fire" ? "Fire blasted down from the hands" : "Air blown down from the hands"] });
  if (kit.footwork) movement.push({ input: "Locked on (F)", label: "Footwork", moves: ["Steps and circles facing the target"] });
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
    <div className="flex flex-col gap-4 text-left">
      <div className="flex items-baseline gap-2">
        <span className="font-display text-2xl">{kit.name}</span>
        <span className="text-[11px] tracking-[0.2em] text-white/55 uppercase">{kit.element} · {kit.styleName}</span>
      </div>
      {moveRows(kit).map((section) => (
        <section key={section.title}>
          <h3 className="mb-1.5 text-[10px] tracking-[0.3em] text-[#e3c27a] uppercase">{section.title}</h3>
          <div className="flex flex-col divide-y divide-white/5">
            {section.rows.map((r) => (
              <div key={r.input + r.label} className="grid grid-cols-[9.5rem_6.5rem_1fr] items-baseline gap-3 py-1.5 text-xs max-sm:grid-cols-1 max-sm:gap-0.5">
                <span className="font-mono text-[11px] text-white/85">{r.input}</span>
                <span className="text-white/45">{r.label}</span>
                <span className="flex flex-wrap gap-y-0.5 text-white/80">
                  {r.moves.map((m, i) => (
                    <span key={i} className="whitespace-nowrap">
                      {i > 0 && <span className="px-1.5 text-white/30">›</span>}
                      {m}
                    </span>
                  ))}
                </span>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
