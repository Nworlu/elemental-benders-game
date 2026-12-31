// The arenas' solid shapes: weathered rock, dressed stone, fluted columns,
// tiled roofs, mountains, trees and cloth. Everything is made here from numbers
// (no files to load), the same each time for the same `seed`, and closely
// enough modelled to be looked at from arm's length: edges are bevelled, round
// things are round, and rock has been broken and worn.
//
// Each shape stands in the same space as the plain one it replaced (a unit ball,
// a cone or cylinder one high about its middle, a box), so placements and
// colliders did not have to change with it.

import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { seeded } from "./arenaKit";

/** How finely things are modelled: points round and up, or splits of a ball. */
export const SHAPES = {
  /** A boulder to fight around, a pebble, and rock only seen from afar. */
  boulder: 15, pebble: 4, distant: 7,
  column: { round: 80, up: 24 },
  mountain: { round: 96, up: 26 },
} as const;

const TAU = Math.PI * 2;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// --- noise ----------------------------------------------------------------------------

function hash(x: number, y: number, z: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/** Smooth random hills and dips through space, 0 to 1. */
export function noise3(x: number, y: number, z: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const e = (t: number) => t * t * (3 - 2 * t), u = e(x - xi), v = e(y - yi), w = e(z - zi);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const at = (i: number, j: number, k: number) => hash(xi + i, yi + j, zi + k, seed);
  return l(l(l(at(0, 0, 0), at(1, 0, 0), u), l(at(0, 1, 0), at(1, 1, 0), u), v), l(l(at(0, 0, 1), at(1, 0, 1), u), l(at(0, 1, 1), at(1, 1, 1), u), v), w);
}

/** The same with smaller hills on the hills, about -1 to 1. */
function rough(x: number, y: number, z: number, seed: number, layers = 3): number {
  let sum = 0, size = 0.5, scale = 1;
  for (let i = 0; i < layers; i++) { sum += size * (noise3(x * scale, y * scale, z * scale, seed + i) * 2 - 1); size *= 0.5; scale *= 2.1; }
  return sum;
}

/** Points shared, and facing smoothly. */
function finish(g: THREE.BufferGeometry): THREE.BufferGeometry {
  for (const n of ["normal", "uv"]) g.deleteAttribute(n);
  const m = mergeVertices(g, 1e-5);
  m.computeVertexNormals();
  return m;
}

/** Move every point of a geometry. */
function shape(g: THREE.BufferGeometry, move: (p: THREE.Vector3) => void): THREE.BufferGeometry {
  const p = g.getAttribute("position"), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { move(v.fromBufferAttribute(p, i)); p.setXYZ(i, v.x, v.y, v.z); }
  p.needsUpdate = true;
  return g;
}

/** Paint every point, by where it is and how it faces. */
function paint(g: THREE.BufferGeometry, colour: (p: THREE.Vector3, facing: THREE.Vector3) => THREE.Color): THREE.BufferGeometry {
  const p = g.getAttribute("position"), n = g.getAttribute("normal"), out = new Float32Array(p.count * 3), v = new THREE.Vector3(), f = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) colour(v.fromBufferAttribute(p, i), f.fromBufferAttribute(n, i)).toArray(out, i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(out, 3));
  return g;
}

// --- rock -----------------------------------------------------------------------------

/**
 * A boulder, about one metre in radius: a ball split along a dozen or so flat
 * breaks, the edges between them rounded by weather, its skin pitted.
 */
export function rock(seed: number, detail: number = SHAPES.boulder): THREE.BufferGeometry {
  const rnd = seeded(seed * 7919 + 1), breaks: { n: THREE.Vector3; at: number }[] = [];
  const count = 13;
  for (let i = 0; i < count; i++) { // (spread evenly over the ball, then nudged)
    const y = 1 - (2 * (i + 0.5)) / count, r = Math.sqrt(1 - y * y), a = i * 2.39996 + rnd() * 0.8;
    breaks.push({ n: new THREE.Vector3(Math.cos(a) * r, y + (rnd() - 0.5) * 0.3, Math.sin(a) * r).normalize(), at: 0.70 + rnd() * 0.26 });
  }
  const g = finish(new THREE.IcosahedronGeometry(1, detail));
  shape(g, (p) => {
    p.normalize();
    let sum = 0;
    for (const b of breaks) { const d = p.dot(b.n); if (d > 0) sum += Math.pow(d / b.at, 46); }
    const pits = 0.06 * rough(p.x * 2.6, p.y * 2.6, p.z * 2.6, seed, 4);
    // Cracks: thin lines where a slow noise crosses its middle.
    const crack = 0.05 * smooth(0.05, 0, Math.abs(noise3(p.x * 1.5 + 9, p.y * 1.5, p.z * 1.5, seed + 7) - 0.5));
    p.multiplyScalar(Math.min(1.04, Math.pow(sum, -1 / 46)) + pits - crack);
  });
  g.computeVertexNormals();
  return g;
}

