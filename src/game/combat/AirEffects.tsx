"use client";

// Air you can see: a ball of compressed air for each thrown blast, the
// tornadoes tearing across the arena, and rings of wind bursting outward.
// All share one shader: pale, streaked wind swirling around the shape.

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import {
  PROJECTILE_COUNT, SHOCKWAVE_COUNT, TORNADO_COUNT, TORNADO_MS, projectiles, shockwaves, spawnFlame, tornadoes,
} from "./effectsState";
import { clearOfCamera } from "./nearFade";
import { gameNow } from "../clock";
import { useGameFrame } from "../useGameFrame";
import { bindFighter, getFighter } from "../fighters/fighter";

const VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalV;
  void main() {
    vUv = uv;
    vNormalV = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Streaks of wind wrapped around the shape (u runs around it), brighter at its
// silhouette, torn and moving. uSpin turns them; uAlpha fades the whole thing.
const FRAG = /* glsl */ `
  uniform float uTime; uniform float uAlpha; uniform float uSpin;
  varying vec2 vUv;
  varying vec3 vNormalV;
  float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
  void main() {
    float u = vUv.x * 6.2831;
    float streak = n(vec2(vUv.x * 9.0 - uTime * uSpin, vUv.y * 3.0 + vUv.x * 4.0));
    float lines = smoothstep(0.55, 0.9, streak);
    float rim = pow(max(0.0, 1.0 - abs(vNormalV.z)), 1.6);
    vec3 col = mix(vec3(0.38, 0.58, 0.76), vec3(1.0), lines);
    float a = (0.12 + 0.6 * lines) * (0.35 + 0.65 * rim) * uAlpha;
    gl_FragColor = vec4(col, a);
  }
`;

export function windMaterial(spin: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: clearOfCamera(FRAG), transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 1 }, uSpin: { value: spin } },
  });
}

export function AirEffects() {
  const orbRefs = useRef<(THREE.Mesh | null)[]>([]);
  const tornadoRefs = useRef<(THREE.Mesh | null)[]>([]);
  const shockRefs = useRef<(THREE.Mesh | null)[]>([]);

  const { orbGeom, tornadoGeom, ringGeom, orbMat, tornadoMats, shockMats } = useMemo(() => {
    const orbGeom = new THREE.SphereGeometry(1, 24, 16);
    // A funnel, narrow at the ground and wide at the top, twisted into a spiral.
    const tornadoGeom = new THREE.CylinderGeometry(1.5, 0.35, 5, 40, 20, true);
    tornadoGeom.translate(0, 2.5, 0);
    {
      const pos = tornadoGeom.getAttribute("position") as THREE.BufferAttribute;
      for (let v = 0; v < pos.count; v++) {
        const x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v);
        const t = y * 0.9;
        const wob = 0.15 * Math.sin(y * 1.7);
        pos.setXYZ(v, x * Math.cos(t) - z * Math.sin(t) + wob, y, x * Math.sin(t) + z * Math.cos(t));
      }
      tornadoGeom.computeVertexNormals();
    }
    const ringGeom = new THREE.TorusGeometry(1, 0.14, 8, 64);
    ringGeom.rotateX(Math.PI / 2);
    return {
      orbGeom, tornadoGeom, ringGeom,
      orbMat: windMaterial(6),
      tornadoMats: Array.from({ length: TORNADO_COUNT }, () => windMaterial(3)),
      shockMats: Array.from({ length: SHOCKWAVE_COUNT }, () => windMaterial(1)),
    };
  }, []);

  useEffect(
    () => () => {
      orbGeom.dispose(); tornadoGeom.dispose(); ringGeom.dispose(); orbMat.dispose();
      tornadoMats.forEach((m) => m.dispose()); shockMats.forEach((m) => m.dispose());
    },
    [orbGeom, tornadoGeom, ringGeom, orbMat, tornadoMats, shockMats],
  );

  useGameFrame((_, delta, time) => {
    const now = gameNow();
    updateOrbs(orbRefs.current, orbMat, now, time);
    updateTornadoes(tornadoRefs.current, tornadoMats, now, time, Math.min(delta, 0.05));
    updateShockwaves(shockRefs.current, shockMats, now, time);
  });

  return (
    <>
      {Array.from({ length: PROJECTILE_COUNT }, (_, i) => (
        <mesh key={`ao${i}`} ref={(m) => { orbRefs.current[i] = m; }} geometry={orbGeom} material={orbMat} visible={false} frustumCulled={false} renderOrder={11} />
      ))}
      {tornadoMats.map((mat, i) => (
        <mesh key={`at${i}`} ref={(m) => { tornadoRefs.current[i] = m; }} geometry={tornadoGeom} material={mat} visible={false} frustumCulled={false} renderOrder={11} />
      ))}
      {shockMats.map((mat, i) => (
        <mesh key={`as${i}`} ref={(m) => { shockRefs.current[i] = m; }} geometry={ringGeom} material={mat} visible={false} frustumCulled={false} renderOrder={11} />
      ))}
    </>
  );
}

