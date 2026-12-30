"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { gameNow } from "../clock";
import { useGameFrame } from "../useGameFrame";
import { allFighters, bindFighter } from "../fighters/fighter";
import type { Fighter } from "../fighters/fighter";
import { clearStone } from "./nearFade";
import { PROJECTILE_COUNT, STONE_COUNT, STONE_RISE_MS, STONE_SINK_MS, projectiles, spawnSpark, stones } from "./effectsState";

/*
 * Earth as stone: hexagonal pillars, spikes and slabs that burst up out of the
 * ground and sink back, and thrown rocks drawn as tumbling boulders. Flat-shaded
 * stone in a few earthy tones, so each face reads as a cut of rock.
 */

const STONE_TONES = ["#7d6b57", "#6a5d4f", "#8a7a63", "#5f574c"];

function makeStoneGeometries() {
  // A basalt-like column, a spike and a broad slab, all standing on y = 0 and 1 tall.
  const pillar = new THREE.CylinderGeometry(0.85, 1, 1, 6, 1);
  pillar.translate(0, 0.5, 0);
  const spike = new THREE.ConeGeometry(1, 1, 5, 1);
  spike.translate(0, 0.5, 0);
  const slab = new THREE.BoxGeometry(1.6, 1, 0.5);
  slab.translate(0, 0.5, 0);
  return [pillar, spike, slab];
}

/** Stones rise out of the ground, hold, then sink back in. */
function updateStones(meshes: (THREE.Mesh | null)[], geoms: THREE.BufferGeometry[], now: number, mats: { stone: THREE.Material[]; ice: THREE.Material; molten: THREE.Material }) {
  for (let i = 0; i < STONE_COUNT; i++) {
    const m = meshes[i];
    const s = stones[i];
    if (!m) continue;
    const age = now - s.bornAt;
    if (!s.alive || age > STONE_RISE_MS + s.ms + STONE_SINK_MS) {
      s.alive = false;
      m.visible = false;
      continue;
    }
    const rise = Math.min(1, age / STONE_RISE_MS);
    const sink = Math.max(0, (age - STONE_RISE_MS - s.ms) / STONE_SINK_MS);
    // Overshoot a little as it bursts up, then settle.
    const out = rise < 1 ? 1 - Math.pow(1 - rise, 3) * (1 - 0.15 * rise) : 1;
    const shown = out * (1 - sink);
    m.visible = true;
    if (m.geometry !== geoms[s.kind]) m.geometry = geoms[s.kind];
    // Ice (a water bender's spikes) or molten rock (lava) instead of plain stone.
    const mat = s.ice ? mats.ice : s.molten ? mats.molten : mats.stone[i % mats.stone.length];
    if (m.material !== mat) m.material = mat;
    m.position.set(s.x, s.y - s.h * (1 - shown), s.z);
    m.rotation.set(s.tilt, s.yaw, 0);
    m.scale.set(s.r, s.h, s.r);
  }
}

/** Thrown rocks: a tumbling boulder for each flying rock. */
function updateRocks(meshes: (THREE.Mesh | null)[], now: number, dt: number) {
  for (let i = 0; i < meshes.length; i++) {
    const m = meshes[i];
    const pr = projectiles[i];
    if (!m) continue;
    if (!pr || !pr.alive || !pr.rock) {
      m.visible = false;
      continue;
    }
    m.visible = true;
    m.position.set(pr.x, pr.y, pr.z);
    m.rotation.x += dt * 9;
    m.rotation.z += dt * 6;
    const grow = Math.min(1, (now - pr.bornAt) / 120);
    m.scale.setScalar(Math.max(0.18, pr.radius * 1.25) * (0.4 + 0.6 * grow));
    if (Math.random() < 0.35) spawnSpark(now, pr.x, pr.y, pr.z, (Math.random() - 0.5) * 2, Math.random(), (Math.random() - 0.5) * 2, 0.07, 450);
  }
}

