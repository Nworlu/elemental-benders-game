"use client";

import { useEffect, useMemo, useRef } from "react";
import type { ReactNode, RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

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
 * sight, as the arena opens, where the wait does not show.
 */
export function WarmEffects({ children }: { children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const drawnRef = useRef(false);
  return (
    <>
      <group ref={group}>
        {children}
        <DrawnLast drawnRef={drawnRef} />
      </group>
      <WarmOnce group={group} drawnRef={drawnRef} />
    </>
  );
}

/**
 * A speck, hidden like the effects and drawn after all of them: it notes that the picture has
 * really been drawn. (The first frames of an arena draw nothing, while the glow is being set up;
 * and the picture in the floor, drawn before it from another camera, does not count.)
 */
function DrawnLast({ drawnRef }: { drawnRef: RefObject<boolean> }) {
  const view = useThree((s) => s.camera);
  const speck = useMemo(() => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.01, 0.01), new THREE.MeshBasicMaterial({ transparent: true }));
    m.visible = false;
    m.frustumCulled = false;
    m.renderOrder = 1e6;
    return m;
  }, []);
  return <primitive object={speck} onAfterRender={(_gl: unknown, _scene: unknown, camera: THREE.Camera) => { if (camera === view) drawnRef.current = true; }} />;
}

/** (After the effects themselves, so it has the last word on what each frame shows.) */
function WarmOnce({ group, drawnRef }: { group: RefObject<THREE.Group | null>; drawnRef: RefObject<boolean> }) {
  const hidden = useRef<Set<THREE.Object3D>>(new Set());
  const done = useRef(false);
  // Once each time the arena is mounted: React's development mode mounts it twice, and what was
  // made ready for the first is thrown away with it.
  useEffect(() => {
    done.current = false;
    drawnRef.current = false;
  }, [drawnRef]);
  useFrame(() => {
    if (done.current || !group.current) return;
    if (drawnRef.current) {
      hideAgain(group.current, [...hidden.current]);
      hidden.current.clear();
      done.current = true;
    } else {
      // (every frame until then: an effect with nothing to show hides itself again)
      for (const o of showAll(group.current)) hidden.current.add(o);
    }
  });
  return null;
}
