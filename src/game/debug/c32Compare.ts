// Step 1.14/1.15 — Kael's Mixamo side steps LEFT/RIGHT vs walk-as-strafe (dev only).
//
// Pair with __moveFeel = "A" (3.2 m/s) and __recoveryFeel = "A".
//
//   A — 3.2 m/s capsule + existing forward-walk-as-strafe (current)
//   B — Mixamo side steps at 0.5 m/s (1.0 m/s sprinting), and the forward step at its own
//       speed (three times that while sprinting; the sprint copy has no settle, so it does not hitch)
//
// Set window.__c32Compare = "A" | "B" | "" (off).
//
// trimC32LoopClip shifts the keys to t=0 and sets the duration to the key span,
// for exports whose first key is not at 0.

import * as THREE from "three";

export type C32CompareMode = "A" | "B" | "";

/** Mixamo "Medium Left Side Step" on Kael: one step out and close (hips travel authored). */
export const COMBAT_RUN_LEFT_C32 = "/animations/kael/dev/mixamo-side-step-left.fbx";

/** Mixamo "Medium Right Side Step". */
export const COMBAT_RUN_RIGHT_C32 = "/animations/kael/dev/mixamo-side-step-right.fbx";

/** One step and close: 25 frames at 30 fps. */
export const C32_PERIOD_S = 25 / 30;
/** Sideways travel per step on Kael (m); the right step is longer than the left. */
export const C32_TRAVEL_M = { left: 0.369, right: 0.448 } as const;
/** Left/right pace while B is on: about the steps' own speed. Faster loops of a single step stagger. */
export const C32_SIDE_SPEED = 0.5;
/** Left/right pace while B is on and sprint is held (on a pure sidestep): the sprint version of the steps. */
export const C32_SPRINT_SIDE_SPEED = 1.0;
/** Mixamo "Medium Step Forward", one step, before it is shortened to a reachable stride. */
export const COMBAT_ADVANCE_C32 = "/animations/kael/dev/mixamo-step-forward.fbx";
/** One forward step: 28 frames at 30 fps. */
export const C32_FORWARD_PERIOD_S = 28 / 30;
/** Hips travel of that step on Kael (m), along Z, before the legs are shortened to reach the floor. */
export const C32_FORWARD_TRAVEL_M = 0.911;
/**
 * The sprint version's re-timing and calming: no stretch of the step plays more than `fastest`
 * times faster or `slowest` times slower than authored, and the hips keep `bob` of their up-down
 * movement and `rock` of their forward-back movement.
 */
export const C32_SPRINT_CALM = { fastest: 2.5, slowest: 0.4, bob: 0.5, rock: 0.5 } as const;

const HIPS_POSITION = "mixamorigHips.position";
const LEG_CHAINS = [
  ["mixamorigLeftUpLeg", "mixamorigLeftLeg", "mixamorigLeftFoot"],
  ["mixamorigRightUpLeg", "mixamorigRightLeg", "mixamorigRightFoot"],
] as const;

export type C32ClipTiming = {
  rawDurationS: number;
  keyFirstS: number;
  keyLastS: number;
  keySpanS: number;
  trimmedDurationS: number;
  authoredPeriodS: number;
  side?: "left" | "right";
};

type Win = Window & {
  __c32Compare?: C32CompareMode;
  /** When false, B plays the untrimmed 0.333 s clip (Phase 2D before). Default true. */
  __c32DurationFix?: boolean;
  __c32Metrics?: C32Metrics;
  __c32ClipTiming?: C32ClipTiming;
  __c32ClipTimingRight?: C32ClipTiming;
  __c32CompareApi?: {
    set: (mode: C32CompareMode) => void;
    get: () => C32CompareMode;
    asset: string;
    assetRight: string;
    timing: () => C32ClipTiming | null;
    timingRight: () => C32ClipTiming | null;
    setDurationFix: (on: boolean) => void;
    durationFix: () => boolean;
  };
};

export type C32Metrics = {
  mode: C32CompareMode;
  footwork: string | null;
  commandedSpeed: number;
  displacementSpeed: number;
  targetSpeed: number;
  pathLengthM: number;
  distanceM: number;
  holdMs: number;
  anim: string | null;
  playbackRate: number | null;
  clipDurationS: number | null;
};

