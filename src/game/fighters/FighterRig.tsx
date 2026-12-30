"use client";

import { Suspense, useMemo, useRef } from "react";
import * as THREE from "three";
import { useGameFrame } from "../useGameFrame";
import { CombatSystem } from "../combat/CombatSystem";
import type { Difficulty } from "../match/difficulty";
import { Player } from "../player/Player";
import { PLAYER } from "../player/playerConfig";
import { CpuBrain } from "./CpuBrain";
import { getFighter } from "./fighter";

/**
 * Everything one fighter needs in the scene: its body and model, its combat,
 * a brain if the CPU plays it, and a ring on the ground under it in its side's
 * colour (blue for the player, red for the CPU) so the two are easy to tell apart.
 */
export function FighterRig({ fighterId, difficulty, marker }: { fighterId: string; difficulty?: Difficulty; marker?: string }) {
  const human = getFighter(fighterId)?.human ?? true;
  return (
    <>
      {!human && difficulty && <CpuBrain fighterId={fighterId} difficulty={difficulty} />}
      <Suspense fallback={null}>
        <Player fighterId={fighterId} />
      </Suspense>
      <CombatSystem fighterId={fighterId} />
      {marker && <GroundMarker fighterId={fighterId} color={marker} />}
    </>
  );
}

function GroundMarker({ fighterId, color }: { fighterId: string; color: string }) {
  const ref = useRef<THREE.Mesh>(null);
  const material = useMemo(() => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75, depthWrite: false }), [color]);
  useGameFrame(() => {
    const m = ref.current;
    const rb = getFighter(fighterId)?.body.current;
    if (!m || !rb) return;
    const p = rb.translation();
    m.position.set(p.x, p.y - (PLAYER.halfHeight + PLAYER.radius) + 0.03, p.z);
  });
  return (
    <mesh ref={ref} material={material} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
      <ringGeometry args={[0.55, 0.68, 40]} />
    </mesh>
  );
}
