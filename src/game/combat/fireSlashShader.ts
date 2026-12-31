// How a slash of fire is drawn: a streak that whips along its arc, then burns off
// it from the tail. Three flat colours with hard edges between them, like drawn
// fire: a white-yellow heart, orange, and crimson charring to black at its wisps.
// It never fades: what goes is torn away.

import * as THREE from "three";
import { FIRE_SLASH } from "./fireSlash";
import { bladeGeometry } from "./slashBlade";
import { NOISE, TOO_NEAR } from "./shaderNoise";
import { MASK, noMask } from "./vfxTextures";
import type { MaskUniforms } from "./vfxTextures";

/** The blade itself, a smaller one following inside it, and the charred wisps thrown off outside it. */
const LAYER = { blade: 0, inner: 1, wisps: 2 } as const;

/** The mesh of a fire slash. (The wisps first: the blade is drawn over them.) */
export function fireSlashGeometry(): THREE.BufferGeometry {
  return bladeGeometry([LAYER.wisps, LAYER.inner, LAYER.blade]);
}

const WHIP = /* glsl */ `
  // How far along the arc it has whipped (fireSlash.ts has the same).
  uniform float uWhip;
  float whipped() { float k = min(1.0, uProgress / uWhip); return 1.0 - (1.0 - k) * (1.0 - k); }
`;

// The mesh stands at the arc's centre: x toward the arc's middle, y the way it is
// whipped, z out of its plane, its scale the arc's radius.
const VERT = /* glsl */ `
  attribute float aLayer;
  uniform float uTime; uniform float uProgress; uniform float uArc; uniform float uWidth; uniform float uSeed;
  varying vec2 vAt; varying float vSwept; varying float vLayer; varying vec3 vNormalV; varying vec3 vView;
  ${NOISE}
  ${WHIP}
  void main() {
    float inner = step(0.5, aLayer) * step(aLayer, 1.5), wisps = step(1.5, aLayer);
    // The whole blade is always laid over what has been swept so far, so its head is a point all the way.
    float s = position.x, v = position.y, face = position.z;
    float u = s * whipped();
    vAt = vec2(u, v); vSwept = s; vLayer = aLayer;
    // A crescent, widest toward its head.
    float moon = pow(max(0.0, sin(3.14159 * pow(s, 1.4))), 0.72);
    float wide = uWidth * moon * (1.0 - 0.35 * inner);
    // Fire licks out of its cutting edge, and further out of the wisps.
    float lick = noise(vec2(u * uArc * 3.4 - uTime * 9.0, uSeed + aLayer * 5.0)) - 0.3;
    float r = 1.0 - 0.21 * inner + 0.07 * wisps * moon + lick * (0.12 + 0.2 * wisps) * moon * v - wide * (1.0 - v);
    float a = (u - 0.5) * uArc - (0.2 * inner + 0.1 * wisps) * whipped();
    float open = 1.0 - v;
    // Folded along its edge, and climbing a little as it goes round: a ribbon wrapped about the fighter.
    vec3 p = vec3(cos(a) * r, sin(a) * r, face * wide * 0.42 * open * (0.55 + 0.45 * open) + (u - 0.5) * 0.14);
    vNormalV = normalMatrix * normalize(vec3(cos(a) * 0.42, sin(a) * 0.42, face));
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vView = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG = /* glsl */ `
  uniform float uTime; uniform float uProgress; uniform float uWhip; uniform float uArc; uniform float uSeed; uniform float uGlow;
  varying vec2 vAt; varying float vSwept; varying float vLayer; varying vec3 vNormalV; varying vec3 vView;
  ${NOISE}
  ${TOO_NEAR}
  ${MASK}
  float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 3.1; a *= 0.5; } return v; }
  // A hard edge, one pixel wide however near or far it is.
  float hard(float at, float x) { float w = max(fwidth(x), 1e-4) * 0.75; return smoothstep(at - w, at + w, x); }
  void main() {
    float u = vAt.x, v = vAt.y;
    float inner = step(0.5, vLayer) * step(vLayer, 1.5), wisps = step(1.5, vLayer);
    // Long streaks racing along the arc, faster than the eye while it whips.
    float along = u * uArc, race = uTime * 6.5 + uProgress * 3.0;
    float streak = fbm(vec2(along * 1.5 - race, v * 5.0 + uSeed + vLayer * 7.0));
    float fine = noise(vec2(along * 4.6 - race * 1.9, v * 12.0 - uSeed));
    float torn = (streak - 0.47) * 1.15 + (fine - 0.5) * 0.34;
    // Hottest along a line near the cutting edge, and at the head while it whips.
    float line = 1.0 - (v > 0.74 ? (v - 0.74) / 0.34 : (0.74 - v) / 0.62);
    float whipping = 1.0 - smoothstep(uWhip * 0.8, uWhip * 1.3, uProgress);
    float facing = abs(dot(safeDir(vNormalV, vec3(0.0, 0.0, 1.0)), safeDir(vView, vec3(0.0, 0.0, 1.0))));
    float rim = smoothstep(0.45, 0.85, 1.0 - facing);
    // Burning off from its tail to its tip: the noise decides what goes first.
    float off = max(0.0, uProgress - uWhip) / (1.0 - uWhip);
    float worn = smoothstep(0.0, 1.0, (off * 1.7 - u) / 0.7);
    float heat = 0.13 + line * 0.52 + torn * 1.05 - (1.0 - smoothstep(0.0, 0.45, vSwept)) * 0.26 - wisps * 0.44;
    // Painted: the mask is laid over what has been swept, so its tip is the streak's, and how white it is is how hot.
    if (uMasked > 0.5) heat = inkAt(vec2(vSwept, v)) * 1.02 - 0.10 + torn * 0.42 - wisps * 0.34;
    heat += rim * 0.10 + smoothstep(0.55, 0.95, vSwept) * whipping * 0.16 - inner * 0.20 - worn * 1.5 - tooNear() * 1.3;
    float there = hard(0.0, heat);
    if (there < 0.01) discard;
    vec3 col = mix(vec3(0.045, 0.006, 0.006), vec3(0.42, 0.014, 0.012), hard(0.09, heat)); // charred, crimson
    col = mix(col, vec3(1.95, 0.34, 0.012), hard(0.22, heat));                              // orange
    col = mix(col, vec3(1.0, 0.80, 0.34) * uGlow, hard(0.66, heat));                        // its white-yellow heart
    gl_FragColor = vec4(col, there);
  }
`;

/** The material of a fire slash. `uProgress` (0..1) whips it along its arc, then burns it away. `mask`: its painted shape, if it has one. */
export function fireSlashMaterial(emissiveIntensity: number = FIRE_SLASH.emissiveIntensity, mask: MaskUniforms = noMask()): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 }, uProgress: { value: 0 }, uSeed: { value: 0 }, uGlow: { value: emissiveIntensity }, uWhip: { value: FIRE_SLASH.whipShare },
      uArc: { value: FIRE_SLASH.arc }, uWidth: { value: FIRE_SLASH.width }, ...mask,
    },
  });
}