/** Min/max key times across all tracks (seconds). */
export function clipKeyTimeSpan(clip: THREE.AnimationClip): { first: number; last: number; span: number } {
  let first = Infinity;
  let last = -Infinity;
  for (const track of clip.tracks) {
    if (track.times.length === 0) continue;
    first = Math.min(first, track.times[0]);
    last = Math.max(last, track.times[track.times.length - 1]);
  }
  if (!(last > first) || !Number.isFinite(first)) return { first: 0, last: clip.duration, span: clip.duration };
  return { first, last, span: last - first };
}

/**
 * Fix FBX loop duration: shift first key to t=0 and set duration to key span.
 * Leaves poses unchanged; removes the leading dead time that inflated 7/24 → 8/24.
 */
export function trimC32LoopClip(clip: THREE.AnimationClip): { clip: THREE.AnimationClip; timing: C32ClipTiming } {
  const { first, last, span } = clipKeyTimeSpan(clip);
  const timing: C32ClipTiming = {
    rawDurationS: clip.duration,
    keyFirstS: first,
    keyLastS: last,
    keySpanS: span,
    trimmedDurationS: span,
    authoredPeriodS: C32_PERIOD_S,
  };
  if (!(span > 0) || (Math.abs(first) < 1e-6 && Math.abs(clip.duration - span) < 1e-6)) {
    return { clip, timing: { ...timing, trimmedDurationS: clip.duration } };
  }
  const tracks = clip.tracks.map((track) => {
    const t = track.clone();
    for (let i = 0; i < t.times.length; i++) t.times[i] -= first;
    return t;
  });
  return { clip: new THREE.AnimationClip(clip.name, span, tracks), timing };
}

export function getC32CompareMode(): C32CompareMode {
  if (process.env.NODE_ENV === "production") return "";
  const m = (window as Win).__c32Compare;
  return m === "A" || m === "B" ? m : "";
}

/** True when left strafe should use the C32 combat-run lower clip. */
export function c32CompareUsesCombatRunLeft(): boolean {
  return getC32CompareMode() === "B";
}

/** True when right strafe should use the C32 combat-run right lower clip. */
export function c32CompareUsesCombatRunRight(): boolean {
  return getC32CompareMode() === "B";
}

/** Phase 2D: apply key-span trim (default). Set __c32DurationFix=false for raw FBX duration. */
export function c32DurationFixEnabled(): boolean {
  if (process.env.NODE_ENV === "production") return true;
  return (window as Win).__c32DurationFix !== false;
}

/** Left/right pace (m/s) while B is on, faster with sprint held; null otherwise (and always in production). */
export function c32SidePace(sprint = false): number | null {
  if (getC32CompareMode() !== "B") return null;
  return sprint ? C32_SPRINT_SIDE_SPEED : C32_SIDE_SPEED;
}

/** How much of the forward step's travel the raised legs can still reach. Set when the clip is built. */
let forwardStride = 1;

export function noteForwardStride(stride: number): void {
  forwardStride = stride;
}

/** Speed (m/s) at which the raised forward step plants its foot, whatever mode is on. */
export function c32ForwardOwnSpeed(): number {
  return (C32_FORWARD_TRAVEL_M * forwardStride) / C32_FORWARD_PERIOD_S;
}

/**
 * Forward/back pace (m/s) while B is on; null otherwise (and always in production).
 * Sprint is three times that, on a copy whose settle has been sped up so the body does not hitch.
 */
export function c32ForwardPace(sprint = false): number | null {
  if (getC32CompareMode() !== "B") return null;
  const own = c32ForwardOwnSpeed();
  return sprint ? own * 3 : own;
}

/** Playback rate that keeps the planted foot still at `speed` (m/s). */
export function c32ForwardTimescale(speed: number): number {
  const own = c32ForwardOwnSpeed();
  if (!(own > 0)) return 1;
  return Math.min(3, Math.max(0.3, speed / own));
}

/** Playback rate that keeps the planted feet still: the capsule's real speed (m/s) over the step's own. */
export function c32SidestepTimescale(side: "left" | "right", speed: number): number {
  const own = C32_TRAVEL_M[side] / C32_PERIOD_S;
  return Math.min(3, Math.max(0.3, speed / own));
}

