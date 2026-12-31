// Finer bodies for the fighters. Their files have about 15,000 triangles each,
// which shows as corners along a shoulder or a sleeve when the camera is close
// (there are no finer originals to load). So each triangle becomes four, and
// each new point is lifted onto the curve its two neighbours describe
// ("curved PN triangles", Vlachos et al. 2001). The points the artist placed do
// not move, so the paint, the skeleton and the clips all still fit.
//
// The file loader gives every triangle three points of its own; here points
// that are the same are shared, so the finer body has no more points to pose
// than the plain one had.

import * as THREE from "three";
import type { Quality } from "../graphics";

export const FINE_MESH = {
  /** How many times each triangle is split in four, per graphics setting. */
  splits: { high: 1, low: 0 },
  /** A new point is lifted at most this share of the length of the edge it splits, so a sharp fold cannot throw a spike. */
  mostLift: 0.12,
  /** Edges between surfaces that face more than this apart (the cosine) are folds: they stay straight. */
  fold: 0.2,
} as const;

type Flat = { data: Float32Array; width: number };

function flat(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, corners: ArrayLike<number> | null, count: number): Flat {
  const width = a.itemSize, data = new Float32Array(count * width);
  // (+ 0 turns -0 into 0, so that the two count as the same)
  for (let i = 0; i < count; i++) { const from = corners ? corners[i] : i; for (let k = 0; k < width; k++) data[i * width + k] = a.getComponent(from, k) + 0; }
  return { data, width };
}

/** Number things that are the same in every column alike: `ids[i]` for each of them, and the first one of each number. */
export function numberAlike(columns: readonly Flat[], count: number): { ids: Uint32Array; firsts: number[] } {
  const bits = columns.map((c) => new Uint32Array(c.data.buffer, c.data.byteOffset, c.data.length));
  let size = 1024;
  while (size < count * 2) size *= 2;
  const table = new Int32Array(size).fill(-1), ids = new Uint32Array(count), firsts: number[] = [];
  const same = (a: number, b: number) => columns.every(({ width }, c) => { for (let k = 0; k < width; k++) if (bits[c][a * width + k] !== bits[c][b * width + k]) return false; return true; });
  for (let i = 0; i < count; i++) {
    let h = 2166136261;
    columns.forEach(({ width }, c) => { for (let k = 0; k < width; k++) { h = Math.imul(h ^ bits[c][i * width + k], 16777619); h ^= h >>> 15; } });
    let at = h & (size - 1);
    while (table[at] >= 0 && !same(firsts[table[at]], i)) at = (at + 1) & (size - 1);
    if (table[at] < 0) { table[at] = firsts.length; firsts.push(i); }
    ids[i] = table[at];
  }
  return { ids, firsts };
}

/** How the point half way along an edge moves off the straight line: onto the curve of a surface facing `na` at one end and `nb` at the other. */
export function lift(ax: number, ay: number, az: number, bx: number, by: number, bz: number, nax: number, nay: number, naz: number, nbx: number, nby: number, nbz: number): [number, number, number] {
  if (nax * nbx + nay * nby + naz * nbz < FINE_MESH.fold) return [0, 0, 0];
  const ex = bx - ax, ey = by - ay, ez = bz - az;
  const wa = ex * nax + ey * nay + ez * naz, wb = -(ex * nbx + ey * nby + ez * nbz);
  const x = -(wa * nax + wb * nbx) / 8, y = -(wa * nay + wb * nby) / 8, z = -(wa * naz + wb * nbz) / 8;
  const by_ = Math.hypot(x, y, z), most = FINE_MESH.mostLift * Math.hypot(ex, ey, ez), keep = by_ > most ? most / by_ : 1;
  return [x * keep, y * keep, z * keep];
}

