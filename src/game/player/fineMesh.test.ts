import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { FINE_MESH, bodyAt, blendBones, fineMesh, lift, numberAlike, showBodiesAt } from "./fineMesh";

/** A ball as the file loader would give it: three points of its own for every triangle, tied to two bones (the lower half and the upper). */
function ball(detail = 3): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail); // (not indexed)
  g.setAttribute("normal", g.getAttribute("position").clone());
  const p = g.getAttribute("position"), bones = new Uint16Array(p.count * 4), weights = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) { bones[i * 4] = p.getY(i) < 0 ? 5 : 9; weights[i * 4] = 1; }
  g.setAttribute("skinIndex", new THREE.BufferAttribute(bones, 4));
  g.setAttribute("skinWeight", new THREE.BufferAttribute(weights, 4));
  return g;
}
/** How far below the true ball the flat of the triangles sinks, at worst. */
function worstDip(g: THREE.BufferGeometry): number {
  const p = g.getAttribute("position"), i = g.index!, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let worst = 0;
  for (let t = 0; t < i.count; t += 3) {
    a.fromBufferAttribute(p, i.getX(t)); b.fromBufferAttribute(p, i.getX(t + 1)); c.fromBufferAttribute(p, i.getX(t + 2));
    worst = Math.max(worst, 1 - a.add(b).add(c).divideScalar(3).length());
  }
  return worst;
}

describe("a finer body", () => {
  const plain = ball(), was = plain.getAttribute("position").count / 3;

  it("has four times the triangles, closer to the curve they stand for", () => {
    const same = fineMesh(plain, 0).body, fine = fineMesh(plain, 1).body;
    expect(same.index!.count / 3).toBe(was);
    expect(fine.index!.count / 3).toBe(was * 4);
    expect(worstDip(fine)).toBeLessThan(worstDip(same) * 0.35);
  });

  it("has no more points to pose than the file's own", () => {
    expect(fineMesh(plain, 1).body.getAttribute("position").count).toBeLessThanOrEqual(plain.getAttribute("position").count);
  });

  it("leaves every point of the file where it was", () => {
    const keys = (g: THREE.BufferGeometry) => { const p = g.getAttribute("position"); return new Set(Array.from({ length: p.count }, (_, i) => `${p.getX(i)},${p.getY(i)},${p.getZ(i)}`)); };
    const fine = keys(fineMesh(plain, 1).body);
    for (const k of keys(fineMesh(plain, 0).body)) expect(fine.has(k)).toBe(true);
  });

  it("closes up everywhere: each edge has a triangle on both sides", () => {
    // (matched by place, not by number, since a seam in the paint has two points in one place)
    const { ink } = fineMesh(plain, 1), p = ink.getAttribute("position"), at = (i: number) => `${p.getX(i)},${p.getY(i)},${p.getZ(i)}`, edges = new Map<string, number>();
    for (let t = 0; t < ink.index!.count; t += 3) for (let k = 0; k < 3; k++) {
      const a = at(ink.index!.getX(t + k)), b = at(ink.index!.getX(t + ((k + 1) % 3))), key = a < b ? `${a}|${b}` : `${b}|${a}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
    expect([...edges.values()].every((n) => n === 2)).toBe(true);
  });

  it("keeps every point tied to its bones, with weights that add up", () => {
    const g = fineMesh(plain, 1).body, b = g.getAttribute("skinIndex"), w = g.getAttribute("skinWeight");
    for (let i = 0; i < w.count; i++) {
      expect(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i)).toBeCloseTo(1, 5);
      expect([5, 9]).toContain(b.getX(i));
    }
  });

  it("keeps parts painted with different materials apart", () => {
    const two = ball();
    two.addGroup(0, 300, 0); two.addGroup(300, two.getAttribute("position").count - 300, 1);
    expect(fineMesh(two, 1).body.groups).toEqual([{ start: 0, count: 1200, materialIndex: 0 }, { start: 1200, count: (two.getAttribute("position").count - 300) * 4, materialIndex: 1 }]);
  });
});

describe("lifting the middle of an edge", () => {
  it("puts it on the circle through the ends", () => {
    const s = Math.sin(0.2), c = Math.cos(0.2);
    const [x, y] = lift(-s, c, 0, s, c, 0, -s, c, 0, s, c, 0);
    expect(x).toBeCloseTo(0); expect(Math.abs(c + y - 1)).toBeLessThan((1 - c) * 0.05); // (nineteen parts in twenty of the way there, over an arc of 23 degrees)
  });
  it("leaves flat ground and sharp folds alone, and never throws a spike", () => {
    expect(Math.hypot(...lift(0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0))).toBe(0);
    expect(Math.hypot(...lift(0, 0, 0, 1, 0, 0, -1, 0, 0, 1, 0, 0))).toBe(0);
    const r = Math.SQRT1_2;
    expect(Math.hypot(...lift(0, 0, 0, 2, 0, 0, -r, r, 0, 0.6, 0.8, 0))).toBeLessThanOrEqual(2 * FINE_MESH.mostLift + 1e-9);
  });
});

describe("the parts it is made of", () => {
  it("numbers alike things alike", () => {
    const { ids, firsts } = numberAlike([{ data: new Float32Array([1, 2, 1, 3, 2]), width: 1 }], 5);
    expect([...ids]).toEqual([0, 1, 0, 2, 1]);
    expect(firsts).toEqual([0, 1, 3]);
  });
  it("blends the bones of two points, the strongest four", () => {
    const { bones, weights } = blendBones([1, 2, 3, 4], [0.4, 0.3, 0.2, 0.1], [1, 5, 0, 0], [0.5, 0.5, 0, 0]);
    expect(bones).toEqual([1, 5, 2, 3]);
    expect(weights.reduce((a, b) => a + b)).toBeCloseTo(1);
  });
});

describe("switching the graphics setting", () => {
  it("goes there and back, and works each body out once", () => {
    const plain = ball(1), model = new THREE.Group(), mesh = new THREE.SkinnedMesh(plain, new THREE.MeshToonMaterial());
    model.add(mesh);
    showBodiesAt(model, "high");
    const high = mesh.geometry;
    expect(high.index!.count).toBe(plain.getAttribute("position").count * 4 ** FINE_MESH.splits.high);
    showBodiesAt(model, "low");
    expect(mesh.geometry.index!.count).toBe(plain.getAttribute("position").count);
    showBodiesAt(model, "high");
    expect(mesh.geometry).toBe(high);
    expect(bodyAt(plain, "high").body).toBe(high);
  });
});
