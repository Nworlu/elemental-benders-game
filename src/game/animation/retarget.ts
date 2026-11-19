import * as THREE from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";

/*
 * Retarget a window of a Mixamo clip made for Mixamo's DEFAULT character onto
 * Kael's own Mixamo auto-rig.
 *
 * Both rigs are T-posed with the same bone names, but their bones are not
 * oriented identically (a few degrees at most joints, about 20 at the
 * shoulders) and they differ in size. So, instead of copying local rotations,
 * apply each bone's world-space rotation CHANGE from its own rest pose onto
 * Kael's rest rotation:
 *
 *     kaelWorld(t) = clipWorld(t) * clipRestWorld^-1 * kaelRestWorld
 *
 * then convert to a local rotation against the parent's animated rotation.
 * The hips keep their rest position horizontally (physics does the moving)
 * and follow the clip's height, scaled by the two skeletons' sizes.
 */

const HIPS = "mixamorigHips";
const PREFIX = "mixamorig";
const SAMPLE_FPS = 30;

function find(root: THREE.Object3D, name: string): THREE.Object3D {
  const o = root.getObjectByName(name);
  if (!o) throw new Error(`Bone not found: ${name}`);
  return o;
}

/**
 * Rest size of a Mixamo skeleton: head to the lowest foot (present in every
 * export). Comparing two of these converts a clip's hip heights to another
 * character: rigs come in different units (centimetres or metres) and sizes.
 */
export function skeletonHeight(root: THREE.Object3D): number {
  root.updateMatrixWorld(true);
  const y = (n: string) => new THREE.Vector3().setFromMatrixPosition(find(root, n).matrixWorld).y;
  return y("mixamorigHead") - Math.min(y("mixamorigLeftFoot"), y("mixamorigRightFoot"));
}

/** "clamp": the clip's hips never rise above `standingY`. "pin": they stay at `standingY`. */
export type HipsOptions = { mode?: "clamp" | "pin"; standingY?: number };

export type Retargeter = (
  loaded: THREE.Group,
  name: string,
  tStart: number,
  tEnd: number,
  hipsOptions?: HipsOptions,
  /** Play it mirrored, left for right (a cartwheel the other way). */
  mirror?: boolean,
) => THREE.AnimationClip;

/** The bone on the other side: LeftArm <-> RightArm. */
const otherSide = (n: string) => n.replace(/Left|Right/, (m) => (m === "Left" ? "Right" : "Left"));

/** `character` is Kael's loaded scene, at rest (it is left untouched). */
/** A clip played forward then back, so a held posture breathes without a jump at the loop. */
export function pingPong(clip: THREE.AnimationClip): THREE.AnimationClip {
  const d = clip.duration;
  const tracks = clip.tracks.map((t) => {
    const n = t.times.length, size = t.getValueSize();
    const times = new Float32Array(n * 2 - 1);
    const values = new Float32Array((n * 2 - 1) * size);
    times.set(t.times);
    values.set(t.values);
    for (let i = 1; i < n; i++) {
      const src = n - 1 - i;
      times[n - 1 + i] = d + (d - t.times[src]);
      values.set(t.values.subarray(src * size, src * size + size), (n - 1 + i) * size);
    }
    const Ctor = t.constructor as new (name: string, times: Float32Array, values: Float32Array) => THREE.KeyframeTrack;
    return new Ctor(t.name, times, values);
  });
  return new THREE.AnimationClip(clip.name, d * 2, tracks);
}

