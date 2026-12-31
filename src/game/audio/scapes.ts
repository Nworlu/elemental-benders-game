// What each arena sounds like when nobody is fighting: a bed that goes round without
// a seam (two sides that differ, so it is all about you), now and then something
// further off, and the echo the place gives back. Like the fight's sounds, all of it
// is made here from numbers, in the background, when an arena is chosen.

import type { ArenaId } from "../world/arenas";
import { RATE, Sketch, finish, looped, seeded } from "./dsp";

/** What feet come down on. */
export type Ground = "stone" | "grit" | "ice" | "sand" | "earth" | "wet";

export type Scape = {
  ground: Ground;
  /** How loud the bed is (dB), and what it is. */
  loud: number;
  bed: (s: Sketch) => void;
  /** Something heard now and then: every so many seconds (from, to), this loud, one of so many versions. */
  now?: { every: readonly [number, number]; loud: number; sec: number; takes: number; make: (s: Sketch) => void };
  /** The echo: how long it lasts (s), how bright it is (Hz), how soon the first walls answer (s), and how much of it there is. */
  room: { sec: number; bright: number; first: number; much: number };
};

/** The length of a bed (s), and how much of its end melts into its start. */
const BED = { sec: 15, over: 3 } as const;
const all = { attack: 0.001, hold: BED.sec + 1, decay: 1 } as const;

/** Wind, coming in gusts: `low` is its body (Hz), `whistle` how much it sings round edges. */
function wind(s: Sketch, low: number, gain: number, whistle: number, sing = 900): void {
  const path = (f: number, by: number) => Array.from({ length: 9 }, () => f * s.between(1 - by, 1 + by));
  s.noise({ ...all, pass: "low", freq: path(low, 0.45), pink: 1, gain, flutter: { hz: 0.21, depth: 0.45 } });
  s.noise({ ...all, freq: path(low * 2.2, 0.4), q: 0.8, pink: 1, gain: gain * 0.5, flutter: { hz: 0.33, depth: 0.7 } });
  if (whistle > 0) s.noise({ ...all, freq: path(sing, 0.3), q: 16, pink: 0.5, gain: gain * whistle, flutter: { hz: 0.13, depth: 0.9 } });
}
function drops(s: Sketch, n: number, gain: number, lo: number, hi: number): void {
  s.scatter(n, 0, BED.sec, 1, (at) => { const f = lo * Math.pow(hi / lo, s.rnd()); s.tone({ at, freq: [f, f * s.between(1.2, 1.7)], gain: gain * s.between(0.2, 1), attack: 0.002, decay: s.between(0.02, 0.06) }); });
}
/** A stream, or water lapping. */
function trickle(s: Sketch, gain: number): void {
  s.noise({ ...all, freq: 950, q: 0.7, pink: 0.6, gain, flutter: { hz: 2.3, depth: 0.35 } });
  drops(s, 190, gain * 0.8, 380, 1700);
}
/** Flags snapping in the wind, in fits. */
function flags(s: Sketch, fits: number, gain: number): void {
  s.scatter(fits, 0, BED.sec - 1, 1, (at) => {
    const n = 4 + Math.floor(s.rnd() * 7), hz = s.between(9, 15);
    for (let i = 0; i < n; i++) s.noise({ at: at + i / hz + s.between(0, 0.02), freq: [s.between(500, 900), 350], q: 0.7, pink: 0.6, gain: gain * s.between(0.3, 1) * Math.sin((Math.PI * (i + 1)) / (n + 1)), attack: 0.004, decay: 0.06 });
  });
}
/** Insects, or anything else that ticks. */
function chirr(s: Sketch, hz: number, beat: number, gain: number): void {
  s.noise({ ...all, freq: hz, q: 22, gain, flutter: { hz: beat, depth: 0.95 } });
}

