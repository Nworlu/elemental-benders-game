"use client";

// Step 2A — wireframe overlays for fist (cyan), hit sphere (magenta), hurtbox (yellow).

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { jabContactCompareConfig } from "./jabContactCompare";
import { jabProbeLive } from "./jabContactProbe";
import { readLimbPose } from "../combat/meleeLimbContact";
import { humanFighter } from "../fighters/fighter";

function WireSphere({
  color,
  radiusRef,
  posRef,
}: {
  color: string;
  radiusRef: React.MutableRefObject<number>;
  posRef: React.MutableRefObject<THREE.Vector3>;
}) {
  const mesh = useRef<THREE.Mesh>(null);
  const geom = useMemo(() => new THREE.SphereGeometry(1, 18, 12), []);
  useFrame(() => {
    const m = mesh.current;
    if (!m) return;
    m.position.copy(posRef.current);
    const r = Math.max(0.02, radiusRef.current);
    m.scale.setScalar(r);
    m.visible = r > 0.021 && posRef.current.lengthSq() > 0.0001;
  });
  return (
    <mesh ref={mesh} geometry={geom}>
      <meshBasicMaterial color={color} wireframe transparent opacity={0.85} depthTest={false} />
    </mesh>
  );
}

export function JabContactViz() {
  const fistPos = useRef(new THREE.Vector3());
  const fistR = useRef(0.05);
  const hitPos = useRef(new THREE.Vector3());
  const hitR = useRef(0.02);
  const hurtPos = useRef(new THREE.Vector3());
  const hurtR = useRef(0.02);
  useFrame(() => {
    const show = (window as unknown as { __jabViz?: boolean }).__jabViz === true;
    if (!show) {
      fistR.current = 0.02;
      hitR.current = 0.02;
      hurtR.current = 0.02;
      return;
    }
    const live = jabProbeLive();
    const s = live.last;
    const cmp = jabContactCompareConfig();
    const fighter = humanFighter();
    const limb = fighter ? readLimbPose(fighter.id) : undefined;
    // Prefer live limb sample when Variant B is on; else fall back to probe snapshot.
    if (cmp.enabled && cmp.variant === "B" && limb) {
      fistPos.current.set(limb.x, limb.y, limb.z);
      fistR.current = cmp.limbRadius;
      hitPos.current.set(limb.x, limb.y, limb.z);
      hitR.current = cmp.limbRadius;
    } else if (live.enabled && s) {
      fistPos.current.set(s.fist.x, s.fist.y, s.fist.z);
      fistR.current = 0.06;
      hitPos.current.set(s.hitCenter.x, s.hitCenter.y, s.hitCenter.z);
      hitR.current = s.hitRadius;
    } else {
      fistR.current = 0.02;
      hitR.current = 0.02;
      hurtR.current = 0.02;
      return;
    }
    if (s?.hurt) {
      hurtPos.current.set(s.hurt.center.x, s.hurt.center.y, s.hurt.center.z);
      hurtR.current = s.hurt.radius;
    } else {
      hurtR.current = 0.02;
    }
  });

  return (
    <group>
      {/* cyan = fist, magenta = melee hit sphere, yellow = hurtbox */}
      <WireSphere color="#3de7ff" radiusRef={fistR} posRef={fistPos} />
      <WireSphere color="#ff3d9a" radiusRef={hitR} posRef={hitPos} />
      <WireSphere color="#ffe14a" radiusRef={hurtR} posRef={hurtPos} />
    </group>
  );
}
