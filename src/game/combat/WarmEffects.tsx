"use client";

import { useRef } from "react";
import type { ReactNode, RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import type * as THREE from "three";

/** Far below everything: drawn, but nothing of it can be seen. */
const OUT_OF_SIGHT = -5000;

/** Show every effect in the group, out of sight. Returns the ones that were hidden. */
function showAll(group: THREE.Group): THREE.Object3D[] {
  const hidden: THREE.Object3D[] = [];
  group.traverse((o) => {
    if (!o.visible) { hidden.push(o); o.visible = true; }
  });
  group.position.y = OUT_OF_SIGHT;
  return hidden;
}

function hideAgain(group: THREE.Group, hidden: THREE.Object3D[]): void {
  for (const o of hidden) o.visible = false;
  group.position.y = 0;
}

/**
 * The effects wait, hidden, until a move needs them, and the graphics card only
 * prepares a shader the first time it is drawn: the first cast of a big move
 * froze the picture for a tenth of a second. So each one is drawn once, out of
 * sight, in the first frame of the arena, where the wait does not show.
 */
export function WarmEffects({ children }: { children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  return (
    <>
      <group ref={group}>{children}</group>
      <WarmOnce group={group} />
    </>
  );
}

/** (After the effects themselves, so it has the last word on what this frame shows.) */
function WarmOnce({ group }: { group: RefObject<THREE.Group | null> }) {
  const hidden = useRef<THREE.Object3D[] | null>(null);
  const done = useRef(false);
  useFrame(() => {
    if (done.current || !group.current) return;
    if (!hidden.current) {
      hidden.current = showAll(group.current);
    } else {
      hideAgain(group.current, hidden.current);
      done.current = true;
      hidden.current = null;
    }
  });
  return null;
}
