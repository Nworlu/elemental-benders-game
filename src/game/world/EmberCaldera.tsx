"use client";

import { useMemo } from "react";
import { CylinderCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { useGameFrame } from "../useGameFrame";
import { arenaById } from "./arenas";
import { SHINE } from "./planarReflection";
import { BoundaryWall, DriftParticles, SkyDome, instancedMix, patternMaterial, seeded, tickPatterns, useDisposeAll } from "./arenaKit";
import { crystal, mountain, shard } from "./shapes";
import type { Placement } from "./arenaKit";

/*
 * The Ember Caldera: a floor of cracked basalt plates with lava glowing in
 * the cracks, inside a ring of jagged rock, beyond which a sea of lava churns.
 * Obsidian spires stand in the ring for cover, embers rise everywhere, and a
 * volcano smoulders on the horizon. One hot spring for a water bender.
 */

const FLOOR_R = 19.5;
const BOUNDARY_R = 20.5;

const BASALT = /* glsl */ `
  float crackMask(vec2 p) {
    float e; float id; aCells(p * 0.42, e, id);
    float e2; float id2; aCells(p * 1.3 + 4.0, e2, id2);
    return max(1.0 - smoothstep(0.0, 0.035, e), (1.0 - smoothstep(0.0, 0.018, e2)) * 0.18);
  }
  vec3 patternColor(vec2 p) {
    float e; float id; aCells(p * 0.42, e, id);
    vec3 rock = mix(vec3(0.12, 0.10, 0.10), vec3(0.22, 0.18, 0.17), id);
    rock *= 0.85 + 0.3 * aFbm(p * 2.0);
    float c = crackMask(p);
    return mix(rock, vec3(0.35, 0.08, 0.02), c);
  }
  float patternRoughness(vec2 p) {
    // Some plates cooled fast, to black glass; the rest are dull, and ash lies over them in drifts.
    float e; float id; aCells(p * 0.42, e, id);
    float plate = mix(0.20, 0.66, smoothstep(0.30, 0.75, fract(id * 5.17))) + 0.16 * (aNoise(p * 3.0) - 0.5);
    float ash = smoothstep(0.45, 0.75, aNoise(p * 0.35 + 2.0));
    return mix(mix(plate, 0.95, ash * 0.8), 0.95, 1.0 - smoothstep(0.02, 0.10, e));
  }
  vec3 patternGlow(vec2 p) {
    float c = crackMask(p);
    float pulse = 0.65 + 0.35 * sin(uTime * 1.7 + aFbm(p * 0.3) * 9.0);
    float r = length(p);
    float hot = 1.0 + 0.6 * smoothstep(${(FLOOR_R - 4).toFixed(1)}, ${FLOOR_R.toFixed(1)}, r);
    return vec3(1.0, 0.36, 0.06) * c * pulse * 1.6 * hot;
  }
`;

const LAVA = /* glsl */ `
  vec3 lava(vec2 p) {
    vec2 flow = vec2(uTime * 0.25, uTime * 0.12);
    float n = aFbm(p * 0.09 + flow);
    float m = aFbm(p * 0.25 - flow * 1.4 + n * 2.0);
    float crust = smoothstep(0.45, 0.7, m);
    vec3 hot = mix(vec3(1.0, 0.45, 0.05), vec3(1.0, 0.85, 0.35), smoothstep(0.3, 0.8, n));
    return mix(hot, vec3(0.10, 0.05, 0.04), crust);
  }
  vec3 patternColor(vec2 p) { return lava(p) * 0.3; }
  vec3 patternGlow(vec2 p) { vec3 c = lava(p); return c * smoothstep(0.15, 0.6, c.r - c.b) * 1.4; }
`;

export function EmberCaldera() {
  const def = arenaById("ember-caldera");
  const scene = useMemo(() => {
    const rnd = seeded(13);
    const floorGeom = new THREE.CircleGeometry(FLOOR_R, 128);
    const floorMat = patternMaterial(BASALT, { roughness: 0.85, glow: true, ground: true, mirror: SHINE.glass });
    const lavaGeom = new THREE.RingGeometry(FLOOR_R + 2.5, 240, 96, 1);
    const lavaMat = patternMaterial(LAVA, { roughness: 1, glow: true });

    // The jagged rim: shards of rock leaning in and out.
    const shardGeoms = [14, 15, 16, 17].map(shard);
    const rockMat = new THREE.MeshStandardMaterial({ color: "#5a4640", roughness: 0.95 });
    const rim: Placement[] = [];
    for (let i = 0; i < 70; i++) {
      const a = (i / 70) * Math.PI * 2 + rnd() * 0.06;
      const r = BOUNDARY_R + 0.4 + rnd() * 2.2;
      const h = 2.5 + rnd() * 6;
      rim.push({ x: Math.sin(a) * r, y: h / 2 - 0.3, z: Math.cos(a) * r, sx: 1 + rnd() * 1.4, sy: h, sz: 1 + rnd() * 1.4, ry: rnd() * 3, rx: (rnd() - 0.5) * 0.4, rz: (rnd() - 0.5) * 0.4 });
    }

    // Obsidian spires inside the ring.
    const spikeGeoms = [18, 19, 20].map((s) => crystal(s, false));
    const obsidianMat = new THREE.MeshStandardMaterial({ color: "#2c2436", roughness: 0.18, metalness: 0.35, flatShading: true, emissive: "#3a0c04", emissiveIntensity: 0.4 });
    const spireSpots = [0.8, 2.37, 3.94, 5.51].map((a) => ({ x: Math.sin(a) * 12.5, z: Math.cos(a) * 12.5 }));
    const spires: Placement[] = spireSpots.flatMap((s) => [
      { x: s.x, y: 2.8, z: s.z, sx: 1.2, sy: 5.6, sz: 1.2, ry: rnd() * 3 },
      { x: s.x + 0.9, y: 1.4, z: s.z + 0.4, sx: 0.7, sy: 2.8, sz: 0.7, ry: rnd() * 3, rz: 0.25 },
      { x: s.x - 0.7, y: 1.0, z: s.z - 0.6, sx: 0.55, sy: 2.0, sz: 0.55, ry: rnd() * 3, rx: -0.3 },
    ]);

    // The volcano on the horizon and the crater rim around the lava sea.
    // (its top is open: the crater, as wide as the glow in it)
    const volcanoGeom = mountain(24, { low: "#4a3129", high: "#2f211e", line: 0.28, top: 0.11, bow: 1.7, gullies: 11, depth: 0.22 });
    const ridgeGeoms = [25, 26, 27].map((s) => mountain(s, { low: "#4a3129", high: "#3a2723", line: 0.2, depth: 0.4 }));
    const ashMat = new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true });
    const ridges: Placement[] = [];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + rnd() * 0.2;
      const r = 110 + rnd() * 30;
      const h = 25 + rnd() * 30;
      const w = 25 + rnd() * 25;
      ridges.push({ x: Math.sin(a) * r, y: h / 2 - 3, z: Math.cos(a) * r, sx: w, sy: h, sz: w, ry: rnd() * 3 });
    }
    const glowMat = new THREE.MeshBasicMaterial({ color: "#ff5a12", fog: false });

    const mixed = [...instancedMix(shardGeoms, rockMat, rim), ...instancedMix(spikeGeoms, obsidianMat, spires), ...instancedMix(ridgeGeoms, ashMat, ridges, false)];
    const disposables = [floorGeom, floorMat, lavaGeom, lavaMat, ...shardGeoms, rockMat, ...spikeGeoms, obsidianMat, volcanoGeom, ...ridgeGeoms, ashMat, glowMat, ...mixed];
    return { floorGeom, floorMat, lavaGeom, lavaMat, volcanoGeom, ashMat, glowMat, spireSpots, mixed, disposables };
  }, []);
  useDisposeAll(scene.disposables);
  useGameFrame((_, __, time) => tickPatterns([scene.floorMat, scene.lavaMat], time));

  const w = def.water[0];
  return (
    <>
      <SkyDome top="#120a0c" horizon={arenaById("ember-caldera").fog[0]} bottom="#3a160c" />
      <mesh geometry={scene.floorGeom} material={scene.floorMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} receiveShadow />
      <mesh geometry={scene.lavaGeom} material={scene.lavaMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.25, 0]} />
      {scene.mixed.map((m) => <primitive key={m.uuid} object={m} />)}
      {/* The volcano smouldering far behind the far side. */}
      <mesh geometry={scene.volcanoGeom} material={scene.ashMat} position={[20, 22, -170]} scale={[95, 60, 95]} />
      <mesh material={scene.glowMat} position={[20, 52.2, -170]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[9, 24]} />
      </mesh>
      {scene.spireSpots.map((s, i) => (
        <RigidBody key={i} type="fixed" colliders={false} position={[s.x, 0, s.z]}>
          <CylinderCollider args={[2.8, 1.1]} position={[0, 2.8, 0]} />
        </RigidBody>
      ))}
      <BoundaryWall radius={BOUNDARY_R} />
      {/* Heat from the lava lights the fighters from below and around. */}
      <pointLight position={[0, 1.5, 0]} color="#ff6a2a" intensity={30} distance={26} decay={1.6} />
      <pointLight position={[14, 1.2, -14]} color="#ff4a12" intensity={22} distance={18} decay={1.8} />
      <pointLight position={[-14, 1.2, 14]} color="#ff4a12" intensity={22} distance={18} decay={1.8} />
      {w && <DriftParticles count={70} area={[2.4, 3, 2.4]} center={[w.x, 1.5, w.z]} velocity={[0, 0.8, 0]} sway={0.3} size={0.5} color="#e9e2dc" opacity={0.18} />}
      <DriftParticles count={700} area={[56, 22, 56]} center={[0, 9, 0]} velocity={[0.3, 1.6, -0.2]} sway={0.9} size={0.06} color="#ff8a2a" additive opacity={1} />
    </>
  );
}
