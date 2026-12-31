// The slash of a fire strike, in numbers: how it whips along its arc and burns
// off it, where its embers fly and how its light flickers. FireSlashVFX draws it,
// from the shader in fireSlashShader.ts.
//
// Standard: CLAUDE.md, "Curved Mesh Slash Ribbons" and "3-Layer VFX Rule".

import * as THREE from "three";

/** Lengths in metres, angles in radians, times in ms. */
export const FIRE_SLASH = {
  /** uProgress runs from 0 to 1 over this long... */
  durationMs: 220,
  /** ...the streak whipping from the arc's tail to its tip in this share of it, and burning off, tail first, in the rest. */
  whipShare: 0.42,
  /** A strike's whip is at the tip this long after the blow lands. */
  followMs: 30,
  /** How bright its white-yellow heart is: the bloom takes what is over 1. */
  emissiveIntensity: 2.6,
  /** Its shape when none is given: how much of a circle, how far out, and how wide it is at its widest (a share of its radius). */
  arc: 2.6,
  radius: 1.4,
  width: 0.5,
  embers: {
    count: 18,
    lifeMs: 400,
    /** How fast they leave along the arc, outward from it, and to either side of it (m/s). */
    along: [4, 9],
    outward: [0.4, 2.8],
    aside: 1.6,
    /** The air stops them (per second) and they fall (m/s2). */
    drag: 4.2,
    fall: 4.5,
    /** How thick they are, and how long for each m/s they are doing. */
    thick: [0.011, 0.024],
    stretch: 0.02,
  },
  light: {
    color: "#ff8a2a",
    power: 24,
    reach: 11,
    /** It jumps up in this long, and is out this long after the slash. */
    riseMs: 25,
    lingerMs: 90,
    /** How deep it flickers (a share of its power). */
    flicker: 0.4,
  },
} as const;

/** How far through its life a slash is: 0 not begun .. 1 burnt away. */
export function fireProgress(ageMs: number, durationMs: number = FIRE_SLASH.durationMs): number {
  return Math.min(1, Math.max(0, ageMs / durationMs));
}

/** How far along the arc the streak has whipped at `progress`: 0 its tail .. 1 its tip. (whipped() in the shader is the same.) */
export function whipped(progress: number, whipShare: number = FIRE_SLASH.whipShare): number {
  const k = Math.min(1, progress / whipShare);
  return 1 - (1 - k) * (1 - k);
}

/** The progress at which the streak has whipped as far as `u` along the arc. */
export function progressAt(u: number, whipShare: number = FIRE_SLASH.whipShare): number {
  return whipShare * (1 - Math.sqrt(1 - Math.min(1, Math.max(0, u))));
}

/** The same, for a crescent that is swept and worn away at its own pace (a shot in flight: slash.ts). */
export function progressOf(shape: { swipe: number; burn: number }): number {
  return shape.burn > 0 ? FIRE_SLASH.whipShare + (1 - FIRE_SLASH.whipShare) * shape.burn : progressAt(shape.swipe);
}

/**
 * One ember, in the slash's own frame: its arc lies in the xy plane round the
 * origin, its middle toward +x, whipped toward +y.
 */
export type Ember = {
  /** Where along the arc it is struck off (0 its tail .. 1 its tip), and how long after the slash began. */
  u: number; bornMs: number;
  along: number; outward: number; aside: number; thick: number;
};

const between = ([from, to]: readonly [number, number], k: number) => from + (to - from) * k;
/** The `i`th of a run of numbers in 0..1 that belongs to `seed`: the same every time. */
const chance = (seed: number, i: number) => {
  const x = Math.sin(seed * 127.1 + i * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** The embers a slash strikes off: spread along it, each as the streak goes by. */
export function strikeEmbers(seed: number, count: number, durationMs: number, whipShare: number = FIRE_SLASH.whipShare): Ember[] {
  const E = FIRE_SLASH.embers;
  return Array.from({ length: count }, (_, i) => {
    const r = (k: number) => chance(seed, i * 7 + k);
    const u = 0.12 + 0.88 * ((i + r(0)) / count);
    return {
      u, bornMs: progressAt(u, whipShare) * durationMs,
      along: between(E.along, r(1)), outward: between(E.outward, r(2)), aside: (r(3) * 2 - 1) * E.aside, thick: between(E.thick, r(4)),
    };
  });
}

/** Where an ember is, which way it is going (m/s), and how hot it still is (1 white .. 0 out). */
export type EmberShape = { at: THREE.Vector3; going: THREE.Vector3; heat: number };

/**
 * An ember `ageMs` into its slash. `down` is the way things fall, in the slash's
 * own frame. False before it is struck off, and once it is out.
 */
export function emberShape(e: Ember, ageMs: number, arc: number, radius: number, down: THREE.Vector3, out: EmberShape): boolean {
  const E = FIRE_SLASH.embers;
  const lived = ageMs - e.bornMs;
  if (lived < 0 || lived >= E.lifeMs) return false;
  const t = lived / 1000, a = (e.u - 0.5) * arc, c = Math.cos(a), s = Math.sin(a);
  const slow = Math.exp(-E.drag * t), gone = (1 - slow) / E.drag; // (how far 1 m/s has carried it by now)
  // Off along the arc, the way the streak was going there, and a little outward.
  out.going.set(-s * e.along + c * e.outward, c * e.along + s * e.outward, e.aside);
  out.at.set(c * radius * 0.94, s * radius * 0.94, 0).addScaledVector(out.going, gone).addScaledVector(down, 0.5 * E.fall * t * t);
  out.going.multiplyScalar(slow).addScaledVector(down, E.fall * t);
  out.heat = 1 - lived / E.lifeMs;
  return true;
}

/** The light a slash throws `ageMs` into its life: 0 dark .. 1, flickering. */
export function fireGlow(ageMs: number, durationMs: number = FIRE_SLASH.durationMs, whipShare: number = FIRE_SLASH.whipShare): number {
  const L = FIRE_SLASH.light, over = durationMs + L.lingerMs;
  if (ageMs <= 0 || ageMs >= over) return 0;
  const rise = Math.min(1, ageMs / L.riseMs);
  const whip = durationMs * whipShare;
  const left = 1 - Math.max(0, (ageMs - whip) / (over - whip));
  const flicker = 0.5 + 0.25 * Math.sin(ageMs * 0.21) + 0.25 * Math.sin(ageMs * 0.083 + 1.7);
  return rise * left * left * (1 - L.flicker * flicker);
}
