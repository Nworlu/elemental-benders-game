// A library of capoeira moves (Mixamo's Capoeira pack and a few more), cut at
// their strikes. Any style, and any character made later (custom ones too),
// can use them: every clip is converted to the fighter's own skeleton when it
// loads (see animation/clips.ts and animation/retarget.ts), whatever its size.
// Each cut is (start, strike, end) in seconds, measured from the clip.

import type { AnimCut } from "../core/abilities";
import type { StyleClips } from "../core/kit";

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
  flipKick: cut(A("flip-kick"), 0.45, 1.0, 1.75, "clamp"), // a somersault: take-off 0.55 s, a kick at the top (1.0 s), feet down 1.5 s
  cartwheel: cut(A("cartwheel"), 0.8, 1.5, 2.4), // a cartwheel travelling forward (3 m), the legs over the top at 1.5 s
  // Spinning, jumping kicks.
  insideCrescent: cut(A("inside-crescent-kick"), 0.55, 1.4, 2.3), // a crouch, then a jumping spin, the right leg sweeping in at the top
  butterflyTwirl: cut(A("butterfly-twirl"), 0.6, 1.45, 2.3), // a spin into a butterfly twist, body flat in the air, legs scissoring (2.5 m forward)
  aerialEvade: cut(A("aerial-evade"), 0.9, 2.05, 2.85), // a spin away, then an aerial (no hands) carrying her 2.4 m to her right
  // Dives from the air (whole-body, the physics carries the height).
  stylishFlip: cut(A("stylish-flip"), 0.35, 1.35, 2.1, "clamp"), // a flip down out of the air into a crouched three-point landing (1.35 s)
} as const;

/**
 * An acrobat's body: loose legs in a fall, a soft crouched landing, and a
 * kip-up off her back instead of standing up slowly after a knockdown.
 */
export const ACROBAT_CLIPS: StyleClips = {
  fall: { file: A("falling-idle") },
  land: { file: A("falling-to-landing"), start: 0.25, speed: 1.3 }, // feet down 0.3 s, crouched 0.5 s, standing 0.8 s
  gettingUp: { file: A("kip-up"), start: 0.15, speed: 1.35 }, // legs over 0.6 s, the kick up 0.8 s, on her feet 1.6 s
};

/** Footwork in the ginga, the swaying capoeira base: advancing, retreating, and swaying in place (for sidesteps). */
export const GINGA_FOOTWORK = { forward: A("ginga-forward"), back: A("ginga-backward"), side: A("ginga"), speed: 2.2 } as const;
