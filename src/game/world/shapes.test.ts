import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { boughs, canyonWall, cloth, column, crystal, drift, frond, leaf, masonry, mountain, rock, shard, stem, stone, tiledRoof } from "./shapes";

const tris = (g: THREE.BufferGeometry) => (g.index?.count ?? g.getAttribute("position").count) / 3;
const box = (g: THREE.BufferGeometry) => { g.computeBoundingBox(); return g.boundingBox!; };
/** The space inside a closed shape: less than nothing if its triangles face inward. */
function volume(g: THREE.BufferGeometry): number {
  const p = g.getAttribute("position"), n = tris(g) * 3, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), at = (i: number) => (g.index ? g.index.getX(i) : i);
  let v = 0;
  for (let i = 0; i < n; i += 3) v += a.fromBufferAttribute(p, at(i)).dot(b.fromBufferAttribute(p, at(i + 1)).cross(c.fromBufferAttribute(p, at(i + 2)))) / 6;
  return v;
}

const hill = { low: "#555555", high: "#ffffff", line: 0.1 };
const SOLID: Record<string, () => THREE.BufferGeometry> = {
  rock: () => rock(3), drift: () => drift(2), shard: () => shard(4), crystal: () => crystal(1), spike: () => crystal(1, false),
  mountain: () => mountain(5, hill), "flat-topped mountain": () => mountain(5, { ...hill, top: 0.6 }), "canyon wall": () => canyonWall(2),
  stone: () => stone(2, 1, 1), masonry: () => masonry(4, 2, 1, [1, 0.7, 1], 3), column: () => column(5, 0.6, 0.5, { flutes: 16, mouldings: true }), "broken column": () => column(1, 0.8, 0.75, { flutes: 20, broken: 7 }),
  boughs: () => boughs(1), stem: () => stem(0.13, 0.11, 3),
};
const ALL: Record<string, () => THREE.BufferGeometry> = { ...SOLID, roof: () => tiledRoof([20, 10]), leaf: () => leaf(0.2), frond: () => frond(), cloth: () => cloth(1, 2, 2, 0.1, 0.2) };

describe("every shape", () => {
  it.each(Object.entries(ALL))("%s: sound points, facing one way, the same each time", (_, make) => {
    const g = make(), p = g.getAttribute("position"), n = g.getAttribute("normal");
    for (let i = 0; i < p.count; i++) {
      expect(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i))).toBe(true);
      expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeGreaterThan(0.9);
    }
    expect([...make().getAttribute("position").array]).toEqual([...p.array]);
  });
  it.each(Object.entries(SOLID))("%s is right side out", (_, make) => expect(volume(make())).toBeGreaterThan(0));
});

describe("they stand in the space of the plain shapes they replaced, so the colliders still fit", () => {
  it("rock and drifts: a ball one in radius", () => {
    for (const s of [1, 2, 3, 4]) for (const g of [rock(s), drift(s)]) { const { min, max } = box(g); for (const v of [...max.toArray(), ...min.toArray().map((x) => -x)]) { expect(v).toBeGreaterThan(0.68); expect(v).toBeLessThan(1.16); } }
  });
  it("dressed stone fills its box exactly", () => {
    for (const g of [stone(3, 0.6, 2), masonry(3, 0.6, 2, [0.9, 0.3, 1], 1)]) { const { min, max } = box(g); [1.5, 0.3, 1].forEach((h, k) => { expect(max.getComponent(k)).toBeCloseTo(h, 5); expect(min.getComponent(k)).toBeCloseTo(-h, 5); }); }
  });
  it("a column is as tall as asked, and no fatter than its foot and rings", () => {
    const { min, max } = box(column(5.5, 0.65, 0.55, { flutes: 16, mouldings: true }));
    expect(max.y - min.y).toBeCloseTo(5.5, 5); expect(max.x).toBeLessThan(0.65 * 1.25);
  });
  it("mountains, shards and boughs: one high, about one in radius", () => {
    for (const g of [mountain(3, hill), shard(2), boughs(4)]) { const { min, max } = box(g); expect(max.y).toBeCloseTo(0.5, 1); expect(min.y).toBeGreaterThan(-0.66); expect(max.x).toBeLessThan(1.35); }
  });
  it("a roof reaches as far as the four-sided cone did", () => {
    const { max } = box(tiledRoof([20, 10]));
    expect(max.x).toBeGreaterThan(0.7); expect(max.x).toBeLessThan(0.76); expect(max.y).toBeLessThan(0.6);
  });
});

describe("how closely they are modelled", () => {
  it("a boulder has thousands of triangles, a pebble hundreds, a dressed stone few", () => {
    expect(tris(rock(1))).toBe(5120); expect(tris(rock(1, 4))).toBe(500); expect(tris(stone(1, 1, 1))).toBe(44);
  });
});
