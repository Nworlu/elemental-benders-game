// Every sound of a fight, as a recipe: which noises, tones and struck things go into
// it, how loud it is meant to be, and how many versions of it are made (so a string
// of blows never sounds like one recording played over and over). bank.ts makes them
// in the background; sounds.ts says which plays when.
//
// Standard: every special attack has its hand or foot, its core and its burst (CLAUDE.md,
// "3-Layer VFX Rule"). Here that is heard as a gathering, a body and a tail.

import type { Element } from "../core/abilities";
import { Sketch, finish, looped, seeded } from "./dsp";

export type Recipe = {
  /** How many versions are made. */
  takes: number;
  /** Its length (s). */
  sec: number;
  /** How loud it is at its loudest (dB, see dsp.ts `loudness`). */
  loud: number;
  /** How much of it the place it is in gives back (0 to 1). */
  echo?: number;
  /** It goes round without a seam (a flame that keeps burning): this much of its end melts into its start (s). */
  round?: number;
  make: (s: Sketch) => void;
};

/** When the rush of a swing is at its strongest (s): it is started this long before the blow is due. */
export const SWING_PEAK = { light: 0.085, heavy: 0.15 } as const;
/** When the gathering of an ultimate breaks (s). */
export const GATHER = 0.82;

const STONE = [1, 1.47, 2.09, 2.56, 3.39, 4.21], WOOD = [1, 2.31, 3.87, 5.12], GLASS = [1, 1.34, 1.79, 2.66, 3.12, 4.37], METAL = [1, 1.503, 2.51, 3.27, 4.6, 5.93];

// --- the parts sounds are put together from ---------------------------------------------------

/** The crack of contact: the first few thousandths of a second that say "hit". */
function crack(s: Sketch, at: number, gain: number, bright = 3000): void {
  s.noise({ at, pass: "high", freq: bright, gain, attack: 0.0005, decay: 0.008 }).noise({ at, freq: [bright * 0.9, bright * 0.5], q: 0.8, gain: gain * 1.1, attack: 0.001, decay: 0.04 });
}
/** The weight behind it: a low tone that drops away. */
function thump(s: Sketch, at: number, from: number, to: number, gain: number, decay: number): void {
  s.tone({ at, freq: [from, to], gain, decay });
}
/** Little snaps of burning wood. */
function crackle(s: Sketch, n: number, from: number, to: number, gain: number, early = 1.6, fade = 0.8): void {
  s.scatter(n, from, to, early, (at, k) => s.noise({ at, pass: "high", freq: s.between(1800, 5200), gain: gain * Math.pow(s.rnd(), 1.8) * (1 - fade * k), attack: 0.0004, decay: s.between(0.004, 0.018) }));
}
/** Bubbles: each a small tone that rises as it nears the top. */
function bubbles(s: Sketch, n: number, from: number, to: number, gain: number, lo = 350, hi = 1500, early = 1.3, fade = 0.7): void {
  s.scatter(n, from, to, early, (at, k) => { const f = lo * Math.pow(hi / lo, s.rnd()); s.tone({ at, freq: [f, f * s.between(1.25, 1.9)], gain: gain * s.between(0.3, 1) * (1 - fade * k), attack: 0.003, decay: s.between(0.025, 0.07) }); });
}
/** Drops flung off a splash. */
function spray(s: Sketch, n: number, from: number, to: number, gain: number, early = 1.7): void {
  s.scatter(n, from, to, early, (at, k) => s.noise({ at, freq: s.between(1500, 6500), q: 2.5, gain: gain * s.between(0.2, 1) * (1 - 0.8 * k), attack: 0.001, decay: s.between(0.008, 0.035) }));
}
/** Broken stone coming to rest. */
function rubble(s: Sketch, n: number, from: number, to: number, gain: number, lo = 420, hi = 1700): void {
  s.scatter(n, from, to, 1.7, (at, k) => {
    const g = gain * s.between(0.2, 1) * (1 - 0.6 * k);
    s.struck({ at, hz: s.between(lo, hi), ratios: STONE.slice(0, 3), gain: g, decay: s.between(0.012, 0.04) }).noise({ at, freq: s.between(700, 2600), gain: g * 0.8, decay: 0.012 });
  });
}
/** Splinters of ice, high and glassy. */
function shards(s: Sketch, n: number, from: number, to: number, gain: number, early = 1.8, lo = 1900, hi = 6800): void {
  s.scatter(n, from, to, early, (at, k) => s.struck({ at, hz: s.between(lo, hi), ratios: GLASS.slice(0, 3), gain: gain * s.between(0.15, 1) * (1 - 0.5 * k), decay: s.between(0.02, 0.14), loose: 0.08 }));
}
/** Something quick going by: a rush that swells to `peak` and is gone. */
function rush(s: Sketch, peak: number, low: number, high: number, gain: number, q = 1.1, gone = 0.16): void {
  s.noise({ freq: [low, high, low * 1.3], q, pink: 0.6, gain, attack: peak, decay: gone }).noise({ freq: [low * 0.5, high * 0.45, low * 0.5], q: 0.7, pink: 1, gain: gain * 0.7, attack: peak, decay: gone * 1.2 });
}
/** Fire breathing in and out: the body of any flame. */
function flame(s: Sketch, at: number, sec: number, gain: number, deep = 1): void {
  s.noise({ at, pass: "low", freq: [170 * deep, 620 * deep, 130 * deep], pink: 1, gain, attack: sec * 0.06, hold: sec * 0.12, decay: sec * 0.8, flutter: { hz: 13, depth: 0.45 } })
    .noise({ at, freq: [700, 1150, 420], q: 0.7, pink: 1, gain: gain * 0.55, attack: sec * 0.04, hold: sec * 0.1, decay: sec * 0.7, flutter: { hz: 21, depth: 0.6 } })
    .noise({ at, pass: "high", freq: 3800, gain: gain * 0.07, attack: 0.01, decay: sec * 0.45 });
}
/** Water moving in a body. */
function flow(s: Sketch, at: number, sec: number, gain: number, high = 1700): void {
  s.noise({ at, freq: [420, high, 520], q: 0.8, pink: 0.7, gain, attack: sec * 0.22, hold: sec * 0.1, decay: sec * 0.7, flutter: { hz: 9, depth: 0.35 } })
    .noise({ at, pass: "low", freq: [260, 520, 180], pink: 1, gain: gain * 0.8, attack: sec * 0.18, hold: sec * 0.1, decay: sec * 0.75 });
}
/** The ground giving: a low roll that shakes. */
function rumble(s: Sketch, at: number, sec: number, gain: number, freq = 130): void {
  s.noise({ at, pass: "low", freq: [freq * 0.7, freq * 1.5, freq * 0.6], pink: 1, gain: gain * 2.2, attack: sec * 0.07, hold: sec * 0.2, decay: sec * 0.75, flutter: { hz: 11, depth: 0.5 } });
}
/** Cloth pulled tight and let go. */
function cloth(s: Sketch, at: number, gain: number): void {
  s.noise({ at, freq: [900, 2100, 1100], q: 0.7, pink: 0.5, gain, attack: 0.018, decay: 0.07, flutter: { hz: 38, depth: 0.6 } });
}

