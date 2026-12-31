// What everything in a fight sounds like: which sounds a blow is made of, and what goes
// with each effect. Plain tables and sums, so it can be tuned (and tested) here; the
// AudioDirector watches the fight and plays what this file says.

import type { Cue, CueKind } from "../combat/cues";
import type { HitEvent } from "../combat/events";
import { ofElement } from "./recipes";
import type { SoundName } from "./recipes";

/** One sound: how loud, how high, and in how long (ms of the fight). */
export type Layer = { name: SoundName; gain?: number; pitch?: number; afterMs?: number };
/** How far the music and the arena step back for it (dB), for how long, and how slowly they return (ms). */
export type Dip = readonly [db: number, holdMs: number, backMs: number];
export type Heard = { layers: Layer[]; dip?: Dip };

const between = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

// --- blows ---------------------------------------------------------------------------------

export const BLOW = {
  /** Damage no higher than this is not a blow but something that goes on hurting (fire on the skin, a stream). */
  tick: 3,
  dip: { heavy: [6, 110, 380], floored: [9, 190, 750], guardBreak: [8, 200, 700], parry: [9, 130, 750] } as const satisfies Record<string, Dip>,
  /** How loud the element is over the blow itself. */
  element: { light: 0.7, heavy: 1 },
} as const;

const NOTHING: Heard = { layers: [] };

/** What a blow did to who took it: knocked them down, or out. */
export type Fell = "down" | "out" | null;

/** A blow, as it is heard. */
export function heardOfHit(e: Pick<HitEvent, "damage" | "element" | "heavy" | "label">, fell: Fell): Heard {
  switch (e.label) {
    case "Blocked": return { layers: [{ name: "block" }, { name: ofElement("hit", e.element), gain: 0.35 }] };
    case "Guard break!": return { layers: [{ name: "guard-break" }], dip: BLOW.dip.guardBreak };
    case "Armour": return { layers: [{ name: "block", pitch: 0.72 }, { name: "hit-earth", gain: 0.5 }] };
    case "Armour shattered!": return { layers: [{ name: "guard-break", pitch: 0.82 }, { name: "stone-break" }], dip: BLOW.dip.guardBreak };
    case "Parry!": return { layers: [{ name: "parry" }], dip: BLOW.dip.parry };
    case "Ice blocks it": return { layers: [{ name: "block", pitch: 1.3, gain: 0.6 }] }; // (and the ice itself, breaking)
    case "Fire Dragon!": return { layers: [{ name: "explosion", gain: 0.8 }], dip: BLOW.dip.heavy };
  }
  if (e.damage <= 0) return NOTHING;
  const element = ofElement("hit", e.element);
  // (the last blow of a round, whatever dealt it: nothing else is as loud)
  if (fell === "out") return { layers: [{ name: "hit-down", gain: 1.35 }, { name: "release", gain: 1.1 }, { name: element }], dip: BLOW.dip.floored };
  if (e.damage <= BLOW.tick) return { layers: [e.element === "fire" ? { name: "burn" } : { name: element, gain: 0.3, pitch: 1.2 }] };
  const gain = between(0.82 + e.damage * 0.012, 0.85, 1.2);
  if (fell || e.label === "Slammed!") return { layers: [{ name: "hit-down", gain }, { name: "hit-heavy", gain: 0.6 }, { name: element }], dip: BLOW.dip.floored };
  if (e.heavy) return { layers: [{ name: "hit-heavy", gain }, { name: element, gain: BLOW.element.heavy }], dip: BLOW.dip.heavy };
  return { layers: [{ name: "hit-light", gain }, { name: element, gain: BLOW.element.light }] };
}

/** When a fighter thrown down meets the ground, from when they were struck (ms; the freeze of the blow comes on top). */
export const FALL_MS = 560;

// --- the effects ----------------------------------------------------------------------------