/** Earth Surf: the slab of rock under his feet, tilted along the way he surfs. */
function updateSurf(f: Fighter | undefined, m: THREE.Mesh | null, now: number) {
  if (!m) return;
  const rb = f?.body.current;
  const combat = f?.combat;
  if (!f || f.kit.element !== "earth" || !rb || !combat || now >= combat.dashUntil || now - combat.actionStartedAt > 5000) { m.visible = false; return; }
  const p = rb.translation();
  m.visible = true;
  m.position.set(p.x, p.y - 0.95, p.z);
  m.rotation.set(0, Math.atan2(combat.dashDirX, combat.dashDirZ), 0);
  if (Math.random() < 0.6) spawnSpark(now, p.x - combat.dashDirX * 0.8, p.y - 0.9, p.z - combat.dashDirZ * 0.8, (Math.random() - 0.5) * 3, 1 + Math.random() * 2, (Math.random() - 0.5) * 3, 0.08, 420);
}

export function EarthEffects() {
  const stoneRefs = useRef<(THREE.Mesh | null)[]>([]);
  const rockRefs = useRef<(THREE.Mesh | null)[]>([]);
  const surfRefs = useRef<(THREE.Mesh | null)[]>([]);

  const { geoms, stoneMats, rockGeom, rockMat, iceMat, moltenMat } = useMemo(() => {
    const geoms = makeStoneGeometries();
    const stoneMats = STONE_TONES.map((c) => clearStone(new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.95, metalness: 0 })));
    const rockGeom = new THREE.DodecahedronGeometry(1, 0);
    const rockMat = clearStone(new THREE.MeshStandardMaterial({ color: "#76654f", flatShading: true, roughness: 0.95 }));
    const iceMat = clearStone(new THREE.MeshStandardMaterial({ color: "#bfe9ff", emissive: "#2a6f9a", emissiveIntensity: 0.35, flatShading: true, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.85 }));
    const moltenMat = clearStone(new THREE.MeshStandardMaterial({ color: "#2b1a14", emissive: "#ff4a10", emissiveIntensity: 1.1, flatShading: true, roughness: 0.8 }));
    return { geoms, stoneMats, rockGeom, rockMat, iceMat, moltenMat };
  }, []);

  useEffect(
    () => () => {
      geoms.forEach((g) => g.dispose());
      stoneMats.forEach((m) => m.dispose());
      rockGeom.dispose();
      rockMat.dispose();
      iceMat.dispose();
      moltenMat.dispose();
    },
    [geoms, stoneMats, rockGeom, rockMat, iceMat, moltenMat],
  );

  useGameFrame((_, delta) => {
    const now = gameNow();
    updateStones(stoneRefs.current, geoms, now, { stone: stoneMats, ice: iceMat, molten: moltenMat });
    updateRocks(rockRefs.current, now, Math.min(delta, 0.05));
    const fighters = allFighters();
    for (let i = 0; i < 2; i++) {
      const f = fighters[i];
      if (f) bindFighter(f); // the grit thrown off the slab takes his look
      updateSurf(f, surfRefs.current[i], now);
    }
  });

  return (
    <>
      {Array.from({ length: STONE_COUNT }, (_, i) => (
        <mesh
          key={`st${i}`}
          ref={(m) => { stoneRefs.current[i] = m; }}
          geometry={geoms[0]}
          material={stoneMats[i % stoneMats.length]}
          visible={false}
          castShadow
          receiveShadow
        />
      ))}
      {[0, 1].map((i) => (
        <mesh key={`sf${i}`} ref={(m) => { surfRefs.current[i] = m; }} visible={false} castShadow material={stoneMats[1]}>
          <boxGeometry args={[1.2, 0.35, 1.7]} />
        </mesh>
      ))}
      {Array.from({ length: PROJECTILE_COUNT }, (_, i) => (
        <mesh key={`rk${i}`} ref={(m) => { rockRefs.current[i] = m; }} geometry={rockGeom} material={rockMat} visible={false} castShadow />
      ))}
    </>
  );
}
