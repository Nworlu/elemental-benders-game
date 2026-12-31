"use client";

import { useEffect, useMemo } from "react";
import { CuboidCollider, CylinderCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { BoundaryWall, SkyDome, patternMaterial } from "./arenaKit";
import { cloth, column, join, masonry, stem, stone, tint } from "./shapes";
import { arenaById } from "./arenas";
import { SHINE } from "./planarReflection";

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
  float patternOcclusion(vec2 p) {
    // Down in the joints, and a little way in from the edge of a stone, less light comes in.
    float edge; float id; aCells(p * 0.85, edge, id);
    return mix(0.45, 1.0, smoothstep(0.0, 0.20, edge));
  }
  float patternRoughness(vec2 p) {
    // Each stone has its own polish, smoothest toward the middle where the fights are; the joints are dull.
    float edge; float id;
    aCells(p * 0.85, edge, id);
    float trodden = 1.0 - smoothstep(3.0, uRadius, length(p));
    float stone = 0.66 - 0.20 * fract(id * 7.31) - 0.22 * trodden + 0.10 * (aNoise(p * 3.5) - 0.5);
    float gilt = smoothstep(0.12, 0.0, abs(length(p) - 4.2));
    return mix(mix(0.97, stone, smoothstep(0.03, 0.09, edge)), 0.5, gilt);
  }
`;

/** One mesh for a set of boxes (wall or tier segments), each built of stones about `size` big, and a coping along the top if `coped`. */
function stoneworkMesh(boxes: readonly Box[], mat: THREE.Material, size: readonly [number, number, number], coped = false): THREE.Mesh {
  const parts = boxes.flatMap((b, i) => {
    const out = [masonry(b.w, b.h, b.d, size, i + 1)];
    if (coped) out.push(tint(stone(b.w + 0.02, 0.2, b.d + 0.16, 0.05, [0, b.h / 2 + 0.06, 0]), 1.08));
    return out.map((g) => g.rotateY(b.ry).translate(b.x, b.y, b.z));
  });
  const mesh = new THREE.Mesh(join(parts), mat);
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
      return { x: Math.sin(a) * PILLAR_RADIUS, z: Math.cos(a) * PILLAR_RADIUS, colour: i % 4 };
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

  const { floorMat, floorGeom, stoneMat, tierMat, capMat, clothMats, shapes, platforms, ramps, wallMesh, tierMesh } = useMemo(() => {
    const floorGeom = new THREE.CircleGeometry(ARENA_RADIUS + 0.6, 96);
    const floorMat = patternMaterial(FLOOR, { uniforms: { uRadius: { value: ARENA_RADIUS } }, roughness: 0.9, ground: true, mirror: SHINE.stone });
    // (each stone has its own shade: shapes.ts)
    const stoneMat = new THREE.MeshStandardMaterial({ color: "#8f877a", roughness: 0.95, vertexColors: true });
    const tierMat = new THREE.MeshStandardMaterial({ color: "#a39a8a", roughness: 0.95, vertexColors: true });
    const capMat = new THREE.MeshStandardMaterial({ color: "#6f675b", roughness: 0.9 });
    const clothMats = ELEMENT_COLOURS.map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, side: THREE.DoubleSide }));
    const shapes = {
      pillar: tint(column(4.9, 0.6, 0.52, { flutes: 16, mouldings: true }), 1),
      // A plinth in two steps, and a head that widens in three, in the place of a plain slab at each end.
      plinth: join([stone(1.7, 0.18, 1.7, 0.03, [0, -0.06, 0]), stone(1.45, 0.14, 1.45, 0.04, [0, 0.10, 0])]),
      head: join([stone(1.2, 0.12, 1.2, 0.04, [0, -0.21, 0]), stone(1.4, 0.12, 1.4, 0.04, [0, -0.09, 0]), stone(1.65, 0.2, 1.65, 0.05, [0, 0.07, 0])]),
      banner: cloth(0.9, 2.1, 2, 0.05, 0.28),
      rod: stem(0.035, 0.035, 0, 12).rotateZ(Math.PI / 2),
    };
    const platforms = layout.platforms.map((b, i) => masonry(b.w, b.h, b.d, [1, 0.7, 1], 40 + i, 0.04));
    const ramps = layout.ramps.map((r, i) => masonry(r.w, 0.25, Math.hypot(r.rise, r.len), [1.3, 0.25, 0.75], 50 + i));
    return { floorMat, floorGeom, stoneMat, tierMat, capMat, clothMats, shapes, platforms, ramps, wallMesh: stoneworkMesh(layout.wall, stoneMat, [1.2, 0.73, 0.9], true), tierMesh: stoneworkMesh(layout.tiers, tierMat, [1.6, 1, 1.4]) };
  }, [layout]);

  useEffect(
    () => () => {
      floorGeom.dispose(); floorMat.dispose(); stoneMat.dispose(); tierMat.dispose(); capMat.dispose();
      wallMesh.geometry.dispose(); tierMesh.geometry.dispose();
      [...clothMats, ...Object.values(shapes), ...platforms, ...ramps].forEach((x) => x.dispose());
    },
    [floorGeom, floorMat, stoneMat, tierMat, capMat, clothMats, shapes, platforms, ramps, wallMesh, tierMesh],
  );

  return (
    <>
      <SkyDome top="#7fb6dc" horizon={arenaById("ring").fog[0]} bottom="#9db58c" sun={{ dir: [0.55, 0.75, 0.3], color: "#fffdf2", size: 0.025 }} />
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
          <mesh geometry={shapes.pillar} position={[0, 2.8, 0]} material={stoneMat} castShadow receiveShadow />
          <mesh geometry={shapes.head} position={[0, 5.5, 0]} material={capMat} castShadow />
          <mesh geometry={shapes.plinth} position={[0, 0.2, 0]} material={capMat} castShadow receiveShadow />
          {/* It hangs from a rod on the side toward the fight, and another like it on the side away. */}
          {[0, Math.PI].map((turn) => (
            <group key={turn} rotation={[0, Math.atan2(-p.x, -p.z) + turn, 0]}>
              <mesh geometry={shapes.rod} position={[0, 5.0, 0.74]} scale={[1.15, 1, 1]} material={capMat} castShadow />
              <mesh geometry={shapes.banner} position={[0, 4.98, 0.74]} material={clothMats[p.colour]} castShadow receiveShadow />
            </group>
          ))}
        </RigidBody>
      ))}

      {/* Raised platforms and their ramps. */}
      {layout.platforms.map((b, i) => (
        <RigidBody key={`pl${i}`} type="fixed" colliders={false} position={[b.x, b.y, b.z]}>
          <CuboidCollider args={[b.w / 2, b.h / 2, b.d / 2]} />
          <mesh geometry={platforms[i]} material={stoneMat} castShadow receiveShadow />
        </RigidBody>
      ))}
      {layout.ramps.map((r, i) => {
        const angle = Math.atan2(r.rise, r.len);
        const length = Math.hypot(r.rise, r.len);
        return (
          <RigidBody key={`rp${i}`} type="fixed" colliders={false} position={[r.x, r.rise / 2 - 0.12, r.z]} rotation={[angle, 0, 0]}>
            <CuboidCollider args={[r.w / 2, 0.125, length / 2]} />
            <mesh geometry={ramps[i]} material={tierMat} castShadow receiveShadow />
          </RigidBody>
        );
      })}
    </>
  );
}