/** A drift of snow: a ball one metre in radius, softly uneven. */
export function drift(seed: number): THREE.BufferGeometry {
  const g = finish(new THREE.IcosahedronGeometry(1, SHAPES.distant));
  shape(g, (p) => p.multiplyScalar(1 + 0.13 * rough(p.x * 1.7, p.y * 1.7, p.z * 1.7, seed, 3)));
  g.computeVertexNormals();
  return g;
}

/**
 * Anything turned about an upright axis: `at` says how far out and how high the
 * surface is, by angle and by how far up it is (0 to 1). Closed at the ends
 * unless they come to a point or `open`.
 */
export function turned(round: number, up: number, at: (angle: number, t: number) => { r: number; y: number }, open = false): THREE.BufferGeometry {
  const pos: number[] = [], index: number[] = [];
  for (let j = 0; j <= up; j++) for (let i = 0; i < round; i++) { const a = (i / round) * TAU, { r, y } = at(a, j / up); pos.push(Math.sin(a) * r, y, Math.cos(a) * r); }
  for (let j = 0; j < up; j++) for (let i = 0; i < round; i++) {
    const a = j * round + i, b = j * round + ((i + 1) % round);
    index.push(a, b, b + round, a, b + round, a + round);
  }
  const sides = new THREE.BufferGeometry();
  sides.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  sides.setIndex(index);
  sides.computeVertexNormals();
  if (open) return sides;
  // The ends have points of their own, so that their edge is an edge.
  const parts = [sides];
  for (const j of [0, up]) {
    const ring = pos.slice(j * round * 3, (j + 1) * round * 3);
    let y = 0, most = 0;
    for (let i = 0; i < round; i++) { y += ring[i * 3 + 1] / round; most = Math.max(most, Math.hypot(ring[i * 3], ring[i * 3 + 2])); }
    if (most < 1e-3) continue;
    const cap = new THREE.BufferGeometry(), tris: number[] = [];
    for (let i = 0; i < round; i++) tris.push(...(j === 0 ? [round, (i + 1) % round, i] : [round, i, (i + 1) % round]));
    cap.setAttribute("position", new THREE.Float32BufferAttribute([...ring, 0, y, 0], 3));
    cap.setIndex(tris);
    cap.computeVertexNormals();
    parts.push(cap);
  }
  return parts.length > 1 ? join(parts) : sides;
}

/** Several geometries as one. */
export function join(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = parts.some((p) => !p.index) ? parts.map((p) => (p.index ? p.toNonIndexed() : p)) : parts;
  const g = mergeGeometries(flat);
  if (!g) throw new Error("join: the parts have different attributes");
  parts.forEach((p) => p.dispose());
  return g;
}

/** A tooth of broken rock, one high about its middle and about one in radius at its foot. */
export function shard(seed: number): THREE.BufferGeometry {
  const rnd = seeded(seed * 104729 + 3), sides = 6, corners = Array.from({ length: sides }, (_, i) => ({ a: ((i + (rnd() - 0.5) * 0.6) / sides) * TAU, at: 0.78 + rnd() * 0.2 }));
  const lean = (rnd() - 0.5) * 0.5, turn = rnd() * TAU;
  const g = turned(30, 16, (a, t) => {
    let sum = 0;
    for (const c of corners) { const d = Math.cos(a - c.a - t * 0.5); if (d > 0) sum += Math.pow(d / c.at, 40); }
    // Steep, with a shoulder or two where pieces have come away.
    const taper = 1 - Math.pow(t, 1.15), steps = 0.11 * Math.sin(t * 14 + Math.sin(a + turn) * 2.4) * (1 - t);
    const r = Math.min(1.05, Math.pow(sum, -1 / 40)) * taper + steps * taper + 0.16 * taper * rough(Math.sin(a) * 2, t * 5, Math.cos(a) * 2, seed, 3);
    return { r: t === 1 ? 0 : Math.max(0.012, r), y: t - 0.5 };
  });
  return shape(g, (p) => { const h = p.y + 0.5; p.x += lean * h * h * 0.5; });
}

