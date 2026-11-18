"use client";

import { useEffect, useMemo } from "react";
import { CuboidCollider, CylinderCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { BoundaryWall, SkyDome, patternMaterial } from "./arenaKit";

/*
 * The Convergence Ring: the first arena. A round fighting floor of stone flags
 * with a four-element emblem at its heart, a ring wall with four entrances,
 * three tiers of stone seating outside it, eight tall pillars bearing the four
 * elements' colours, two raised platforms with ramps for high ground, and two
 * pools that water benders can draw from (see combat/waterSources.ts).
 *
 * Everything is built from simple shapes in code, so it can be laid out and
 * changed quickly; it can later be dressed with modelled assets.
 */

export const ARENA_RADIUS = 20;
const WALL_RADIUS = 21;
const WALL_SEGMENTS = 40;
const ENTRANCES = [0, 10, 20, 30]; // segment indices left open (north, east, south, west)
const TIERS = [
  { r: 23, h: 1.0, depth: 2 },
  { r: 25, h: 2.0, depth: 2 },
  { r: 27, h: 3.0, depth: 2 },
];
const PILLAR_RADIUS = 16;
const ELEMENT_COLOURS = ["#c8452c", "#2f7fbf", "#5f8f3e", "#d9c27a"]; // fire, water, earth, air

type Box = { x: number; y: number; z: number; w: number; h: number; d: number; ry: number };

/** Boxes laid around a circle, each facing the centre. */
function ring(radius: number, count: number, h: number, depth: number, skip: number[] = []): Box[] {
  const out: Box[] = [];
  const w = ((2 * Math.PI * radius) / count) * 1.02;
  for (let i = 0; i < count; i++) {
    if (skip.includes(i)) continue;
    const a = (i / count) * Math.PI * 2;
    out.push({ x: Math.sin(a) * radius, y: h / 2, z: Math.cos(a) * radius, w, h, d: depth, ry: a });
  }
  return out;
}

// Flagstones: irregular stones of slightly different tones, with dark mortar
// between them, and the four-element emblem inlaid at the centre.
const FLOOR = /* glsl */ `
  vec3 patternColor(vec2 p) {
    float r = length(p);
    float edge; float id;
    aCells(p * 0.85, edge, id);
    vec3 stone = mix(vec3(0.55, 0.52, 0.47), vec3(0.68, 0.64, 0.57), id);
    vec3 col = mix(vec3(0.24, 0.22, 0.2), stone, smoothstep(0.03, 0.08, edge));
    // The emblem: a ring, and four circles in the elements' colours.
    float emblemRing = smoothstep(0.12, 0.0, abs(r - 4.2));
    col = mix(col, vec3(0.78, 0.66, 0.38), emblemRing);
    vec3 cols[4];
    cols[0] = vec3(0.78, 0.27, 0.17); cols[1] = vec3(0.18, 0.5, 0.75); cols[2] = vec3(0.37, 0.56, 0.24); cols[3] = vec3(0.85, 0.76, 0.48);
    for (int k = 0; k < 4; k++) {
      float a = float(k) * 1.5708 + 0.7854;
      vec2 c = vec2(cos(a), sin(a)) * 2.2;
      float d = length(p - c);
      float disc = smoothstep(1.25, 1.15, d) * smoothstep(0.8, 0.9, d);
      col = mix(col, cols[k], disc);
    }
    // A worn, darker band at the edge of the fighting floor.
    col *= mix(1.0, 0.82, smoothstep(uRadius - 1.5, uRadius, r));
    return col;
  }
`;

/** One instanced mesh for a set of boxes (wall or tier segments). */
function boxesMesh(boxes: readonly Box[], mat: THREE.Material): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, boxes.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  boxes.forEach((b, i) => {
    q.setFromAxisAngle(up, b.ry);
    m.compose(new THREE.Vector3(b.x, b.y, b.z), q, new THREE.Vector3(b.w, b.h, b.d));
    mesh.setMatrixAt(i, m);
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function Arena() {
  const layout = useMemo(() => {
    const wall = ring(WALL_RADIUS, WALL_SEGMENTS, 2.2, 0.9, ENTRANCES);
    const tiers = TIERS.flatMap((t, i) => ring(t.r, 44 + i * 4, t.h, t.depth, ENTRANCES.map((e) => Math.round((e / WALL_SEGMENTS) * (44 + i * 4)))));
    const pillars = Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      return { x: Math.sin(a) * PILLAR_RADIUS, z: Math.cos(a) * PILLAR_RADIUS, colour: ELEMENT_COLOURS[i % 4] };
    });
    // Two raised platforms, each with a ramp up to it.
    const platforms: Box[] = [
      { x: -12, y: 0.7, z: 4, w: 5, h: 1.4, d: 5, ry: 0 },
      { x: 12, y: 1.1, z: 4, w: 4, h: 2.2, d: 4, ry: 0 },
    ];
    const ramps = [
      { x: -12, y: 0.7, z: 8.6, w: 3, len: 4.6, rise: 1.4 },
      { x: 12, y: 1.1, z: 9.4, w: 2.6, len: 6.4, rise: 2.2 },
    ];
    return { wall, tiers, pillars, platforms, ramps };
  }, []);

  const { floorMat, floorGeom, stoneMat, tierMat, capMat, wallMesh, tierMesh } = useMemo(() => {
    const floorGeom = new THREE.CircleGeometry(ARENA_RADIUS + 0.6, 96);
    const floorMat = patternMaterial(FLOOR, { uniforms: { uRadius: { value: ARENA_RADIUS } }, roughness: 0.9 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: "#8f877a", roughness: 0.95, flatShading: true });
    const tierMat = new THREE.MeshStandardMaterial({ color: "#a39a8a", roughness: 0.95 });
    const capMat = new THREE.MeshStandardMaterial({ color: "#6f675b", roughness: 0.9 });
    return { floorMat, floorGeom, stoneMat, tierMat, capMat, wallMesh: boxesMesh(layout.wall, stoneMat), tierMesh: boxesMesh(layout.tiers, tierMat) };
  }, [layout]);

  useEffect(
    () => () => {
      floorGeom.dispose(); floorMat.dispose(); stoneMat.dispose(); tierMat.dispose(); capMat.dispose();
      wallMesh.geometry.dispose(); tierMesh.geometry.dispose(); wallMesh.dispose(); tierMesh.dispose();
    },
    [floorGeom, floorMat, stoneMat, tierMat, capMat, wallMesh, tierMesh],
  );

  return (
    <>
      <SkyDome top="#7fb6dc" horizon="#d4ecf7" bottom="#9db58c" sun={{ dir: [0.55, 0.75, 0.3], color: "#fffdf2", size: 0.025 }} />
      {/* The fighting floor (the ground below carries the collision). */}
      <mesh geometry={floorGeom} material={floorMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]} receiveShadow />

      {/* Nobody leaves the ring: an invisible wall just inside the stone one closes the entrances and rises far above it. */}
      <BoundaryWall radius={WALL_RADIUS - 0.9} />

      {/* Ring wall and seating tiers: one instanced mesh each, a box collider per segment. */}
      <primitive object={wallMesh} />
      <primitive object={tierMesh} />
      <RigidBody type="fixed" colliders={false}>
        {[...layout.wall, ...layout.tiers].map((b, i) => (
          <CuboidCollider key={i} args={[b.w / 2, b.h / 2, b.d / 2]} position={[b.x, b.y, b.z]} rotation={[0, b.ry, 0]} />
        ))}
      </RigidBody>

      {/* Eight pillars, each with a banner in one element's colour. */}
      {layout.pillars.map((p, i) => (
        <RigidBody key={i} type="fixed" colliders={false} position={[p.x, 0, p.z]}>
          <CylinderCollider args={[2.75, 0.65]} position={[0, 2.75, 0]} />
          <mesh position={[0, 2.75, 0]} material={stoneMat} castShadow receiveShadow>
            <cylinderGeometry args={[0.55, 0.65, 5.5, 8]} />
          </mesh>
          <mesh position={[0, 5.65, 0]} material={capMat} castShadow>
            <boxGeometry args={[1.6, 0.3, 1.6]} />
          </mesh>
          <mesh position={[0, 0.15, 0]} material={capMat} receiveShadow>
            <boxGeometry args={[1.7, 0.3, 1.7]} />
          </mesh>
          <mesh position={[0, 4, 0]} rotation={[0, Math.atan2(-p.x, -p.z), 0]}>
            <boxGeometry args={[0.9, 2.2, 1.3]} />
            <meshStandardMaterial color={p.colour} roughness={0.8} />
          </mesh>
        </RigidBody>
      ))}

      {/* Raised platforms and their ramps. */}
      {layout.platforms.map((b, i) => (
        <RigidBody key={`pl${i}`} type="fixed" colliders="cuboid" position={[b.x, b.y, b.z]}>
          <mesh material={stoneMat} castShadow receiveShadow>
            <boxGeometry args={[b.w, b.h, b.d]} />
          </mesh>
        </RigidBody>
      ))}
      {layout.ramps.map((r, i) => {
        const angle = Math.atan2(r.rise, r.len);
        const length = Math.hypot(r.rise, r.len);
        return (
          <RigidBody key={`rp${i}`} type="fixed" colliders="cuboid" position={[r.x, r.rise / 2 - 0.12, r.z]} rotation={[angle, 0, 0]}>
            <mesh material={tierMat} castShadow receiveShadow>
              <boxGeometry args={[r.w, 0.25, length]} />
            </mesh>
          </RigidBody>
        );
      })}
    </>
  );
}
