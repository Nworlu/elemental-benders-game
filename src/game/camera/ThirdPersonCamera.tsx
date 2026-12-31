"use client";

import { useEffect, useRef } from "react";
import { useRapier } from "@react-three/rapier";
import * as THREE from "three";
import { gameNow, playNow } from "../clock";
import { useGameFrame } from "../useGameFrame";
import { punch, shake } from "../combat/events";
import { setListener } from "../audio/audio";
import { getMatch } from "../match/matchStore";
import { allFighters } from "../fighters/fighter";
import { humanInput as input } from "../input/input";
import { humanFighter } from "../fighters/fighter";
import { getTarget, targetsFor } from "../combat/targets";
import { CAMERA_QUERY } from "../physicsGroups";
import { CAMERA } from "../player/playerConfig";
import { aimView } from "./aimView";
import { blockers } from "./blockers";
import { filmMoment } from "./momentShots";
import { endMoments, tickMoment } from "./moments";
import { MIRROR } from "../world/planarReflection";

const _target = new THREE.Vector3();
const _offset = new THREE.Vector3();
const _smoothed = new THREE.Vector3();
const _feet = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
let initialised = false;

/**
 * Framing a fight (versus and online): the player stands a little to the left, and while the
 * mouse or stick is left alone the camera turns and tilts to keep the opponent near the middle
 * of the screen, up in the air too. As the two separate it pulls back and zooms in by as much,
 * so the player stays the same size and the opponent does not shrink to nothing.
 */
const FRAME = {
  /** How long after the player last turned it the camera starts framing (ms). */
  idleMs: 900,
  /** The opponent may drift this far from the middle (radians) before the camera follows. */
  angle: 0.16,
  /** How quickly it turns and tilts to keep them in (per second). */
  turn: 2.6,
  tilt: 2.2,
  /**
   * How far it may tilt by itself (radians): up to follow a flier (further, and the floor pushes the
   * camera into the player's back), down to look at the two close together.
   */
  tiltUp: -0.3,
  tiltDown: 0.3,
  /** Pulled back by up to this share of its distance as they separate (from `near` to `far` metres apart). */
  pullBack: 0.5,
  near: 3,
  far: 16,
  /** The look-at point moves this share of the way toward the opponent, up to so many metres. */
  lean: 0.2,
  leanMax: 1.2,
  /**
   * Close together (nearer than `openFar`), the camera swings this far (radians) to the side, so the
   * player does not hide the opponent. Only the view swings: aiming and moving still go straight ahead.
   */
  open: 0.45,
  openMax: 0.8,
  openAim: 0.35,
  /** The room it wants behind the player (metres), and how far it swings to find it (radians). */
  room: 3.4,
  swings: [0, 0.4, 0.8, 1.2, 1.6],
  openNear: 2.5,
  openFar: 6.5,
  /** Field of view (degrees), close together and far apart. */
  fovNear: 54,
  fovFar: 38,
};
let framing = 0;
/** How far the view is swung to the side now (radians), and when the player last looked around. */
let open = 0;
let lookedAt = 0;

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