/**
 * Keep a stop-go step's hips sway: the authored hips X/Z minus their straight-line travel over
 * the loop (0 at both ends), in place of prepareClip's pinned hips. With the capsule at the
 * step's average speed the planted foot then stays put; pinned, it skates ~12 cm each step.
 */
export function keepHipsSway(clip: THREE.AnimationClip, source: THREE.AnimationClip, scale: number): THREE.AnimationClip {
  const name = "mixamorigHips.position";
  const raw = source.tracks.find((t) => t.name === name);
  const pinned = clip.tracks.find((t) => t.name === name);
  if (!raw || !pinned || raw.times.length < 2 || raw.times.length !== pinned.times.length) return clip;
  const t = raw.times;
  const r = raw.values;
  const v = pinned.values;
  const n = t.length - 1;
  const span = t[n] - t[0];
  for (let i = 0; i <= n; i++) {
    const k = span > 0 ? (t[i] - t[0]) / span : 0;
    for (const c of [0, 2]) v[i * 3 + c] += (r[i * 3 + c] - r[c] - (r[n * 3 + c] - r[c]) * k) * scale;
  }
  return clip;
}

/** Piecewise-linear time map through the keys from → to (straight on past either end). */
export function mapTime(t: number, from: ArrayLike<number>, to: ArrayLike<number>): number {
  const n = from.length - 1;
  if (n < 1 || t <= from[0]) return to[0] + (t - from[0]);
  if (t >= from[n]) return to[n] + (t - from[n]);
  let i = 1;
  while (from[i] < t) i++;
  const u = (t - from[i - 1]) / (from[i] - from[i - 1]);
  return to[i - 1] + (to[i] - to[i - 1]) * u;
}

/**
 * New key times (same start, same length) that carry the hips along their travel at an even
 * speed, except that no stretch plays more than `fastest` times faster or `slowest` times
 * slower than authored. `progress` is how far along the travel each key is.
 */
export function evenPaceTimes(times: ArrayLike<number>, progress: ArrayLike<number>, fastest: number, slowest: number): Float32Array {
  const out = Float32Array.from(times);
  const n = times.length - 1;
  const span = times[n] - times[0];
  const travel = progress[n] - progress[0];
  if (n < 1 || !(span > 0) || travel === 0) return out;
  const share: number[] = [];
  const dt: number[] = [];
  let reached = 0;
  for (let i = 1; i <= n; i++) {
    const p = Math.max(reached, Math.min(1, (progress[i] - progress[0]) / travel));
    share.push(p - reached);
    reached = p;
    dt.push(times[i] - times[i - 1]);
  }
  const fit = (c: number) => share.map((s, j) => Math.min(dt[j] / slowest, Math.max(dt[j] / fastest, s * c)));
  const total = (c: number) => fit(c).reduce((a, b) => a + b, 0);
  let lo = 0;
  let hi = span * 1e3;
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    if (total(mid) < span) lo = mid;
    else hi = mid;
  }
  const d = fit((lo + hi) / 2);
  const sum = d.reduce((a, b) => a + b, 0);
  let t = times[0];
  for (let j = 0; j < n; j++) {
    t += (d[j] * span) / sum;
    out[j + 1] = t;
  }
  out[n] = times[n];
  return out;
}

