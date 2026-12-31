import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { OUTLINE, posedOutline, unitsPerMetre } from "./outlineShader";

describe("the ink line", () => {
  it("is as thick on a rig in centimetres as on one in metres", () => {
    const model = new THREE.Group(), bones = new THREE.Group(), mesh = new THREE.Object3D();
    model.add(bones); bones.add(mesh);
    expect(unitsPerMetre(mesh, model, 1)).toBeCloseTo(1);
    bones.scale.setScalar(0.01);
    expect(unitsPerMetre(mesh, model, 1)).toBeCloseTo(100);
    expect(unitsPerMetre(mesh, model, 2)).toBeCloseTo(50);
  });

  it("does not count what the model itself hangs from", () => {
    const world = new THREE.Group(), model = new THREE.Group(), mesh = new THREE.Object3D();
    world.add(model); model.add(mesh);
    world.scale.setScalar(5);
    expect(unitsPerMetre(mesh, model, 1)).toBeCloseTo(1);
  });

  it("gives a flattened mesh a thickness it can be drawn at", () => {
    const mesh = new THREE.Object3D();
    mesh.scale.setScalar(0);
    expect(unitsPerMetre(mesh, mesh, 1)).toBe(1);
  });

  it("still finds the line it corrects in the installed drei", () => {
    const drei = readFileSync("node_modules/@react-three/drei/core/Outlines.js", "utf8");
    const ours = posedOutline(drei);
    expect(ours).toContain("normalize(objectNormal)"); // follows the pose,
    expect(ours).toContain(`/ ${OUTLINE.full.toFixed(2)}`); // thins up close,
    expect(ours).toContain("gl_Position.z = further.z"); // and stays behind the body.
    expect(posedOutline("void main() {}")).toBe("void main() {}");
  });
});