export function createWindowRetargeter(character: THREE.Object3D): Retargeter {
  const ref = clone(character);
  ref.updateMatrixWorld(true);
  const kaelHeight = skeletonHeight(ref);

  const depth = (o: THREE.Object3D) => {
    let d = 0;
    for (let p = o.parent; p; p = p.parent) d++;
    return d;
  };
  const mapped: string[] = [];
  ref.traverse((o) => {
    if (o.name.startsWith(PREFIX)) mapped.push(o.name);
  });
  mapped.sort((a, b) => depth(find(ref, a)) - depth(find(ref, b)));

  const refWorld = new Map<string, THREE.Quaternion>();
  ref.traverse((o) => refWorld.set(o.name, o.getWorldQuaternion(new THREE.Quaternion())));
  const hipsRest = find(ref, HIPS).position.clone();

  return (loadedOriginal, name, tStart, tEnd, hipsOptions, mirror = false) => {
    const source = loadedOriginal.animations[0];
    if (!source) throw new Error(`${name}: FBX has no animation`);

    // Never animate the cached original; its pose is the rest pose.
    const loaded = clone(loadedOriginal) as THREE.Group;
    loaded.updateMatrixWorld(true);
    const heightScale = kaelHeight / skeletonHeight(loaded);

    const srcBones = new Map<string, THREE.Object3D>();
    const srcRestInv = new Map<string, THREE.Quaternion>();
    for (const n of mapped) {
      // Mirrored, each bone follows its partner on the other side.
      const s = loaded.getObjectByName(mirror ? otherSide(n) : n);
      if (!s) continue;
      srcBones.set(n, s);
      srcRestInv.set(n, s.getWorldQuaternion(new THREE.Quaternion()).invert());
    }
    const srcHips = find(loaded, HIPS);

    const mixer = new THREE.AnimationMixer(loaded);
    mixer.clipAction(source).play();

    const duration = Math.min(tEnd, source.duration) - tStart;
    const frames = Math.max(2, Math.ceil(duration * SAMPLE_FPS) + 1);
    const times = new Float32Array(frames);
    const rot = new Map<string, Float32Array>(mapped.map((n) => [n, new Float32Array(frames * 4)]));
    const hipPos = new Float32Array(frames * 3);

    const animWorld = new Map<string, THREE.Quaternion>();
    const local = new THREE.Quaternion();
    const hp = new THREE.Vector3();

    for (let f = 0; f < frames; f++) {
      const t = (f / (frames - 1)) * duration;
      times[f] = t;
      mixer.setTime(tStart + t);
      loaded.updateMatrixWorld(true);
      animWorld.clear();

      for (const n of mapped) {
        const src = srcBones.get(n);
        const parentName = find(ref, n).parent!.name;
        const parentWorld = animWorld.get(parentName) ?? refWorld.get(parentName) ?? new THREE.Quaternion();
        let world: THREE.Quaternion;
        if (src) {
          const delta = src.getWorldQuaternion(new THREE.Quaternion()).multiply(srcRestInv.get(n)!);
          // Reflect the turn across the body's middle plane (x = 0): (x, y, z, w) -> (x, -y, -z, w).
          if (mirror) delta.set(delta.x, -delta.y, -delta.z, delta.w);
          world = delta.multiply(refWorld.get(n)!);
        } else {
          world = refWorld.get(n)!.clone();
        }
        animWorld.set(n, world);
        local.copy(parentWorld).invert().multiply(world).toArray(rot.get(n)!, f * 4);
      }

      hp.setFromMatrixPosition(srcHips.matrixWorld);
      let y = hp.y * heightScale;
      if (hipsOptions?.standingY !== undefined) {
        if (hipsOptions.mode === "pin") y = hipsOptions.standingY;
        else if (hipsOptions.mode === "clamp") y = Math.min(y, hipsOptions.standingY);
      }
      hp.set(hipsRest.x, y, hipsRest.z).toArray(hipPos, f * 3);
    }

    const tracks: THREE.KeyframeTrack[] = mapped.map(
      (n) => new THREE.QuaternionKeyframeTrack(`${n}.quaternion`, times, rot.get(n)!),
    );
    tracks.push(new THREE.VectorKeyframeTrack(`${HIPS}.position`, times, hipPos));
    return new THREE.AnimationClip(name, duration, tracks);
  };
}