/** Which way the surface faces at each point, seen as one smooth skin (whatever seams the paint has). */
function facing(position: Flat, points: Uint32Array, count: number): Float32Array {
  const n = new Float32Array(count * 3), p = position.data;
  for (let i = 0; i < points.length; i += 3) {
    const a = i * 3, b = a + 3, c = a + 6;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (let k = 0; k < 3; k++) { const o = points[i + k] * 3; n[o] += x; n[o + 1] += y; n[o + 2] += z; }
  }
  for (let o = 0; o < n.length; o += 3) { const l = Math.hypot(n[o], n[o + 1], n[o + 2]) || 1; n[o] /= l; n[o + 1] /= l; n[o + 2] /= l; }
  return n;
}

/** The bones a point half way between two others moves with: the four that count most of both ends'. */
export function blendBones(ai: ArrayLike<number>, aw: ArrayLike<number>, bi: ArrayLike<number>, bw: ArrayLike<number>): { bones: number[]; weights: number[] } {
  const sum = new Map<number, number>();
  for (let k = 0; k < 4; k++) { if (aw[k] > 0) sum.set(ai[k], (sum.get(ai[k]) ?? 0) + aw[k]); if (bw[k] > 0) sum.set(bi[k], (sum.get(bi[k]) ?? 0) + bw[k]); }
  const top = [...sum].sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, 4), all = top.reduce((s, x) => s + x[1], 0) || 1;
  while (top.length < 4) top.push([0, 0]);
  return { bones: top.map((x) => x[0]), weights: top.map((x) => x[1] / all) };
}

/** What a body is drawn with, and the same with the smooth directions the ink line round it is pushed out along. */
export type FineMesh = { body: THREE.BufferGeometry; ink: THREE.BufferGeometry };

/** The same shape with its points shared, and every triangle split in four `splits` times. */
export function fineMesh(plain: THREE.BufferGeometry, splits: number): FineMesh {
  const count = plain.index ? plain.index.count : plain.getAttribute("position").count;
  const names = Object.keys(plain.attributes);
  let columns = new Map(names.map((n) => [n, flat(plain.getAttribute(n), plain.index ? plain.index.array : null, count)] as const));
  const points = numberAlike([columns.get("position")!], count);
  const smooth = facing(columns.get("position")!, points.ids, points.firsts.length);
  // (which way each corner's point faces travels with the corner from here on)
  const ink = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) ink[i * 3 + k] = smooth[points.ids[i] * 3 + k];
  columns.set("ink", { data: ink, width: 3 });
  const alike = numberAlike([...columns.values()], count);
  let index: Uint32Array = alike.ids;
  columns = new Map([...columns].map(([n, c]) => {
    const data = new Float32Array(alike.firsts.length * c.width);
    alike.firsts.forEach((from, to) => { for (let k = 0; k < c.width; k++) data[to * c.width + k] = c.data[from * c.width + k]; });
    return [n, { data, width: c.width }];
  }));
  for (let s = 0; s < splits; s++) ({ columns, index } = split(columns, index));

  const body = new THREE.BufferGeometry(), inkGeometry = new THREE.BufferGeometry();
  const total = columns.get("position")!.data.length / 3;
  for (const n of names) {
    const { data, width } = columns.get(n)!, bones = n === "skinIndex";
    const attribute = new THREE.BufferAttribute(bones ? Uint16Array.from(data) : data, width);
    body.setAttribute(n, attribute);
    if (n !== "normal") inkGeometry.setAttribute(n, attribute);
  }
  inkGeometry.setAttribute("normal", new THREE.BufferAttribute(columns.get("ink")!.data, 3));
  body.setIndex(new THREE.BufferAttribute(total < 65536 ? Uint16Array.from(index) : index, 1));
  inkGeometry.setIndex(body.index);
  for (const g of plain.groups) { body.addGroup(g.start * 4 ** splits, g.count * 4 ** splits, g.materialIndex); }
  return { body, ink: inkGeometry };
}

