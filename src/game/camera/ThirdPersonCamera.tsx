"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import * as THREE from "three";
import { punch, shake } from "../combat/events";
import { setListener } from "../audio/audio";
import { getMatch } from "../match/matchStore";
import { allFighters } from "../fighters/fighter";
import { humanInput as input } from "../input/input";
import { humanFighter } from "../fighters/fighter";
import { getTarget, targetsFor } from "../combat/targets";
import { CAMERA } from "../player/playerConfig";

const _target = new THREE.Vector3();
const _offset = new THREE.Vector3();
const _smoothed = new THREE.Vector3();
let initialised = false;

/**
 * Framing a fight (versus and online; not with lock-on, which does its own): while the mouse is
 * left alone, the camera turns just enough to keep the opponent within FRAME_ANGLE of the
 * middle of the screen, pulls back as the two separate, and looks a little their way.
 */
const FRAME = {
  /** How long after the mouse last turned it the camera starts framing (ms). */
  idleMs: 900,
  /** The opponent may drift this far from the middle (radians) before the camera follows. */
  angle: 0.45,
  /** How quickly it turns to keep them in (per second). */
  turn: 2.4,
  /** Pulled back by up to this share of its distance as they separate (from `near` to `far` metres apart). */
  pullBack: 0.35,
  near: 4,
  far: 16,
  /** The look-at point moves this share of the way toward the opponent. */
  lean: 0.12,
};
let framing = 0;
let baseFov = 0;

/** How far away a target can be locked on to, and where the lock lets go. */
const LOCK_RANGE = 35;
const LOCK_BREAK = 45;

/**
 * The nearest living target, favouring what is in front of the camera. Returns
 * its id, or null if nothing is in range.
 */
function pickLockTarget(ownerId: string, px: number, pz: number): string | null {
  const fx = -Math.sin(input.yaw), fz = -Math.cos(input.yaw);
  let best: string | null = null;
  let bestScore = Infinity;
  for (const t of targetsFor(ownerId)) {
    if (!t.isAlive()) continue;
    const c = t.center();
    const dx = c.x - px, dz = c.z - pz;
    const d = Math.hypot(dx, dz);
    if (d > LOCK_RANGE || d < 0.01) continue;
    const facing = (dx * fx + dz * fz) / d; // 1 straight ahead, -1 behind
    const score = d * (2.2 - facing);
    if (score < bestScore) { bestScore = score; best = t.id; }
  }
  return best;
}

/** Lock-on: F or the middle mouse button. The camera keeps turning to the target. */
function updateLockOn(ownerId: string, px: number, pz: number, delta: number) {
  if (input.lockToggle) {
    input.lockToggle = false;
    input.lockTarget = input.lockTarget ? null : pickLockTarget(ownerId, px, pz);
  }
  if (!input.lockTarget) return;
  const t = getTarget(input.lockTarget);
  const c = t?.center();
  if (!t || !c || !t.isAlive() || Math.hypot(c.x - px, c.z - pz) > LOCK_BREAK) {
    input.lockTarget = null;
    return;
  }
  // The camera looks from behind the player toward the target, so the movement
  // keys work around it: A and D circle it, W closes in, S backs off.
  const want = Math.atan2(-(c.x - px), -(c.z - pz));
  const diff = Math.atan2(Math.sin(want - input.yaw), Math.cos(want - input.yaw));
  input.yaw += diff * Math.min(1, 9 * delta);
}

export function ThirdPersonCamera() {
  const { world, rapier } = useRapier();

  useFrame(({ camera }, delta) => {
    const me = humanFighter();
    const rb = me?.body.current;
    if (!me || !rb) return;

    const p = rb.translation();
    updateLockOn(me.id, p.x, p.z, delta);
    _target.set(p.x, p.y + CAMERA.targetHeight - 0.5, p.z);

    // A fight: keep the opponent in frame (see FRAME).
    const foe = getMatch().screen === "versus" ? allFighters().find((f) => f !== me)?.body.current : null;
    let apart = 0;
    if (foe) {
      const q = foe.translation();
      const dx = q.x - p.x, dz = q.z - p.z;
      apart = Math.hypot(dx, dz);
      if (!input.lockTarget && performance.now() - input.lastLookAt > FRAME.idleMs && apart > 1.5 && apart < 40) {
        const want = Math.atan2(-dx, -dz); // the yaw that looks straight at them
        const diff = Math.atan2(Math.sin(want - input.yaw), Math.cos(want - input.yaw));
        if (Math.abs(diff) > FRAME.angle) input.yaw += (diff - Math.sign(diff) * FRAME.angle) * Math.min(1, FRAME.turn * delta);
      }
      const lean = FRAME.lean * Math.min(1, apart / FRAME.far);
      _target.x += dx * lean;
      _target.z += dz * lean;
    }
    const wantFraming = foe ? Math.min(1, Math.max(0, (apart - FRAME.near) / (FRAME.far - FRAME.near))) : 0;
    framing += (wantFraming - framing) * Math.min(1, 3 * delta);
    const reachOut = CAMERA.distance * (1 + FRAME.pullBack * framing);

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
      reachOut + CAMERA.wallPadding,
      true,
      undefined,
      undefined,
      undefined,
      rb,
    );
    const dist = hit
      ? Math.max(0.6, hit.timeOfImpact - CAMERA.wallPadding)
      : reachOut;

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
    setListener(camera.position.x, camera.position.z, input.yaw); // (sounds are heard from the camera)

    // Impact shake: offset and roll grow with trauma squared, and decay quickly.
    if (shake.trauma > 0.001) {
      const k = shake.trauma * shake.trauma;
      camera.position.x += (Math.random() - 0.5) * 0.3 * k;
      camera.position.y += (Math.random() - 0.5) * 0.3 * k;
      camera.rotation.z += (Math.random() - 0.5) * 0.05 * k;
      shake.trauma = Math.max(0, shake.trauma - delta * 2);
    }

    // Camera punch: a quick zoom in on a big blow, easing back out.
    const cam = camera as THREE.PerspectiveCamera;
    if (!baseFov) baseFov = cam.fov;
    const fov = baseFov * (1 - 0.07 * punch.amount);
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    punch.amount = Math.max(0, punch.amount - delta * 4);
  });

  return null;
}

/** A marker floating over the locked-on target: a slowly turning diamond. */
export function LockOnMarker() {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    const c = input.lockTarget ? getTarget(input.lockTarget)?.center() : undefined;
    m.visible = !!c;
    if (!c) return;
    m.position.set(c.x, c.y + 1.45 + Math.sin(clock.elapsedTime * 4) * 0.06, c.z);
    m.rotation.y = clock.elapsedTime * 2.5;
  });
  return (
    <mesh ref={ref} visible={false} renderOrder={20}>
      <octahedronGeometry args={[0.16, 0]} />
      <meshBasicMaterial color="#ffd34d" depthTest={false} transparent opacity={0.95} />
    </mesh>
  );
}