/** The clip with every key moved along the time map from → to. */
export function retimeClip(clip: THREE.AnimationClip, from: ArrayLike<number>, to: ArrayLike<number>): THREE.AnimationClip {
  const tracks = clip.tracks.map((track) => {
    const t = track.clone();
    for (let i = 0; i < t.times.length; i++) t.times[i] = mapTime(t.times[i], from, to);
    return t;
  });
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

const _q = new THREE.Quaternion();
const _pq = new THREE.Quaternion();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _u = new THREE.Vector3();
const _v = new THREE.Vector3();
const _axis = new THREE.Vector3();

/** Turn a bone by the world rotation q about its own joint. */
function turnInWorld(bone: THREE.Object3D, q: THREE.Quaternion): void {
  bone.parent!.getWorldQuaternion(_pq).invert();
  bone.getWorldQuaternion(_q).premultiply(q);
  bone.quaternion.copy(_pq.multiply(_q));
  bone.updateMatrixWorld(true);
}

/** Give a bone this world rotation. */
function setWorldRotation(bone: THREE.Object3D, q: THREE.Quaternion): void {
  bone.parent!.getWorldQuaternion(_pq).invert();
  bone.quaternion.copy(_pq.multiply(q));
  bone.updateMatrixWorld(true);
}

/** Two-bone IK: bend the knee and swing the thigh so the ankle reaches `target`, the knee staying on its side. */
function reachWithLeg(upLeg: THREE.Object3D, leg: THREE.Object3D, foot: THREE.Object3D, target: THREE.Vector3): void {
  upLeg.getWorldPosition(_a);
  leg.getWorldPosition(_b);
  foot.getWorldPosition(_c);
  const thigh = _a.distanceTo(_b);
  const shin = _b.distanceTo(_c);
  const d = Math.min((thigh + shin) * 0.9999, Math.max(Math.abs(thigh - shin) + 1e-6, _a.distanceTo(target)));
  _u.subVectors(_a, _b);
  _v.subVectors(_c, _b);
  _axis.crossVectors(_u, _v);
  if (_axis.lengthSq() > 1e-12) {
    _axis.normalize();
    const bent = _u.angleTo(_v);
    const want = Math.acos(Math.min(1, Math.max(-1, (thigh * thigh + shin * shin - d * d) / (2 * thigh * shin))));
    turnInWorld(leg, _q.setFromAxisAngle(_axis, want - bent).clone());
  }
  foot.getWorldPosition(_c);
  _u.subVectors(_c, _a).normalize();
  _v.subVectors(target, _a).normalize();
  turnInWorld(upLeg, _q.setFromUnitVectors(_u, _v).clone());
}

/**
 * Calm a step's hips: keep `bob` of their up-down movement and `rock` of their forward-back
 * movement around the averages, and re-bend the legs at every key so each foot stays exactly
 * where the clip put it (a raise is cut short where a leg would not reach). `lateral` does the
 * same for the side-to-side sway (1 keeps it). Poses `character`
 * (pass a clone of the model). Needs the hips and leg tracks keyed together.
 */
export function calmStepHips(clip: THREE.AnimationClip, character: THREE.Object3D, bob: number, rock: number, lateral = 1): THREE.AnimationClip {
  const hipsTrack = clip.tracks.find((t) => t.name === HIPS_POSITION);
  const hips = character.getObjectByName("mixamorigHips");
  if (!hipsTrack || !hips?.parent) return clip;
  const times = hipsTrack.times;
  const n = times.length;
  const legs = LEG_CHAINS.map((chain) =>
    chain.map((name) => ({ bone: character.getObjectByName(name), track: clip.tracks.find((t) => t.name === `${name}.quaternion`) })),
  );
  if (legs.some((chain) => chain.some((j) => !j.bone || !j.track || j.track.times.length !== n))) return clip;

  character.position.set(0, 0, 0);
  character.quaternion.identity();
  character.scale.set(1, 1, 1);
  const poseAt = clip.tracks.flatMap((track) => {
    const [boneName, prop] = track.name.split(".");
    const bone = character.getObjectByName(boneName);
    if (!bone || (prop !== "quaternion" && prop !== "position")) return [];
    // (set on every track by setInterpolation, missing from three's types)
    const interpolant = (track as THREE.KeyframeTrack & { createInterpolant(): THREE.Interpolant }).createInterpolant();
    return [{ bone, prop, interpolant }];
  });
  const pose = (i: number) => {
    for (const { bone, prop, interpolant } of poseAt) {
      const v = interpolant.evaluate(times[i]);
      if (prop === "quaternion") bone.quaternion.fromArray(v);
      else bone.position.fromArray(v);
    }
    character.updateMatrixWorld(true);
  };

  const at: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) {
    pose(i);
    at.push(hips.getWorldPosition(new THREE.Vector3()));
  }
  const loop = Math.max(1, n - 1);
  const meanX = at.slice(0, loop).reduce((s, p) => s + p.x, 0) / loop;
  const meanY = at.slice(0, loop).reduce((s, p) => s + p.y, 0) / loop;
  const meanZ = at.slice(0, loop).reduce((s, p) => s + p.z, 0) / loop;

  for (let i = 0; i < n; i++) {
    pose(i);
    const ankles = legs.map((chain) => chain[2].bone!.getWorldPosition(new THREE.Vector3()));
    const feet = legs.map((chain) => chain[2].bone!.getWorldQuaternion(new THREE.Quaternion()));
    const hipJoints = legs.map((chain) => chain[0].bone!.getWorldPosition(new THREE.Vector3()));
    const reaches = legs.map((chain) => {
      const a = chain[0].bone!.getWorldPosition(new THREE.Vector3());
      const b = chain[1].bone!.getWorldPosition(new THREE.Vector3());
      return (a.distanceTo(b) + b.distanceTo(chain[2].bone!.getWorldPosition(new THREE.Vector3()))) * 0.995;
    });
    const shift = new THREE.Vector3((lateral - 1) * (at[i].x - meanX), (bob - 1) * (at[i].y - meanY), (rock - 1) * (at[i].z - meanZ));
    const fits = (s: number) => hipJoints.every((a, k) => a.clone().addScaledVector(shift, s).distanceTo(ankles[k]) <= reaches[k]);
    let s = 1;
    if (!fits(1)) {
      let lo = 0;
      let hi = 1;
      for (let k = 0; k < 20; k++) {
        const mid = (lo + hi) / 2;
        if (fits(mid)) lo = mid;
        else hi = mid;
      }
      s = lo;
    }
    const local = hips.parent.worldToLocal(at[i].clone().addScaledVector(shift, s));
    hips.position.copy(local);
    hips.updateMatrixWorld(true);
    legs.forEach((chain, k) => {
      reachWithLeg(chain[0].bone!, chain[1].bone!, chain[2].bone!, ankles[k]);
      setWorldRotation(chain[2].bone!, feet[k]);
    });
    local.toArray(hipsTrack.values, i * 3);
    for (const chain of legs) for (const j of chain) j.bone!.quaternion.toArray(j.track!.values, i * 4);
  }
  return clip;
}

