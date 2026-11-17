"use client";

import { CuboidCollider, RigidBody } from "@react-three/rapier";

const SIZE = 100;

export function Ground() {
  return (
    <RigidBody type="fixed" colliders={false}>
      <CuboidCollider args={[SIZE / 2, 0.5, SIZE / 2]} position={[0, -0.5, 0]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[SIZE, SIZE]} />
        <meshStandardMaterial color="#6b8f5a" />
      </mesh>
      <gridHelper args={[SIZE, SIZE / 2, "#4a6b3c", "#587a49"]} position={[0, 0.01, 0]} />
    </RigidBody>
  );
}