export const SCAPES: Record<ArenaId, Scape> = {
  ring: {
    ground: "stone", loud: -40, room: { sec: 1.3, bright: 4200, first: 0.034, much: 0.5 },
    bed(s) { wind(s, 260, 1, 0); flags(s, 5, 0.7); trickle(s, 0.22); },
  },
  "frozen-lake": {
    ground: "ice", loud: -39, room: { sec: 1.9, bright: 6200, first: 0.05, much: 0.5 },
    bed(s) { wind(s, 340, 1, 0.55, 760); s.noise({ ...all, pass: "high", freq: 5200, gain: 0.035, flutter: { hz: 0.4, depth: 0.6 } }); },
    // (thick ice settling: a crack that runs away through the sheet, its high notes first)
    now: { every: [9, 22], loud: -31, sec: 2, takes: 3, make(s) {
      for (const at of [0, s.between(0.1, 0.35)]) s.tone({ at, freq: [s.between(1700, 2600), 320, 130], gain: 0.5, attack: 0.001, decay: s.between(0.3, 0.6) }).tone({ at: at + 0.03, freq: [s.between(700, 1000), 160, 80], gain: 0.7, attack: 0.002, decay: s.between(0.5, 1) });
      s.noise({ pass: "low", freq: [500, 90], pink: 1, gain: 0.8, attack: 0.01, decay: 1.2 });
    } },
  },
  "cliff-temple": {
    ground: "stone", loud: -37, room: { sec: 2.6, bright: 3600, first: 0.12, much: 0.55 },
    bed(s) { wind(s, 300, 1.2, 0.3, 620); flags(s, 14, 1); },
    // (the temple's bell, moved by the wind)
    now: { every: [16, 34], loud: -34, sec: 5, takes: 2, make(s) { const hz = s.between(174, 196); s.struck({ hz, ratios: [1, 2, 2.4, 3, 4.1, 5.4], gain: 0.6, decay: 4.6, dull: 0.8, loose: 0.004 }).struck({ hz: hz * 1.004, ratios: [1, 2.4], gain: 0.4, decay: 4, loose: 0.001 }); } },
  },
  "ember-caldera": {
    ground: "grit", loud: -34, room: { sec: 2.8, bright: 2300, first: 0.06, much: 0.7 },
    bed(s) {
      s.noise({ ...all, pass: "low", freq: 95, pink: 1, gain: 3, flutter: { hz: 0.6, depth: 0.4 } }).noise({ ...all, pass: "low", freq: 380, pink: 1, gain: 0.6, flutter: { hz: 7, depth: 0.4 } });
      s.scatter(130, 0, BED.sec, 1, (at) => s.noise({ at, pass: "high", freq: s.between(1500, 4200), gain: 0.5 * Math.pow(s.rnd(), 2.4), attack: 0.0005, decay: s.between(0.004, 0.02) }));
      s.scatter(34, 0, BED.sec, 1, (at) => s.tone({ at, freq: [s.between(60, 110), s.between(130, 230)], gain: s.between(0.1, 0.5), attack: 0.02, decay: s.between(0.06, 0.16) })); // (lava turning over)
    },
    now: { every: [8, 19], loud: -30, sec: 3, takes: 3, make(s) { s.noise({ pass: "low", freq: [110, 210, 70], pink: 1, gain: 2, attack: 0.5, hold: 0.4, decay: 1.8, flutter: { hz: 9, depth: 0.5 } }).tone({ at: 0.4, freq: [60, 34], gain: 0.8, attack: 0.3, decay: 1.5 }); } },
  },
  "bamboo-grove": {
    ground: "earth", loud: -40, room: { sec: 0.7, bright: 3000, first: 0.02, much: 0.4 },
    bed(s) {
      wind(s, 210, 0.6, 0); s.noise({ ...all, freq: 3100, q: 0.6, gain: 0.16, flutter: { hz: 0.27, depth: 0.75 } }); // (leaves)
      trickle(s, 0.3); chirr(s, 4300, 17, 0.12);
    },
    // (two stems knocking together)
    now: { every: [4, 13], loud: -33, sec: 1, takes: 4, make(s) { const hz = s.between(300, 520); s.struck({ hz, ratios: [1, 2.71, 5.1], gain: 0.7, decay: 0.2 }); if (s.rnd() < 0.6) s.struck({ at: s.between(0.12, 0.4), hz: hz * s.between(0.8, 1.2), ratios: [1, 2.71, 5.1], gain: 0.4, decay: 0.17 }); } },
  },
  "desert-canyon": {
    ground: "sand", loud: -39, room: { sec: 1.8, bright: 3800, first: 0.16, much: 0.5 },
    bed(s) { wind(s, 250, 1.1, 0.22, 520); s.noise({ ...all, pass: "high", freq: 3900, gain: 0.07, flutter: { hz: 0.23, depth: 0.85 } }); chirr(s, 5600, 31, 0.07); }, // (sand on the move)
    now: { every: [10, 24], loud: -33, sec: 3.4, takes: 2, make(s) { s.noise({ freq: [240, 620, 280], q: 0.8, pink: 1, gain: 1, attack: 1.2, decay: 2 }).noise({ pass: "high", freq: 3600, gain: 0.1, attack: 1.3, decay: 1.8 }); } },
  },
  "sunken-ruins": {
    ground: "wet", loud: -36, room: { sec: 2.1, bright: 3200, first: 0.045, much: 0.6 },
    bed(s) { s.noise({ ...all, freq: 2600, q: 0.4, gain: 0.32 }).noise({ ...all, pass: "low", freq: 420, pink: 1, gain: 0.35 }); drops(s, 420, 0.24, 700, 2600); trickle(s, 0.16); }, // (rain on stone and on water)
    now: { every: [14, 32], loud: -31, sec: 5, takes: 2, make(s) { s.scatter(6, 0, 2.4, 1, (at) => s.noise({ at, pass: "low", freq: [s.between(150, 300), 60], pink: 1, gain: s.between(0.7, 1.6), attack: 0.15, decay: s.between(1, 2.2) })); } }, // (thunder, far away)
  },
};

