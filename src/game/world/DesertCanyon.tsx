"use client";

import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { CylinderCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { arenaById } from "./arenas";
import { BoundaryWall, DriftParticles, SkyDome, instanced, patternMaterial, seeded, tickPatterns, useDisposeAll } from "./arenaKit";
import type { Placement } from "./arenaKit";

/*
 * The Desert Canyon: a floor of wind-rippled sand over red sandstone, deep in
 * a canyon under a hard sun. Walls of layered rock rise all round, mesas stand
 * in the distance, dust blows across, and boulders fallen from the cliffs give
 * cover. One oasis pool, under a few palms, for a water bender.
 */

const FLOOR_R = 19;
const BOUNDARY_R = 20.5;

const SAND = /* glsl */ `
  vec3 patternColor(vec2 p) {
    // Ripples the wind has drawn in the sand, bent by the ground beneath.
    float bend = aFbm(p * 0.08) * 6.0;
    float ripple = 0.5 + 0.5 * sin((p.x * 0.9 + p.y * 0.35 + bend) * 3.2);
    vec3 sand = mix(vec3(0.70, 0.47, 0.30), vec3(0.83, 0.62, 0.42), aFbm(p * 0.12));
    sand *= 0.92 + 0.12 * ripple;
    // Bare sandstone showing through in patches.
    float e; float id; aCells(p * 0.3, e, id);
    float rock = smoothstep(0.55, 0.75, aFbm(p * 0.18 + 3.0));
    vec3 stone = mix(vec3(0.55, 0.30, 0.20), vec3(0.66, 0.38, 0.25), id) * (1.0 - (1.0 - smoothstep(0.0, 0.03, e)) * 0.35);
    return mix(sand, stone, rock);
  }
`;

const STRATA = /* glsl */ `
  vec3 patternColor(vec2 p) {
    // Bands of rock laid down over ages: cream, rust and deep red. (p runs over a unit block,
    // stretched to the wall's size, so the bands are counted across it: several per wall.)
    float y = p.y + aFbm(p * 3.0) * 0.12;
    float band = 0.5 + 0.5 * sin(y * 34.0);
    float fine = 0.5 + 0.5 * sin(y * 120.0 + aNoise(p * 18.0) * 2.0);
    vec3 col = mix(vec3(0.58, 0.26, 0.17), vec3(0.80, 0.52, 0.34), band);
    return col * (0.88 + 0.14 * fine);
  }
`;

export function DesertCanyon() {
  const def = arenaById("desert-canyon");
  const scene = useMemo(() => {
    const rnd = seeded(57);
    const floorGeom = new THREE.CircleGeometry(FLOOR_R, 128);
    const floorMat = patternMaterial(SAND, { roughness: 0.95 });
    const groundGeom = new THREE.PlaneGeometry(320, 320);
    const groundMat = patternMaterial(SAND, { roughness: 1 });
    const strataMat = patternMaterial(STRATA, { roughness: 0.9 });

    // The canyon walls: tall blocks of layered rock in a broken ring, leaning back.
    const blockGeom = new THREE.BoxGeometry(1, 1, 1, 1, 6, 1);
    const walls: Placement[] = [];
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * Math.PI * 2 + rnd() * 0.08;
      const r = BOUNDARY_R + 4 + rnd() * 5;
      const h = 14 + rnd() * 16;
      walls.push({ x: Math.sin(a) * r, y: h / 2 - 1, z: Math.cos(a) * r, sx: 7 + rnd() * 5, sy: h, sz: 6 + rnd() * 4, ry: a + (rnd() - 0.5) * 0.4, rx: (rnd() - 0.5) * 0.08 });
    }
    // Mesas far off, through the gaps.
    const mesas: Placement[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + rnd() * 0.3;
      const r = 120 + rnd() * 50;
      const h = 30 + rnd() * 30;
      mesas.push({ x: Math.sin(a) * r, y: h / 2 - 2, z: Math.cos(a) * r, sx: 35 + rnd() * 40, sy: h, sz: 30 + rnd() * 30, ry: rnd() * 3 });
    }

    // Boulders fallen from the cliffs, in groups, for cover.
    const boulderGeom = new THREE.DodecahedronGeometry(1, 1);
    const boulderMat = new THREE.MeshStandardMaterial({ color: "#9a5636", roughness: 0.9, flatShading: true });
    const coverSpots = [0.4, 1.95, 3.5, 5.05].map((a, i) => ({ x: Math.sin(a) * (12 + (i % 2) * 1.5), z: Math.cos(a) * (12 + (i % 2) * 1.5) }));
    const boulders: Placement[] = [];
    for (const s of coverSpots) {
      boulders.push({ x: s.x, y: 1.1, z: s.z, sx: 1.8, sy: 1.5, sz: 1.6, ry: rnd() * 3 });
      boulders.push({ x: s.x + 1.3, y: 0.5, z: s.z + 0.6, sx: 0.8, sy: 0.7, sz: 0.8, ry: rnd() * 3 });
      boulders.push({ x: s.x - 1.0, y: 0.4, z: s.z - 0.9, sx: 0.6, sy: 0.55, sz: 0.7, ry: rnd() * 3 });
    }
    for (let i = 0; i < 26; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 6 + rnd() * 13;
      const sc = 0.15 + rnd() * 0.3;
      boulders.push({ x: Math.sin(a) * r, y: sc * 0.4, z: Math.cos(a) * r, sx: sc, sy: sc * 0.8, sz: sc, ry: rnd() * 3 }); // pebbles
    }

    // Palms around the oasis.
    const trunkGeom = new THREE.CylinderGeometry(0.13, 0.22, 1, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: "#7a5a3a", roughness: 0.95 });
    const frondGeom = new THREE.ConeGeometry(1, 1, 4, 1, true);
    const frondMat = new THREE.MeshStandardMaterial({ color: "#5c7a2e", roughness: 0.85, side: THREE.DoubleSide, flatShading: true });
    const trunks: Placement[] = [], fronds: Placement[] = [];
    const w = { x: 11, z: 6 };
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.5;
      const x = w.x + Math.sin(a) * 2.6, z = w.z + Math.cos(a) * 2.6;
      const h = 4.5 + rnd() * 2;
      trunks.push({ x, y: h / 2, z, sx: 1, sy: h, sz: 1, ry: 0, rz: (rnd() - 0.5) * 0.25 });
      for (let k = 0; k < 6; k++) fronds.push({ x, y: h + 0.1, z, sx: 0.5, sy: 2.4, sz: 0.25, ry: (k / 6) * Math.PI * 2, rx: 1.9 });
    }

    const meshes = {
      walls: instanced(blockGeom, strataMat, walls),
      mesas: instanced(blockGeom, strataMat, mesas, false),
      boulders: instanced(boulderGeom, boulderMat, boulders),
      trunks: instanced(trunkGeom, trunkMat, trunks),
      fronds: instanced(frondGeom, frondMat, fronds),
    };
    const disposables = [floorGeom, floorMat, groundGeom, groundMat, strataMat, blockGeom, boulderGeom, boulderMat, trunkGeom, trunkMat, frondGeom, frondMat, ...Object.values(meshes)];
    return { floorGeom, floorMat, groundGeom, groundMat, coverSpots, meshes, disposables };
  }, []);
  useDisposeAll(scene.disposables);
  useFrame(({ clock }) => tickPatterns([scene.floorMat, scene.groundMat], clock.elapsedTime));

  return (
    <>
      <SkyDome top="#2f6fb5" horizon="#f3d3a4" bottom="#d7a575" sun={{ dir: [0.35, 0.8, 0.3], color: "#fff4dc", size: 0.025 }} />
      <mesh geometry={scene.groundGeom} material={scene.groundMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow />
      <mesh geometry={scene.floorGeom} material={scene.floorMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]} receiveShadow />
      <primitive object={scene.meshes.walls} />
      <primitive object={scene.meshes.mesas} />
      <primitive object={scene.meshes.boulders} />
      <primitive object={scene.meshes.trunks} />
      <primitive object={scene.meshes.fronds} />
      {scene.coverSpots.map((s, i) => (
        <RigidBody key={i} type="fixed" colliders={false} position={[s.x, 0, s.z]}>
          <CylinderCollider args={[1.2, 1.7]} position={[0, 1.2, 0]} />
        </RigidBody>
      ))}
      <BoundaryWall radius={BOUNDARY_R} />
      {/* Dust blowing through the canyon. */}
      <DriftParticles count={500} area={[54, 6, 54]} center={[0, 2.5, 0]} velocity={[2.2, 0.15, 0.6]} sway={0.7} size={0.08} color="#e8c69b" opacity={0.55} />
      <DriftParticles count={50} area={[60, 3, 60]} center={[0, 1.2, 0]} velocity={[1.8, 0, 0.4]} sway={0.6} size={2.2} color="#e9cfa7" opacity={0.07} />
    </>
  );
}
