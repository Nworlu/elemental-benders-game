import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { wearCloth } from "./clothBody";

/** The joints the cloth looks for, where they are on a fighter 1.75 m tall. */
const JOINTS: Record<string, [number, number, number]> = {
  Hips: [0, 1, 0], Spine2: [0, 1.3, 0], Head: [0, 1.6, 0], LeftUpLeg: [0.1, 0.95, 0], LeftLeg: [0.1, 0.5, 0], LeftFoot: [0.1, 0.1, 0], RightUpLeg: [-0.1, 0.95, 0], RightLeg: [-0.1, 0.5, 0], RightFoot: [-0.1, 0.1, 0],
  LeftArm: [0.2, 1.4, 0], LeftForeArm: [0.45, 1.4, 0], LeftHand: [0.7, 1.4, 0], RightArm: [-0.2, 1.4, 0], RightForeArm: [-0.45, 1.4, 0], RightHand: [-0.7, 1.4, 0],
};

/** A block of a body in a file measured in centimetres, with (or without) a thin panel hanging in front of it. */
function fighter(flap: boolean) {
  const boxes = [new THREE.BoxGeometry(30, 85, 20, 12, 30, 8).translate(0, 132.5, 0)];
  if (flap) boxes.push(new THREE.BoxGeometry(20, 42, 1, 10, 21, 1).translate(0, 70, 9));
  boxes.push(new THREE.BoxGeometry(4, 4, 4).translate(0, 2, 0)); // (something on the ground, so it measures 1.75 m)
  const points: number[] = [], uv: number[] = [];
  for (const b of boxes) { const g = b.toNonIndexed(); points.push(...g.getAttribute("position").array); uv.push(...g.getAttribute("uv").array); }
  const count = points.length / 3, g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  g.setAttribute("skinIndex", new THREE.BufferAttribute(new Uint16Array(count * 4), 4));
  g.setAttribute("skinWeight", new THREE.BufferAttribute(Float32Array.from({ length: count * 4 }, (_, k) => (k % 4 ? 0 : 1)), 4));
  const model = new THREE.Group(), bones = Object.entries(JOINTS).map(([name, at]) => { const b = new THREE.Bone(); b.name = `mixamorig${name}`; b.position.set(...at).multiplyScalar(100); model.add(b); return b; });
  const mesh = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial());
  model.add(mesh);
  model.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  model.scale.setScalar(0.01);
  model.updateMatrixWorld(true);
  return { model, mesh, plain: g };
}
/** Where a point of the body is drawn. */
const drawn = (mesh: THREE.SkinnedMesh, i: number) => mesh.localToWorld(mesh.getVertexPosition(i, new THREE.Vector3()));

describe("a fighter's cloth on the model", () => {
  it("leaves a body with none as it is", () => {
    const { model, mesh, plain } = fighter(false), skeleton = mesh.skeleton;
    expect(wearCloth(model)).toBeNull();
    expect(mesh.geometry).toBe(plain);
    expect(mesh.skeleton).toBe(skeleton);
  });

  it("draws the body just as before until time passes", () => {
    const { model, mesh, plain } = fighter(true), before = Array.from({ length: plain.getAttribute("position").count }, (_, i) => drawn(mesh, i));
    expect(wearCloth(model)).not.toBeNull();
    expect(mesh.geometry).not.toBe(plain); // (the loaded file itself is not changed)
    mesh.skeleton.update();
    before.forEach((p, i) => expect(drawn(mesh, i).distanceTo(p)).toBeLessThan(1e-3));
  });

  it("swings the panel behind the body when it moves, and nothing else", () => {
    const { model, mesh } = fighter(true), clothes = wearCloth(model)!, p = mesh.geometry.getAttribute("position");
    let hem = -1, chest = -1;
    for (let i = 0; i < p.count; i++) { if (hem < 0 && p.getY(i) > 20 && p.getY(i) < 50.1) hem = i; if (chest < 0 && p.getY(i) > 150) chest = i; }
    const at = (i: number) => drawn(mesh, i).x - model.position.x;
    clothes.advance(1 / 60, 0); mesh.skeleton.update();
    const still = [at(hem), at(chest)];
    for (let f = 0; f < 15; f++) { model.position.x += 5 / 60; model.updateMatrixWorld(true); clothes.advance(1 / 60, 0); mesh.skeleton.update(); }
    expect(at(hem)).toBeLessThan(still[0] - 0.04);
    expect(at(chest)).toBeCloseTo(still[1], 4);
  });

  it("is worn once, however often it is put on", () => {
    const { model, mesh } = fighter(true);
    wearCloth(model);
    const { skeleton, geometry } = mesh;
    wearCloth(model);
    expect(mesh.skeleton).toBe(skeleton);
    expect(mesh.geometry).toBe(geometry);
  });
});