/** Re-time a clip so travel along X (0) or Z (2) is even, within the speed limits. */
export function retimeEvenTravel(clip: THREE.AnimationClip, axis: 0 | 2, fastest: number, slowest: number): { clip: THREE.AnimationClip; from: Float32Array; to: Float32Array } {
  const raw = clip.tracks.find((t) => t.name === HIPS_POSITION);
  const fallback = Float32Array.from(raw?.times ?? [0, clip.duration]);
  if (!raw || raw.times.length < 2) return { clip, from: fallback, to: fallback };
  const r = raw.values;
  const n = raw.times.length - 1;
  const progress = Array.from({ length: n + 1 }, (_, i) => r[i * 3 + axis]);
  const from = Float32Array.from(raw.times);
  const to = evenPaceTimes(from, progress, fastest, slowest);
  return { clip: retimeClip(clip, from, to), from, to };
}

const forwardSwitchMaps = new WeakMap<THREE.AnimationClip, { walk: Float32Array; sprint: Float32Array }>();

/** Remember how the sprint copy's keys line up with the walking step, so a shift press can pick up mid-step. */
export function noteForwardSwitch(sprintClip: THREE.AnimationClip, walk: Float32Array, sprint: Float32Array): void {
  forwardSwitchMaps.set(sprintClip, { walk, sprint });
}

/** Where the other forward clip is in the same pose. */
export function c32ForwardSwitchTime(sprintClip: THREE.AnimationClip, t: number, toSprint: boolean): number {
  const m = forwardSwitchMaps.get(sprintClip);
  if (!m) return t;
  return toSprint ? mapTime(t, m.walk, m.sprint) : mapTime(t, m.sprint, m.walk);
}

type BoundPose = (time: number) => void;

/** Pose `character` from `clip` (rotations and positions). Leaves the character where the last call put it. */
function bindPose(clip: THREE.AnimationClip, character: THREE.Object3D): BoundPose {
  const poseAt = clip.tracks.flatMap((track) => {
    const [boneName, prop] = track.name.split(".");
    const bone = character.getObjectByName(boneName);
    if (!bone || (prop !== "quaternion" && prop !== "position")) return [];
    const interpolant = (track as THREE.KeyframeTrack & { createInterpolant(): THREE.Interpolant }).createInterpolant();
    return [{ bone, prop, interpolant }];
  });
  return (time) => {
    for (const { bone, prop, interpolant } of poseAt) {
      const v = interpolant.evaluate(time);
      if (prop === "quaternion") bone.quaternion.fromArray(v);
      else bone.position.fromArray(v);
    }
    character.updateMatrixWorld(true);
  };
}

