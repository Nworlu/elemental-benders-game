"use client";

import { useMemo } from "react";
import { CylinderCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { useGameFrame } from "../useGameFrame";
import { arenaById } from "./arenas";
import { SHINE } from "./planarReflection";
import { BoundaryWall, DriftParticles, SkyDome, instanced, instancedMix, patternMaterial, seeded, tickPatterns, useDisposeAll } from "./arenaKit";
import { boughs, crystal, drift, mountain, stem } from "./shapes";
import type { Placement } from "./arenaKit";

/*
 * The Frozen Lake: a disc of thick ice (cracked, clear in places, dusted with
 * snow at the shore) ringed by snowbanks and pines, with spires of ice to
 * fight around, mountains in the haze, and snow falling. Three holes in the
 * ice are open water for a water bender.
 */

const LAKE_R = 19;
const BOUNDARY_R = 21;

const LAKE = /* glsl */ `
  vec3 patternColor(vec2 p) {
    float r = length(p);
    float n = aFbm(p * 0.12 + 3.0);
    // Deep clear ice and milky ice, in drifts.
    vec3 col = mix(vec3(0.30, 0.52, 0.66), vec3(0.74, 0.87, 0.94), smoothstep(0.3, 0.8, n));
    // Big cracks, and fine ones.
    float e1; float id1; aCells(p * 0.28, e1, id1);
    float e2; float id2; aCells(p * 0.9 + 7.0, e2, id2);
    float crack = (1.0 - smoothstep(0.0, 0.04, e1)) + (1.0 - smoothstep(0.0, 0.025, e2)) * 0.45;
    col = mix(col, vec3(0.93, 0.97, 1.0), clamp(crack, 0.0, 1.0) * 0.8);
    // Plates of slightly different tone.
    col *= 0.93 + 0.12 * id1;
    // Snow blown onto the ice near the shore.
    float shore = smoothstep(${(LAKE_R - 3.5).toFixed(1)}, ${LAKE_R.toFixed(1)}, r + (aFbm(p * 0.5) - 0.5) * 3.0);
    col = mix(col, vec3(0.94, 0.97, 0.99), shore);
    return col;
  }
  float patternRoughness(vec2 p) {
    // Clear ice is a mirror; milky ice is frosted over; cracks and blown snow do not shine.
    float frosted = smoothstep(0.35, 0.75, aFbm(p * 0.12 + 3.0)) * 0.26 + 0.10 * aNoise(p * 1.7 + 5.0);
    float e; float id; aCells(p * 0.28, e, id);
    float ice = 0.06 + frosted + 0.07 * id;
    float shore = smoothstep(${(LAKE_R - 3.5).toFixed(1)}, ${LAKE_R.toFixed(1)}, length(p) + (aFbm(p * 0.5) - 0.5) * 3.0);
    return mix(mix(0.75, ice, smoothstep(0.0, 0.07, e)), 0.95, shore);
  }
  vec2 patternTilt(vec2 p) {
    // It froze in plates, each lying a hair off level, and is not quite flat within one.
    float e; float id; aCells(p * 0.28, e, id);
    return (vec2(id, fract(id * 7.3)) - 0.5) * 0.012 + aSlope(p * 0.9) * 0.006;
  }
`;

const SNOW = /* glsl */ `
  vec3 patternColor(vec2 p) {
    float n = aFbm(p * 0.08);
    float m = aFbm(p * 0.6 + 11.0);
    return mix(vec3(0.86, 0.91, 0.95), vec3(0.97, 0.98, 1.0), smoothstep(0.3, 0.75, n)) - m * 0.04;
  }
`;

export function FrozenLake() {
  const def = arenaById("frozen-lake");
  const scene = useMemo(() => {
    const rnd = seeded(77);
    const lakeGeom = new THREE.CircleGeometry(LAKE_R, 128);
    const lakeMat = patternMaterial(LAKE, { roughness: 0.18, metalness: 0.05, ground: true, mirror: SHINE.ice });
    const snowGeom = new THREE.PlaneGeometry(240, 240, 1, 1);
    const snowMat = patternMaterial(SNOW, { roughness: 0.95, ground: true });

    // Snowbanks around the lake: low mounds, overlapping.
    const bankGeoms = [71, 72, 73].map(drift);
    const bankMat = new THREE.MeshStandardMaterial({ color: "#eef4f8", roughness: 0.95 });
    const banks: Placement[] = Array.from({ length: 46 }, (_, i) => {
      const a = (i / 46) * Math.PI * 2 + rnd() * 0.05;
      const r = BOUNDARY_R + 0.6 + rnd() * 1.4;
      return { x: Math.sin(a) * r, y: -0.3, z: Math.cos(a) * r, sx: 2.2 + rnd() * 1.6, sy: 1.0 + rnd() * 0.9, sz: 1.6 + rnd() * 0.8, ry: a };
    });

    // Spires of ice inside the ring: cover to fight around.
    const spireGeoms = [74, 75, 76].map((s) => crystal(s));
    const spireMat = new THREE.MeshStandardMaterial({ color: "#a9dcf3", roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.88, emissive: "#3b7fa6", emissiveIntensity: 0.25, flatShading: true });
    const spireSpots = [0.4, 1.45, 2.5, 3.6, 4.65, 5.7].map((a, i) => ({ x: Math.sin(a) * (12 + (i % 2) * 2), z: Math.cos(a) * (12 + (i % 2) * 2) }));
    const spires: Placement[] = spireSpots.flatMap((s) => [
      { x: s.x, y: 2.2, z: s.z, sx: 0.8, sy: 2.6, sz: 0.8, ry: rnd() * 3, rz: (rnd() - 0.5) * 0.15 },
      { x: s.x + 0.7, y: 1.2, z: s.z + 0.3, sx: 0.5, sy: 1.5, sz: 0.5, ry: rnd() * 3, rz: 0.35 },
      { x: s.x - 0.6, y: 0.9, z: s.z - 0.4, sx: 0.45, sy: 1.1, sz: 0.45, ry: rnd() * 3, rx: -0.3 },
    ]);

    // Pines beyond the banks, and snow on their branches.
    const boughGeoms = [77, 78, 79].map((s) => boughs(s)), capGeom = boughs(80, 24);
    const pineMat = new THREE.MeshStandardMaterial({ color: "#2c4a3b", roughness: 0.9 });
    const capMat = new THREE.MeshStandardMaterial({ color: "#f3f7fa", roughness: 0.9 });
    const trunkGeom = stem(0.25, 0.18, 0, 12);
    const trunkMat = new THREE.MeshStandardMaterial({ color: "#4a3627", roughness: 1 });
    const pines: Placement[] = [];
    const caps: Placement[] = [];
    const trunks: Placement[] = [];
    for (let i = 0; i < 70; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 26 + rnd() * 40;
      const x = Math.sin(a) * r, z = Math.cos(a) * r;
      const h = 5 + rnd() * 5;
      trunks.push({ x, y: 0.6, z, sx: 1, sy: 1.2, sz: 1, ry: 0 });
      for (let k = 0; k < 3; k++) {
        const w = (1.9 - k * 0.5) * (h / 8);
        const y = 1.2 + k * h * 0.24 + h * 0.18;
        pines.push({ x, y, z, sx: w, sy: h * 0.38, sz: w, ry: rnd() * 3 });
        caps.push({ x, y: y + h * 0.1, z, sx: w * 0.55, sy: h * 0.18, sz: w * 0.55, ry: rnd() * 3 });
      }
    }

    // Mountains in the haze.
    const mountGeoms = [81, 82, 83].map((s) => mountain(s, { low: "#9fb2c2", high: "#f4f8fb", line: 0.02, depth: 0.36 }));
    const mountMat = new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true });
    const mounts: Placement[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + rnd() * 0.3;
      const r = 120 + rnd() * 40;
      const h = 35 + rnd() * 35;
      const w = 30 + rnd() * 25;
      mounts.push({ x: Math.sin(a) * r, y: h / 2 - 2, z: Math.cos(a) * r, sx: w * 1.25, sy: h, sz: w * 1.25, ry: rnd() * 3 + rnd() });
    }

    // A rim of packed snow around each water hole.
    const rimGeom = new THREE.RingGeometry(0.9, 1.25, 96, 4);
    // (heaped up between its two edges)
    { const p = rimGeom.getAttribute("position"); for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getY(i)), a = Math.atan2(p.getY(i), p.getX(i)); p.setZ(i, 0.05 * Math.sin(Math.PI * Math.min(1, Math.max(0, (r - 0.9) / 0.35))) * (0.7 + 0.3 * Math.sin(a * 7) * Math.sin(a * 3 + 1))); } rimGeom.computeVertexNormals(); }
    const rimMat = new THREE.MeshStandardMaterial({ color: "#f2f7fb", roughness: 0.9 });

    const meshes = {
      caps: instanced(capGeom, capMat, caps),
      trunks: instanced(trunkGeom, trunkMat, trunks),
    };
    const mixed = [...instancedMix(bankGeoms, bankMat, banks), ...instancedMix(spireGeoms, spireMat, spires), ...instancedMix(boughGeoms, pineMat, pines), ...instancedMix(mountGeoms, mountMat, mounts, false)];
    const disposables = [lakeGeom, lakeMat, snowGeom, snowMat, ...bankGeoms, bankMat, ...spireGeoms, spireMat, ...boughGeoms, pineMat, capGeom, capMat, trunkGeom, trunkMat, ...mountGeoms, mountMat, rimGeom, rimMat, ...mixed, ...Object.values(meshes)];
    return { lakeGeom, lakeMat, snowGeom, snowMat, rimGeom, rimMat, spireSpots, meshes, mixed, disposables };
  }, []);
  useDisposeAll(scene.disposables);
  useGameFrame((_, __, time) => tickPatterns([scene.lakeMat, scene.snowMat], time));

  return (
    <>
      <SkyDome top="#9cc3dc" horizon={arenaById("frozen-lake").fog[0]} bottom="#e9f1f6" sun={{ dir: [-0.6, 0.45, 0.4], color: "#fffaf0", size: 0.02 }} />
      <mesh geometry={scene.snowGeom} material={scene.snowMat} rotation={[-Math.PI / 2, 0, 0]} receiveShadow />
      <mesh geometry={scene.lakeGeom} material={scene.lakeMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} receiveShadow />
      {def.water.map((w, i) => (
        <mesh key={i} geometry={scene.rimGeom} material={scene.rimMat} rotation={[-Math.PI / 2, 0, 0]} position={[w.x, 0.015, w.z]} scale={w.r} receiveShadow />
      ))}
      {scene.mixed.map((m) => <primitive key={m.uuid} object={m} />)}
      <primitive object={scene.meshes.caps} />
      <primitive object={scene.meshes.trunks} />
      {scene.spireSpots.map((s, i) => (
        <RigidBody key={i} type="fixed" colliders={false} position={[s.x, 0, s.z]}>
          <CylinderCollider args={[2.4, 1.0]} position={[0, 2.4, 0]} />
        </RigidBody>
      ))}
      <BoundaryWall radius={BOUNDARY_R} />
      <DriftParticles count={1800} area={[70, 26, 70]} center={[0, 12, 0]} velocity={[0.4, -1.3, 0.1]} sway={0.6} size={0.07} color="#ffffff" opacity={0.9} />
    </>
  );
}