/** A ball of compressed air at the head of each air blast, spinning. */
function updateOrbs(meshes: (THREE.Mesh | null)[], mat: THREE.ShaderMaterial, now: number, time: number) {
  mat.uniforms.uTime.value = time;
  for (let i = 0; i < meshes.length; i++) {
    const m = meshes[i];
    const pr = projectiles[i];
    if (!m) continue;
    if (!pr || !pr.alive || pr.elem !== 3 || pr.blade) { m.visible = false; continue; }
    m.visible = true;
    m.position.set(pr.x, pr.y, pr.z);
    const grow = Math.min(1, (now - pr.bornAt) / 120);
    m.scale.setScalar(Math.max(0.2, pr.radius * 1.2) * (0.4 + 0.6 * grow));
    m.rotation.set(time * 7, time * 11, 0);
  }
}

/** The tornadoes: a spinning funnel, growing as it forms and fading as it dies, throwing up dust at its foot. */
function updateTornadoes(meshes: (THREE.Mesh | null)[], mats: THREE.ShaderMaterial[], now: number, time: number, dt: number) {
  for (let i = 0; i < TORNADO_COUNT; i++) {
    const m = meshes[i];
    const t = tornadoes[i];
    if (!m) continue;
    if (!t.alive) { m.visible = false; continue; }
    const age = (now - t.bornAt) / TORNADO_MS;
    const grow = Math.min(1, age / 0.12);
    const fade = age > 0.85 ? (1 - age) / 0.15 : 1;
    m.visible = true;
    m.position.set(t.x, t.groundY, t.z);
    m.rotation.y += dt * 9;
    m.scale.set(grow, 0.3 + 0.7 * grow, grow);
    mats[i].uniforms.uTime.value = time;
    mats[i].uniforms.uAlpha.value = Math.max(0, fade);
    // Debris and dust whirled up round its foot (as wind: its owner's look).
    const owner = getFighter(t.owner);
    if (owner) bindFighter(owner);
    if (Math.random() < 0.8) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.5 + Math.random() * 0.9;
      spawnFlame(now, t.x + Math.cos(a) * r, t.groundY + 0.2 + Math.random() * 1.5, t.z + Math.sin(a) * r,
        -Math.sin(a) * 6 + Math.cos(a) * 1.5, 2 + Math.random() * 3, Math.cos(a) * 6 + Math.sin(a) * 1.5, 0.5, 360, 0);
    }
  }
}

/** Rings of wind expanding outward and thinning out. */
function updateShockwaves(meshes: (THREE.Mesh | null)[], mats: THREE.ShaderMaterial[], now: number, time: number) {
  for (let i = 0; i < SHOCKWAVE_COUNT; i++) {
    const m = meshes[i];
    const w = shockwaves[i];
    if (!m) continue;
    const age = (now - w.bornAt) / w.ms;
    if (!w.alive || age > 1 || age < 0) { if (age > 1) w.alive = false; m.visible = false; continue; }
    m.visible = true;
    const e = 1 - Math.pow(1 - age, 2.2);
    m.position.set(w.x, w.y, w.z);
    m.scale.set(0.3 + w.radius * e, 1 + 3 * (1 - age), 0.3 + w.radius * e);
    mats[i].uniforms.uTime.value = time;
    mats[i].uniforms.uAlpha.value = 1 - age;
  }
}