export function ThirdPersonCamera() {
  const { world, rapier } = useRapier();
  const last = useRef<number | null>(null);
  useEffect(() => {
    initialised = false;
    open = 0;
    return endMoments;
  }, []);

  useGameFrame(({ camera, scene }, frameDelta) => {
    const moment = tickMoment();
    // (the camera moves in real time, also while the fight is in slow motion)
    const now = playNow();
    const delta = last.current === null ? frameDelta : (now - last.current) / 1000;
    last.current = now;
    const cam = camera as THREE.PerspectiveCamera;

    const me = humanFighter();
    const rb = me?.body.current;
    if (!me || !rb) return;
    // Development only: a test script can take the camera (close-ups for checking models and effects).
    if (process.env.NODE_ENV !== "production") {
      const take = (window as unknown as { __cameraTake?: (c: THREE.Camera) => boolean }).__cameraTake;
      if (take && take(camera)) return;
    }
    if (filmScene(camera, scene, delta)) {
      finish(cam, FRAME.fovNear, delta);
      return;
    }

    const p = rb.translation();
    updateLockOn(me.id, p.x, p.z, delta);
    _target.set(p.x, p.y + CAMERA.targetHeight - 0.5, p.z);

    // A fight: keep the opponent in frame (see FRAME).
    const foe = getMatch().screen === "versus" ? allFighters().find((f) => f !== me)?.body.current : null;
    // The player looks around: what they see becomes the way they face, with no jump in the picture.
    if (input.lastLookAt !== lookedAt) {
      lookedAt = input.lastLookAt;
      if (!input.lockTarget) {
        input.yaw += open;
        open = 0;
      }
    }
    const looking = gameNow() - input.lastLookAt <= FRAME.idleMs;
    let apart = 0;
    let off = 0; // how far the opponent is from straight ahead
    if (foe) {
      const q = foe.translation();
      const dx = q.x - p.x, dz = q.z - p.z;
      apart = Math.hypot(dx, dz);
      const straight = Math.atan2(-dx, -dz); // the yaw that looks straight at them
      off = Math.atan2(Math.sin(straight - input.yaw), Math.cos(straight - input.yaw));
      if (!looking && apart > 1.5 && apart < 40) {
        if (!input.lockTarget && Math.abs(off) > FRAME.angle) input.yaw += (off - Math.sign(off) * FRAME.angle) * Math.min(1, FRAME.turn * delta);
        // The tilt that looks at their chest (a little above it, so there is less bare floor in the picture).
        const tilt = Math.min(FRAME.tiltDown, Math.max(FRAME.tiltUp, Math.atan2(_target.y - (q.y + 0.3), apart) + 0.03));
        input.pitch += (tilt - input.pitch) * Math.min(1, FRAME.tilt * delta);
      }
      const lean = Math.min(FRAME.leanMax, apart * FRAME.lean) / Math.max(apart, 0.01);
      _target.x += dx * lean;
      _target.z += dz * lean;
    }
    const wantFraming = foe ? Math.min(1, Math.max(0, (apart - FRAME.near) / (FRAME.far - FRAME.near))) : 0;
    framing += (wantFraming - framing) * Math.min(1, 3 * delta);
    // (1: right beside each other, 0: apart, or the player is looking around for themselves)
    const close = foe && (!looking || input.lockTarget) ? 1 - THREE.MathUtils.smoothstep(apart, FRAME.openNear, FRAME.openFar) : 0;
    let wantOpen = close * THREE.MathUtils.clamp(off + FRAME.open, -FRAME.openMax, FRAME.openMax);
    // Their back against a wall: the camera swings along it to where there is room, instead of into their back.
    const room = (swing: number) => {
      const cp = Math.cos(input.pitch), yaw = input.yaw + swing;
      const way = { x: Math.sin(yaw) * cp, y: Math.max(0, Math.sin(input.pitch)), z: Math.cos(yaw) * cp };
      return world.castRay(new rapier.Ray({ x: p.x, y: _target.y, z: p.z }, way), FRAME.room, true, undefined, CAMERA_QUERY)?.timeOfImpact ?? FRAME.room;
    };
    if (foe && !looking && room(wantOpen) < FRAME.room) {
      let most = -Infinity, best = wantOpen;
      for (const swing of FRAME.swings) for (const s of open < 0 ? [-1, 1] : [1, -1]) {
        const score = room(wantOpen + swing * s) - swing * 0.5;
        if (score > most + 0.05) { most = score; best = wantOpen + swing * s; }
      }
      wantOpen = best;
    }
    open += (wantOpen - open) * Math.min(1, 3 * delta);
    const viewYaw = input.yaw + open;
    const reachOut = CAMERA.distance * (1 + FRAME.pullBack * framing);
    // Over the shoulder: the player to the left of the middle, so they do not stand in front of the opponent.
    _target.x += Math.cos(viewYaw) * CAMERA.shoulder;
    _target.z -= Math.sin(viewYaw) * CAMERA.shoulder;

    // Offset behind the player, set by yaw and pitch.
    const cp = Math.cos(input.pitch);
    _offset.set(
      Math.sin(viewYaw) * cp,
      Math.sin(input.pitch),
      Math.cos(viewYaw) * cp,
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
      CAMERA_QUERY,
    );
    const dist = hit
      ? Math.max(0.6, hit.timeOfImpact - CAMERA.wallPadding)
      : reachOut;

    const desired = _offset.multiplyScalar(dist).add(_target);

    // Smooth position; snap on the first frame, and never lag behind a wall.
    if (!initialised) {
      _smoothed.copy(desired);
      fovNow = 0; // (and the zoom)
      initialised = true;
    } else {
      const t = 1 - Math.exp(-CAMERA.smoothing * delta);
      _smoothed.lerp(desired, t);
    }
    camera.position.copy(_smoothed);
    camera.lookAt(_target);
    // Aiming goes the way the player faces, whatever the view is swung to; close up, with the
    // view off the crosshair, straight at an opponent who is as good as in front of them.
    const aimTurn = (Math.abs(off) < FRAME.openAim ? off * close : 0) - open;
    aimView.from.copy(camera.position).sub(_feet.set(p.x, p.y, p.z)).applyAxisAngle(UP, aimTurn).add(_feet);
    camera.getWorldDirection(aimView.dir).applyAxisAngle(UP, aimTurn);

    // A big moment has the camera (and hands it back with a cut).
    const fov = moment && filmMoment(camera, moment, now - moment.at, { world, rapier, scene });
    if (fov) {
      initialised = false;
      setListener(camera.position.x, camera.position.z, Math.atan2(camera.position.x - p.x, camera.position.z - p.z));
      fovNow = fov;
      finish(cam, fov, delta);
      return;
    }
    setListener(camera.position.x, camera.position.z, viewYaw); // (sounds are heard from the camera)
    finish(cam, FRAME.fovNear + (FRAME.fovFar - FRAME.fovNear) * framing, delta);
  });

  return null;
}