// --- the recipes ----------------------------------------------------------------------------

const STEP = { takes: 6, sec: 0.26 } as const;

const recipes = {
  // A blow landing. The element's own burst (below) is laid over it.
  "hit-light": { takes: 5, sec: 0.32, loud: -15, echo: 0.12, make(s) {
    crack(s, 0, 0.7, s.between(2400, 3400));
    s.noise({ freq: s.between(620, 860), q: 1.1, gain: 0.9, attack: 0.001, decay: 0.07 });
    thump(s, 0, s.between(185, 225), 74, 1.1, 0.13);
    cloth(s, 0.01, 0.12);
    s.drive(1.9);
  } },
  "hit-heavy": { takes: 4, sec: 0.6, loud: -11, echo: 0.28, make(s) {
    crack(s, 0, 0.8, s.between(1900, 2600));
    s.scatter(7, 0.002, 0.045, 1.2, (at) => s.noise({ at, freq: s.between(800, 2600), q: 1.6, gain: s.between(0.3, 0.8), attack: 0.0008, decay: 0.016 })); // (bone and cloth giving way)
    s.noise({ pass: "low", freq: [1700, 180], pink: 0.4, gain: 1, attack: 0.001, decay: 0.2 });
    thump(s, 0, s.between(290, 330), 88, 0.6, 0.09);
    thump(s, 0.004, s.between(138, 156), 41, 1.5, 0.34);
    s.drive(2.6);
  } },
  "hit-down": { takes: 3, sec: 1.3, loud: -9, echo: 0.5, make(s) {
    crack(s, 0, 1, 1700);
    s.scatter(10, 0.002, 0.07, 1.2, (at) => s.noise({ at, freq: s.between(500, 2200), q: 1.4, gain: s.between(0.3, 0.9), attack: 0.0008, decay: 0.022 }));
    s.noise({ pass: "low", freq: [2600, 420, 70], pink: 0.5, gain: 1.3, attack: 0.001, decay: 0.55 });
    thump(s, 0.004, 105, 27, 2, 0.95);
    s.noise({ at: 0.05, freq: [520, 190], q: 0.7, pink: 1, gain: 0.3, attack: 0.03, decay: 0.95 });
    s.drive(2.7);
  } },
  "hit-fire": { takes: 4, sec: 0.6, loud: -19, echo: 0.2, make(s) { flame(s, 0, s.between(0.36, 0.46), 1, 1.2); crackle(s, 14, 0.01, 0.45, 0.6); } },
  "hit-water": { takes: 4, sec: 0.55, loud: -19, echo: 0.2, make(s) {
    s.noise({ freq: [1500, 800], q: 0.7, gain: 0.9, attack: 0.001, decay: 0.045 }).noise({ pass: "high", freq: [2100, 4600], gain: 0.28, attack: 0.004, decay: 0.24 });
    thump(s, 0, 270, 120, 0.4, 0.09);
    spray(s, 26, 0.015, 0.34, 0.5);
    bubbles(s, 8, 0.05, 0.36, 0.22);
  } },
  "hit-earth": { takes: 4, sec: 0.75, loud: -18, echo: 0.24, make(s) {
    s.struck({ hz: s.between(170, 240), ratios: STONE, gain: 0.7, decay: 0.13, dull: 0.35 }).noise({ freq: [2300, 700], gain: 0.7, attack: 0.0008, decay: 0.05 });
    rumble(s, 0, 0.42, 0.55, 150);
    thump(s, 0, 92, 38, 0.6, 0.3);
    rubble(s, 18, 0.04, 0.62, 0.42);
  } },
  "hit-air": { takes: 4, sec: 0.42, loud: -20, echo: 0.2, make(s) {
    s.noise({ freq: [5200, 1200], q: 2.4, gain: 0.8, attack: 0.002, decay: 0.11 }).noise({ freq: [2700, 1300], q: 13, gain: 1.1, attack: 0.004, decay: 0.17 });
    s.noise({ pass: "low", freq: [620, 150], pink: 1, gain: 1.3, attack: 0.006, decay: 0.24 });
  } },
  "burn": { takes: 4, sec: 0.3, loud: -31, make(s) { s.noise({ pass: "high", freq: [4600, 2600], gain: 0.2, attack: 0.01, decay: 0.24 }); crackle(s, 9, 0, 0.24, 0.8, 1); } },

  // Turned aside.
  "block": { takes: 4, sec: 0.34, loud: -16, echo: 0.15, make(s) {
    s.struck({ hz: s.between(225, 265), ratios: WOOD, gain: 0.7, decay: 0.1 }).noise({ freq: 1500, q: 1, gain: 0.6, attack: 0.0008, decay: 0.035 });
    thump(s, 0, 165, 82, 0.9, 0.12); cloth(s, 0.012, 0.16);
    s.drive(1.5);
  } },
  "guard-break": { takes: 2, sec: 1.1, loud: -11, echo: 0.45, make(s) {
    s.scatter(7, 0, 0.075, 1.1, (at) => crack(s, at, s.between(0.4, 0.9), s.between(1600, 3400)));
    s.struck({ hz: 740, ratios: GLASS, gain: 0.32, decay: 0.55, dull: 0.2 });
    thump(s, 0, 230, 44, 1.2, 0.42);
    s.noise({ at: 0.02, freq: [3400, 260], q: 0.9, gain: 0.6, attack: 0.01, decay: 0.55 });
    shards(s, 22, 0.04, 0.8, 0.12);
    s.drive(1.7);
  } },
  "parry": { takes: 3, sec: 1.7, loud: -13, echo: 0.6, make(s) {
    const hz = s.between(1120, 1200);
    s.noise({ pass: "high", freq: 5200, gain: 0.8, attack: 0.0004, decay: 0.012 });
    s.struck({ hz, ratios: METAL, gain: 0.42, decay: 1.45, dull: 0.45, loose: 0.002 }).struck({ hz: hz + 5.5, ratios: METAL.slice(0, 3), gain: 0.26, decay: 1.2, dull: 0.5, loose: 0.001 });
    thump(s, 0, 430, 170, 0.45, 0.08);
  } },

  // Thrown: the rush of a limb, strongest just as the blow is due (SWING_PEAK).
  "swing-light": { takes: 6, sec: 0.36, loud: -25, make(s) { rush(s, SWING_PEAK.light, s.between(420, 560), s.between(1700, 2300), 1, 1.3, 0.14); cloth(s, SWING_PEAK.light * 0.7, 0.2); } },
  "swing-heavy": { takes: 5, sec: 0.55, loud: -21, echo: 0.1, make(s) { rush(s, SWING_PEAK.heavy, s.between(220, 290), s.between(1050, 1400), 1.2, 1, 0.26); cloth(s, SWING_PEAK.heavy * 0.6, 0.3); } },
  "cut-fire": { takes: 4, sec: 0.6, loud: -21, echo: 0.12, make(s) { rush(s, 0.09, 380, 1500, 0.7, 1, 0.2); flame(s, 0.04, 0.42, 1, 1.35); crackle(s, 12, 0.08, 0.5, 0.45); } },
  "cut-water": { takes: 4, sec: 0.55, loud: -22, echo: 0.12, make(s) { flow(s, 0, 0.36, 1, 2300); spray(s, 18, 0.08, 0.42, 0.3); bubbles(s, 5, 0.1, 0.38, 0.14); } },
  "cut-air": { takes: 4, sec: 0.42, loud: -23, echo: 0.12, make(s) { rush(s, 0.09, 700, 3200, 0.7, 2.6, 0.16); s.noise({ freq: [1500, 3700, 1250], q: 15, gain: 1.4, attack: 0.09, decay: 0.16 }); } },
  "cut-earth": { takes: 4, sec: 0.6, loud: -22, echo: 0.12, make(s) { rush(s, 0.12, 160, 700, 1, 0.9, 0.26); rumble(s, 0.02, 0.4, 0.5, 120); rubble(s, 9, 0.1, 0.5, 0.2); } },

  // Let go: a shot, a blast.
  "throw-fire": { takes: 4, sec: 0.75, loud: -18, echo: 0.2, make(s) { thump(s, 0, 150, 52, 0.6, 0.16); flame(s, 0, 0.62, 1.1, 1.3); rush(s, 0.05, 500, 1700, 0.4, 0.9, 0.35); crackle(s, 12, 0.02, 0.6, 0.45); } },
  "throw-water": { takes: 4, sec: 0.65, loud: -19, echo: 0.2, make(s) { flow(s, 0, 0.5, 1, 2000); thump(s, 0, 210, 95, 0.35, 0.12); spray(s, 14, 0.03, 0.45, 0.3); bubbles(s, 8, 0.02, 0.5, 0.2, 280, 1100); } },
  "throw-earth": { takes: 4, sec: 0.75, loud: -17, echo: 0.22, make(s) { s.struck({ hz: s.between(130, 170), ratios: STONE, gain: 0.55, decay: 0.12, dull: 0.4 }); thump(s, 0, 110, 40, 0.9, 0.3); rush(s, 0.07, 160, 620, 0.9, 0.8, 0.35); rubble(s, 14, 0.02, 0.6, 0.3); } },
  "throw-air": { takes: 4, sec: 0.6, loud: -20, echo: 0.2, make(s) { rush(s, 0.05, 480, 2500, 1, 1.6, 0.3); s.noise({ freq: [3400, 1200], q: 11, gain: 0.9, attack: 0.03, decay: 0.3 }); thump(s, 0, 180, 70, 0.3, 0.1); } },
  "ice-throw": { takes: 3, sec: 0.6, loud: -20, echo: 0.25, make(s) { rush(s, 0.05, 700, 2900, 0.6, 1.4, 0.25); shards(s, 14, 0, 0.45, 0.22); } },
  "dash-fire": { takes: 3, sec: 0.8, loud: -18, echo: 0.18, make(s) { rush(s, 0.06, 260, 1300, 1, 0.9, 0.4); flame(s, 0, 0.66, 1, 1.1); crackle(s, 10, 0.05, 0.6, 0.35); } },
  "dash-water": { takes: 3, sec: 0.7, loud: -19, echo: 0.18, make(s) { rush(s, 0.06, 260, 1100, 0.6, 0.9, 0.35); flow(s, 0, 0.6, 1, 1900); spray(s, 16, 0.06, 0.55, 0.28); } },
  "dash-earth": { takes: 3, sec: 0.8, loud: -18, echo: 0.18, make(s) { rush(s, 0.06, 170, 700, 0.8, 0.8, 0.35); s.noise({ freq: [900, 420], q: 1.2, gain: 0.5, attack: 0.03, decay: 0.45, flutter: { hz: 46, depth: 0.8 } }); rumble(s, 0, 0.5, 0.5); rubble(s, 14, 0.05, 0.7, 0.25); } },
  "dash-air": { takes: 3, sec: 0.7, loud: -20, echo: 0.18, make(s) { rush(s, 0.07, 340, 2100, 1, 1.3, 0.42); s.noise({ freq: [900, 2300, 1100], q: 12, gain: 0.9, attack: 0.08, decay: 0.38 }); } },

  // The body.
  "jump": { takes: 4, sec: 0.26, loud: -30, make(s) { cloth(s, 0, 0.7); s.noise({ pass: "low", freq: [420, 900], pink: 1, gain: 0.7, attack: 0.02, decay: 0.15 }); thump(s, 0, 120, 70, 0.25, 0.06); } },
  "land": { takes: 4, sec: 0.34, loud: -23, echo: 0.08, make(s) { thump(s, 0, 105, 46, 1, 0.16); s.noise({ pass: "low", freq: [1100, 200], gain: 0.6, attack: 0.002, decay: 0.1 }); cloth(s, 0.015, 0.25); } },
  "fall": { takes: 3, sec: 0.7, loud: -15, echo: 0.2, make(s) {
    thump(s, 0, 100, 36, 1.3, 0.28); s.noise({ pass: "low", freq: [1500, 160], pink: 0.4, gain: 1, attack: 0.002, decay: 0.2 }).noise({ freq: 1300, q: 0.8, gain: 0.4, attack: 0.001, decay: 0.04 });
    thump(s, 0.15, 125, 55, 0.5, 0.14); s.noise({ at: 0.15, pass: "low", freq: [1000, 240], gain: 0.4, decay: 0.1 }); // (an arm, after the back)
    cloth(s, 0.02, 0.3); cloth(s, 0.2, 0.18);
    s.drive(1.6);
  } },
  "stun": { takes: 2, sec: 0.8, loud: -26, echo: 0.3, make(s) { s.struck({ hz: 520, ratios: [1, 1.02, 2.76], gain: 0.4, decay: 0.75, loose: 0.01 }).noise({ freq: [800, 240], q: 2, pink: 1, gain: 0.6, attack: 0.05, decay: 0.5 }); } },

  // Feet, by what they come down on.
  "step-stone": { ...STEP, loud: -34, echo: 0.1, make(s) { s.struck({ hz: s.between(420, 620), ratios: STONE.slice(0, 4), gain: 0.35, decay: 0.03 }); thump(s, 0, 128, 72, 0.7, 0.05); s.noise({ freq: [2300, 1100], q: 0.9, gain: 0.45, attack: 0.001, decay: 0.022 }).noise({ at: 0.035, freq: [2900, 1500], q: 0.8, gain: 0.16, attack: 0.012, decay: 0.06 }); } },
  "step-grit": { ...STEP, loud: -33, echo: 0.1, make(s) { thump(s, 0, 118, 66, 0.7, 0.055); s.noise({ freq: [1900, 900], gain: 0.4, attack: 0.001, decay: 0.03 }).scatter(11, 0, 0.12, 1.2, (at) => s.noise({ at, freq: s.between(1500, 4800), q: 2.5, gain: s.between(0.1, 0.6), attack: 0.0006, decay: 0.009 })); } },
  "step-ice": { ...STEP, loud: -34, echo: 0.12, make(s) { s.struck({ hz: s.between(1300, 1900), ratios: GLASS.slice(0, 4), gain: 0.28, decay: 0.05 }); thump(s, 0, 145, 84, 0.5, 0.05); s.noise({ at: 0.012, freq: [5200, 3300], q: 1.1, gain: 0.32, attack: 0.012, decay: 0.09, flutter: { hz: 70, depth: 0.7 } }); } },
  "step-sand": { ...STEP, loud: -36, make(s) { s.noise({ freq: [1300, 620], q: 0.6, gain: 0.7, attack: 0.018, decay: 0.12 }).scatter(16, 0, 0.16, 1, (at) => s.noise({ at, pass: "high", freq: s.between(2600, 5200), gain: s.between(0.05, 0.3), attack: 0.001, decay: 0.01 })); thump(s, 0.004, 88, 58, 0.45, 0.06); } },
  "step-earth": { ...STEP, loud: -35, make(s) { thump(s, 0, 102, 56, 0.9, 0.07); s.noise({ pass: "low", freq: [900, 260], pink: 0.6, gain: 0.8, attack: 0.004, decay: 0.07 }).scatter(7, 0.005, 0.13, 1, (at) => s.noise({ at, freq: s.between(2400, 5400), q: 2, gain: s.between(0.08, 0.34), attack: 0.001, decay: 0.014 })); } },
  "step-wet": { ...STEP, sec: 0.32, loud: -33, echo: 0.12, make(s) { thump(s, 0, 122, 70, 0.6, 0.05); s.noise({ freq: [2100, 1000], gain: 0.4, attack: 0.001, decay: 0.03 }).noise({ at: 0.008, pass: "high", freq: [2500, 4400], gain: 0.2, attack: 0.006, decay: 0.09 }); spray(s, 9, 0.01, 0.2, 0.24); bubbles(s, 2, 0.03, 0.14, 0.12); } },
  "step-water": { ...STEP, sec: 0.55, loud: -27, echo: 0.12, make(s) { s.noise({ freq: [900, 1500, 700], q: 0.7, gain: 0.8, attack: 0.006, decay: 0.14 }).noise({ at: 0.02, pass: "high", freq: [2100, 4000], gain: 0.25, attack: 0.02, decay: 0.26 }); thump(s, 0, 200, 90, 0.5, 0.08); spray(s, 20, 0.03, 0.42, 0.3); bubbles(s, 7, 0.05, 0.4, 0.26, 240, 950); } },

  // Ice.
  "freeze": { takes: 3, sec: 1, loud: -17, echo: 0.4, make(s) {
    s.noise({ pass: "high", freq: [3200, 7000], gain: 0.35, attack: 0.2, decay: 0.22 });
    s.scatter(46, 0, 0.34, 0.6, (at, k) => s.struck({ at, hz: s.between(2200, 6800), ratios: GLASS.slice(0, 2), gain: s.between(0.05, 0.4) * (0.4 + k), decay: s.between(0.01, 0.06), loose: 0.1 }));
    s.struck({ at: 0.32, hz: 1180, ratios: GLASS, gain: 0.3, decay: 0.6, dull: 0.25 }); thump(s, 0.32, 190, 82, 0.6, 0.14); crack(s, 0.32, 0.5, 3600);
  } },
  "shatter": { takes: 3, sec: 1.3, loud: -14, echo: 0.42, make(s) { crack(s, 0, 1, 3200); crack(s, 0.03, 0.6, 2400); thump(s, 0, 150, 55, 0.8, 0.2); s.noise({ freq: [4200, 1500], q: 0.7, gain: 0.6, attack: 0.002, decay: 0.3 }); shards(s, 80, 0, 1.1, 0.3, 2.2); } },

  // The big moves of each element.
  "tide": { takes: 2, sec: 1.9, loud: -11, echo: 0.4, make(s) {
    s.noise({ pass: "low", freq: [170, 900, 300], pink: 1, gain: 1.6, attack: 0.26, hold: 0.12, decay: 1.1, flutter: { hz: 7, depth: 0.25 } });
    s.noise({ freq: [500, 2600, 900], q: 0.6, pink: 0.4, gain: 0.8, attack: 0.3, decay: 0.9 }).noise({ at: 0.2, pass: "high", freq: [2600, 4600], gain: 0.22, attack: 0.18, decay: 0.95 });
    s.tone({ freq: [74, 33], gain: 1.1, attack: 0.05, hold: 0.15, decay: 0.8 });
    s.noise({ at: 0.4, pass: "low", freq: [4200, 350], pink: 0.5, gain: 0.8, attack: 0.02, decay: 0.7 }); // (it comes down)
    spray(s, 60, 0.35, 1.5, 0.3); bubbles(s, 34, 0.3, 1.6, 0.17, 180, 900);
    s.drive(1.5);
  } },
  "tide-freeze": { takes: 2, sec: 1.4, loud: -14, echo: 0.5, make(s) {
    s.scatter(90, 0, 0.42, 0.7, (at, k) => s.struck({ at, hz: s.between(1500, 6400), ratios: GLASS.slice(0, 2), gain: s.between(0.05, 0.4) * (0.5 + k), decay: s.between(0.015, 0.08), loose: 0.1 }));
    s.noise({ pass: "high", freq: [2600, 6800], gain: 0.4, attack: 0.3, decay: 0.3 });
    // (the groan of thick ice: it falls as it runs away through the sheet)
    s.tone({ at: 0.3, freq: [1500, 260, 120], gain: 0.35, attack: 0.001, decay: 0.32 }).tone({ at: 0.36, freq: [900, 180, 90], gain: 0.4, attack: 0.001, decay: 0.45 });
    s.struck({ at: 0.42, hz: 640, ratios: GLASS, gain: 0.35, decay: 0.8, dull: 0.2 }); crack(s, 0.42, 0.7, 3000); thump(s, 0.42, 130, 46, 0.9, 0.3);
  } },
  "tide-break": { takes: 2, sec: 1.8, loud: -12, echo: 0.45, make(s) {
    for (const at of [0, 0.07, 0.16]) { crack(s, at, 1 - at * 3, 2600); thump(s, at, 140, 42, 1 - at * 2, 0.3); }
    s.noise({ freq: [3600, 900], q: 0.6, gain: 0.7, attack: 0.004, decay: 0.55 }); shards(s, 130, 0, 1.5, 0.3, 1.9, 1100, 6200); rubble(s, 18, 0.15, 1.2, 0.2, 700, 2200);
  } },
  "tempest": { takes: 2, sec: 2.7, loud: -9, echo: 0.45, make(s) {
    crack(s, 0, 0.8, 1500);
    s.tone({ freq: [92, 25], gain: 2, attack: 0.004, hold: 0.05, decay: 1.2 });
    s.noise({ pass: "low", freq: [350, 1700, 160], pink: 0.8, gain: 2, attack: 0.025, hold: 0.08, decay: 1 });
    s.noise({ freq: [420, 760, 300], q: 0.8, pink: 1, gain: 1.6, attack: 0.12, hold: 0.55, decay: 1.1, flutter: { hz: 17, depth: 0.5 } });
    s.noise({ freq: [300, 1050, 380], q: 3.5, pink: 1, gain: 1.8, attack: 0.2, hold: 0.4, decay: 0.9, flutter: { hz: 3.4, depth: 0.85 } }); // (the whirl, turning)
    s.noise({ pass: "high", freq: [2600, 4200], gain: 0.16, attack: 0.1, hold: 0.3, decay: 1.2 });
    crackle(s, 110, 0.15, 2.5, 0.75, 1.2);
    s.drive(1.9);
  } },
  "explosion": { takes: 3, sec: 1.6, loud: -10, echo: 0.45, make(s) {
    crack(s, 0, 0.9, 1800); thump(s, 0, 112, 28, 1.9, 0.75); s.noise({ pass: "low", freq: [3400, 500, 110], pink: 0.6, gain: 1.6, attack: 0.003, decay: 0.8 });
    flame(s, 0.04, 1.2, 1, 1); crackle(s, 40, 0.06, 1.4, 0.6, 1.4); s.drive(2.3);
  } },
  "pillar": { takes: 3, sec: 1.3, loud: -13, echo: 0.35, make(s) { thump(s, 0, 125, 36, 1.1, 0.4); flame(s, 0, 1.1, 1.4, 1.15); rush(s, 0.09, 260, 1500, 0.8, 0.8, 0.6); crackle(s, 28, 0.05, 1.1, 0.5); s.drive(1.6); } },
  "stone-rise": { takes: 4, sec: 1, loud: -14, echo: 0.3, make(s) {
    rumble(s, 0, 0.5, 0.9, 120); s.noise({ freq: [300, 760], q: 1.8, gain: 1, attack: 0.03, decay: 0.24, flutter: { hz: 52, depth: 0.85 } }); // (stone on stone)
    for (const at of [0, 0.06, 0.13]) s.struck({ at, hz: s.between(120, 260), ratios: STONE, gain: 0.7, decay: 0.12, dull: 0.35 });
    thump(s, 0.13, 96, 34, 1.1, 0.36); rubble(s, 26, 0.12, 0.9, 0.4); s.drive(1.5);
  } },
  "stone-break": { takes: 3, sec: 1.1, loud: -13, echo: 0.3, make(s) { for (const at of [0, 0.025, 0.07]) { crack(s, at, 0.7, 2000); s.struck({ at, hz: s.between(150, 330), ratios: STONE, gain: 0.8, decay: 0.11, dull: 0.3 }); } thump(s, 0, 120, 38, 1, 0.3); rubble(s, 44, 0.03, 1, 0.5); s.drive(1.5); } },
  "quake": { takes: 2, sec: 2.1, loud: -9, echo: 0.42, make(s) {
    s.tone({ freq: [78, 26], gain: 2, attack: 0.004, hold: 0.08, decay: 1.2 }); rumble(s, 0, 1.7, 1.2, 105);
    for (let i = 0; i < 7; i++) { const at = i * 0.06 + s.between(0, 0.04); s.struck({ at, hz: s.between(95, 230), ratios: STONE, gain: 0.8 - i * 0.07, decay: 0.16, dull: 0.35 }); crack(s, at, 0.5 - i * 0.05, 1500); }
    rubble(s, 70, 0.1, 1.9, 0.5, 300, 1500); s.drive(2);
  } },
  "gust": { takes: 3, sec: 1, loud: -17, echo: 0.3, make(s) { rush(s, 0.14, 230, 1500, 1.4, 0.9, 0.6); s.noise({ freq: [700, 1900, 800], q: 10, gain: 1.2, attack: 0.16, decay: 0.5 }); thump(s, 0.08, 100, 45, 0.6, 0.25); } },
  "tornado": { takes: 2, sec: 3, loud: -15, echo: 0.3, make(s) {
    s.noise({ freq: [260, 700, 620, 280], q: 1, pink: 1, gain: 1.6, attack: 0.35, hold: 1.5, decay: 1, flutter: { hz: 2.7, depth: 0.55 } });
    s.noise({ freq: [380, 560, 500, 330], q: 9, pink: 1, gain: 1.8, attack: 0.4, hold: 1.4, decay: 0.9, flutter: { hz: 2.7, depth: 0.7 } });
    s.noise({ pass: "high", freq: 2400, gain: 0.1, attack: 0.5, hold: 1.3, decay: 0.9, flutter: { hz: 5.4, depth: 0.7 } }); rumble(s, 0, 2.6, 0.5, 80);
  } },
  "wave": { takes: 2, sec: 2, loud: -12, echo: 0.35, make(s) {
    s.noise({ pass: "low", freq: [150, 620, 780, 260], pink: 1, gain: 1.7, attack: 0.3, hold: 0.6, decay: 0.9, flutter: { hz: 5, depth: 0.25 } }).noise({ freq: [600, 1900, 2200, 800], q: 0.6, pink: 0.4, gain: 0.7, attack: 0.35, hold: 0.55, decay: 0.8 });
    s.tone({ freq: [62, 38], gain: 0.9, attack: 0.15, hold: 0.4, decay: 0.7 }); spray(s, 50, 0.4, 1.8, 0.28, 1); bubbles(s, 30, 0.2, 1.8, 0.16, 180, 850, 1);
  } },
  "geyser": { takes: 3, sec: 1.4, loud: -13, echo: 0.32, make(s) { thump(s, 0, 130, 45, 1, 0.3); s.noise({ freq: [380, 2100, 1300], q: 0.6, pink: 0.5, gain: 1.4, attack: 0.05, hold: 0.25, decay: 0.8 }).noise({ pass: "low", freq: [180, 500, 160], pink: 1, gain: 1.2, attack: 0.04, hold: 0.2, decay: 0.7 }); spray(s, 46, 0.1, 1.2, 0.35, 1.1); bubbles(s, 16, 0.02, 0.9, 0.2, 200, 800); } },
  "whirlpool": { takes: 1, sec: 3, loud: -15, echo: 0.3, make(s) { s.noise({ freq: [320, 900, 800, 360], q: 0.9, pink: 0.8, gain: 1.4, attack: 0.5, hold: 1.2, decay: 1.2, flutter: { hz: 1.9, depth: 0.6 } }).noise({ pass: "low", freq: [140, 380, 160], pink: 1, gain: 1.3, attack: 0.4, hold: 1.2, decay: 1.2, flutter: { hz: 1.9, depth: 0.4 } }); bubbles(s, 60, 0.1, 2.8, 0.18, 170, 900, 1, 0.3); } },
  "bolt": { takes: 3, sec: 2.2, loud: -9, echo: 0.55, make(s) {
    for (const at of [0, 0.018, 0.047, 0.09]) crack(s, at, 1.2 - at * 6, s.between(2600, 4600));
    s.scatter(60, 0, 0.17, 1.4, (at) => s.noise({ at, freq: s.between(1200, 6500), q: 1.8, gain: s.between(0.2, 0.9), attack: 0.0004, decay: 0.007 })); // (the air tearing)
    thump(s, 0.004, 120, 30, 1.5, 0.6);
    s.scatter(7, 0.06, 1.3, 1.1, (at, k) => s.noise({ at, pass: "low", freq: [s.between(260, 620), 70], pink: 1, gain: 1.7 * (1 - 0.7 * k), attack: 0.03, decay: s.between(0.35, 0.8) })); // (and the roll of it, from further and further off)
    s.drive(2);
  } },
  "whip": { takes: 3, sec: 0.6, loud: -15, echo: 0.35, make(s) { rush(s, 0.19, 380, 2900, 0.8, 1.2, 0.05); crack(s, 0.2, 1.3, 4200); s.noise({ at: 0.2, freq: [3200, 700], q: 0.8, gain: 0.7, attack: 0.0008, decay: 0.09 }); thump(s, 0.2, 240, 90, 0.5, 0.06); } },
  "tentacles": { takes: 2, sec: 2, loud: -14, echo: 0.3, make(s) { flow(s, 0, 1.7, 1.4, 1500); for (const at of [0.25, 0.55, 0.85, 1.15]) { s.noise({ at, freq: [1500, 700], q: 0.8, gain: 0.8, attack: 0.002, decay: 0.07 }); thump(s, at, 200, 80, 0.5, 0.12); } bubbles(s, 44, 0.05, 1.8, 0.2, 180, 1000, 1); spray(s, 34, 0.25, 1.7, 0.3, 1); } },
  "lava": { takes: 2, sec: 3, loud: -11, echo: 0.4, make(s) {
    rumble(s, 0, 0.6, 0.9, 110); s.tone({ at: 0.42, freq: [76, 26], gain: 1.8, decay: 0.95 }); s.noise({ at: 0.42, pass: "low", freq: [2400, 420, 120], pink: 0.6, gain: 1.6, attack: 0.004, decay: 0.8 }); flame(s, 0.42, 1.9, 0.8, 0.8);
    s.scatter(26, 0.6, 2.8, 1, (at) => s.tone({ at, freq: [s.between(70, 130), s.between(150, 260)], gain: s.between(0.15, 0.5), attack: 0.012, decay: s.between(0.05, 0.12) })); crackle(s, 40, 0.5, 2.8, 0.45, 1); s.drive(1.7);
  } },
  "sphere": { takes: 2, sec: 1.9, loud: -15, echo: 0.35, make(s) { s.noise({ freq: [300, 1000, 1500, 500], q: 1.4, pink: 0.8, gain: 1.4, attack: 0.25, hold: 0.7, decay: 0.8, flutter: { hz: 6, depth: 0.6 } }).noise({ freq: [520, 880, 1200, 420], q: 11, pink: 0.6, gain: 1.5, attack: 0.25, hold: 0.7, decay: 0.7, flutter: { hz: 6, depth: 0.6 } }); rumble(s, 0, 1.4, 0.4, 90); } },

  // An ultimate gathering, for as long as the camera holds on whoever it is; and the moment it breaks.
  "gather-fire": { takes: 1, sec: GATHER + 0.12, loud: -16, echo: 0.3, make(s) { gather(s); s.noise({ freq: [260, 420, 1500], q: 0.8, pink: 1, gain: 1.1, attack: GATHER, decay: 0.05, flutter: { hz: 19, depth: 0.5 } }); crackle(s, 30, 0, GATHER, 0.45, 0.6, 0); } },
  "gather-water": { takes: 1, sec: GATHER + 0.12, loud: -16, echo: 0.3, make(s) { gather(s); s.noise({ freq: [340, 700, 2200], q: 0.9, pink: 0.6, gain: 0.8, attack: GATHER, decay: 0.05, flutter: { hz: 8, depth: 0.4 } }); bubbles(s, 34, 0, GATHER, 0.2, 260, 1500, 0.6, 0); } },
  "gather-earth": { takes: 1, sec: GATHER + 0.12, loud: -15, echo: 0.3, make(s) { gather(s); s.noise({ pass: "low", freq: [70, 130, 330], pink: 1, gain: 2.6, attack: GATHER, decay: 0.05, flutter: { hz: 13, depth: 0.5 } }); rubble(s, 30, 0, GATHER, 0.3); } },
  "gather-air": { takes: 1, sec: GATHER + 0.12, loud: -17, echo: 0.3, make(s) { gather(s); s.noise({ freq: [420, 900, 3000], q: 5, pink: 0.4, gain: 1.1, attack: GATHER, decay: 0.05, flutter: { hz: 5, depth: 0.5 } }); } },
  "release": { takes: 2, sec: 1.4, loud: -11, echo: 0.5, make(s) { crack(s, 0, 0.8, 1900); thump(s, 0, 98, 28, 2, 0.95); s.noise({ pass: "low", freq: [2600, 380, 90], pink: 0.6, gain: 1.2, attack: 0.002, decay: 0.7 }); s.drive(2.2); } },
  "full-charge": { takes: 1, sec: 0.8, loud: -20, echo: 0.4, make(s) { s.struck({ hz: 880, ratios: [1, 1.5, 2.01, 3.02], gain: 0.3, decay: 0.7, dull: 0.4, loose: 0.002 }).noise({ freq: [1200, 5200], q: 1.5, gain: 0.4, attack: 0.07, decay: 0.12 }); } },

  // What lasts for as long as a fighter keeps it up.
  "keep-fire": { takes: 1, sec: 3.6, loud: -22, round: 0.6, make(s) { s.noise({ pass: "low", freq: 480, pink: 1, gain: 1.2, attack: 0.001, hold: 4, decay: 1, flutter: { hz: 12, depth: 0.4 } }).noise({ freq: 900, q: 0.6, pink: 1, gain: 0.7, attack: 0.001, hold: 4, decay: 1, flutter: { hz: 19, depth: 0.55 } }).noise({ pass: "high", freq: 3600, gain: 0.05, attack: 0.001, hold: 4, decay: 1 }); crackle(s, 60, 0, 3.6, 0.5, 1, 0); } },
  "keep-water": { takes: 1, sec: 3.6, loud: -24, round: 0.6, make(s) { s.noise({ freq: 800, q: 0.6, pink: 0.7, gain: 1, attack: 0.001, hold: 4, decay: 1, flutter: { hz: 6, depth: 0.4 } }).noise({ pass: "low", freq: 330, pink: 1, gain: 0.8, attack: 0.001, hold: 4, decay: 1, flutter: { hz: 3.5, depth: 0.4 } }); bubbles(s, 90, 0, 3.6, 0.22, 260, 1400, 1, 0); } },
  "keep-earth": { takes: 1, sec: 3.6, loud: -21, round: 0.6, make(s) { s.noise({ pass: "low", freq: 125, pink: 1, gain: 2.6, attack: 0.001, hold: 4, decay: 1, flutter: { hz: 10, depth: 0.5 } }).noise({ freq: 420, q: 1.6, gain: 0.5, attack: 0.001, hold: 4, decay: 1, flutter: { hz: 43, depth: 0.85 } }); rubble(s, 50, 0, 3.6, 0.3); } },
  "keep-air": { takes: 1, sec: 3.6, loud: -25, round: 0.6, make(s) { s.noise({ freq: 620, q: 1, pink: 0.9, gain: 1.1, attack: 0.001, hold: 4, decay: 1, flutter: { hz: 1.7, depth: 0.5 } }).noise({ freq: 1050, q: 9, pink: 0.5, gain: 0.8, attack: 0.001, hold: 4, decay: 1, flutter: { hz: 1.1, depth: 0.7 } }); } },

  // The rounds.
  "drum": { takes: 2, sec: 1.5, loud: -13, echo: 0.5, make(s) {
    s.tone({ freq: [128, 62, 56], gain: 1.6, attack: 0.001, decay: 0.95 }).struck({ hz: 61, ratios: [1.59, 2.14, 2.3, 2.65, 2.92, 3.6], gain: 0.6, decay: 0.34, loose: 0.01 });
    s.noise({ pass: "low", freq: [1100, 160], gain: 0.8, attack: 0.001, decay: 0.16 }).noise({ freq: 2100, q: 1.3, gain: 0.5, attack: 0.0006, decay: 0.014 }); s.drive(1.5);
  } },
  "gong": { takes: 1, sec: 5, loud: -13, echo: 0.55, make(s) {
    // (a wide sheet of bronze: many notes that do not agree, the high ones waking a moment after the low)
    for (let i = 0; i < 46; i++) {
      const hz = 71 * Math.pow(34, Math.pow(i / 45, 0.85)) * s.between(0.97, 1.03), high = i / 45;
      s.tone({ freq: hz, gain: s.between(0.4, 1) * 0.4 * Math.pow(1 - high * 0.75, 1.6), attack: 0.004 + 0.32 * high * s.between(0.5, 1), decay: 4.6 * Math.pow(1 - high * 0.72, 1.2) });
    }
    thump(s, 0, 150, 70, 0.9, 0.3); s.noise({ freq: 700, q: 0.8, gain: 0.5, attack: 0.002, decay: 0.07 });
  } },
} satisfies Record<string, Recipe>;

function gather(s: Sketch): void {
  // (three voices climbing, a little apart, into the break)
  for (const [f, g] of [[55, 0.5], [82.6, 0.3], [110.4, 0.24]] as const) s.tone({ freq: [f, f * 1.5, f * 4], gain: g, attack: GATHER, decay: 0.06, rich: 0.8 });
}

export type SoundName = keyof typeof recipes;
export const RECIPES: Record<SoundName, Recipe> = recipes;
export const SOUND_NAMES = Object.keys(recipes) as SoundName[];

/** The names that exist for every element, so a sound can be asked for by it. */
export const ofElement = <P extends "hit" | "cut" | "throw" | "dash" | "gather" | "keep">(part: P, el: Element) => `${part}-${el}` as `${P}-${Element}`;

function seedOf(name: string, take: number): number {
  let h = 2166136261 ^ (take * 7919);
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Make one version of a sound (samples at dsp.ts RATE). */
export function renderTake(name: SoundName, take: number): Float32Array {
  const r = RECIPES[name], s = new Sketch(r.sec, seeded(seedOf(name, take)));
  r.make(s);
  return r.round ? finish(looped(s.out, r.round), r.loud, true) : finish(s.out, r.loud);
}
