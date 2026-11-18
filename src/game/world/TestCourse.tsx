"use client";

import { RigidBody } from "@react-three/rapier";

// [x, z, width, height, depth, colour]
const BLOCKS: ReadonlyArray<readonly [number, number, number, number, number, string]> = [
  [6, -6, 4, 1, 4, "#a8a29e"], // low step, jumpable
  [-7, -4, 2, 2.5, 6, "#78716c"], // wall, blocks the way and the camera
  [0, -14, 10, 3, 1, "#a8a29e"], // long barrier
  [10, 6, 3, 0.6, 3, "#d6d3d1"], // very low step
  [-8, 8, 2, 1.8, 2, "#57534e"], // pillar
];

export function TestCourse() {
  return (
    <>
      {BLOCKS.map(([x, z, w, h, d, color], i) => (
        <RigidBody key={i} type="fixed" colliders="cuboid" position={[x, h / 2, z]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[w, h, d]} />
            <meshStandardMaterial color={color} />
          </mesh>
        </RigidBody>
      ))}
    </>
  );
}