/**
 * Lift a forward step up to the fight idle's hip height and re-bend the legs so the feet stay
 * where a shortened copy of the step put them. The stride shrinks, the same amount every frame,
 * until the raised legs can reach. `bob` keeps that fraction of the step's own up-and-down.
 * Returns the stride that fitted (1 keeps the whole step). Poses `character` (pass a clone).
 */
export function raiseStepHips(
  step: THREE.AnimationClip,
  idle: THREE.AnimationClip,
  character: THREE.Object3D,
  bob: number,
): { clip: THREE.AnimationClip; stride: number } {
  const hipsTrack = step.tracks.find((t) => t.name === HIPS_POSITION);
  const hips = character.getObjectByName("mixamorigHips");
  if (!hipsTrack || !hips?.parent || !idle.tracks.length) return { clip: step, stride: 1 };
  const times = hipsTrack.times;
  const n = times.length;
  const legs = LEG_CHAINS.map((chain) =>
    chain.map((name) => ({ bone: character.getObjectByName(name), track: step.tracks.find((t) => t.name === `${name}.quaternion`) })),
  );
  if (legs.some((chain) => chain.some((j) => !j.bone || !j.track || j.track.times.length !== n))) return { clip: step, stride: 1 };

  character.position.set(0, 0, 0);
  character.quaternion.identity();
  character.scale.set(1, 1, 1);
  const poseStep = bindPose(step, character);
  const poseIdle = bindPose(idle, character);
  const hipY: number[] = [];
  for (let s = 0; s < 24; s++) {
    poseIdle((idle.duration * s) / 24);
    hipY.push(hips.getWorldPosition(new THREE.Vector3()).y);
  }
  const targetMean = hipY.reduce((a, b) => a + b, 0) / hipY.length;

  const at: THREE.Vector3[] = [];
  const ankles: THREE.Vector3[][] = [];
  const feetQ: THREE.Quaternion[][] = [];
  for (let i = 0; i < n; i++) {
    poseStep(times[i]);
    at.push(hips.getWorldPosition(new THREE.Vector3()));
    ankles.push(legs.map((chain) => chain[2].bone!.getWorldPosition(new THREE.Vector3())));
    feetQ.push(legs.map((chain) => chain[2].bone!.getWorldQuaternion(new THREE.Quaternion())));
  }
  const loop = Math.max(1, n - 1);
  const meanY = at.slice(0, loop).reduce((s, p) => s + p.y, 0) / loop;
  const raisedY = (i: number) => targetMean + bob * (at[i].y - meanY);

  // Shrink each foot toward that frame's hips. Scaling from the first frame kept the
  // opening lunge, which the raised legs cannot reach, and the stride collapsed to nothing.
  const target = (i: number, k: number, stride: number) => {
    const hip = at[i];
    const foot = ankles[i][k];
    return new THREE.Vector3(hip.x + (foot.x - hip.x) * stride, foot.y, hip.z + (foot.z - hip.z) * stride);
  };
  const reachable = (stride: number) => {
    for (let i = 0; i < n; i++) {
      poseStep(times[i]);
      const local = hips.parent!.worldToLocal(new THREE.Vector3(at[i].x, raisedY(i), at[i].z));
      hips.position.copy(local);
      hips.updateMatrixWorld(true);
      for (let k = 0; k < legs.length; k++) {
        const up = legs[k][0].bone!;
        const knee = legs[k][1].bone!;
        const foot = legs[k][2].bone!;
        const reach = (up.getWorldPosition(new THREE.Vector3()).distanceTo(knee.getWorldPosition(new THREE.Vector3()))
          + knee.getWorldPosition(new THREE.Vector3()).distanceTo(foot.getWorldPosition(new THREE.Vector3()))) * 0.995;
        if (up.getWorldPosition(new THREE.Vector3()).distanceTo(target(i, k, stride)) > reach) return false;
      }
    }
    return true;
  };
  let stride = 1;
  if (!reachable(1)) {
    let lo = 0;
    let hi = 1;
    for (let k = 0; k < 16; k++) {
      const mid = (lo + hi) / 2;
      if (reachable(mid)) lo = mid;
      else hi = mid;
    }
    stride = lo;
  }

  for (let i = 0; i < n; i++) {
    poseStep(times[i]);
    const local = hips.parent.worldToLocal(new THREE.Vector3(at[i].x, raisedY(i), at[i].z));
    hips.position.copy(local);
    hips.updateMatrixWorld(true);
    legs.forEach((chain, k) => {
      reachWithLeg(chain[0].bone!, chain[1].bone!, chain[2].bone!, target(i, k, stride));
      setWorldRotation(chain[2].bone!, feetQ[i][k]);
    });
    local.toArray(hipsTrack.values, i * 3);
    for (const chain of legs) for (const j of chain) j.bone!.quaternion.toArray(j.track!.values, i * 4);
  }
  return { clip: step, stride };
}