/**
 * A crystal (ice, obsidian), from -1 to 1 up and about one in radius when
 * `both` ends are points; otherwise a spike one high about its middle. Its
 * faces are flat, with a narrow bevel along each edge to catch the light:
 * for a material with `flatShading`.
 */
export function crystal(seed: number, both = true): THREE.BufferGeometry {
  const rnd = seeded(seed * 15485863 + 5), sides = 6, bevel = 0.05;
  const corners: { a: number; r: number }[] = [];
  for (let i = 0; i < sides; i++) { const a = ((i + (rnd() - 0.5) * 0.45) / sides) * TAU, r = 0.86 + rnd() * 0.2; corners.push({ a: a - bevel, r }, { a: a + bevel, r }); }
  const rings = both ? [[-1, 0], [-0.5, 0.52], [-0.04, 1], [0.02, 0.98], [0.34, 0.62], [0.39, 0.53], [0.72, 0.22], [1, 0]] : [[-0.5, 1], [-0.12, 0.8], [-0.07, 0.74], [0.2, 0.46], [0.24, 0.4], [0.5, 0]];
  const cut = corners.map(() => (rnd() - 0.5) * 0.16), at: THREE.Vector3[][] = rings.map(([y, r]) => corners.map((c, i) => new THREE.Vector3(Math.sin(c.a) * c.r * r, y + (r > 0 && y > -0.5 ? cut[i - (i % 2)] * (both ? 1 : 0.5) : 0), Math.cos(c.a) * c.r * r)));
  const pos: number[] = [];
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < corners.length; i++) {
    const n = (i + 1) % corners.length, a = at[j][i], b = at[j][n], c = at[j + 1][n], d = at[j + 1][i];
    if (rings[j][1] > 0) pos.push(...a.toArray(), ...b.toArray(), ...c.toArray());
    if (rings[j + 1][1] > 0) pos.push(...a.toArray(), ...c.toArray(), ...d.toArray());
    else if (rings[j][1] === 0) continue;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * A mountain, one high about its middle and one in radius at its foot: gullies
 * run down it, deeper the lower they get. `top` is how wide it still is at the
 * summit, `bow` how much it hollows in on the way up. Painted `low`, and `high`
 * where it is above `line` and not too steep (snow, grass).
 */
export function mountain(seed: number, o: { low: string; high: string; line: number; top?: number; bow?: number; gullies?: number; depth?: number }): THREE.BufferGeometry {
  const { top = 0, bow = 1.3, gullies = 7, depth = 0.3 } = o, low = new THREE.Color(o.low), high = new THREE.Color(o.high), mix = new THREE.Color();
  const { round, up } = SHAPES.mountain;
  const g = turned(round, up, (a, t) => {
    const s = Math.sin(a), c = Math.cos(a);
    const body = top + (1 - top) * Math.pow(1 - t, bow);
    // (sharp where the noise crosses its middle: a ridge, with a gully either side)
    const gully = clamp01(Math.abs(rough(s * gullies * 0.32 + 5, t * 1.4, c * gullies * 0.32, seed, 4)) * 3.4);
    return { r: t === 1 && top === 0 ? 0 : body * (1 - depth * (1 - t * 0.6) * gully) * (1 + 0.12 * rough(s * 1.1, t * 0.8, c * 1.1, seed + 9, 2)), y: t - 0.5 + 0.03 * (1 - t) * rough(s * 3, t * 4, c * 3, seed + 4, 2) };
  });
  return paint(g, (p, n) => {
    const edge = 0.10 * rough(p.x * 6, p.y * 6, p.z * 6, seed + 2, 3);
    return mix.lerpColors(low, high, smooth(o.line - 0.03, o.line + 0.03, p.y + edge) * smooth(0.1, 0.35, n.y + edge));
  });
}

/** A slab of canyon wall, a unit box: ledges where the harder layers stand out, and cracks down it. */
export function canyonWall(seed: number): THREE.BufferGeometry {
  const g = finish(new THREE.BoxGeometry(1, 1, 1, 12, 40, 9));
  shape(g, (p) => {
    const y = p.y * 9 + seed * 3.1, layer = Math.floor(y), within = y - layer;
    const hard = hash(layer, 0, 0, seed), next = hash(layer + 1, 0, 0, seed), out = 0.88 + 0.13 * (hard + (next - hard) * smooth(0.45, 1, within));
    const worn = 0.10 * rough(p.x * 5, p.y * 3, p.z * 5, seed, 3), crack = 0.09 * Math.pow(noise3(p.x * 7, p.y * 0.8, p.z * 7, seed + 3), 3);
    const corner = 1 - 0.14 * smooth(0.30, 0.71, Math.hypot(p.x, p.z) - 0.02); // (its corners are the first to go)
    p.x *= (out + worn - crack) * corner; p.z *= (out + worn - crack) * corner;
    p.y += p.y > 0.45 ? 0.05 * rough(p.x * 4, 0, p.z * 4, seed + 6, 3) : 0;
  });
  g.computeVertexNormals();
  return g;
}

// --- dressed stone --------------------------------------------------------------------

/**
 * A box with its edges taken off. The flat faces are lit as flat and only the
 * bevels turn from one to the next, so it reads as cut stone and costs 44
 * triangles. Made with its middle at `at`.
 */
export function stone(w: number, h: number, d: number, bevel = 0.03, at: readonly [number, number, number] = [0, 0, 0]): THREE.BufferGeometry {
  const half = [w / 2, h / 2, d / 2], b = Math.min(bevel, w / 3, h / 3, d / 3), pos: number[] = [], nor: number[] = [], index: number[] = [];
  const id = (corner: number, axis: number) => corner * 3 + axis, sign = (corner: number, axis: number) => (corner >> axis) & 1 ? 1 : -1;
  // Each corner has three points, one on each of the faces that meet there.
  for (let c = 0; c < 8; c++) for (let axis = 0; axis < 3; axis++) for (let k = 0; k < 3; k++) {
    pos.push(at[k] + sign(c, k) * (k === axis ? half[k] : half[k] - b));
    nor.push(k === axis ? sign(c, k) : 0);
  }
  const p = (i: number) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]), middle = new THREE.Vector3(...at);
  const face = (...ids: number[]) => { // (turned to face outward)
    const [a, b2, c] = ids.map(p), out = b2.clone().sub(a).cross(c.clone().sub(a)).dot(a.clone().add(b2).add(c).divideScalar(3).sub(middle)) > 0;
    const o = out ? ids : [...ids].reverse();
    index.push(o[0], o[1], o[2]);
    if (o.length === 4) index.push(o[0], o[2], o[3]);
  };
  for (let axis = 0; axis < 3; axis++) {
    const u = 1 << ((axis + 1) % 3), v = 1 << ((axis + 2) % 3);
    for (const side of [0, 1 << axis]) face(id(side, axis), id(side | u, axis), id(side | u | v, axis), id(side | v, axis));
    // The four edges that run along this axis lie between the faces of the other two.
    const e = 1 << axis, f = (axis + 1) % 3, g = (axis + 2) % 3;
    for (const c of [0, u, v, u | v]) face(id(c, f), id(c | e, f), id(c | e, g), id(c, g));
  }
  for (let c = 0; c < 8; c++) face(id(c, 0), id(c, 1), id(c, 2));
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(index);
  return g;
}

