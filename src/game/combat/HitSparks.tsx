"use client";

// The flash of a blow drawn: a starburst facing the camera, pointed and hard-edged,
// brighter than white at its heart, with speed lines racing out of it. It burns
// out from the middle, so it is gone without ever fading. (hitSpark.ts decides
// which hits have one.)

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { gameNow } from "../clock";
import { lessMotion } from "../motion";
import { useGameFrame } from "../useGameFrame";
import { onHit } from "./events";
import { HIT_SPARK_COUNT, hitSparks, sparkOf, sparkShape, spawnHitSpark } from "./hitSpark";
import type { SparkShape } from "./hitSpark";
import { NOISE } from "./shaderNoise";

/** The picture is this many times the star's size: the speed lines reach out to its edge. */
const REACH = 2.1;
/** It stands this much nearer the camera than the blow (m), clear of the two bodies. */
const PULL = 0.9;

const VERT = /* glsl */ `
  uniform float uSize;
  varying vec2 vP;
  void main() {
    vP = position.xy * ${REACH.toFixed(1)};
    vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    // (nearer the camera and smaller by as much, so it looks the size it is)
    float near = max(0.2, 1.0 - ${PULL.toFixed(2)} / max(0.6, -mv.z));
    mv.xyz *= near;
    mv.xy += vP * uSize * 0.5 * near;
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG = /* glsl */ `
  uniform float uOpen; uniform float uHollow; uniform float uAge; uniform float uSeed; uniform float uLines; uniform vec3 uCore; uniform vec3 uEdge;
  varying vec2 vP;
  ${NOISE}
  // One ring of spikes: how far inside the nearest of "n" this point is (below zero: outside them all).
  float spikes(float r, float turn, float n, float wide, float least, float seed) {
    float cell = turn * n;
    float id = mod(floor(cell), n);
    float len = mix(least, 1.0, hash(vec2(id, seed))) * uOpen;
    float off = abs(fract(cell) - 0.5 + (hash(vec2(id, seed + 3.0)) - 0.5) * 0.35) * 6.28318 / n * r;
    return wide * uOpen * max(0.0, 1.0 - r / len) - off;
  }
  void main() {
    float r = length(vP);
    float turn = atan(vP.y, vP.x) / 6.28318 + 0.5;
    float seed = floor(uSeed * 7.0);
    // The star: long points and short ones between them, round a ragged heart.
    float star = max(spikes(r, fract(turn + uSeed), 7.0, 0.15, 0.55, seed), spikes(r, fract(turn + uSeed * 1.7), 13.0, 0.075, 0.25, seed + 9.0));
    star = max(star, (0.24 + 0.09 * noise(vec2(turn * 14.0, seed))) * uOpen - r);
    // It burns out from its heart: a growing hole, and the points thinning from both sides.
    float hole = uHollow * 1.05 * (0.8 + 0.4 * noise(vec2(turn * 18.0, seed + 5.0)));
    star = min(star - uHollow * 0.045, r - hole);
    // Speed lines: thin wedges flying outward, their tails running after them.
    float cells = 34.0;
    float lane = fract(turn + uSeed * 0.37) * cells;
    float id = floor(lane);
    float lucky = step(1.0 - 0.55 * uLines, hash(vec2(id, seed + 21.0)));
    float lag = hash(vec2(id, seed + 33.0));
    float head = mix(0.55, 1.95, 1.0 - pow(1.0 - uAge, 2.2)) * (0.72 + 0.28 * lag);
    float tail = mix(0.42, 2.05, pow(uAge, 0.8)) * (0.72 + 0.28 * lag);
    float along = clamp((r - tail) / max(0.02, head - tail), 0.0, 1.0);
    float line = lucky * step(tail, r) * step(r, head) * step(0.001, uLines);
    line *= step(abs(fract(lane) - 0.5) * 6.28318 / cells * r, 0.024 * along * (1.3 - along * 0.6));
    float lit = max(smoothstep(0.0, 0.012, star), line);
    if (lit < 0.01) discard;
    vec3 col = mix(uEdge, uCore, max(smoothstep(0.018, 0.05, star), line * 0.55));
    gl_FragColor = vec4(col, lit);
  }
`;

/** The heart and the edge of each tone (see SparkTone): over 1 is brighter than white, for the bloom to pick up. */
const TONES: readonly (readonly [readonly [number, number, number], readonly [number, number, number]])[] = [
  [[2.6, 2.2, 1.3], [2.3, 0.62, 0.04]], // fire
  [[1.9, 2.4, 2.5], [0.05, 1.05, 1.75]], // water
  [[2.4, 2.2, 1.6], [0.62, 1.35, 0.22]], // earth
  [[2.3, 2.4, 2.5], [0.62, 0.95, 1.25]], // air
  [[2.0, 2.1, 2.3], [0.75, 0.95, 1.35]], // a guard
  [[2.6, 2.4, 1.7], [2.1, 1.15, 0.1]], // a parry
];

const _shape: SparkShape = { open: 0, hollow: 0, age: 0 };

function sparkMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
    uniforms: {
      uSize: { value: 1 }, uOpen: { value: 0 }, uHollow: { value: 0 }, uAge: { value: 0 }, uSeed: { value: 0 }, uLines: { value: 0 },
      uCore: { value: new THREE.Vector3(2, 2, 2) }, uEdge: { value: new THREE.Vector3(1, 1, 1) },
    },
  });
}

export function HitSparks() {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const { geometry, materials } = useMemo(() => ({
    geometry: new THREE.PlaneGeometry(2, 2),
    materials: Array.from({ length: HIT_SPARK_COUNT }, sparkMaterial),
  }), []);
  useEffect(() => () => { geometry.dispose(); materials.forEach((m) => m.dispose()); }, [geometry, materials]);

  useEffect(() => onHit((e) => {
    const look = sparkOf(e);
    // (for someone who asked for less motion: the flash, without the lines rushing out of it)
    if (look) spawnHitSpark(gameNow(), e.point, lessMotion() ? { ...look, lines: 0 } : look);
  }), []);

  useGameFrame(() => {
    const now = gameNow();
    for (let i = 0; i < HIT_SPARK_COUNT; i++) {
      const s = hitSparks[i], mesh = refs.current[i];
      if (!mesh) continue;
      if (s.alive && !sparkShape(s.ms, now - s.bornAt, _shape)) s.alive = false;
      mesh.visible = s.alive;
      if (!s.alive) continue;
      mesh.position.set(s.x, s.y, s.z);
      const u = (mesh.material as THREE.ShaderMaterial).uniforms;
      u.uSize.value = s.size; u.uOpen.value = _shape.open; u.uHollow.value = _shape.hollow; u.uAge.value = _shape.age;
      u.uSeed.value = s.seed; u.uLines.value = s.lines;
      u.uCore.value.set(...TONES[s.tone][0]); u.uEdge.value.set(...TONES[s.tone][1]);
    }
  });

  return (
    <>
      {materials.map((mat, i) => (
        <mesh key={i} ref={(m) => { refs.current[i] = m; }} geometry={geometry} material={mat} visible={false} frustumCulled={false} renderOrder={15} />
      ))}
    </>
  );
}