type Rule = {
  sound: (c: Cue) => Layer[];
  /** One in so many ms, however many there are (a ring of ten stones is one sound). */
  every: number;
  /** What it brings with it that is not to be heard on its own, and for how long (ms). */
  hush?: Partial<Record<CueKind, number>>;
  dip?: (c: Cue) => Dip | undefined;
};
const BIG: Dip = [8, 380, 950];

export const CUES: Record<CueKind, Rule> = {
  throw: { every: 70, sound: (c) => [{ name: c.ice ? "ice-throw" : ofElement("throw", c.element), gain: between(0.4 + c.size * 0.55, 0.45, 1), pitch: between(1.24 - c.size * 0.5, 0.78, 1.2) }] },
  explosion: { every: 200, sound: () => [{ name: "explosion" }], hush: { pillar: 200 }, dip: () => BIG },
  pillar: { every: 160, sound: () => [{ name: "pillar" }] },
  // (a ring or a wall of fire out of the ground)
  flames: { every: 160, sound: () => [{ name: "pillar", pitch: 0.88 }, { name: "throw-fire", gain: 0.6, pitch: 0.8 }] },
  ring: { every: 160, sound: () => [{ name: "dash-water", pitch: 0.9 }], hush: { throw: 120 } },
  boost: { every: 160, sound: (c) => [{ name: ofElement("dash", c.element), pitch: 1.12, gain: 0.8 }] },
  gust: { every: 420, sound: (c) => (c.size < 1 ? [] : [{ name: "gust", gain: between(0.3 + c.size * 0.11, 0.4, 1) }]) },
  shockwave: { every: 160, sound: (c) => (c.size >= 4 ? [{ name: "gust", gain: 1.2, pitch: 0.8 }] : [{ name: "gust", gain: 0.35, pitch: 1.3 }]) },
  shatter: { every: 110, sound: (c) => [{ name: "shatter", gain: c.size < 1 ? 0.6 : 1, pitch: c.size < 1 ? 1.15 : 1 }] },
  splash: { every: 320, sound: (c) => [{ name: "hit-water", gain: between(c.size * 0.4, 0.18, 0.8), pitch: between(1.25 - c.size * 0.2, 0.8, 1.2) }] },
  stone: {
    every: 130,
    sound: (c) => [c.ice ? { name: "freeze", gain: 0.7 } : { name: "stone-rise", gain: between(0.15 + c.size * 0.38, 0.25, 1.05), pitch: between(1.4 - c.size * 0.2, 0.82, 1.3) }],
  },
  ice: { every: 280, sound: (c) => [{ name: "freeze", gain: c.size < 0.35 ? 0.5 : 1 }] },
  // (a wall of stone is heard as its stones)
  icewall: { every: 200, sound: (c) => (c.element === "earth" ? [] : [{ name: "freeze" }]), hush: { ice: 280 } },
  // Frozen Tide: it breaks out, takes, and shatters (tide.ts has the same times).
  tide: {
    every: 200, hush: { ice: 1500, shatter: 1600, splash: 700 }, dip: (c) => (c.ice ? BIG : undefined),
    sound: (c) => (c.ice ? [{ name: "tide" }, { name: "tide-freeze", afterMs: 230 }, { name: "tide-break", afterMs: 1050 }] : [{ name: "tide", gain: 0.7, pitch: 1.15 }]),
  },
  tempest: { every: 200, sound: () => [{ name: "tempest" }], hush: { explosion: 400, pillar: 400 }, dip: () => BIG },
  wave: { every: 220, sound: (c) => [{ name: "wave", gain: between(0.45 + c.size * 0.17, 0.5, 1.1) }], hush: { splash: 500 } },
  geyser: { every: 160, sound: () => [{ name: "geyser" }], hush: { splash: 300 } },
  maelstrom: { every: 160, sound: () => [{ name: "geyser", pitch: 0.85 }, { name: "whirlpool", afterMs: 120 }], hush: { splash: 900 } },
  vortex: { every: 160, sound: () => [{ name: "geyser", gain: 0.8 }], hush: { splash: 300 } },
  tornado: { every: 160, sound: () => [{ name: "tornado" }], hush: { gust: 420 } },
  bolt: { every: 60, sound: () => [{ name: "bolt" }], dip: () => [8, 160, 800] },
  whip: { every: 60, sound: () => [{ name: "whip" }] },
  tentacles: { every: 60, sound: () => [{ name: "tentacles" }] },
  lava: { every: 60, sound: () => [{ name: "lava" }], hush: { stone: 300 } },
  sphere: { every: 60, sound: () => [{ name: "sphere" }], hush: { gust: 420 } },
  // The ground struck so that it breaks: the stones it throws up are part of it.
  quake: { every: 160, sound: (c) => [{ name: "quake", gain: between(0.5 + c.size * 0.11, 0.7, 1.15), pitch: between(1.3 - c.size * 0.07, 0.85, 1.1) }], hush: { stone: 420 }, dip: (c) => (c.size > 4 ? BIG : BLOW.dip.heavy) },
  // An ultimate let go.
  release: { every: 200, sound: (c) => [{ name: "release", gain: c.size < 5 ? 0.7 : 1 }], dip: () => BIG },
};

