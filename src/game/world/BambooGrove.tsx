"use client";

import { useMemo } from "react";
import { CylinderCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { useQuality } from "../graphics";
import { useGameFrame } from "../useGameFrame";
import { arenaById } from "./arenas";
import { SHINE } from "./planarReflection";
import { BoundaryWall, DriftParticles, SkyDome, instanced, instancedMix, patternMaterial, seeded, tickPatterns, useDisposeAll } from "./arenaKit";
import { leaf, rock, stem, turned } from "./shapes";
import type { Placement } from "./arenaKit";

/*
 * The Bamboo Grove: a clearing of packed earth and mossy flagstones in a
 * forest of tall bamboo at dawn, mist lying low between the stems and leaves
 * drifting down. A stream runs along one side, three pools in it for a water
 * bender; clumps of bamboo and mossy boulders stand in the clearing for cover.
 */

const FLOOR_R = 19;
const BOUNDARY_R = 20.5;

const FLOOR = /* glsl */ `
  vec3 patternColor(vec2 p) {
    // Packed earth, and old flagstones set in it toward the middle.
    float n = aFbm(p * 0.15);
    vec3 earth = mix(vec3(0.24, 0.19, 0.13), vec3(0.34, 0.28, 0.19), n);
    float e; float id; aCells(p * 0.55, e, id);
    float stone = smoothstep(0.06, 0.1, e) * (1.0 - smoothstep(9.0, 13.0, length(p) + (aFbm(p * 0.4) - 0.5) * 6.0));
    vec3 flag = mix(vec3(0.40, 0.40, 0.36), vec3(0.52, 0.51, 0.46), id) * (0.85 + 0.25 * aFbm(p * 2.5));
    vec3 col = mix(earth, flag, stone);
    // Moss in the joints and toward the edge, fallen leaves here and there.
    float moss = smoothstep(0.45, 0.75, aFbm(p * 0.35 + 7.0)) * (1.0 - stone * 0.7);
    col = mix(col, vec3(0.18, 0.30, 0.12), moss * 0.75);
    float leaf = step(0.82, aNoise(p * 5.0)) * 0.6;
    return mix(col, vec3(0.45, 0.38, 0.14), leaf * (1.0 - stone));
  }
  float patternOcclusion(vec2 p) {
    // Down in the joints, and a little way in from the edge of a stone, less light comes in.
    float e; float id; aCells(p * 0.55, e, id);
    float flags = 1.0 - smoothstep(9.0, 13.0, length(p) + (aFbm(p * 0.4) - 0.5) * 6.0);
    return 1.0 - 0.5 * flags * (1.0 - smoothstep(0.0, 0.18, e));
  }
  float patternRoughness(vec2 p) {
    // Dew: the old flagstones are wet with it in patches, the earth is damp, moss drinks it up.
    float e; float id; aCells(p * 0.55, e, id);
    float stone = smoothstep(0.06, 0.14, e) * (1.0 - smoothstep(9.0, 13.0, length(p) + (aFbm(p * 0.4) - 0.5) * 6.0));
    float dew = smoothstep(0.35, 0.70, aNoise(p * 0.6 + 4.0));
    float flag = 0.80 - 0.20 * fract(id * 3.7) - 0.32 * dew;
    return mix(0.95 - 0.12 * dew, flag, stone) + 0.10 * (aNoise(p * 4.0) - 0.5);
  }
`;

const STREAM = /* glsl */ `
  vec3 patternColor(vec2 p) {
    float n = aFbm(vec2(p.x * 0.3 + uTime * 0.6, p.y * 0.9));
    return mix(vec3(0.10, 0.22, 0.24), vec3(0.32, 0.52, 0.55), smoothstep(0.35, 0.75, n));
  }
  vec2 patternTilt(vec2 p) { return aSlope(vec2(p.x * 1.6, p.y * 0.8 + uTime * 1.4)) * 0.03 + aSlope(vec2(p.x * 3.1, p.y * 1.9 + uTime * 2.2)) * 0.015; }
`;

export function BambooGrove() {
  // (on high graphics the mist has depth: see ArenaMist)
  const low = useQuality() === "low";
  const def = arenaById("bamboo-grove");
  const scene = useMemo(() => {
    const rnd = seeded(41);
    const floorGeom = new THREE.CircleGeometry(FLOOR_R, 128);
    const floorMat = patternMaterial(FLOOR, { roughness: 0.95, ground: true });
    const groundGeom = new THREE.PlaneGeometry(260, 260);
    const groundMat = patternMaterial(FLOOR, { roughness: 1, ground: true });
    const streamGeom = new THREE.PlaneGeometry(4.2, 46, 1, 1);
    const streamMat = patternMaterial(STREAM, { roughness: 0.08, metalness: 0.2, mirror: SHINE.water });

    // Bamboo: tall jointed stems (each stem two cylinders, to show the joints), and a crown of leaves.
    const stemGeom = stem(0.13, 0.11);
    const stemMat = new THREE.MeshStandardMaterial({ color: "#6f8f3a", roughness: 0.55 });
    // (a rounded ring: it bulges in the middle and closes on the stem)
    const jointGeom = turned(12, 2, (_, t) => ({ r: t === 0.5 ? 0.142 : 0.118, y: (t - 0.5) * 0.09 }), true);
    const jointMat = new THREE.MeshStandardMaterial({ color: "#a7a565", roughness: 0.6 });
    // A bamboo leaf: long, slim and pointed, hanging off the stem in sprays.
    // (hangs from its base; some twisted one way and some the other, so there is always a broad side to see)
    const leafGeoms = [0.95, -0.95].map((twist) => leaf(0.22).rotateY(twist).scale(1.1, 1.1, 1.1));
    const leafMat = new THREE.MeshStandardMaterial({ color: "#5d8a32", roughness: 0.7, side: THREE.DoubleSide });
    const stems: Placement[] = [], joints: Placement[] = [], leaves: Placement[] = [];
    const plant = (x: number, z: number, h: number) => {
      const lean = (rnd() - 0.5) * 0.08;
      stems.push({ x, y: h / 2, z, sx: 1, sy: h, sz: 1, ry: 0, rz: lean });
      for (let y = 1.1; y < h; y += 1.0 + rnd() * 0.3) joints.push({ x: x - Math.sin(lean) * (y - h / 2), y, z, sx: 1, sy: 1, sz: 1, ry: 0, rz: lean });
      // Sprays of leaves on the upper third, drooping outward all round the stem.
      for (let k = 0; k < 14; k++) {
        const y = h * (0.62 + rnd() * 0.38);
        leaves.push({ x: x - Math.sin(lean) * (y - h / 2), y, z, sx: 1, sy: 0.7 + rnd() * 0.6, sz: 1, ry: rnd() * Math.PI * 2, rx: -(0.9 + rnd() * 0.9), tiltFirst: true });
      }
    };
    // The forest all round.
    for (let i = 0; i < 260; i++) {
      const a = rnd() * Math.PI * 2;
      const r = BOUNDARY_R + 1 + Math.pow(rnd(), 0.7) * 26;
      plant(Math.sin(a) * r, Math.cos(a) * r, 7 + rnd() * 6);
    }
    // Clumps in the clearing, for cover.
    const clumps = [0.6, 2.2, 3.75, 5.3].map((a, i) => ({ x: Math.sin(a) * (11 + (i % 2) * 2), z: Math.cos(a) * (11 + (i % 2) * 2) }));
    for (const c of clumps) for (let k = 0; k < 7; k++) plant(c.x + (rnd() - 0.5) * 1.6, c.z + (rnd() - 0.5) * 1.6, 6 + rnd() * 4);

    // Mossy boulders.
    const rockGeoms = [21, 22, 23].map((s) => rock(s));
    const rockMat = new THREE.MeshStandardMaterial({ color: "#5d6250", roughness: 0.92 });
    const rocks: Placement[] = [];
    for (let i = 0; i < 18; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 15 + rnd() * 5;
      const s = 0.4 + rnd() * 0.9;
      rocks.push({ x: Math.sin(a) * r, y: s * 0.5, z: Math.cos(a) * r, sx: s * 1.3, sy: s, sz: s, ry: rnd() * 3 });
    }

    const meshes = {
      stems: instanced(stemGeom, stemMat, stems),
      joints: instanced(jointGeom, jointMat, joints, false),
    };
    const mixed = [...instancedMix(leafGeoms, leafMat, leaves), ...instancedMix(rockGeoms, rockMat, rocks)];
    const disposables = [floorGeom, floorMat, groundGeom, groundMat, streamGeom, streamMat, stemGeom, stemMat, jointGeom, jointMat, ...leafGeoms, leafMat, ...rockGeoms, rockMat, ...mixed, ...Object.values(meshes)];
    return { floorGeom, floorMat, groundGeom, groundMat, streamGeom, streamMat, clumps, meshes, mixed, disposables };
  }, []);
  useDisposeAll(scene.disposables);
  useGameFrame((_, __, time) => tickPatterns([scene.floorMat, scene.groundMat, scene.streamMat], time));

  return (
    <>
      <SkyDome top="#7fa6c9" horizon={arenaById("bamboo-grove").fog[0]} bottom="#c9d3c0" sun={{ dir: [0.7, 0.25, -0.5], color: "#ffe0b0", size: 0.03 }} />
      <mesh geometry={scene.groundGeom} material={scene.groundMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow />
      <mesh geometry={scene.floorGeom} material={scene.floorMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]} receiveShadow />
      {/* The stream along the west side, through the clearing's edge. */}
      <mesh geometry={scene.streamGeom} material={scene.streamMat} rotation={[-Math.PI / 2, 0, 0.12]} position={[-12.5, 0.015, 0]} receiveShadow />
      <primitive object={scene.meshes.stems} />
      <primitive object={scene.meshes.joints} />
      {scene.mixed.map((m) => <primitive key={m.uuid} object={m} />)}
      {scene.clumps.map((c, i) => (
        <RigidBody key={i} type="fixed" colliders={false} position={[c.x, 0, c.z]}>
          <CylinderCollider args={[3, 1.15]} position={[0, 3, 0]} />
        </RigidBody>
      ))}
      <BoundaryWall radius={BOUNDARY_R} />
      {/* Mist lying low, and leaves drifting down. */}
      {low && <DriftParticles count={160} area={[50, 1.6, 50]} center={[0, 0.7, 0]} velocity={[0.25, 0, 0.1]} sway={0.4} size={1.6} color="#f3efe6" opacity={0.12} />}
      <DriftParticles count={260} area={[46, 16, 46]} center={[0, 8, 0]} velocity={[0.5, -0.7, 0.2]} sway={1.2} size={0.09} color="#9aa64a" opacity={0.95} />
    </>
  );
}
