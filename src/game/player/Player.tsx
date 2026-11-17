"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CapsuleCollider, RigidBody, useRapier } from "@react-three/rapier";
import type { RapierRigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { input } from "../input/input";
import { PlayerModel } from "./PlayerModel";
import { playerState } from "./playerState";
import { JUMP_SPEED, PLAYER } from "./playerConfig";

export const playerBody: { current: RapierRigidBody | null } = {
  current: null,
};

const TURN_RATE = 14; // how quickly the model turns toward its movement
const _dir = new THREE.Vector3();

export function Player() {
  const body = useRef<RapierRigidBody>(null);
  const model = useRef<THREE.Group>(null);
  const { world, rapier } = useRapier();

  useFrame((_, delta) => {
    const rb = body.current;
    if (!rb) return;
    playerBody.current = rb;

    const k = input.keys;
    const forward = (k.has("KeyW") ? 1 : 0) - (k.has("KeyS") ? 1 : 0);
    const strafe = (k.has("KeyD") ? 1 : 0) - (k.has("KeyA") ? 1 : 0);
    const sprint = k.has("ShiftLeft") || k.has("ShiftRight");

    // Camera-relative direction on the ground plane.
    const sin = Math.sin(input.yaw);
    const cos = Math.cos(input.yaw);
    _dir.set(
      strafe * cos - forward * sin,
      0,
      -strafe * sin - forward * cos,
    );
    const moving = _dir.lengthSq() > 0;
    if (moving) _dir.normalize();
    const speed = sprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed;

    // Ground check: a short ray from the capsule centre straight down.
    const pos = rb.translation();
    const reach = PLAYER.halfHeight + PLAYER.radius + PLAYER.groundSkin;
    const hit = world.castRay(
      new rapier.Ray({ x: pos.x, y: pos.y, z: pos.z }, { x: 0, y: -1, z: 0 }),
      reach,
      true,
      undefined,
      undefined,
      undefined,
      rb,
    );
    const grounded = hit !== null;

    const vel = rb.linvel();
    let vy = vel.y;
    if (input.jumpQueued && grounded && vy < 0.5) vy = JUMP_SPEED;
    input.jumpQueued = false;

    rb.setLinvel({ x: _dir.x * speed, y: vy, z: _dir.z * speed }, true);

    playerState.moving = moving;
    playerState.sprinting = sprint;
    playerState.grounded = grounded;
    playerState.speed = Math.hypot(vel.x, vel.z);
    playerState.vy = vy;

    // Turn the visible model toward where we are going.
    if (moving && model.current) {
      const target = Math.atan2(_dir.x, _dir.z);
      let diff = target - model.current.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      model.current.rotation.y += diff * Math.min(1, TURN_RATE * delta);
    }
  });

  return (
    <RigidBody
      ref={body}
      position={[...PLAYER.spawn]}
      colliders={false}
      lockRotations
      canSleep={false}
    >
      {/* Zero friction so the capsule never sticks to walls it slides along. */}
      <CapsuleCollider
        args={[PLAYER.halfHeight, PLAYER.radius]}
        friction={0}
      />
      {/* The model faces +Z; start turned to -Z, away from the camera. */}
      <group ref={model} rotation={[0, Math.PI, 0]}>
        <PlayerModel />
      </group>
    </RigidBody>
  );
}
