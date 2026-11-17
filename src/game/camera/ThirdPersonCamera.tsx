"use client";

import { useFrame } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import * as THREE from "three";
import { input } from "../input/input";
import { playerBody } from "../player/Player";
import { CAMERA } from "../player/playerConfig";

const _target = new THREE.Vector3();
const _offset = new THREE.Vector3();
const _smoothed = new THREE.Vector3();
let initialised = false;

export function ThirdPersonCamera() {
  const { world, rapier } = useRapier();

  useFrame(({ camera }, delta) => {
    const rb = playerBody.current;
    if (!rb) return;

    const p = rb.translation();
    _target.set(p.x, p.y + CAMERA.targetHeight - 0.5, p.z);

    // Offset behind the player, set by yaw and pitch.
    const cp = Math.cos(input.pitch);
    _offset.set(
      Math.sin(input.yaw) * cp,
      Math.sin(input.pitch),
      Math.cos(input.yaw) * cp,
    );

    // Pull the camera in if something solid is between it and the player.
    const ray = new rapier.Ray(
      { x: _target.x, y: _target.y, z: _target.z },
      { x: _offset.x, y: _offset.y, z: _offset.z },
    );
    const hit = world.castRay(
      ray,
      CAMERA.distance + CAMERA.wallPadding,
      true,
      undefined,
      undefined,
      undefined,
      rb,
    );
    const dist = hit
      ? Math.max(0.6, hit.timeOfImpact - CAMERA.wallPadding)
      : CAMERA.distance;

    const desired = _offset.multiplyScalar(dist).add(_target);

    // Smooth position; snap on the first frame, and never lag behind a wall.
    if (!initialised) {
      _smoothed.copy(desired);
      initialised = true;
    } else {
      const t = 1 - Math.exp(-CAMERA.smoothing * delta);
      _smoothed.lerp(desired, t);
    }
    camera.position.copy(_smoothed);
    camera.lookAt(_target);
  });

  return null;
}
