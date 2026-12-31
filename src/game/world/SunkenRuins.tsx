"use client";

import { useMemo } from "react";
import { CylinderCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { useQuality } from "../graphics";
import { useGameFrame } from "../useGameFrame";
import { arenaById } from "./arenas";
import { SHINE } from "./planarReflection";
import { BoundaryWall, DriftParticles, SkyDome, instanced, instancedMix, patternMaterial, seeded, tickPatterns, useDisposeAll } from "./arenaKit";
import { column, join, stone, tint } from "./shapes";
import type { Placement } from "./arenaKit";

/*
 * The Sunken Ruins: the courtyard of a drowned temple, its flagstones cracked
 * and green with weed, water standing in pools all over it and a flooded sea
 * all round. Broken columns stand for cover, others lie where they fell,
 * fallen arches stand in the shallows, and a light rain falls from a grey sky.
 * Water everywhere for a water bender.
 */

const FLOOR_R = 19;
const BOUNDARY_R = 20.5;

const FLAGS = /* glsl */ `
  vec3 patternColor(vec2 p) {
    float e; float id; aCells(p * vec2(0.5, 0.7), e, id);
    vec3 stone = mix(vec3(0.42, 0.44, 0.42), vec3(0.56, 0.57, 0.53), id) * (0.85 + 0.25 * aFbm(p * 3.0));
    float joint = 1.0 - smoothstep(0.0, 0.05, e);
    vec3 col = mix(stone, vec3(0.16, 0.22, 0.15), joint); // weed in the joints
    // Wet, darker stone and green slime in the low places.
    float wet = smoothstep(0.38, 0.62, aFbm(p * 0.2 + 5.0));
    col *= 1.0 - wet * 0.35;
    col = mix(col, vec3(0.20, 0.30, 0.18), smoothstep(0.62, 0.8, aFbm(p * 0.6 + 2.0)) * 0.5);
    return col;
  }
  float patternOcclusion(vec2 p) {
    // Down in the joints, and a little way in from the edge of a stone, less light comes in.
    float e; float id; aCells(p * vec2(0.5, 0.7), e, id);
    return mix(0.45, 1.0, smoothstep(0.0, 0.16, e));
  }
  float patternRoughness(vec2 p) {
    // The low places (the darker stone) stand in water; the rest is damp, and drier the higher it lies.
    float e; float id; aCells(p * vec2(0.5, 0.7), e, id);
    float wet = smoothstep(0.38, 0.52, aFbm(p * 0.2 + 5.0));
    float damp = 0.36 - 0.16 * fract(id * 6.1) + 0.16 * (aNoise(p * 3.0) - 0.5);
    float dry = mix(0.92, damp, smoothstep(0.02, 0.10, e));
    return mix(dry, 0.10 + 0.08 * aNoise(p * 1.5), wet);
  }
  // One drop of rain in each square of the floor at a time: a ring runs out from where it fell.
  vec2 raindrop(vec2 p, float t) {
    vec2 square = floor(p); float turn = t + aHash(square) * 7.0;
    float age = fract(turn);
    vec2 from = fract(p) - 0.5 - (vec2(aHash(square + floor(turn)), aHash(square - floor(turn))) - 0.5) * 0.5;
    float r = length(from), at = (r - age * 0.42) * 38.0;
    return from / max(r, 0.01) * sin(at) * exp(-at * at * 0.12) * (1.0 - age) * smoothstep(0.5, 0.4, max(abs(fract(p.x) - 0.5), abs(fract(p.y) - 0.5)));
  }
  vec2 patternTilt(vec2 p) {
    return (raindrop(p * 1.3, uTime * 1.1) + raindrop(p * 1.7 + 9.4, uTime * 1.4 + 0.5)) * 0.05 + aSlope(p * 1.1 + uTime * 0.25) * 0.006;
  }
`;

const SEA = /* glsl */ `
  vec3 patternColor(vec2 p) {
    float n = aFbm(p * 0.05 + vec2(uTime * 0.03, uTime * 0.02));
    float m = aFbm(p * 0.22 - vec2(uTime * 0.05, 0.0));
    return mix(vec3(0.06, 0.16, 0.17), vec3(0.18, 0.32, 0.32), n) + m * 0.04;
  }
  vec2 patternTilt(vec2 p) { return aSlope(p * 0.7 + uTime * vec2(0.35, 0.2)) * 0.03 + aSlope(p * 2.3 - uTime * vec2(0.3, 0.5)) * 0.015; }
`;

export function SunkenRuins() {
  // (on high graphics the mist has depth: see ArenaMist)
  const low = useQuality() === "low";
  const def = arenaById("sunken-ruins");
  const scene = useMemo(() => {
    const rnd = seeded(91);
    const floorGeom = new THREE.CircleGeometry(FLOOR_R, 128);
    const floorMat = patternMaterial(FLAGS, { roughness: 0.55, ground: true, mirror: SHINE.water });
    const seaGeom = new THREE.RingGeometry(FLOOR_R - 0.5, 260, 96, 1);
    const seaMat = patternMaterial(SEA, { roughness: 0.12, metalness: 0.3, mirror: SHINE.water });

    const stoneMat = new THREE.MeshStandardMaterial({ color: "#8d8f86", roughness: 0.85, vertexColors: true });
    const drumGeoms = [92, 93, 94].map((s, i) => tint(column(1, 0.8, 0.75, { flutes: 20, broken: s }), 0.94 + i * 0.06));

    // Standing columns (broken off at different heights) for cover.
    const columnSpots = [0.25, 1.3, 2.35, 3.4, 4.45, 5.5].map((a, i) => ({ x: Math.sin(a) * (12.5 + (i % 2) * 1.5), z: Math.cos(a) * (12.5 + (i % 2) * 1.5), h: 2.4 + ((i * 37) % 5) * 0.8 }));
    const drums: Placement[] = [], caps: Placement[] = [];
    for (const c of columnSpots) {
      drums.push({ x: c.x, y: c.h / 2, z: c.z, sx: 1, sy: c.h, sz: 1, ry: rnd() * 3, rz: (rnd() - 0.5) * 0.04 });
      caps.push({ x: c.x, y: 0.2, z: c.z, sx: 2.0, sy: 0.4, sz: 2.0, ry: rnd() * 0.3 }); // the base
    }
    // Columns lying where they fell, in pieces.
    for (let i = 0; i < 5; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 6 + rnd() * 9;
      const yaw = rnd() * Math.PI;
      for (let k = 0; k < 3; k++) {
        drums.push({ x: Math.sin(a) * r + Math.cos(yaw) * k * 1.2, y: 0.72, z: Math.cos(a) * r - Math.sin(yaw) * k * 1.2, sx: 0.95, sy: 1.05, sz: 0.95, ry: yaw, rx: Math.PI / 2 + (rnd() - 0.5) * 0.2 });
      }
    }
    // Arches standing in the flooded sea beyond, half sunk.
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + rnd() * 0.2;
      const r = BOUNDARY_R + 7 + rnd() * 14;
      const x = Math.sin(a) * r, z = Math.cos(a) * r;
      const h = 5 + rnd() * 4;
      for (const s of [-1.6, 1.6]) drums.push({ x: x + Math.cos(a) * s, y: h / 2 - 0.5, z: z - Math.sin(a) * s, sx: 0.8, sy: h, sz: 0.8, ry: a });
      caps.push({ x, y: h - 0.2, z, sx: 4.6, sy: 0.7, sz: 1.2, ry: a });
    }

    const meshes = {
      // (each slab made to its own size, so that its edges are all worn alike)
      caps: instanced(join(caps.map((c, i) => (i < columnSpots.length ? join([stone(c.sx, c.sy * 0.55, c.sz, 0.05, [0, -c.sy * 0.225, 0]), stone(c.sx * 0.86, c.sy * 0.45, c.sz * 0.86, 0.06, [0, c.sy * 0.275, 0])]) : stone(c.sx, c.sy, c.sz, 0.09)).rotateY(c.ry).translate(c.x, c.y, c.z)).map((g, i) => tint(g, 0.9 + (i % 4) * 0.05))), stoneMat, [{ x: 0, y: 0, z: 0, sx: 1, sy: 1, sz: 1, ry: 0 }]),
    };
    const columns = instancedMix(drumGeoms, stoneMat, drums);
    const disposables = [floorGeom, floorMat, seaGeom, seaMat, stoneMat, ...drumGeoms, ...columns, meshes.caps.geometry, ...Object.values(meshes)];
    return { floorGeom, floorMat, seaGeom, seaMat, columnSpots, meshes, columns, disposables };
  }, []);
  useDisposeAll(scene.disposables);
  useGameFrame((_, __, time) => tickPatterns([scene.floorMat, scene.seaMat], time));

  return (
    <>
      <SkyDome top="#5c6b78" horizon={arenaById("sunken-ruins").fog[0]} bottom="#8a9a9a" />
      <mesh geometry={scene.seaGeom} material={scene.seaMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.18, 0]} receiveShadow />
      <mesh geometry={scene.floorGeom} material={scene.floorMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]} receiveShadow />
      {scene.columns.map((m) => <primitive key={m.uuid} object={m} />)}
      <primitive object={scene.meshes.caps} />
      {scene.columnSpots.map((c, i) => (
        <RigidBody key={i} type="fixed" colliders={false} position={[c.x, 0, c.z]}>
          <CylinderCollider args={[c.h / 2, 0.85]} position={[0, c.h / 2, 0]} />
        </RigidBody>
      ))}
      <BoundaryWall radius={BOUNDARY_R} />
      {/* A light rain, and mist off the water. */}
      <DriftParticles count={1400} area={[60, 26, 60]} center={[0, 12, 0]} velocity={[0.6, -9, 0.3]} sway={0.1} size={0.035} color="#dfe8ea" opacity={0.55} />
      {low && <DriftParticles count={90} area={[60, 1.5, 60]} center={[0, 0.6, 0]} velocity={[0.3, 0, 0.1]} sway={0.4} size={1.8} color="#e6eeee" opacity={0.08} />}
    </>
  );
}
