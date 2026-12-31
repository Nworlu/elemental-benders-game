// Inertial blending: how one animation melts into the next.
//
// A plain cross-fade mixes the two clips in a straight line for a moment, which
// reads as a cut when the poses are far apart (a kick that starts mid-turn after
// a punch) and as mush when they are close. Fighting games instead switch to the
// new move at once, so it is as responsive as a cut, and carry the difference
// between the old pose and the new one as an offset that dies away over a
// fraction of a second on an eased curve. The body flows out of where it was into
// the new motion, with no pop and no lag.
//
// Use: begin() when the animation changes (it remembers the pose just shown),
// then every frame undo() before the mixer poses the skeleton and apply() right
// after it. Finger bones are left out (the hands are curled separately, see hands.ts).

import * as THREE from "three";

const FINGER = /(Thumb|Index|Middle|Ring|Pinky)\d/;

export type Inertia = {
  bones: THREE.Object3D[];
  hips: THREE.Object3D | null;
  /** The pose shown when the change began (one per bone). */
  from: THREE.Quaternion[];
  /** The offset from the new pose back to the old, fading to nothing. */
  off: THREE.Quaternion[];
  hipsFrom: THREE.Vector3;
  hipsOff: THREE.Vector3;
  /** The animation's own pose under the offset, while one is on the skeleton (see undoInertia). */
  own: THREE.Quaternion[];
  hipsOwn: THREE.Vector3;
  applied: boolean;
  t: number;
  dur: number;
  state: "idle" | "captured" | "active";
};

export function createInertia(root: THREE.Object3D): Inertia {
  const bones: THREE.Object3D[] = [];
  let hips: THREE.Object3D | null = null;
  root.traverse((o) => {
    if (!(o as THREE.Bone).isBone || FINGER.test(o.name)) return;
    bones.push(o);
    if (!hips && /Hips$/.test(o.name)) hips = o;
  });
  return {
    bones, hips,
    from: bones.map(() => new THREE.Quaternion()),
    off: bones.map(() => new THREE.Quaternion()),
    hipsFrom: new THREE.Vector3(), hipsOff: new THREE.Vector3(),
    own: bones.map(() => new THREE.Quaternion()), hipsOwn: new THREE.Vector3(), applied: false,
    t: 0, dur: 0.2, state: "idle",
  };
}

/** The animation is about to change: remember the pose on screen, to melt from it over `dur` seconds. */
export function beginInertia(i: Inertia, dur: number): void {
  for (let k = 0; k < i.bones.length; k++) i.from[k].copy(i.bones[k].quaternion);
  if (i.hips) i.hipsFrom.copy(i.hips.position);
  i.dur = Math.max(0.01, dur);
  i.state = "captured";
}

/** How much of the old pose is left, at a share x (0..1) of the blend: 1 down to 0, easing in and out. */
export function inertiaWeight(x: number): number {
  if (x <= 0) return 1;
  if (x >= 1) return 0;
  return 1 - x * x * x * (x * (x * 6 - 15) + 10);
}

const _q = new THREE.Quaternion();
const _inv = new THREE.Quaternion();
const IDENTITY = new THREE.Quaternion();

/**
 * Take the last frame's offset off again, before the mixer poses the skeleton.
 * The mixer leaves alone a bone whose animation has not moved (a hit pause, slow
 * motion, a still part of a clip), so an offset left on would be added to itself
 * frame after frame, and the body would sink or twist away.
 */
export function undoInertia(i: Inertia): void {
  if (!i.applied) return;
  i.applied = false;
  for (let k = 0; k < i.bones.length; k++) i.bones[k].quaternion.copy(i.own[k]);
  if (i.hips) i.hips.position.copy(i.hipsOwn);
}

/**
 * Call right after the mixer has posed the skeleton (dt: the time the mixer moved on, 0 in a hit pause).
 * `ahead`: how much of a change that begins this frame is over at once (a share), for one that must be seen in the very first frame.
 */
export function applyInertia(i: Inertia, dt: number, ahead = 0): void {
  if (i.state === "idle") return;
  if (i.state === "captured") {
    // The first frame of the new animation: the offset that takes its pose back to the old one.
    for (let k = 0; k < i.bones.length; k++) {
      _inv.copy(i.bones[k].quaternion).invert();
      const o = i.off[k].copy(i.from[k]).multiply(_inv);
      if (o.w < 0) o.set(-o.x, -o.y, -o.z, -o.w); // the short way round
    }
    if (i.hips) i.hipsOff.copy(i.hipsFrom).sub(i.hips.position);
    i.t = i.dur * ahead;
    i.state = "active";
  } else {
    i.t += dt;
  }
  const w = inertiaWeight(i.t / i.dur);
  if (w <= 0) {
    i.state = "idle";
    return;
  }
  i.applied = true;
  if (i.hips) i.hipsOwn.copy(i.hips.position);
  for (let k = 0; k < i.bones.length; k++) {
    i.own[k].copy(i.bones[k].quaternion);
    _q.copy(IDENTITY).slerp(i.off[k], w);
    i.bones[k].quaternion.premultiply(_q);
  }
  if (i.hips) i.hips.position.addScaledVector(i.hipsOff, w);
}

/** How long a change melts over, from the cross-fade time it used to have (seconds). */
export const inertiaSeconds = (fade: number) => Math.min(0.3, Math.max(0.1, fade * 1.7));