/**
 * A box built of dressed stones about `size` big, laid like bricks, no two quite
 * the same shade (for a material with `vertexColors`). It fills the same space
 * as the plain box.
 */
export function masonry(w: number, h: number, d: number, size: readonly [number, number, number], seed: number, bevel = 0.035): THREE.BufferGeometry {
  const rnd = seeded(seed * 6151 + 11), n = [w, h, d].map((x, i) => Math.max(1, Math.round(x / size[i]))), parts: THREE.BufferGeometry[] = [];
  const sy = h / n[1], sz = d / n[2];
  for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) {
    // Every other course starts with half a stone.
    const cuts = [0], step = w / n[0];
    for (let x = (j + k) % 2 && n[0] > 1 ? step / 2 : step; x < w - step * 0.25; x += step) cuts.push(x + (rnd() - 0.5) * step * 0.16);
    cuts.push(w);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const inside = j > 0 && j < n[1] - 1 && k > 0 && k < n[2] - 1 && i > 0 && i + 2 < cuts.length;
      const shade = 0.88 + rnd() * 0.2;
      if (inside) continue;
      const s = stone(cuts[i + 1] - cuts[i], sy, sz, bevel, [(cuts[i] + cuts[i + 1]) / 2 - w / 2, (j + 0.5) * sy - h / 2, (k + 0.5) * sz - d / 2]);
      parts.push(tint(s, shade));
    }
  }
  return join(parts);
}

/** One shade all over (1 leaves the material's own colour). */
export function tint(g: THREE.BufferGeometry, shade: number): THREE.BufferGeometry {
  g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(g.getAttribute("position").count * 3).fill(shade), 3));
  return g;
}

