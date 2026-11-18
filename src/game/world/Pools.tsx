"use client";

import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { WaterSource } from "../combat/waterSources";

/*
 * Open water on the training ground: shallow pools a water bender can draw
 * from. Stylized, like the bent water: three tones, a slow web of light lines,
 * and foam at the edge.
 */

const VERT = /* glsl */ `
  varying vec2 vPos;
  void main() {
    vPos = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uRadius;
  varying vec2 vPos;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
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
    col = mix(col, vec3(0.70, 0.92, 0.98), web * 0.55);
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
        const mat = new THREE.ShaderMaterial({
          vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
          uniforms: { uTime: { value: 0 }, uRadius: { value: s.r } },
        });
        return { s, geom, mat };
      }),
    [sources],
  );

  useEffect(() => () => items.forEach((i) => { i.geom.dispose(); i.mat.dispose(); }), [items]);

  useFrame(({ clock }) => tick(items, clock.elapsedTime));

  return (
    <>
      {items.map(({ s, geom, mat }, i) => (
        <mesh key={i} geometry={geom} material={mat} position={[s.x, 0.02, s.z]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1} />
      ))}
    </>
  );
}

function tick(items: { mat: THREE.ShaderMaterial }[], time: number) {
  for (const i of items) i.mat.uniforms.uTime.value = time;
}
