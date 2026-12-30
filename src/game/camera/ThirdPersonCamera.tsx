"use client";

import { useRef } from "react";
import { useRapier } from "@react-three/rapier";
import * as THREE from "three";
import { gameNow } from "../clock";
import { useGameFrame } from "../useGameFrame";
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

// --- story scenes: the camera films them --------------------------------------------

const _cPos = new THREE.Vector3();
const _cLook = new THREE.Vector3();
const _want = new THREE.Vector3();
const _wantLook = new THREE.Vector3();
let sceneShown = -1;

/**
 * A story scene plays: the camera cuts between shots of the two fighters (see
 * story/chapters.ts Shot), easing from one to the next, and leaves the player's
 * camera behind the hero, facing the opponent, for when the fight begins.
 * True while it has the camera.
 */
function filmScene(camera: THREE.Camera, scene: THREE.Object3D, delta: number): boolean {
  const m = getMatch();
  const sc = m.scene;
  if (m.phase !== "scene" || !sc) return false;
  const list = allFighters();
  const hero = list.find((f) => f.human)?.body.current;
  const foe = list.find((f) => !f.human)?.body.current;
  if (!hero || !foe) return false;
  const a = hero.translation(), b = foe.translation();
  const beat = sc.beats[sc.at];
  const shot = beat && !("choice" in beat) ? beat.shot ?? "both" : "hero";
  // Each new shot looks for a side of the two with a clear view (scenery can stand in the way).
  const key = `${sc.seq}:${sc.at}`;
  if (key !== shotKey) {
    shotKey = key;
    // Both sides, and for the wide shot nearer and lower or higher up too: the view with least in the way.
    const tries = shot === "wide" ? WIDE_TRIES : CLOSE_TRIES;
    let best = tries[0], fewest = Infinity;
    for (const t of tries) {
      placeShot(shot, a, b, t.side, t.back, t.up);
      const n = blockers(scene, _wantLook, _want);
      if (n < fewest) { fewest = n; best = t; }
      if (n === 0) break;
    }
    shotTry = best;
  }
  placeShot(shot, a, b, shotTry.side, shotTry.back, shotTry.up);
  // A new scene opens on its first shot; within a scene the camera glides from shot to shot.
  if (sc.seq !== sceneShown) {
    sceneShown = sc.seq;
    _cPos.copy(_want);
    _cLook.copy(_wantLook);
  } else {
    const t = 1 - Math.exp(-4 * delta);
    _cPos.lerp(_want, t);
    _cLook.lerp(_wantLook, t);
  }
  camera.position.copy(_cPos);
  camera.lookAt(_cLook);
  // When the fight starts: behind the hero, facing the opponent, easing out from this shot.
  input.yaw = Math.atan2(a.x - b.x, a.z - b.z);
  _smoothed.copy(_cPos);
  setListener(camera.position.x, camera.position.z, input.yaw);
  return true;
}

let shotKey = "";
type ShotTry = { side: number; back: number; up: number };
const CLOSE_TRIES: readonly ShotTry[] = [{ side: 1, back: 1, up: 0 }, { side: -1, back: 1, up: 0 }];
const WIDE_TRIES: readonly ShotTry[] = [
  { side: 1, back: 1, up: 0 }, { side: -1, back: 1, up: 0 },
  { side: 1, back: 0.65, up: -1.3 }, { side: -1, back: 0.65, up: -1.3 },
  { side: 1, back: 0.8, up: 2 }, { side: -1, back: 0.8, up: 2 },
];
let shotTry: ShotTry = CLOSE_TRIES[0];
const _ray = new THREE.Raycaster();
const _dirTo = new THREE.Vector3();

