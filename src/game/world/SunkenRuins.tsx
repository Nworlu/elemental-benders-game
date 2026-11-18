"use client";

import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { CylinderCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { arenaById } from "./arenas";
import { BoundaryWall, DriftParticles, SkyDome, instanced, patternMaterial, seeded, tickPatterns, useDisposeAll } from "./arenaKit";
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
    float wet = smoothstep(0.45, 0.7, aFbm(p * 0.2 + 5.0));
    col *= 1.0 - wet * 0.35;
    col = mix(col, vec3(0.20, 0.30, 0.18), smoothstep(0.62, 0.8, aFbm(p * 0.6 + 2.0)) * 0.5);
    return col;
  }
`;

const SEA = /* glsl */ `
  vec3 patternColor(vec2 p) {
    float n = aFbm(p * 0.05 + vec2(uTime * 0.03, uTime * 0.02));
    float m = aFbm(p * 0.22 - vec2(uTime * 0.05, 0.0));
    return mix(vec3(0.06, 0.16, 0.17), vec3(0.18, 0.32, 0.32), n) + m * 0.04;
  }
`;

export function SunkenRuins() {
  const def = arenaById("sunken-ruins");
  const scene = useMemo(() => {
    const rnd = seeded(91);
    const floorGeom = new THREE.CircleGeometry(FLOOR_R, 128);
    const floorMat = patternMaterial(FLAGS, { roughness: 0.55 });
    const seaGeom = new THREE.RingGeometry(FLOOR_R - 0.5, 260, 96, 1);
    const seaMat = patternMaterial(SEA, { roughness: 0.12, metalness: 0.3 });

    const stoneMat = new THREE.MeshStandardMaterial({ color: "#8d8f86", roughness: 0.85, flatShading: true });
    const drumGeom = new THREE.CylinderGeometry(0.75, 0.8, 1, 12);
    const capGeom = new THREE.BoxGeometry(1, 1, 1);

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
      drums: instanced(drumGeom, stoneMat, drums),
      caps: instanced(capGeom, stoneMat, caps),
    };
    const disposables = [floorGeom, floorMat, seaGeom, seaMat, stoneMat, drumGeom, capGeom, ...Object.values(meshes)];
    return { floorGeom, floorMat, seaGeom, seaMat, columnSpots, meshes, disposables };
  }, []);
  useDisposeAll(scene.disposables);
  useFrame(({ clock }) => tickPatterns([scene.floorMat, scene.seaMat], clock.elapsedTime));

  return (
    <>
      <SkyDome top="#5c6b78" horizon="#a7b4b6" bottom="#8a9a9a" />
      <mesh geometry={scene.seaGeom} material={scene.seaMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.18, 0]} receiveShadow />
      <mesh geometry={scene.floorGeom} material={scene.floorMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]} receiveShadow />
      <primitive object={scene.meshes.drums} />
      <primitive object={scene.meshes.caps} />
      {scene.columnSpots.map((c, i) => (
        <RigidBody key={i} type="fixed" colliders={false} position={[c.x, 0, c.z]}>
          <CylinderCollider args={[c.h / 2, 0.85]} position={[0, c.h / 2, 0]} />
        </RigidBody>
      ))}
      <BoundaryWall radius={BOUNDARY_R} />
      {/* A light rain, and mist off the water. */}
      <DriftParticles count={1400} area={[60, 26, 60]} center={[0, 12, 0]} velocity={[0.6, -9, 0.3]} sway={0.1} size={0.035} color="#dfe8ea" opacity={0.55} />
      <DriftParticles count={90} area={[60, 1.5, 60]} center={[0, 0.6, 0]} velocity={[0.3, 0, 0.1]} sway={0.4} size={1.8} color="#e6eeee" opacity={0.08} />
    </>
  );
}
