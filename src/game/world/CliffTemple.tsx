"use client";

import { useMemo } from "react";
import { CuboidCollider, CylinderCollider, RigidBody } from "@react-three/rapier";
import { OPEN_EDGE } from "../physicsGroups";
import * as THREE from "three";
import { useGameFrame } from "../useGameFrame";
import { arenaById } from "./arenas";
import { SHINE } from "./planarReflection";
import { DriftParticles, SkyDome, instanced, instancedMix, patternMaterial, seeded, tickPatterns, useDisposeAll } from "./arenaKit";
import { SHAPES, cloth, column, join, masonry, mountain, rock, stem, stone, tiledRoof, tint, turned } from "./shapes";
import type { Placement } from "./arenaKit";

/*
 * The Cliffside Temple: a stone terrace on a mountaintop, a temple with red
 * columns and sweeping roofs at its far end, prayer flags strung across, a
 * fountain, and a sea of clouds far below lit by the setting sun, with other
 * peaks rising out of it. A balustrade runs round the edge; an invisible wall
 * above it keeps everyone (fliers too) on the terrace.
 */

const HALF_X = 20; // the terrace is 40 m wide
const HALF_Z = 24; // and 48 m deep
const TEMPLE_Z = -HALF_Z + 4.5;
/** How solid the railing looks from outside it, with the camera out over the drop. */
const RAIL_SEEN_THROUGH = 0.18;

const TERRACE = /* glsl */ `
  // Square flagstones in a running bond: how far in from the edge of its stone a point is, and which stone.
  float flagstone(vec2 p, out vec2 id) {
    vec2 q = p / 1.6;
    q.x += step(1.0, mod(floor(q.y), 2.0)) * 0.5;
    vec2 f = fract(q);
    id = floor(q);
    return min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
  }
  // The air emblem at the centre: a three-armed spiral in a ring.
  float emblem(vec2 p) {
    float r = length(p);
    float a = atan(p.y, p.x);
    float spiral = sin(a * 3.0 + log(max(r, 0.01)) * 5.5);
    float arm = smoothstep(0.75, 0.95, spiral) * smoothstep(5.2, 4.8, r) * smoothstep(0.3, 0.6, r);
    return max(arm * 0.85, smoothstep(0.14, 0.0, abs(r - 5.4)));
  }
  vec3 patternColor(vec2 p) {
    // Worn and weathered stone, and the emblem in gold.
    vec2 id; float edge = flagstone(p, id);
    float tone = aHash(id);
    vec3 stone = mix(vec3(0.62, 0.56, 0.49), vec3(0.74, 0.68, 0.59), tone);
    stone *= 0.92 + 0.12 * aFbm(p * 1.3);
    vec3 col = mix(vec3(0.36, 0.31, 0.27), stone, smoothstep(0.02, 0.06, edge));
    return mix(col, vec3(0.86, 0.68, 0.33), emblem(p));
  }
  float patternOcclusion(vec2 p) {
    // Down in the joints, and a little way in from the edge of a stone, less light comes in.
    vec2 id; float edge = flagstone(p, id);
    return mix(0.45, 1.0, smoothstep(0.0, 0.16, edge));
  }
  float patternRoughness(vec2 p) {
    // Each stone has its own polish, smoothest where feet have worn it; the mortar is dull, and the gold only satin, so that reflections do not break up the emblem.
    vec2 id; float edge = flagstone(p, id);
    float stone = 0.50 - 0.22 * aHash(id + 3.7) - 0.16 * smoothstep(0.35, 0.75, aNoise(p * 0.28 + 9.0)) + 0.10 * (aNoise(p * 4.0) - 0.5);
    return mix(mix(0.97, stone, smoothstep(0.03, 0.07, edge)), 0.52, emblem(p));
  }
`;

