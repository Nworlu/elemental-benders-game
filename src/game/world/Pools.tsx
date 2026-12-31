"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { useGameFrame } from "../useGameFrame";
import { MIRROR_GLSL, SHINE, noMirror } from "./planarReflection";
import type { WaterSource } from "../combat/waterSources";

/*
 * Open water on the training ground: shallow pools a water bender can draw
 * from. Stylized, like the bent water: three tones, a slow web of light lines,
 * and foam at the edge; on high graphics, over what the water reflects (see
 * ArenaReflections), which its ripples bend.
 */

const VERT = /* glsl */ `
  varying vec2 vPos;
  varying vec3 vWorld;
  void main() {
    vPos = position.xy;
    vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uRadius;
  varying vec2 vPos;
  varying vec3 vWorld;
  ${MIRROR_GLSL}
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  vec2 slope(vec2 p) { float here = noise(p); return vec2(noise(p + vec2(0.1, 0.0)) - here, noise(p + vec2(0.0, 0.1)) - here) * 7.0; }
  float cells(vec2 p, float t) {
    vec2 i = floor(p); vec2 f = fract(p); float d1 = 8.0; float d2 = 8.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = vec2(hash(i + g), hash(i + g + 17.0));
      o = 0.5 + 0.4 * sin(t + 6.2831 * o);
      float d = length(g + o - f);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
    }
    return d2 - d1;
  }
  void main() {
    float r = length(vPos) / uRadius;
    vec3 col = mix(vec3(0.05, 0.30, 0.46), vec3(0.14, 0.50, 0.66), smoothstep(0.55, 0.95, r));
    float web = 1.0 - smoothstep(0.03, 0.09, cells(vPos * 1.6 + vec2(uTime * 0.12, uTime * 0.07), uTime * 0.6));
    vec3 eye = normalize(cameraPosition - vWorld);
    float share = mirrorShare(eye, 0.1);
    if (share > 0.0) {
      vec2 tilt = slope(vPos * 1.7 + uTime * vec2(0.30, 0.18)) * 0.022 + slope(vPos * 4.1 - uTime * vec2(0.25, 0.42)) * 0.012;
      col = mix(col, mirrorSeen(vWorld, eye, tilt * vec2(1.0, -1.0), 0.1), share);
    }
    col = mix(col, vec3(0.70, 0.92, 0.98), web * mix(0.55, 0.22, share));
    float foam = smoothstep(0.86, 0.97, r);
    col = mix(col, vec3(0.92, 0.98, 1.0), foam);
    gl_FragColor = vec4(col, 0.9);
  }
`;

/** Pools of open water a water bender can draw from (the arena's water sources). */
export function Pools({ sources }: { sources: readonly WaterSource[] }) {
  const items = useMemo(
    () =>
      sources.map((s) => {
        const geom = new THREE.CircleGeometry(s.r, 48);
        const mirror = noMirror(SHINE.pool);
        const mat = new THREE.ShaderMaterial({
          vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
          uniforms: { uTime: { value: 0 }, uRadius: { value: s.r }, ...mirror },
        });
        mat.userData.mirror = mirror;
        return { s, geom, mat };
      }),
    [sources],
  );

  useEffect(() => () => items.forEach((i) => { i.geom.dispose(); i.mat.dispose(); }), [items]);

  useGameFrame((_, __, time) => tick(items, time));

  return (
    <>
      {items.map(({ s, geom, mat }, i) => (
        // (drawn even out of view: left until the camera first turned to a pool, making its water ready froze the picture mid-fight)
        <mesh key={i} geometry={geom} material={mat} position={[s.x, 0.02, s.z]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1} frustumCulled={false} />
      ))}
    </>
  );
}

function tick(items: { mat: THREE.ShaderMaterial }[], time: number) {
  for (const i of items) i.mat.uniforms.uTime.value = time;
}
