// Hands. Many clips (the fighting stances among them) never move the fingers,
// so the hands stay flat, as the model was rigged. This closes them into a fist
// (or relaxes them half-open) on top of whatever the clip does, for every
// finger bone the body has (Mixamo names); when the clip does move the fingers,
// it is left alone.
//
// The curl is measured once from the rest pose: in Mixamo's T-pose the palms
// face down, so each joint turns about the axis that carries its finger
// downward, toward the palm.

import * as THREE from "three";

const FINGERS = ["Index", "Middle", "Ring", "Pinky"] as const;
/** How far each joint of a finger bends in a full fist (radians): knuckle, middle, tip. */
const FIST = [1.35, 1.6, 1.15];
/** The thumb folds less, across the curled fingers. */
const THUMB = [0.35, 0.55, 0.5];

type Joint = { bone: THREE.Object3D; axis: THREE.Vector3; angle: number; rest: THREE.Quaternion };

export type Hands = { joints: Joint[]; weight: number };

const FINGER_TRACK = /(Thumb|Index|Middle|Ring|Pinky)\d\.quaternion$/;

/** Whether a clip moves any finger itself (then its own hands are kept). */
export function clipMovesFingers(clip: THREE.AnimationClip): boolean {
  return clip.tracks.some((t) => {
    if (!FINGER_TRACK.test(t.name)) return false;
    const v = t.values;
    for (let i = 4; i < v.length; i++) if (Math.abs(v[i] - v[i % 4]) > 1e-3) return true;
    return false;
  });
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _q = new THREE.Quaternion();
const DOWN = new THREE.Vector3(0, -1, 0);

/** Find the finger joints of a body in its rest pose (call before anything animates it). Null if it has none. */
export function createHands(object: THREE.Object3D): Hands | null {
  object.updateMatrixWorld(true);
  const joints: Joint[] = [];
  const find = (n: string) => object.getObjectByName(`mixamorig${n}`);
  for (const side of ["Left", "Right"]) {
    for (const finger of [...FINGERS, "Thumb"] as const) {
      const angles = finger === "Thumb" ? THUMB : FIST;
      for (let j = 1; j <= 3; j++) {
        const bone = find(`${side}Hand${finger}${j}`);
        const child = find(`${side}Hand${finger}${j + 1}`);
        if (!bone || !child) continue;
        // The finger's direction here, and the axis that turns it toward the palm (down, in the T-pose).
        bone.getWorldPosition(_a);
        child.getWorldPosition(_b);
        const dir = _b.sub(_a).normalize();
        const axisWorld = new THREE.Vector3().crossVectors(dir, DOWN);
        if (axisWorld.lengthSq() < 1e-6) continue;
        axisWorld.normalize();
        // Into the bone's own frame, so it can be applied on top of its local rotation.
        bone.getWorldQuaternion(_q);
        const axis = axisWorld.applyQuaternion(_q.invert()).normalize();
        joints.push({ bone, axis, angle: angles[j - 1], rest: bone.quaternion.clone() });
      }
    }
  }
  return joints.length ? { joints, weight: 0 } : null;
}

/** Put the fingers back to rest before the mixer runs, so a joint no clip touches does not keep curling. */
export function resetHands(h: Hands): void {
  for (const j of h.joints) j.bone.quaternion.copy(j.rest);
}

/**
 * After the mixer: ease toward `target` (0 open, 1 a full fist) and bend every
 * joint that far on top of the clip's pose. Pass `skip` when the clip moves the
 * fingers itself.
 */
export function applyHands(h: Hands, target: number, dt: number, skip = false): void {
  h.weight += ((skip ? 0 : target) - h.weight) * Math.min(1, dt * 14);
  if (h.weight < 0.01) return;
  for (const j of h.joints) {
    _q.setFromAxisAngle(j.axis, j.angle * h.weight);
    j.bone.quaternion.multiply(_q);
  }
}