/**
 * A stone column `h` high about its middle, `foot` and `head` in radius, with
 * `flutes` cut down it (none: a plain round one, fuller in the middle).
 * `mouldings` puts a rounded ring at each end. `broken`: snapped off at the top,
 * and chipped.
 */
export function column(h: number, foot: number, head: number, o: { flutes?: number; mouldings?: boolean; broken?: number } = {}): THREE.BufferGeometry {
  const { flutes = 0, mouldings = false, broken } = o, ring = 0.05 * h, { round, up } = SHAPES.column;
  // (rows of points close together where the rings are, and few along the plain shaft)
  const rows = mouldings ? [0, 0.006, 0.02, 0.035, 0.045, 0.05, 0.056, 0.07, ...Array.from({ length: up - 16 }, (_, i) => 0.1 + (0.8 * i) / (up - 17)), 0.93, 0.944, 0.95, 0.955, 0.965, 0.98, 0.994, 1] : null;
  return turned(round, rows ? rows.length - 1 : 8, (a, u) => {
    const t = rows ? rows[Math.round(u * (rows.length - 1))] : u;
    let r = foot + (head - foot) * t + foot * 0.03 * Math.sin(t * Math.PI);
    let y = (t - 0.5) * h;
    const end = Math.min(t, 1 - t) * h;
    if (mouldings && end < ring) r += foot * 0.18 * Math.sqrt(Math.max(0, 1 - Math.pow((end / ring) * 2 - 1, 2)));
    else if (flutes) r -= foot * 0.075 * Math.pow(Math.abs(Math.sin((a * flutes) / 2)), 0.7) * smooth(0, 0.03, Math.min(t, 1 - t) - (mouldings ? 0.05 : 0));
    if (broken !== undefined) {
      const s = Math.sin(a), c = Math.cos(a);
      if (t > 0.8) y += h * 0.07 * rough(s * 1.6, 0, c * 1.6, broken, 3) * smooth(0.8, 1, t);
      r -= foot * 0.35 * Math.pow(noise3(s * 2.2, t * 4, c * 2.2, broken + 5), 5) + foot * 0.03 * rough(s * 4, t * 6, c * 4, broken + 8, 2);
    }
    return { r, y };
  });
}

// --- roofs ----------------------------------------------------------------------------

/**
 * A sweeping tiled roof on four sides, in the space of a four-sided cone turned
 * square (one high about its middle, 0.707 out to each side). It hollows as it
 * comes down and its corners turn up. `ribs`: rows of tiles along the wide side
 * and the narrow one.
 */
export function tiledRoof(ribs: readonly [number, number]): THREE.BufferGeometry {
  const H = Math.SQRT1_2, courses = 14, parts: THREE.BufferGeometry[] = [];
  const height = (u: number, t: number) => -0.5 + 0.55 * t + 0.45 * t * t * t + 0.11 * Math.pow(Math.abs(u), 5) * Math.pow(1 - t, 3);
  for (let side = 0; side < 4; side++) {
    const n = ribs[side % 2], across = n * 4, up = courses * 2, pos: number[] = [], index: number[] = [];
    for (let j = -1; j <= up; j++) for (let i = 0; i <= across; i++) {
      const u = (i / across) * 2 - 1, t = Math.max(0, j) / up, wide = H * (1 - t);
      // Round-backed tiles, each course lying a little proud of the one below.
      const tile = 0.022 * Math.abs(Math.cos((i / 4) * Math.PI)) * (1 - 0.5 * t) + 0.010 * (j % 2 === 0 ? 1 : 0);
      const x = u * wide, y = j < 0 ? height(u, 0) - 0.045 : height(u, t) + tile, z = wide;
      const a = (side * Math.PI) / 2, s = Math.round(Math.sin(a)), c = Math.round(Math.cos(a));
      pos.push(x * c + z * s, y, -x * s + z * c);
    }
    const row = across + 1;
    for (let j = 0; j <= up; j++) for (let i = 0; i < across; i++) { const a = j * row + i; index.push(a, a + 1, a + 1 + row, a, a + 1 + row, a + row); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    parts.push(g);
    // A ridge over the seam between this side and the next.
    const hip = new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, k) => { const t = k / 12, a = (side * Math.PI) / 2 + Math.PI / 4, r = (1 - t) * 1.01; return new THREE.Vector3(Math.sin(a) * r, height(1, t) + 0.03, Math.cos(a) * r); }));
    const ridge = new THREE.TubeGeometry(hip, 20, 0.022, 8);
    ridge.deleteAttribute("uv");
    parts.push(ridge);
  }
  return join(parts);
}