/** The field of view before the punch, easing to what is wanted (0: go straight to it). */
let fovNow = 0;

/** Last, whatever the camera is doing: the zoom, the shake of an impact, and the punch of a big blow. */
function finish(camera: THREE.PerspectiveCamera, fov: number, delta: number): void {
  // Impact shake: offset and roll grow with trauma squared, and decay quickly.
  if (shake.trauma > 0.001) {
    const k = shake.trauma * shake.trauma;
    camera.position.x += (Math.random() - 0.5) * 0.3 * k;
    camera.position.y += (Math.random() - 0.5) * 0.3 * k;
    camera.rotation.z += (Math.random() - 0.5) * 0.05 * k;
    shake.trauma = Math.max(0, shake.trauma - delta * 2);
  }

  // Camera punch: a quick zoom in on a big blow, held while the blow is frozen, then easing back out.
  fovNow = fovNow ? fovNow + (fov - fovNow) * Math.min(1, 4 * delta) : fov;
  const zoomed = fovNow * (1 - 0.07 * punch.amount);
  if (Math.abs(camera.fov - zoomed) > 0.01) {
    camera.fov = zoomed;
    camera.updateProjectionMatrix();
  }
  if (playNow() >= punch.until) punch.amount = Math.max(0, punch.amount - delta * 4);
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
    <mesh ref={ref} visible={false} renderOrder={20} layers-mask={1 << MIRROR.hidden}>
      <octahedronGeometry args={[0.16, 0]} />
      <meshBasicMaterial color="#ffd34d" depthTest={false} transparent opacity={0.95} />
    </mesh>
  );
}
