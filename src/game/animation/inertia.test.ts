import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { applyInertia, beginInertia, createInertia, inertiaWeight, undoInertia } from "./inertia";

function rig() {
  const hips = new THREE.Bone(); hips.name = "mixamorigHips";
  const arm = new THREE.Bone(); arm.name = "mixamorigRightArm";
  const finger = new THREE.Bone(); finger.name = "mixamorigRightHandIndex1";
  hips.add(arm); arm.add(finger);
  return { hips, arm, finger };
}
const turn = (deg: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (deg * Math.PI) / 180);

describe("inertial blending", () => {
  it("eases from all of the old pose to none of it, gently at both ends", () => {
    expect(inertiaWeight(0)).toBe(1);
    expect(inertiaWeight(1)).toBe(0);
    expect(inertiaWeight(0.5)).toBeCloseTo(0.5);
    expect(1 - inertiaWeight(0.05)).toBeLessThan(0.01); // barely moved at the start
    expect(inertiaWeight(0.95)).toBeLessThan(0.01); // and settles softly at the end
  });

  it("starts on the pose that was on screen, melts into the new animation, and ends exactly on it", () => {
    const { hips, arm } = rig();
    const i = createInertia(hips);
    arm.quaternion.copy(turn(0)); hips.position.set(0, 1, 0);
    beginInertia(i, 0.2);
    // The new animation poses the arm at 90 degrees, the hips lower.
    const pose = () => { arm.quaternion.copy(turn(90)); hips.position.set(0, 0.8, 0); };
    pose(); applyInertia(i, 0.016);
    expect(arm.quaternion.angleTo(turn(0))).toBeLessThan(1e-6); // first frame: still where it was
    expect(hips.position.y).toBeCloseTo(1);
    pose(); applyInertia(i, 0.1); // halfway
    expect((arm.quaternion.angleTo(turn(0)) * 180) / Math.PI).toBeCloseTo(45, 0);
    pose(); applyInertia(i, 0.12); // past the end
    expect(arm.quaternion.angleTo(turn(90))).toBeLessThan(1e-6);
    expect(hips.position.y).toBeCloseTo(0.8);
    expect(i.state).toBe("idle");
  });

  it("holds still in a hit pause (no time passes) and leaves the fingers to the hands", () => {
    const { hips, arm, finger } = rig();
    const i = createInertia(hips);
    expect(i.bones).not.toContain(finger);
    beginInertia(i, 0.2);
    arm.quaternion.copy(turn(60)); applyInertia(i, 0.016);
    arm.quaternion.copy(turn(60)); applyInertia(i, 0);
    expect(arm.quaternion.angleTo(turn(0))).toBeLessThan(1e-6);
  });

  it("does not add up when the animation stands still and the mixer leaves the bones alone", () => {
    const { hips, arm } = rig();
    const i = createInertia(hips);
    hips.position.set(0, 1, 0);
    beginInertia(i, 0.2);
    // The new pose is written once; after that nothing in the clip moves.
    arm.quaternion.copy(turn(40)); hips.position.set(0, 0.8, 0);
    for (let frame = 0; frame < 50; frame++) {
      undoInertia(i);
      applyInertia(i, 0.0005); // slow motion: hardly any time passes
      expect(hips.position.y).toBeGreaterThan(0.79);
      expect(hips.position.y).toBeLessThan(1.01);
      expect((arm.quaternion.angleTo(turn(0)) * 180) / Math.PI).toBeLessThan(41);
    }
    undoInertia(i); applyInertia(i, 0.3); // the blend is over: exactly the new pose
    expect(hips.position.y).toBeCloseTo(0.8);
    expect(arm.quaternion.angleTo(turn(40))).toBeLessThan(1e-6);
  });
  it("can begin most of the way there, for a pose that must show in its first frame (a blow, frozen as it lands)", () => {
    const { hips: root, arm } = rig();
    const i = createInertia(root);
    arm.quaternion.copy(turn(0)); beginInertia(i, 0.2);
    arm.quaternion.copy(turn(60)); applyInertia(i, 0, 0.75);
    const first = arm.quaternion.angleTo(turn(60));
    expect(first).toBeLessThan(turn(0).angleTo(turn(60)) * 0.2);
    undoInertia(i); applyInertia(i, 0); // (frozen: it stays there)
    expect(arm.quaternion.angleTo(turn(60))).toBeCloseTo(first, 5);
  });
});