// --- plants and cloth -------------------------------------------------------------------

/** One tier of a pine's branches, in the space of a cone one high and one in radius: boughs hanging out past each other, their tips drooping. */
export function boughs(seed: number, round = 30): THREE.BufferGeometry {
  return turned(round, 6, (a, t) => {
    const tips = 0.5 + 0.5 * Math.cos(a * 9 + 1.5 * Math.sin(a * 2 + seed)), out = 1 - t;
    const r = out * (0.80 + 0.26 * tips * smooth(0.95, 0.1, t)) + 0.05 * out * rough(Math.sin(a) * 3, t * 4, Math.cos(a) * 3, seed, 2);
    return { r: t === 1 ? 0 : r, y: t - 0.5 - 0.10 * tips * Math.pow(out, 3) + 0.03 * Math.sin(t * 9) * out };
  });
}

/** A stem of bamboo or a trunk, one high about its middle: `foot` and `head` in radius, ringed `rings` times. */
export function stem(foot: number, head: number, rings = 0, round = 14): THREE.BufferGeometry {
  const up = Math.max(2, rings * 3);
  return turned(round, up, (_, t) => ({ r: foot + (head - foot) * t + (rings ? foot * 0.14 * Math.abs(((t * rings) % 1) - 0.5) : 0), y: t - 0.5 }));
}

/** A leaf hanging from the origin, one long: narrow, pointed, folded along its middle and curling at the tip. */
export function leaf(width: number): THREE.BufferGeometry {
  const pos: number[] = [], index: number[] = [], rows = [[0, 0.12], [0.3, 1], [0.65, 0.72]];
  for (const [t, w] of rows) { const curl = 0.10 * t * t; pos.push((-w * width) / 2, -t, curl + 0.03 * w, 0, -t, curl, (w * width) / 2, -t, curl + 0.03 * w); }
  pos.push(0, -1, 0.10); // (the tip)
  index.push(6, 9, 7, 7, 9, 8);
  for (let j = 0; j < rows.length - 1; j++) for (const i of [0, 1]) { const a = j * 3 + i; index.push(a, a + 3, a + 4, a, a + 4, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A palm frond growing from the origin toward +z, one long: it rises, arches over and hangs, with leaflets down both sides. */
export function frond(pairs = 16): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [], spine = (s: number) => new THREE.Vector3(0, 0.42 * Math.sin(s * 2.3) - 0.42 * s * s, s * 0.95);
  const rib = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => spine(i / 8))), 12, 0.011, 5);
  rib.deleteAttribute("uv");
  parts.push(rib);
  const basis = new THREE.Matrix4(), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3();
  for (let i = 0; i < pairs; i++) for (const side of [-1, 1]) {
    const s = 0.14 + (0.84 * i) / (pairs - 1), at = spine(s), on = spine(Math.min(1, s + 0.02)).sub(at).normalize(), long = 0.34 * Math.sin(Math.PI * Math.min(1, 0.18 + s * 0.80)) + 0.04;
    // (a leaflet hangs down its own -y: point that out to the side, forward and a little down)
    y.set(-side * 0.80, 0.34, 0).addScaledVector(on, -0.55).normalize();
    x.crossVectors(y, new THREE.Vector3(0, 1, 0)).normalize(); z.crossVectors(x, y);
    const blade = leaf(0.17);
    blade.applyMatrix4(basis.makeBasis(x, y, z).scale(new THREE.Vector3(long * 1.4, long, long)).setPosition(at));
    parts.push(blade);
  }
  return join(parts);
}

/** Cloth hanging from its top edge at the origin, `w` wide and `h` long, in soft folds that deepen toward the hem; `point`: how far the hem comes down to a point in the middle. */
export function cloth(w: number, h: number, folds: number, depth: number, point = 0): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h, Math.max(6, folds * 6), 14);
  g.translate(0, -h / 2, 0);
  shape(g, (p) => {
    const down = -p.y / h, u = p.x / w;
    p.z += depth * (0.25 + 0.75 * down) * Math.sin(u * folds * TAU + down * 1.3) + depth * 0.5 * Math.sin(down * 5 + u * 2) * down;
    p.y -= point * down * (1 - Math.abs(u) * 2);
    p.x *= 1 - 0.05 * Math.sin(down * Math.PI);
  });
  g.computeVertexNormals();
  return g;
}
