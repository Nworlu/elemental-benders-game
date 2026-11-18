// A library of capoeira moves (Mixamo's Capoeira pack and a few more), cut at
// their strikes. Any style, and any character made later (custom ones too),
// can use them: every clip is converted to the fighter's own skeleton when it
// loads (see animation/clips.ts and animation/retarget.ts), whatever its size.
// Each cut is (start, strike, end) in seconds, measured from the clip.

import type { AnimCut } from "../core/abilities";

const A = (f: string) => `/animations/aera/${f}.fbx`;
const cut = (file: string, start: number, peak: number, end: number, hips?: "clamp" | "pin"): AnimCut => ({ file, start, peak, end, ...(hips ? { hips } : {}) });

export const CAPOEIRA = {
  // Palm strikes and casting (Aera's own downloads).
  gustPalm: cut(A("gust-palm"), 0.35, 0.78, 1.35),
  twinPalm: cut(A("twin-palm"), 0.45, 0.93, 1.6),
  whirlwind: cut(A("whirlwind"), 0.25, 0.87, 1.8),
  // Kicks.
  armada: cut(A("armada"), 0.55, 1.2, 1.63), // a full spin, the heel sweeping round
  martelo: cut(A("martelo-2"), 0.1, 0.4, 0.95),
  martelo3: cut(A("martelo-3"), 0.45, 0.87, 1.4),
  meiaLuaFrente: cut(A("meia-lua-de-frente"), 0.45, 0.87, 1.5),
  meiaLuaCompasso: cut(A("meia-lua-de-compasso"), 0.6, 1.27, 1.7), // spinning, a hand on the floor
  meiaLuaBack: cut(A("meia-lua-back"), 1.1, 1.67, 2.1), // the compasso spun the other way
  queshada: cut(A("queshada-2"), 1.05, 1.67, 2.0),
  queshada1: cut(A("queshada-1"), 1.6, 2.2, 2.57),
  chapa: cut(A("chapa-2"), 0.05, 0.33, 0.9),
  chapaGiro: cut(A("chapa-giratoria-2"), 1.2, 1.87, 2.37),
  chapaGiroLow: cut(A("chapa-giratoria"), 1.2, 1.8, 2.4),
  bencao: cut(A("bencao"), 0.15, 0.47, 1.0),
  pontera: cut(A("pontera"), 0.2, 0.53, 1.1),
  marteloChao: cut(A("martelo-do-chau"), 0.65, 1.2, 1.9), // a kick launched from the floor
  marteloSemMao: cut(A("martelo-sem-mao"), 0.7, 1.27, 1.9), // the same, no hands
  chapeuDeCouro: cut(A("chapeu-de-couro"), 1.0, 1.6, 2.2), // a spinning heel kick
  hurricane: cut(A("hurricane-kick"), 0.35, 1.73, 1.83), // four spins in the air
  flyingKick: cut(A("flying-kick"), 0.0, 0.3, 1.2, "clamp"),
  jumpAttack: cut(A("jump-attack"), 1.0, 1.67, 2.4, "clamp"),
  // Sweeps, flips and dodges.
  rasteira: cut(A("rasteira-1"), 1.0, 1.6, 1.87),
  rasteira2: cut(A("rasteira-2"), 1.5, 2.13, 2.45),
  macaco: cut(A("macaco-side"), 0.6, 1.33, 2.6), // a one-handed flip away
  esquivaSpin: cut(A("esquiva-2"), 0.0, 0.4, 1.1),
  esquivaLow: cut(A("esquiva-3"), 0.0, 0.47, 1.2),
  dodgeLeft: cut(A("dodge-left"), 0.0, 0.4, 0.9),
  dodgeRight: cut(A("dodge-right"), 0.0, 0.4, 0.9),
  // Acrobatics.
  au: cut(A("au"), 0.8, 1.5, 2.4), // a cartwheel, travelling to her left
  backflip: cut("/animations/lian/backflip.fbx", 0.3, 1.1, 1.9, "clamp"), // crouch, take-off 0.65 s, upside down 1.1 s, landing 1.35 s
  flipKick: cut("/animations/kael/moves/flip-kick.fbx", 0.45, 1.0, 1.75, "clamp"), // a somersault with a kick at the top
} as const;

/** Footwork in the ginga, the swaying capoeira base: advancing, retreating, and swaying in place (for sidesteps). */
export const GINGA_FOOTWORK = { forward: A("ginga-forward"), back: A("ginga-backward"), side: A("ginga"), speed: 2.2 } as const;