/** Which effects to pass over: those just heard, and those that came as part of another. */
export function createHush() {
  const until = new Map<CueKind, number>();
  return {
    /** What to play for this effect: nothing, if it is part of what is already being heard. */
    hear(c: Cue): Heard {
      const rule = CUES[c.kind];
      if (c.at < (until.get(c.kind) ?? -Infinity)) return NOTHING;
      const layers = rule.sound(c);
      until.set(c.kind, c.at + (layers.length ? rule.every : 0));
      for (const [kind, ms] of Object.entries(rule.hush ?? {}) as [CueKind, number][]) until.set(kind, Math.max(until.get(kind) ?? 0, c.at + ms));
      return { layers, dip: layers.length ? rule.dip?.(c) : undefined };
    },
    /** Not these, for now. */
    hush(kind: CueKind, untilMs: number): void {
      until.set(kind, Math.max(until.get(kind) ?? 0, untilMs));
    },
  };
}

// --- what goes on --------------------------------------------------------------------------

export type Working = {
  /** Held charging, as a share of a full charge; a bend held, 0 or 1. */
  charge: number; bend: number;
  shield: boolean; armour: boolean; flying: boolean; braking: boolean; riding: boolean; imbued: boolean; spout: boolean;
};
/** The element as it is worked, ridden or worn: how loud, and how high. The loudest of them is what is heard. */
export function heardOfWork(w: Working): { level: number; pitch: number } {
  let best = { level: 0, pitch: 1 };
  const say = (on: boolean, level: number, pitch: number) => { if (on && level > best.level) best = { level, pitch }; };
  say(w.charge > 0, 0.45 + 0.75 * w.charge, 0.85 + 0.5 * w.charge);
  say(w.bend > 0, 1.1, 1.05);
  say(w.riding, 1.2, 0.85);
  say(w.spout, 0.9, 1);
  say(w.flying, 0.6, 1.15);
  say(w.braking, 0.7, 1.1);
  say(w.shield, 0.5, 0.9);
  say(w.armour, 0.22, 0.9);
  say(w.imbued, 0.3, 1.2);
  return best;
}

/** A step, by how hard the foot came down (0 to 1) and how heavy the fighter is (1: as most are). */
export function heardOfStep(hard: number, weight: number): { gain: number; pitch: number } {
  return { gain: (0.25 + 0.85 * between(hard, 0, 1)) * Math.pow(weight, 0.8), pitch: Math.pow(weight, -0.4) };
}
/** Coming down off a jump, by how fast (m/s). */
export function heardOfLanding(speed: number): number {
  return between(0.45 + (speed - 4) * 0.09, 0.45, 1.25);
}