function split(columns: Map<string, Flat>, index: Uint32Array): { columns: Map<string, Flat>; index: Uint32Array } {
  const had = columns.get("position")!.data.length / 3;
  const middles = new Map<number, number>(), ends: number[] = [];
  const middle = (a: number, b: number) => {
    const key = a < b ? a * had + b : b * had + a;
    let m = middles.get(key);
    if (m === undefined) { m = had + ends.length / 2; middles.set(key, m); ends.push(Math.min(a, b), Math.max(a, b)); }
    return m;
  };
  const out = new Uint32Array(index.length * 4);
  for (let i = 0, o = 0; i < index.length; i += 3) {
    const a = index[i], b = index[i + 1], c = index[i + 2], ab = middle(a, b), bc = middle(b, c), ca = middle(c, a);
    for (const v of [a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca]) out[o++] = v;
  }
  const made = ends.length / 2;
  const grown = new Map([...columns].map(([n, c]) => { const data = new Float32Array((had + made) * c.width); data.set(c.data); return [n, { data, width: c.width }] as const; }));
  for (const [n, { data, width }] of grown) {
    if (n === "skinIndex" || n === "skinWeight") continue;
    for (let m = 0; m < made; m++) for (let k = 0; k < width; k++) data[(had + m) * width + k] = (data[ends[m * 2] * width + k] + data[ends[m * 2 + 1] * width + k]) / 2;
    if (n !== "normal" && n !== "ink") continue;
    for (let o = had * 3; o < data.length; o += 3) { const l = Math.hypot(data[o], data[o + 1], data[o + 2]) || 1; data[o] /= l; data[o + 1] /= l; data[o + 2] /= l; }
  }
  const p = grown.get("position")!.data, f = grown.get("ink")!.data;
  for (let m = 0; m < made; m++) {
    const a = ends[m * 2] * 3, b = ends[m * 2 + 1] * 3, up = lift(p[a], p[a + 1], p[a + 2], p[b], p[b + 1], p[b + 2], f[a], f[a + 1], f[a + 2], f[b], f[b + 1], f[b + 2]);
    for (let k = 0; k < 3; k++) p[(had + m) * 3 + k] += up[k];
  }
  const bones = grown.get("skinIndex")?.data, weights = grown.get("skinWeight")?.data;
  if (bones && weights) for (let m = 0; m < made; m++) {
    const a = ends[m * 2] * 4, b = ends[m * 2 + 1] * 4, o = (had + m) * 4;
    const mix = blendBones(bones.subarray(a, a + 4), weights.subarray(a, a + 4), bones.subarray(b, b + 4), weights.subarray(b, b + 4));
    bones.set(mix.bones, o); weights.set(mix.weights, o);
  }
  return { columns: grown, index: out };
}

// Each file's body is worked out once per setting and kept, like the file itself (animation/assets.ts), since every fighter made from it shares it.
const made = new WeakMap<THREE.BufferGeometry, Partial<Record<Quality, FineMesh>>>();
const plainOf = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

/** A body as drawn at a graphics setting (worked out the first time it is asked for). Give it either version of the body. */
export function bodyAt(geometry: THREE.BufferGeometry, quality: Quality): FineMesh {
  const plain = plainOf.get(geometry) ?? geometry;
  const known = made.get(plain) ?? {};
  let mesh = known[quality];
  if (!mesh) {
    mesh = fineMesh(plain, FINE_MESH.splits[quality]);
    plainOf.set(mesh.body, plain);
    made.set(plain, { ...known, [quality]: mesh });
  }
  return mesh;
}

/** Draw every body in a fighter's model at a graphics setting. */
export function showBodiesAt(model: THREE.Object3D, quality: Quality): void {
  model.traverse((o) => { if (o instanceof THREE.SkinnedMesh && !(o.material instanceof THREE.ShaderMaterial)) o.geometry = bodyAt(o.geometry, quality).body; });
}
