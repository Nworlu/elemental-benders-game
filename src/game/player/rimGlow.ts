// The elemental rim: a fighter's outline lights up in the colour of their element
// while they gather, strike and charge. It is a Fresnel term added to the
// character's own materials, so it follows every fold of the body and costs no
// extra drawing. Standard: CLAUDE.md, "Character Elemental Rim Glow".

import * as THREE from "three";
import { patchShader } from "../animation/materials";
import { moveElapsed } from "../combat/combatState";
import { strikeWindow } from "../combat/comboCut";
import type { Ability, Element } from "../core/abilities";

/** How brightly the rim burns (over 1 the bloom picks it up), and how it moves. */
export const RIM = {
  /** The outline's colour in each element: brighter than white where it glows. */
  colour: {
    fire: [2.3, 0.72, 0.06],
    water: [0.10, 1.55, 1.95],
    earth: [0.42, 1.75, 0.30],
    air: [1.75, 1.85, 1.95],
  } satisfies Record<Element, readonly [number, number, number]>,
  /** At the moment a strike lands; it gathers up to this through the wind-up. */
  strike: 0.85,
  gatherFrom: 0.25,
  /** All through the strike window of a blow that cuts a slash of its own (comboCut.ts). */
  cut: 1,
  /** Held charging, or working a held bend: from the first of these to the second as it builds. */
  charge: [0.55, 1.15],
  /** All through a special or an ultimate, at least this. */
  special: 0.7,
  /** While strikes carry the element (a bend), between them. */
  imbued: 0.35,
  /** It beats this many times a second, by this share, quicker the fuller a charge is. */
  beat: 3.2,
  chargedBeat: 7,
  beatDepth: 0.28,
  /** How quickly it flares up and dies down (per second). */
  up: 22,
  down: 7,
} as const;

/** What of a fighter's fight the rim follows. */
export type RimState = {
  phase: string; actionStartedAt: number; hitstopUntil: number; frozenAt: number; frozenMs: number; chargeMs: number; channelMs: number; specialActive: boolean; imbueUntil: number; dashUntil: number;
};

/** How brightly the rim should burn now, 0 (not at all) and up. */
export function rimStrength(c: RimState, a: Ability | null | undefined, now: number): number {
  let level = now < c.imbueUntil ? RIM.imbued : 0;
  if (c.specialActive) level = Math.max(level, RIM.special);
  let full = 0;
  if (a?.kind === "dash") {
    if (now < c.dashUntil) level = Math.max(level, RIM.strike * 0.7);
  } else if (a) {
    const t = moveElapsed(c, now);
    const charging = a.kind === "melee" && a.charge && c.chargeMs > 0 ? c.chargeMs / a.charge.maxMs : a.kind === "melee" && a.channel ? c.channelMs / a.channel.maxMs : 0;
    full = Math.min(1, Math.max(0, charging));
    const gathered = a.windupMs > 0 ? Math.min(1, Math.max(0, t / a.windupMs)) : 1;
    const struck = Math.max(0, t - a.windupMs - a.activeMs) / Math.max(1, a.recoveryMs);
    level = Math.max(level, RIM.strike * (RIM.gatherFrom + (1 - RIM.gatherFrom) * gathered * gathered) * Math.max(0, 1 - struck));
    if (a.kind === "melee" && a.cut) {
      const w = strikeWindow(a);
      if (t >= w.from && t < w.to) level = Math.max(level, RIM.cut);
    }
    if (full > 0 && struck === 0) level = Math.max(level, RIM.charge[0] + (RIM.charge[1] - RIM.charge[0]) * full);
  }
  if (level === 0) return 0;
  const beat = RIM.beat + (RIM.chargedBeat - RIM.beat) * full;
  return level * (1 - RIM.beatDepth * (0.5 + 0.5 * Math.cos((now / 1000) * beat * Math.PI * 2)));
}

/** Ease the rim toward `to`: quick to flare up, slower to die. */
export function easeRim(from: number, to: number, seconds: number): number {
  const k = from + (to - from) * (1 - Math.exp(-(to > from ? RIM.up : RIM.down) * Math.max(0, seconds)));
  return k < 0.004 && to === 0 ? 0 : k;
}

export type RimUniforms = { uRim: { value: number }; uRimColour: { value: THREE.Vector3 }; uRimTime: { value: number } };

/** Give a fighter's materials the rim. They share its uniforms: set `uRim` and `uRimTime` each frame. */
export function addRim(materials: readonly THREE.Material[], element: Element): RimUniforms {
  const rim: RimUniforms = { uRim: { value: 0 }, uRimColour: { value: new THREE.Vector3(...RIM.colour[element]) }, uRimTime: { value: 0 } };
  for (const m of materials) {
    patchShader(m, "element-rim", (shader) => {
      Object.assign(shader.uniforms, rim);
      shader.fragmentShader = rimShader(shader.fragmentShader);
    });
  }
  return rim;
}

const RIM_PARS = /* glsl */ `
  uniform float uRim; uniform vec3 uRimColour; uniform float uRimTime;
  void main() {`;

// Two hard-edged bands, like drawn rim light: a wide one of the element's colour and
// a hot line on the very edge. Its brightness runs up the body like heat off it.
const RIM_LIGHT = /* glsl */ `
  #include <emissivemap_fragment>
  if (uRim > 0.0) {
    float rimEdge = 1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
    float rimRun = 0.5 + 0.5 * sin(gl_FragCoord.y * 0.045 - uRimTime * 9.0 + sin(gl_FragCoord.x * 0.06 + uRimTime * 4.0) * 1.4);
    float reach = 0.60 - 0.16 * min(uRim, 1.2) + 0.10 * rimRun;
    float band = smoothstep(reach, reach + 0.10, rimEdge) * 0.42 + smoothstep(reach + 0.17, reach + 0.23, rimEdge) * 0.9;
    totalEmissiveRadiance += uRimColour * band * uRim;
  }`;

/** The character's fragment shader with the rim added. (Throws if three.js has renamed the part it hooks into, rather than losing the rim silently.) */
export function rimShader(fragment: string): string {
  if (!fragment.includes("#include <emissivemap_fragment>") || !fragment.includes("void main() {")) throw new Error("rimShader: not a lit material's shader");
  return fragment.replace("void main() {", RIM_PARS).replace("#include <emissivemap_fragment>", RIM_LIGHT);
}
