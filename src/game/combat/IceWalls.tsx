"use client";

import { useEffect, useRef } from "react";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import type { RapierRigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { gameNow } from "../clock";
import { useGameFrame } from "../useGameFrame";
import { ICE_WALL, ICE_WALL_COUNT, iceWallColliders, iceWalls } from "./effectsState";

const _q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
/** Where a wall waits when it is not standing: far below the arena. */
const parked = (i: number) => ({ x: i * 6, y: -60, z: 0 });

/**
 * The bodies of the walls of ice (effectsState.iceWalls): a solid block for
 * each while its ice stands, so shots stop against it, blows through it are
 * stopped (CombatSystem) and nobody walks through. Parked out of the way
 * otherwise.
 */
export function IceWalls() {
  const bodies = useRef<(RapierRigidBody | null)[]>([]);
  useEffect(() => {
    const handles = bodies.current.flatMap((b) => (b ? Array.from({ length: b.numColliders() }, (_, k) => b.collider(k).handle) : []));
    for (const h of handles) iceWallColliders.add(h);
    return () => {
      for (const h of handles) iceWallColliders.delete(h);
    };
  }, []);
  useGameFrame(() => {
    const now = gameNow();
    iceWalls.forEach((w, i) => {
      const b = bodies.current[i];
      if (!b) return;
      if (w.alive && now - w.bornAt > w.ms) w.alive = false;
      if (w.alive) {
        b.setNextKinematicTranslation({ x: w.x, y: w.y, z: w.z });
        b.setNextKinematicRotation(_q.setFromAxisAngle(UP, w.yaw));
      } else {
        b.setNextKinematicTranslation(parked(i));
      }
    });
  });
  return (
    <>
      {Array.from({ length: ICE_WALL_COUNT }, (_, i) => (
        <RigidBody key={i} ref={(b) => { bodies.current[i] = b; }} type="kinematicPosition" colliders={false} position={[parked(i).x, parked(i).y, parked(i).z]}>
          <CuboidCollider args={[ICE_WALL.halfWidth, ICE_WALL.halfHeight, ICE_WALL.halfDepth]} />
        </RigidBody>
      ))}
    </>
  );
}