const ids = Object.keys(SCAPES) as ArenaId[];
const chance = (id: ArenaId, what: number) => seeded(9973 * (ids.indexOf(id) + 1) + what * 131);

/** One side of an arena's bed (0 left, 1 right). */
export function renderBed(id: ArenaId, side: 0 | 1): Float32Array {
  const s = new Sketch(BED.sec, chance(id, side));
  SCAPES[id].bed(s);
  return finish(looped(s.out, BED.over), SCAPES[id].loud, true);
}

/** One version of what is heard there now and then. */
export function renderNow(id: ArenaId, take: number): Float32Array | null {
  const now = SCAPES[id].now;
  if (!now) return null;
  const s = new Sketch(now.sec, chance(id, 10 + take));
  now.make(s);
  return finish(s.out, now.loud);
}

/** One side of the echo a place gives back: the first walls, then all of them at once, dying away and growing duller. */
export function renderRoom(room: Scape["room"], side: 0 | 1, seed = 1): Float32Array {
  const rnd = seeded(seed * 77 + side), n = Math.round(room.sec * RATE), out = new Float32Array(n), from = Math.round(room.first * RATE);
  let dull = 0, sum = 0;
  for (let i = from; i < n; i++) {
    const k = (i - from) / (n - from), g = 1 - Math.exp((-2 * Math.PI * room.bright * Math.pow(0.18, k)) / RATE);
    dull += g * (rnd() * 2 - 1 - dull);
    out[i] = dull * Math.exp(-6.9 * k) * Math.min(1, (i - from) / (0.012 * RATE));
  }
  for (let j = 0; j < 7; j++) { const i = Math.round((room.first * (0.5 + j * 0.42 + rnd() * 0.3)) * RATE); if (i < n) out[i] += (rnd() < 0.5 ? -1 : 1) * 0.55 * Math.pow(0.78, j); }
  for (const v of out) sum += v * v;
  const k = 1 / Math.sqrt(sum); // (as loud whatever its length)
  for (let i = 0; i < n; i++) out[i] *= k;
  return out;
}
