"use client";

import { CuboidCollider, RigidBody } from "@react-three/rapier";

const SIZE = 100;

/** The floor everyone stands on (its collision), drawn as grass unless the arena draws its own ground. */
export function Ground({ visible = true }: { visible?: boolean }) {
  return (
    <RigidBody type="fixed" colliders={false}>
      {/* (deep, so nothing moving fast, a dive or a boost, can pass through it in one physics step) */}
      <CuboidCollider args={[SIZE / 2, 5, SIZE / 2]} position={[0, -5, 0]} />
      {visible && (
        <>
          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[SIZE, SIZE]} />
            <meshStandardMaterial color="#6b8f5a" />
          </mesh>
          <gridHelper args={[SIZE, SIZE / 2, "#4a6b3c", "#587a49"]} position={[0, 0.01, 0]} />
        </>
      )}
    </RigidBody>
  );
}