const CLOUDS = /* glsl */ `
  vec3 patternColor(vec2 p) {
    float n = aFbm(p * 0.012 + vec2(uTime * 0.004, 0.0));
    float m = aFbm(p * 0.03 - vec2(0.0, uTime * 0.006) + 5.0);
    float c = smoothstep(0.35, 0.75, n * 0.7 + m * 0.5);
    vec3 shade = mix(vec3(0.83, 0.58, 0.55), vec3(1.0, 0.86, 0.72), c);
    return shade;
  }
  vec3 patternGlow(vec2 p) { return patternColor(p) * 0.55; }
`;

type Railing = { beyond: (p: THREE.Vector3) => boolean; mat: THREE.Material };
/** The side of the railing the camera stands outside of fades, so it never crosses in front of the fighters. */
function seeThrough(railings: readonly Railing[], camera: THREE.Vector3, dt: number): void {
  for (const { beyond, mat } of railings) {
    mat.opacity += ((beyond(camera) ? RAIL_SEEN_THROUGH : 1) - mat.opacity) * Math.min(1, 10 * dt);
    mat.depthWrite = mat.opacity > 0.95;
  }
}

export function CliffTemple() {
  const def = arenaById("cliff-temple");
  const scene = useMemo(() => {
    const rnd = seeded(31);
    const terraceGeom = new THREE.PlaneGeometry(HALF_X * 2, HALF_Z * 2, 1, 1);
    const terraceMat = patternMaterial(TERRACE, { roughness: 0.92, ground: true, mirror: SHINE.stone });
    const cliffMat = new THREE.MeshStandardMaterial({ color: "#7a6a5c", roughness: 1 });
    const cloudGeom = new THREE.PlaneGeometry(700, 700, 1, 1);
    const cloudMat = patternMaterial(CLOUDS, { roughness: 1, glow: true });

    // The cliff under the terrace: a block of rock, with boulders clinging to its sides.
    const rockGeoms = [32, 33, 34].map((s) => rock(s, SHAPES.distant));
    const rocks: Placement[] = [];
    for (let i = 0; i < 40; i++) {
      const side = i % 4;
      const t = rnd() * 2 - 1;
      const x = side < 2 ? t * HALF_X : (side === 2 ? -1 : 1) * (HALF_X + 1);
      const z = side < 2 ? (side === 0 ? -1 : 1) * (HALF_Z + 1) : t * HALF_Z;
      const s = 3 + rnd() * 5;
      const sy = s * (1 + rnd());
      // Always below the terrace's edge, so none pokes up into the fight.
      rocks.push({ x, y: -sy - 2 - rnd() * 26, z, sx: s, sy, sz: s, ry: rnd() * 3 });
    }

    // Distant peaks rising out of the clouds, green on top.
    const peakGeoms = [35, 36, 37].map((s) => mountain(s, { low: "#8a7564", high: "#6f8f4c", line: 0.34, top: 0.5, bow: 0.8, gullies: 6, depth: 0.25 }));
    const peakMat = new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true });
    const peaks: Placement[] = [];
    for (let i = 0; i < 16; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 95 + rnd() * 110;
      const w = 6 + rnd() * 12;
      const h = 30 + rnd() * 40;
      const y = -45 + h / 2 + rnd() * 6; // their tops stay at or below the terrace, far off
      peaks.push({ x: Math.sin(a) * r, y, z: Math.cos(a) * r, sx: w, sy: h, sz: w, ry: rnd() * 3 + rnd() });
    }

    // The balustrade: posts and rails along the edge (fronts and sides; the temple closes the far end).
    // (a post: foot, shaft, head and a ball on top)
    const ball = turned(16, 10, (_, t) => ({ r: 0.13 * Math.sin(t * Math.PI), y: 0.73 - 0.13 * Math.cos(t * Math.PI) }));
    const postGeom = join([stone(0.5, 0.2, 0.5, 0.03, [0, -0.45, 0]), stone(0.36, 0.86, 0.36, 0.03), stone(0.48, 0.12, 0.48, 0.03, [0, 0.52, 0]), ball]);
    const stoneMat = new THREE.MeshStandardMaterial({ color: "#b3a690", roughness: 0.9, vertexColors: true });
    // One of each per side (the near end, left, right): a side the camera stands outside of turns see-through.
    const sides = [
      { beyond: (p: THREE.Vector3) => p.z > HALF_Z, posts: [] as Placement[], rail: { x: 0, z: HALF_Z, sx: HALF_X * 2, sz: 0.27 } },
      { beyond: (p: THREE.Vector3) => p.x < -HALF_X, posts: [] as Placement[], rail: { x: -HALF_X, z: 4, sx: 0.6, sz: HALF_Z * 2 - 8 } },
      { beyond: (p: THREE.Vector3) => p.x > HALF_X, posts: [] as Placement[], rail: { x: HALF_X, z: 4, sx: 0.6, sz: HALF_Z * 2 - 8 } },
    ];
    for (let x = -HALF_X + 4; x <= HALF_X - 3.99; x += 4) sides[0].posts.push({ x, y: 0.55, z: HALF_Z, sx: 1, sy: 1, sz: 1, ry: 0 });
    for (let z = -HALF_Z + 8; z <= HALF_Z + 0.01; z += 4) {
      sides[1].posts.push({ x: -HALF_X, y: 0.55, z, sx: 1, sy: 1, sz: 1, ry: 0 });
      sides[2].posts.push({ x: HALF_X, y: 0.55, z, sx: 1, sy: 1, sz: 1, ry: 0 });
    }
    const railings = sides.map((side) => {
      // (always in the see-through pass: switching it over in a fight would build a new shader)
      const mat = new THREE.MeshStandardMaterial({ color: "#b3a690", roughness: 0.9, transparent: true });
      return {
        beyond: side.beyond, mat,
        // (a hand rail, and a lower one, each a length of dressed stone)
        meshes: [instanced(postGeom, mat, side.posts), ...[{ y: 1, h: 0.16, thin: 1 }, { y: 0.34, h: 0.12, thin: 0.55 }].map(({ y, h, thin }) => {
          const along = side.rail.sx > side.rail.sz, g = stone(along ? side.rail.sx : 0.27 * thin, h, along ? 0.27 * thin : side.rail.sz, 0.04, [side.rail.x, y, side.rail.z]);
          return instanced(g, mat, [{ x: 0, y: 0, z: 0, sx: 1, sy: 1, sz: 1, ry: 0 }]);
        })],
      };
    });

    // The temple: a stepped base, red columns, two sweeping roofs.
    const columnGeom = column(4.4, 0.36, 0.32, { mouldings: true });
    const redMat = new THREE.MeshStandardMaterial({ color: "#9e2b25", roughness: 0.7 });
    const columns: Placement[] = [];
    for (const x of [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5]) columns.push({ x, y: 1.2 + 2.2, z: TEMPLE_Z + 2.6, sx: 1, sy: 1, sz: 1, ry: 0 });
    const roofGeom = tiledRoof([44, 20]), upperRoofGeom = tiledRoof([26, 12]);
    const roofMat = new THREE.MeshStandardMaterial({ color: "#39404f", roughness: 0.8, side: THREE.DoubleSide });
    const hall = {
      lower: masonry(20, 0.6, 9, [1.7, 0.6, 1.5], 38, 0.04), upper: masonry(18, 0.6, 7.6, [1.5, 0.6, 1.5], 39, 0.04),
      wall: stone(17, 4.6, 3.2, 0.06),
      // The beam under the eaves, and the brackets that carry them.
      beam: join([stone(18.5, 0.3, 6.6, 0.05, [0, 0.1, 0]), ...Array.from({ length: 16 }, (_, i) => stone(0.34, 0.34, 0.9, 0.05, [-8.6 + i * (17.2 / 15), -0.12, 3.15]))]),
      // A double door: a frame, and two leaves of sunk panels.
      door: join([stone(3.3, 0.22, 0.3, 0.03, [0, 1.6, 0]), stone(0.2, 3.1, 0.3, 0.03, [-1.55, 0, 0]), stone(0.2, 3.1, 0.3, 0.03, [1.55, 0, 0]), stone(2.9, 3.1, 0.06, 0.01),
        ...[-1.08, -0.38, 0.38, 1.08].flatMap((x) => [-1.05, -0.35, 0.35, 1.05].map((y) => stone(0.56, 0.56, 0.12, 0.04, [x, y, 0.03])))]),
      ridge: stone(9, 0.5, 4, 0.12),
      spire: turned(24, 20, (_, t) => ({ r: t === 1 ? 0 : 0.3 * Math.pow(1 - t, 1.3) + 0.09 * Math.max(0, Math.sin(t * Math.PI * 4)) * (1 - t), y: (t - 0.5) * 1.2 })),
      tip: turned(16, 8, (_, t) => ({ r: t === 1 ? 0 : 0.18 * (1 - t) * (1 + 0.5 * Math.sin(t * Math.PI)), y: (t - 0.5) * 0.9 })),
    };
    const goldMat = new THREE.MeshStandardMaterial({ color: "#d9a441", roughness: 0.35, metalness: 0.6 });
    const wallMat = new THREE.MeshStandardMaterial({ color: "#d9cbb0", roughness: 0.95 });
    const doorMat = new THREE.MeshStandardMaterial({ color: "#3a1f16", roughness: 1 });

    // Prayer flags on lines from the temple's eaves to poles at the near corners.
    const flagGeom = cloth(0.5, 0.65, 1, 0.035);
    const flagMats = ["#2f6fb5", "#f1ece0", "#b8322a", "#3c8a4a", "#e6b83c"].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, side: THREE.DoubleSide }));
    const lines: { from: THREE.Vector3; to: THREE.Vector3 }[] = [
      { from: new THREE.Vector3(-10, 6.2, TEMPLE_Z + 3), to: new THREE.Vector3(-HALF_X + 0.5, 4.5, HALF_Z - 0.5) },
      { from: new THREE.Vector3(10, 6.2, TEMPLE_Z + 3), to: new THREE.Vector3(HALF_X - 0.5, 4.5, HALF_Z - 0.5) },
      { from: new THREE.Vector3(-10, 6.2, TEMPLE_Z + 3), to: new THREE.Vector3(HALF_X - 0.5, 4.5, HALF_Z - 0.5) },
    ];
    const flags: { mat: number; base: Placement; phase: number }[] = [];
    lines.forEach((l, li) => {
      const n = Math.floor(l.from.distanceTo(l.to) / 0.9);
      for (let i = 1; i < n; i++) {
        const t = i / n;
        const p = l.from.clone().lerp(l.to, t);
        p.y -= Math.sin(t * Math.PI) * 1.6; // the line sags
        const yaw = Math.atan2(l.to.x - l.from.x, l.to.z - l.from.z) + Math.PI / 2;
        flags.push({ mat: (i + li) % 5, base: { x: p.x, y: p.y, z: p.z, sx: 1, sy: 1, sz: 1, ry: yaw }, phase: rnd() * 6 });
      }
    });
    const flagMeshes = flagMats.map((m, k) => {
      const mine = flags.filter((f) => f.mat === k);
      const mesh = instanced(flagGeom, m, mine.map((f) => f.base), false);
      return { mesh, flags: mine };
    });
    const lineGeoms = lines.map((l) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        const p = l.from.clone().lerp(l.to, t);
        p.y -= Math.sin(t * Math.PI) * 1.6;
        pts.push(p);
      }
      return new THREE.BufferGeometry().setFromPoints(pts);
    });
    const lineMat = new THREE.LineBasicMaterial({ color: "#5a4636" });
    const lineObjs = lineGeoms.map((g) => new THREE.Line(g, lineMat));
    const poleGeom = stem(0.11, 0.09, 0, 16).scale(1, 4.6, 1);
    const woodMat = new THREE.MeshStandardMaterial({ color: "#5a4636", roughness: 1 });

    // The fountain basin.
    const basinGeom = tint(new THREE.TorusGeometry(1, 0.22, 20, 96), 1);

    const meshes = {
      columns: instanced(columnGeom, redMat, columns),
    };
    const land = [...instancedMix(rockGeoms, cliffMat, rocks, false), ...instancedMix(peakGeoms, peakMat, peaks, false)];
    const disposables = [
      terraceGeom, terraceMat, cliffMat, cloudGeom, cloudMat, ...rockGeoms, ...peakGeoms, peakMat, postGeom, stoneMat, ...railings.flatMap((r) => [r.mat, ...r.meshes, ...r.meshes.map((m) => m.geometry)]),
      columnGeom, redMat, roofGeom, upperRoofGeom, ...Object.values(hall), ...land, roofMat, goldMat, wallMat, doorMat, flagGeom, ...flagMats, ...lineGeoms, lineMat, poleGeom, woodMat, basinGeom,
      ...Object.values(meshes), ...flagMeshes.map((f) => f.mesh),
    ];
    return { terraceGeom, terraceMat, cliffMat, cloudGeom, cloudMat, roofGeom, upperRoofGeom, hall, land, roofMat, goldMat, wallMat, doorMat, stoneMat, redMat, flagMeshes, lineObjs, poleGeom, woodMat, basinGeom, meshes, railings, disposables };
  }, []);
  useDisposeAll(scene.disposables);

  const _m = useMemo(() => new THREE.Matrix4(), []);
  useGameFrame(({ camera }, dt, t) => {
    seeThrough(scene.railings, camera.position, dt);
    tickPatterns([scene.terraceMat, scene.cloudMat], t);
    waveFlags(scene.flagMeshes, _m, t);
  });

  const w = def.water[0];
  return (
    <>
      <SkyDome top="#6f8fc4" horizon={arenaById("cliff-temple").fog[0]} bottom="#e7b28f" sun={{ dir: [0.75, 0.22, -0.55], color: "#fff0d0", size: 0.03 }} />
      {/* The terrace (the shared ground underneath carries the collision) and the cliff below it. */}
      <mesh geometry={scene.terraceGeom} material={scene.terraceMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]} receiveShadow />
      <mesh position={[0, -30.05, 0]} material={scene.cliffMat} receiveShadow>
        <boxGeometry args={[HALF_X * 2, 60, HALF_Z * 2]} />
      </mesh>
      {scene.land.map((m) => <primitive key={m.uuid} object={m} />)}
      <mesh geometry={scene.cloudGeom} material={scene.cloudMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, -40, 0]} />

      {/* Balustrade, and the invisible walls above the edge. */}
      {scene.railings.flatMap((r) => r.meshes).map((m) => <primitive key={m.uuid} object={m} />)}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[HALF_X, 20, 0.5]} position={[0, 20, HALF_Z + 0.4]} collisionGroups={OPEN_EDGE} />
        <CuboidCollider args={[0.5, 20, HALF_Z]} position={[-HALF_X - 0.4, 20, 0]} collisionGroups={OPEN_EDGE} />
        <CuboidCollider args={[0.5, 20, HALF_Z]} position={[HALF_X + 0.4, 20, 0]} collisionGroups={OPEN_EDGE} />
        <CuboidCollider args={[HALF_X, 20, 0.5]} position={[0, 20, -HALF_Z - 0.4]} collisionGroups={OPEN_EDGE} />
      </RigidBody>

      {/* The temple. */}
      <RigidBody type="fixed" colliders={false} position={[0, 0.3, TEMPLE_Z]}>
        <CuboidCollider args={[10, 0.3, 4.5]} />
        <mesh geometry={scene.hall.lower} material={scene.stoneMat} castShadow receiveShadow />
      </RigidBody>
      <RigidBody type="fixed" colliders={false} position={[0, 0.9, TEMPLE_Z - 0.6]}>
        <CuboidCollider args={[9, 0.3, 3.8]} />
        <mesh geometry={scene.hall.upper} material={scene.stoneMat} castShadow receiveShadow />
      </RigidBody>
      <primitive object={scene.meshes.columns} />
      <RigidBody type="fixed" colliders={false}>
        {[-7.5, -4.5, -1.5, 1.5, 4.5, 7.5].map((x) => (
          <CylinderCollider key={x} args={[2.2, 0.38]} position={[x, 3.4, TEMPLE_Z + 2.6]} />
        ))}
        <CuboidCollider args={[8.5, 3, 1.6]} position={[0, 4, TEMPLE_Z - 2.2]} />
      </RigidBody>
      <mesh geometry={scene.hall.wall} material={scene.wallMat} position={[0, 3.6, TEMPLE_Z - 2.2]} castShadow receiveShadow />
      <mesh geometry={scene.hall.door} material={scene.doorMat} position={[0, 2.85, TEMPLE_Z - 0.58]} receiveShadow />
      <mesh geometry={scene.hall.beam} material={scene.redMat} position={[0, 5.85, TEMPLE_Z + 0.3]} castShadow receiveShadow />
      <mesh geometry={scene.roofGeom} material={scene.roofMat} position={[0, 7.4, TEMPLE_Z + 0.3]} scale={[15.5, 3.2, 6.6]} castShadow />
      <mesh geometry={scene.hall.ridge} material={scene.roofMat} position={[0, 8.4, TEMPLE_Z + 0.3]} castShadow />
      <mesh geometry={scene.upperRoofGeom} material={scene.roofMat} position={[0, 9.6, TEMPLE_Z + 0.3]} scale={[8, 2.4, 3.6]} castShadow />
      <mesh geometry={scene.hall.spire} material={scene.goldMat} position={[0, 11.1, TEMPLE_Z + 0.3]} castShadow />
      {[-1, 1].flatMap((sx) => [-1, 1].map((sz) => (
        <mesh key={`${sx}${sz}`} geometry={scene.hall.tip} material={scene.goldMat} position={[sx * 10.9, 6.35, TEMPLE_Z + 0.3 + sz * 4.6]} rotation={[sz * 0.6, 0, -sx * 0.6]} />
      )))}

      {/* Prayer flags. */}
      {scene.lineObjs.map((l, i) => (
        <primitive key={i} object={l} />
      ))}
      {scene.flagMeshes.map((f, i) => (
        <primitive key={i} object={f.mesh} />
      ))}
      {[-1, 1].map((sx) => (
        <mesh key={sx} geometry={scene.poleGeom} material={scene.woodMat} position={[sx * (HALF_X - 0.5), 2.3, HALF_Z - 0.5]} castShadow />
      ))}

      {/* The fountain. */}
      {w && (
        <mesh geometry={scene.basinGeom} material={scene.stoneMat} position={[w.x, 0.12, w.z]} rotation={[-Math.PI / 2, 0, 0]} scale={[w.r + 0.15, w.r + 0.15, 1.2]} castShadow receiveShadow />
      )}

      <DriftParticles count={260} area={[60, 14, 60]} center={[0, 5, 0]} velocity={[2.2, -0.35, 0.6]} sway={1.2} size={0.09} color="#f6b7c3" opacity={0.85} />
    </>
  );
}

/** The flags flutter on their lines. */
function waveFlags(flagMeshes: { mesh: THREE.InstancedMesh; flags: { base: Placement; phase: number }[] }[], m: THREE.Matrix4, t: number) {
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3(1, 1, 1);
  for (const { mesh, flags } of flagMeshes) {
    flags.forEach((f, i) => {
      const sway = Math.sin(t * 2.2 + f.phase) * 0.35 + 0.25;
      q.setFromEuler(e.set(sway, f.base.ry, Math.sin(t * 1.7 + f.phase) * 0.08));
      p.set(f.base.x, f.base.y, f.base.z);
      m.compose(p, q, s);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }
}