const sprintTimeMaps = new WeakMap<THREE.AnimationClip, { from: Float32Array; to: Float32Array }>();

/**
 * The sprint version of a side step: re-timed so the body moves sideways at an even speed
 * (evenPaceTimes), its hips sway kept (keepHipsSway), then its bob and rock calmed with the
 * feet held in place (calmStepHips). `prepared` is prepareClip's output for `source`.
 * Same length and travel as the normal step, so it plays at the same speed-matched rate.
 */
export function sprintSideStep(
  prepared: THREE.AnimationClip,
  source: THREE.AnimationClip,
  scale: number,
  character: THREE.Object3D,
): THREE.AnimationClip {
  const raw = source.tracks.find((t) => t.name === HIPS_POSITION);
  if (!raw || raw.times.length < 2) return prepared;
  const r = raw.values;
  const n = raw.times.length - 1;
  const dx = r[n * 3] - r[0];
  const dz = r[n * 3 + 2] - r[2];
  const len = Math.hypot(dx, dz) || 1;
  const progress = Array.from({ length: n + 1 }, (_, i) => ((r[i * 3] - r[0]) * dx + (r[i * 3 + 2] - r[2]) * dz) / len);
  const from = Float32Array.from(raw.times);
  const to = evenPaceTimes(from, progress, C32_SPRINT_CALM.fastest, C32_SPRINT_CALM.slowest);
  const swayed = keepHipsSway(retimeClip(prepared, from, to), retimeClip(source, from, to), scale);
  const clip = calmStepHips(swayed, character, C32_SPRINT_CALM.bob, C32_SPRINT_CALM.rock);
  sprintTimeMaps.set(clip, { from, to });
  return clip;
}

/** Where to pick up a side step in its other version: in `sprint` (toSprint) or back in the normal one. */
export function c32SprintSwitchTime(sprint: THREE.AnimationClip, t: number, toSprint: boolean): number {
  const m = sprintTimeMaps.get(sprint);
  if (!m) return t;
  return toSprint ? mapTime(t, m.from, m.to) : mapTime(t, m.to, m.from);
}

export function installC32CompareWindow(): void {
  if (process.env.NODE_ENV === "production") return;
  const w = window as Win;
  const setMode = (mode: C32CompareMode) => {
    w.__c32Compare = mode;
    if (mode === "B") {
      console.warn(
        "[c32Compare] B = Kael's Mixamo side steps, full body, 0.5 m/s sideways. " +
          "A/D no longer use walk-strafe. Set __c32Compare=\"\" to restore Kael’s normal look.",
      );
    }
  };
  w.__c32CompareApi = {
    set: setMode,
    get: () => getC32CompareMode(),
    asset: COMBAT_RUN_LEFT_C32,
    assetRight: COMBAT_RUN_RIGHT_C32,
    timing: () => w.__c32ClipTiming ?? null,
    timingRight: () => w.__c32ClipTimingRight ?? null,
    setDurationFix: (on) => { w.__c32DurationFix = on; },
    durationFix: () => c32DurationFixEnabled(),
  };
  // Fresh load: walk-strafe. Experimental C32 only after an explicit set("B").
  w.__c32Compare = "";
  if (w.__c32DurationFix === undefined) w.__c32DurationFix = true;
}
