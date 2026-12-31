"use client";

import { useEffect, useRef } from "react";
import type { ReactNode, RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useQuality } from "../graphics";
import { ArenaMirror, MIRROR, mirrorsIn } from "./planarReflection";

/**
 * Wrap an arena in this and, on high graphics, its ice, water and polished
 * stone mirror the fighters, their bending and the scenery. (On low they
 * reflect only the colours of the sky.)
 */
export function ArenaReflections({ children }: { children: ReactNode }) {
  const arena = useRef<THREE.Group>(null);
  const high = useQuality() === "high";
  const camera = useThree((s) => s.camera);
  // (marks for the player are drawn on a layer of their own, which the mirror leaves out)
  useEffect(() => { camera.layers.enable(MIRROR.hidden); }, [camera]);
  return (
    <>
      <group ref={arena}>{children}</group>
      {high && <MirrorPass arena={arena} />}
    </>
  );
}

/** (Only while there is a mirror: with a turn of its own in the frame, the picture is no longer drawn by itself, but by PostEffects.) */
function MirrorPass({ arena }: { arena: RefObject<THREE.Group | null> }) {
  const mirror = useRef<ArenaMirror | null>(null);
  useEffect(() => {
    if (!arena.current) return;
    const made = new ArenaMirror(mirrorsIn(arena.current));
    mirror.current = made;
    return () => { mirror.current = null; made.dispose(); };
  }, [arena]);
  // (not useGameFrame: while paused, a frame is drawn only when the window changes size, and the mirror must follow)
  useFrame(({ gl, scene, camera }) => {
    if (camera instanceof THREE.PerspectiveCamera) mirror.current?.draw(gl, scene, camera);
  }, MIRROR.turn);
  return null;
}
