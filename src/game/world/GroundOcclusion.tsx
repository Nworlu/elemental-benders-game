"use client";

import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { allFighters } from "../fighters/fighter";
import { useQuality } from "../graphics";
import { PLAYER } from "../player/playerConfig";
import { useGameFrame } from "../useGameFrame";
import { AWAY, FEET, measureOcclusion } from "./occlusionMap";
import type { OcclusionUniforms } from "./occlusionMap";

/** The uniforms of every ground in an arena (see patternMaterial's `ground`). */
function groundsOf(arena: THREE.Object3D): OcclusionUniforms[] {
  const grounds = new Set<OcclusionUniforms>();
  arena.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || Array.isArray(o.material)) return;
    const own = (o.material as THREE.Material).userData.occlusion as OcclusionUniforms | undefined;
    if (own) grounds.add(own);
  });
  return [...grounds];
}

/** Where a fighter's feet are, for the ground. */
function putFeet(grounds: readonly OcclusionUniforms[]): void {
  const fighters = allFighters();
  for (let i = 0; i < FEET; i++) {
    const p = fighters[i]?.body.current?.translation();
    for (const g of grounds) {
      if (p) g.uFeet.value[i].set(p.x, Math.max(0, p.y - PLAYER.halfHeight - PLAYER.radius), p.z);
      else g.uFeet.value[i].y = AWAY;
    }
  }
}

/**
 * Wrap an arena in this and, on low graphics, its ground is darkened round what
 * stands on it and under the fighters' feet. (On high the whole picture is: see PostEffects.)
 */
export function GroundOcclusion({ children }: { children: ReactNode }) {
  const arena = useRef<THREE.Group>(null);
  const grounds = useRef<OcclusionUniforms[]>([]);
  const low = useQuality() === "low";
  const gl = useThree((s) => s.gl), scene = useThree((s) => s.scene);
  useEffect(() => {
    if (!low || !arena.current) return;
    const own = groundsOf(arena.current);
    const measured = measureOcclusion(gl, scene, arena.current);
    for (const g of own) { g.uOcclusion.value = measured.texture; g.uOccluded.value = 1; }
    grounds.current = own;
    return () => {
      for (const g of own) { g.uOccluded.value = 0; g.uOcclusion.value = null; }
      grounds.current = [];
      measured.dispose();
    };
  }, [low, gl, scene]);
  useGameFrame(() => putFeet(grounds.current));
  return <group ref={arena}>{children}</group>;
}