/** Where the camera stands and looks for a shot of the two (`side`: which side of the line between them). */
function placeShot(shot: string, a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, side: number, scale = 1, up = 0): void {
  let dx = b.x - a.x, dz = b.z - a.z;
  const dist = Math.hypot(dx, dz) || 1;
  dx /= dist; dz /= dist;
  const sx = -dz * side, sz = dx * side; // to the side of the line between them
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, mz = (a.z + b.z) / 2;
  // (heights from the capsule's middle: the head is about 0.75 above it; close shots keep the face high in the frame)
  switch (shot) {
    case "wide": {
      // From behind the hero, along the open lane between the two (every arena keeps it clear to fight in),
      // a little to the side and above head height, taking in both and the place around them.
      const back = (dist * 0.5 + 6) * scale;
      _want.set(a.x - dx * back + sx * 2.4, my + 1.7 + up * 0.5, a.z - dz * back + sz * 2.4);
      _wantLook.set(mx, my + 0.3, mz);
      break;
    }
    case "hero":
      _want.set(a.x + dx * 2.3 + sx * 0.8, a.y + 0.95, a.z + dz * 2.3 + sz * 0.8);
      _wantLook.set(a.x, a.y + 0.35, a.z);
      break;
    case "foe":
      _want.set(b.x - dx * 2.3 + sx * 0.8, b.y + 0.95, b.z - dz * 2.3 + sz * 0.8);
      _wantLook.set(b.x, b.y + 0.35, b.z);
      break;
    case "overHero":
      _want.set(a.x - dx * 1.8 + sx * 0.7, a.y + 1.05, a.z - dz * 1.8 + sz * 0.7);
      _wantLook.set(b.x, b.y + 0.45, b.z);
      break;
    case "overFoe":
      _want.set(b.x + dx * 1.8 - sx * 0.7, b.y + 1.05, b.z + dz * 1.8 - sz * 0.7);
      _wantLook.set(a.x, a.y + 0.45, a.z);
      break;
    default: {
      const back = Math.max(3.5, dist * 0.75 + 2.2);
      _want.set(mx + sx * back, my + 0.9, mz + sz * back);
      _wantLook.set(mx, my + 0.45, mz);
    }
  }
}

/** How many solid-looking things stand between the point the camera looks at and where it stands (the fighters and effects aside). */
function blockers(scene: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3): number {
  _dirTo.copy(to).sub(from);
  const far = _dirTo.length();
  _ray.set(from, _dirTo.normalize());
  _ray.far = far;
  let n = 0;
  for (const h of _ray.intersectObjects(scene.children, true)) {
    const o = h.object as THREE.Mesh;
    if (!o.isMesh || (o as unknown as THREE.SkinnedMesh).isSkinnedMesh || !o.visible) continue;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.every((mt) => mt.transparent && mt.opacity < 0.6)) continue; // (water, glow, particles)
    if (h.distance < 0.6) continue; // (the ground right at their feet)
    n++;
  }
  return n;
}

export function ThirdPersonCamera() {
  const { world, rapier } = useRapier();

  useGameFrame(({ camera, scene }, delta) => {
    const me = humanFighter();
    const rb = me?.body.current;
    if (!me || !rb) return;
    // Development only: a test script can take the camera (close-ups for checking models and effects).
    if (process.env.NODE_ENV !== "production") {
      const take = (window as unknown as { __cameraTake?: (c: THREE.Camera) => boolean }).__cameraTake;
      if (take && take(camera)) return;
    }
    if (filmScene(camera, scene, delta)) return;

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
      if (!input.lockTarget && gameNow() - input.lastLookAt > FRAME.idleMs && apart > 1.5 && apart < 40) {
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
  useGameFrame((_, __, time) => {
    const m = ref.current;
    if (!m) return;
    const c = input.lockTarget ? getTarget(input.lockTarget)?.center() : undefined;
    m.visible = !!c;
    if (!c) return;
    m.position.set(c.x, c.y + 1.45 + Math.sin(time * 4) * 0.06, c.z);
    m.rotation.y = time * 2.5;
  });
  return (
    <mesh ref={ref} visible={false} renderOrder={20}>
      <octahedronGeometry args={[0.16, 0]} />
      <meshBasicMaterial color="#ffd34d" depthTest={false} transparent opacity={0.95} />
    </mesh>
  );
}
