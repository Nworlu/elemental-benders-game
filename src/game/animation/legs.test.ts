import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { applyTwist, createTwist, hipsAimOf, legsFor, undoTwist } from "./legs";

const Y = new THREE.Vector3(0, 1, 0);
const about = (axis: THREE.Vector3, a: number) => new THREE.Quaternion().setFromAxisAngle(axis, a);

describe("which way the legs run", () => {
  it("runs straight when moving the way it faces, whichever way that is", () => {
    for (const f of [0, 1, -2.5]) {
      const legs = legsFor(Math.sin(f) * 4, Math.cos(f) * 4, f);
      expect(legs.turn).toBeCloseTo(0);
      expect(legs.back).toBe(false);
    }
  });
  it("turns the hips into a strafe, to the right side, but not further than a waist can", () => {
    const left = legsFor(4, 0, 0), right = legsFor(-4, 0, 0);
    expect(left.turn).toBeGreaterThan(0.9);
    expect(left.turn).toBeLessThan(1.2);
    expect(right.turn).toBeCloseTo(-left.turn);
    expect(left.back).toBe(false);
  });
  it("runs backwards in a retreat, and does not flicker between the two on the way", () => {
    expect(legsFor(0, -4, 0)).toMatchObject({ back: true });
    expect(legsFor(0, -4, 0).turn).toBeCloseTo(0);
    const off = 1.7; // between the two limits: it stays as it was
    expect(legsFor(Math.sin(off), Math.cos(off), 0, false).back).toBe(false);
    expect(legsFor(Math.sin(off), Math.cos(off), 0, true).back).toBe(true);
  });
});

describe("the torso over running legs", () => {
  function rig() {
    const root = new THREE.Group();
    const names = ["mixamorigHips", "mixamorigSpine", "mixamorigSpine1", "mixamorigSpine2"];
    let at: THREE.Object3D = root;
    const bones = names.map((n) => { const b = new THREE.Bone(); b.name = n; at.add(b); at = b; return b; });
    bones[0].quaternion.copy(about(Y, 0.2)); // the run's own hips
    bones[1].quaternion.copy(about(new THREE.Vector3(1, 0, 0), 0.3));
    bones[2].quaternion.copy(about(new THREE.Vector3(0, 0, 1), -0.2));
    bones[3].quaternion.copy(about(Y, 0.4));
    return { root, bones };
  }
  const world = (o: THREE.Object3D) => o.getWorldQuaternion(new THREE.Quaternion());

  it("stays exactly where the strike has it, however the hips are turned under it", () => {
    const { root, bones } = rig();
    const aim = about(Y, -0.5);
    const want = aim.clone().multiply(bones[1].quaternion).multiply(bones[2].quaternion).multiply(bones[3].quaternion);
    applyTwist(createTwist(root)!, 1, aim);
    expect(world(bones[3]).angleTo(want)).toBeLessThan(1e-6);
    expect(world(bones[0]).angleTo(about(Y, 1.2))).toBeLessThan(1e-6); // and the hips go where they run
  });
  it("can be taken off again, so it never adds up over frames the clips leave alone", () => {
    const { root, bones } = rig();
    const twist = createTwist(root)!, before = bones.map((b) => b.quaternion.clone());
    for (let i = 0; i < 20; i++) { undoTwist(twist); applyTwist(twist, 0.8, about(Y, 0.1)); }
    undoTwist(twist);
    bones.forEach((b, i) => expect(b.quaternion.angleTo(before[i])).toBeLessThan(1e-6));
  });
  it("reads the strike's own hips from its clip", () => {
    const track = new THREE.QuaternionKeyframeTrack("mixamorigHips.quaternion", [0, 1], [...about(Y, 0).toArray(), ...about(Y, 1).toArray()]);
    const out = new THREE.Quaternion();
    hipsAimOf(new THREE.AnimationClip("a", 1, [track]))!(0.5, out);
    expect(out.angleTo(about(Y, 0.5))).toBeLessThan(1e-3);
    expect(hipsAimOf(new THREE.AnimationClip("b", 1, []))).toBeNull();
  });
});
