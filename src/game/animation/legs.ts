// Striking on the run: the legs run the way the fighter moves while the body
// above them strikes the way it faces.
//
// The strike's clip is played without its hips and legs, over the run's own.
// Two things make that read as one body:
//   - the hips turn toward the way they run (so a run becomes a strafe), or
//     away from it with the run played backwards (a retreat);
//   - the torso is turned back to exactly where the strike's own hips had it,
//     shared out over the spine so the waist twists instead of breaking.

import * as THREE from "three";

const HIPS = "mixamorigHips";
const SPINE = ["mixamorigSpine", "mixamorigSpine1", "mixamorigSpine2"];

/** How far the hips turn away from the way the body faces, at most (radians). */
const MAX_TURN = 1.05;
/** Moving further round than this from the way they face, they run backwards (and forwards again below the other). */
const BACK_FROM = 1.85;
const BACK_UNTIL = 1.5;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** How the legs carry a body facing `facing` (radians about y, 0 along +z) that moves by (vx, vz). */
export function legsFor(vx: number, vz: number, facing: number, wasBack = false): { turn: number; back: boolean } {
  const off = wrap(Math.atan2(vx, vz) - facing);
  const back = Math.abs(off) > (wasBack ? BACK_UNTIL : BACK_FROM);
  const turn = back ? wrap(off - Math.PI) : off;
  return { turn: Math.min(MAX_TURN, Math.max(-MAX_TURN, turn)), back };
}

/** Where a strike's own hips are turned at a time in its clip. */
export type HipsAim = (t: number, out: THREE.Quaternion) => void;
export function hipsAimOf(clip: THREE.AnimationClip): HipsAim | null {
  const track = clip.tracks.find((t) => t.name === `${HIPS}.quaternion`);
  if (!track) return null;
  const at = new THREE.QuaternionLinearInterpolant(track.times, track.values, 4);
  return (t, out) => { out.fromArray(at.evaluate(t) as Float32Array); };
}

export type Twist = {
  hips: THREE.Object3D;
  spine: THREE.Object3D[];
  /** Straight up, as the hips' parent sees it. */
  up: THREE.Vector3;
  /** The pose the clips gave, under the twist, while one is on the skeleton (see undoTwist). */
  own: THREE.Quaternion[];
  applied: boolean;
};

/** For one character (in its rest pose or any other). Null for a skeleton without these bones. */
export function createTwist(root: THREE.Object3D): Twist | null {
  const hips = root.getObjectByName(HIPS);
  const spine = SPINE.map((n) => root.getObjectByName(n)).filter((b) => b !== undefined);
  if (!hips?.parent || spine.length === 0) return null;
  root.updateMatrixWorld(true);
  const parent = hips.parent.getWorldQuaternion(new THREE.Quaternion());
  const body = root.getWorldQuaternion(new THREE.Quaternion());
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(body).applyQuaternion(parent.invert());
  return { hips, spine, up, own: [hips, ...spine].map(() => new THREE.Quaternion()), applied: false };
}

/**
 * Take the last frame's twist off again, before the mixer poses the skeleton
 * (it leaves alone a bone whose clip has not moved: see undoInertia).
 */
export function undoTwist(t: Twist): void {
  if (!t.applied) return;
  t.applied = false;
  t.hips.quaternion.copy(t.own[0]);
  t.spine.forEach((b, i) => b.quaternion.copy(t.own[i + 1]));
}

const _turn = new THREE.Quaternion();
const _d = new THREE.Quaternion();
const _part = new THREE.Quaternion();
const _chain = new THREE.Quaternion();
const _was = new THREE.Quaternion();
const _want = new THREE.Quaternion();
const IDENTITY = new THREE.Quaternion();

/** Right after the mixer: turn the hips by `turn`, and the torso back to where `aim` (a turn of the hips) has it. */
export function applyTwist(t: Twist, turn: number, aim: THREE.Quaternion): void {
  t.applied = true;
  t.own[0].copy(t.hips.quaternion);
  t.spine.forEach((b, i) => t.own[i + 1].copy(b.quaternion));
  t.hips.quaternion.premultiply(_turn.setFromAxisAngle(t.up, turn));
  // From the hips as they are now to the hips the strike had.
  _d.copy(t.hips.quaternion).invert().multiply(aim);
  if (_d.w < 0) _d.set(-_d.x, -_d.y, -_d.z, -_d.w); // (the short way round)
  _chain.identity(); // the spine as the strike has it, up to this bone
  _was.identity(); // and as it is now, up to the bone below
  t.spine.forEach((b, i) => {
    _chain.multiply(b.quaternion);
    _part.copy(IDENTITY).slerp(_d, (i + 1) / t.spine.length);
    _want.copy(_part).multiply(_chain);
    b.quaternion.copy(_was.invert()).multiply(_want);
    _was.copy(_want);
  });
}
