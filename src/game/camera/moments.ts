// The big moments of a fight, which the camera leaves its place for:
//   - a knockout: the blow and the fall in slow motion, then the winner;
//   - an ultimate: the fighter letting it loose, for a moment, while everything
//     else all but stands still (not online: the two games must keep the same time).
// This file knows when a moment is on, how fast the fight goes in it and what
// it shows; momentShots.ts places the camera.
//
// Whoever has asked their system for less motion gets none of it.

import { lessMotion } from "../motion";
import { useSyncExternalStore } from "react";
import { playNow, setClockRate } from "../clock";
import { allFighters } from "../fighters/fighter";
import { getMatch } from "../match/matchStore";
import type { MatchState } from "../match/matchStore";

export type Moment = {
  kind: "ko" | "ultimate";
  /** Counts up: a new moment, a new shot. */
  id: number;
  /** When it began (playNow() ms: slow motion does not slow the camera). */
  at: number;
  /** Who it is about: who let the ultimate loose, or who fell (null when the time ran out). */
  subject: string | null;
  /** A knockout: who won the round (null for a double knockout). */
  winner: string | null;
};
export type Shot = "caster" | "fall" | "winner";

export const ULTIMATE = { ms: 820, rate: 0.07 };
export const KO = {
  /** The last blow freezes the whole fight this long, all but stopped, before the fall begins. */
  freezeMs: 170,
  freezeRate: 0.02,
  /** Then slow motion: how fast it goes, */
  rate: 0.2,
  /** slow until this long after the freeze... */
  slowMs: 750,
  /** ...and back to full speed by then. */
  fullMs: 1250,
  /** The cut to the winner, once the body is on the floor. */
  winnerMs: 2570,
};

/** How fast the fight goes, `t` ms into a moment. */
export function rateIn(kind: Moment["kind"], t: number, fell = true): number {
  if (kind === "ultimate") return t < ULTIMATE.ms ? ULTIMATE.rate : 1;
  const slow = t - KO.freezeMs; // (ms into the slow motion)
  if (!fell || slow >= KO.fullMs) return 1;
  if (slow < 0) return KO.freezeRate;
  if (slow <= KO.slowMs) return KO.rate;
  const k = (slow - KO.slowMs) / (KO.fullMs - KO.slowMs);
  return KO.rate + (1 - KO.rate) * k * k;
}

/** What the camera shows, `t` ms into a moment (null: the usual view). */
export function shotIn(m: Pick<Moment, "kind" | "subject" | "winner">, t: number): Shot | null {
  if (m.kind === "ultimate") return t < ULTIMATE.ms ? "caster" : null;
  if (m.subject && (t < KO.winnerMs || !m.winner)) return "fall";
  return m.winner ? "winner" : null;
}

let moment: Moment | null = null;
let count = 0;
let lastPhase: MatchState["phase"] | null = null;
/** Whose ultimate is running (each gets one moment). */
const casting = new Set<string>();

const listeners = new Set<() => void>();
function setMoment(m: Moment | null): void {
  if (m === moment) return;
  moment = m;
  for (const l of listeners) l();
}
export const getMoment = () => moment;
/** The moment on now, for the interface to clear the screen for. */
export function useMoment(): Moment | null {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, getMoment, () => null);
}

/** Every frame, before the camera: begin and end the moments, and set the pace of the fight. */
export function tickMoment(): Moment | null {
  const m = getMatch();
  const now = playNow();
  const fighters = allFighters();
  const began = m.phase === "ko" && lastPhase !== "ko" && m.screen === "versus";
  lastPhase = m.phase;

  let caster: string | null = null;
  for (const f of fighters) {
    if (!f.combat.specialActive) casting.delete(f.id);
    else if (!casting.has(f.id)) {
      casting.add(f.id);
      caster = f.id;
    }
  }

  if (moment) {
    const over = moment.kind === "ko"
      ? m.phase !== "ko" && m.phase !== "over"
      : now - moment.at >= ULTIMATE.ms || began || m.phase === "scene" || !casting.has(moment.subject ?? "");
    if (over) setMoment(null);
  }
  if (began && !lessMotion()) {
    // (who won is in the banner: online, the host decides it)
    const me = fighters.find((f) => f.human)?.id ?? null;
    const foe = fighters.find((f) => !f.human)?.id ?? null;
    const tone = m.banner?.tone;
    const winner = tone === "win" ? me : tone === "lose" ? foe : null;
    const fell = m.banner?.text !== "Time";
    if (winner || fell) setMoment({ kind: "ko", id: ++count, at: now, winner, subject: fell ? (winner === me ? foe : me) : null });
  } else if (caster && !moment && !m.online && !lessMotion()) {
    setMoment({ kind: "ultimate", id: ++count, at: now, subject: caster, winner: null });
  }

  setClockRate(moment ? rateIn(moment.kind, now - moment.at, !!moment.subject) : 1);
  return moment;
}

/** The arena closed: back to the usual pace, whatever was on. */
export function endMoments(): void {
  setMoment(null);
  casting.clear();
  lastPhase = null;
  setClockRate(1);
}
