// Finding the loose cloth on a fighter, and laying a net of points under it.
//
// The models are one skin each, with nothing to say which part is cloth. But
// cloth is thin: going in through the skin of a skirt you come out of its other
// side within a couple of centimetres, and through an arm or a trouser leg you do
// not. So the thin parts that hang free for long enough are taken as cloth. That
// needs no marking up by hand, and holds for any fighter added later.
//
// Over them goes a net: points a few centimetres apart, joined by threads. The
// net is what is simulated (clothSim.ts), and the skin moves with it.

import * as THREE from "three";
import { CLOTH } from "./clothConfig";

/** A body, as the finder needs it. `points` in metres, y up; `corners` three to a triangle; four bones and weights to a point, and the height of the hips. */
export type Body = { hips: number; points: Float32Array; corners: Uint32Array; bones: Uint16Array; weights: Float32Array; boneNames: readonly string[] };

export type ClothNet = {
  /** Where each point of the net is at rest (metres). */
  nodes: Float32Array;
  /** How free each is: 0 goes with the body, 1 hangs. */
  free: Float32Array;
  /** How far each is from where its cloth is fastened (metres). */
  reach: Float32Array;
  /** How much room there is between each and the body under it (metres). */
  gap: Float32Array;
  /** The neighbour nearer to where it is fastened (itself when it is held). */
  toward: Uint16Array;
  /** Pairs of points a thread joins, its length, and how firmly it holds (1 a thread, less for resistance to folding). */
  threads: Uint16Array; lengths: Float32Array; firm: Float32Array;
  /** How many of them are true threads: those come first, the ones that resist folding after. */
  taut: number;
  /** The four bones each point of the net goes with when it is held, and their weights. */
  bones: Uint16Array; weights: Float32Array;
  /** For each point of the body: how loose it is, and up to four points of the net it moves with. */
  loose: Float32Array; ties: Uint16Array; tieWeights: Float32Array;
};

// (Shins too: what is thin there is a cuff or the top of a boot.)
const NEVER = /Hand|Foot|Toe|Eye|LeftLeg|RightLeg/, HEAD = /Head|Neck/;

/** The mesh as a set of roads: for each point, its neighbours and how far they are. */
type Roads = { start: Uint32Array; to: Uint32Array; far: Float32Array };

function roads(count: number, pairs: number[], points: Float32Array): Roads {
  const start = new Uint32Array(count + 1);
  for (const a of pairs) start[a + 1]++;
  for (let i = 0; i < count; i++) start[i + 1] += start[i];
  const at = start.slice(), to = new Uint32Array(pairs.length), far = new Float32Array(pairs.length);
  for (let i = 0; i < pairs.length; i += 2) for (const [a, b] of [[pairs[i], pairs[i + 1]], [pairs[i + 1], pairs[i]]]) { to[at[a]] = b; far[at[a]++] = apart(points, a, b); }
  return { start, to, far };
}
const apart = (p: Float32Array, a: number, b: number) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]);
const ramp = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The size of a set of points, corner to corner. */
function across3(p: Float32Array, all: readonly number[]): number {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const i of all) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[i * 3 + k]); hi[k] = Math.max(hi[k], p[i * 3 + k]); }
  return all.length ? Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) : 0;
}
/** Ask whether a point has one of the points `among` within `far` of it. */
function closeBy(p: Float32Array, among: (i: number) => boolean, far: number): (i: number) => boolean {
  const cells = new Map<string, number[]>(), at = (i: number, k: number) => Math.floor(p[i * 3 + k] / far);
  for (let i = 0; i < p.length / 3; i++) if (among(i)) { const key = `${at(i, 0)},${at(i, 1)},${at(i, 2)}`, l = cells.get(key); if (l) l.push(i); else cells.set(key, [i]); }
  return (i) => {
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) for (const j of cells.get(`${at(i, 0) + x},${at(i, 1) + y},${at(i, 2) + z}`) ?? []) if (apart(p, i, j) < far) return true;
    return false;
  };
}

/** Walk out from `from` along the roads through `through`, keeping the shortest way to each point in `best` and who it was reached for in `whose`. (Distances are rounded as `best` rounds them, or a point would look already passed.) */
function walk(r: Roads, from: readonly number[], through: Uint8Array, best: Float32Array, whose?: Int32Array, me = 0): void {
  const heap: [number, number][] = [];
  const push = (d: number, i: number) => { let k = heap.length; heap.push([d, i]); while (k > 0) { const up = (k - 1) >> 1; if (heap[up][0] <= d) break; heap[k] = heap[up]; k = up; } heap[k] = [d, i]; };
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { let k = 0; for (;;) { let c = 2 * k + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[k] = heap[c]; k = c; } heap[k] = last; } return top; };
  for (const i of from) { best[i] = 0; if (whose) whose[i] = me; push(0, i); }
  while (heap.length) {
    const [d, i] = pop();
    if (d > best[i]) continue;
    for (let k = r.start[i]; k < r.start[i + 1]; k++) { const j = r.to[k], e = Math.fround(d + r.far[k]); if (through[j] && e < best[j]) { best[j] = e; if (whose) whose[j] = me; push(e, j); } }
  }
}

/**
 * How thin the body is at each point: how much of the skin round it (0 to 1) has
 * its other side straight behind it within `limit` of that point (0 for a point
 * not asked about), and the point nearest to there (-1 for none).
 */
export function thinness(b: Body, limit: Float32Array): { share: Float32Array; across: Int32Array } {
  const { points: p, corners: c } = b, count = p.length / 3, cell = limit.reduce((x, y) => Math.max(x, y), 0.01) * 1.5;
  const grid = new Map<number, number[]>(), at = (x: number) => Math.floor(x / cell) + 512, key = (x: number, y: number, z: number) => (x * 1024 + y) * 1024 + z;
  for (let t = 0; t < c.length; t += 3) {
    const lo = [0, 0, 0], hi = [0, 0, 0];
    for (let k = 0; k < 3; k++) { const a = p[c[t] * 3 + k], d = p[c[t + 1] * 3 + k], e = p[c[t + 2] * 3 + k]; lo[k] = at(Math.min(a, d, e)); hi[k] = at(Math.max(a, d, e)); }
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const k = key(x, y, z), l = grid.get(k); if (l) l.push(t); else grid.set(k, [t]); }
  }
  const share = new Float32Array(count), all = new Float32Array(count), across = new Int32Array(count).fill(-1), best = new Float32Array(count).fill(Infinity);
  const ray = new THREE.Ray(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), U = new THREE.Vector3(), V = new THREE.Vector3(), hit = new THREE.Vector3(), out = new THREE.Vector3();
  for (let t = 0; t < c.length; t += 3) {
    const most = Math.max(limit[c[t]], limit[c[t + 1]], limit[c[t + 2]]);
    if (most === 0) continue;
    // From the middle of each triangle straight in, to where the ray comes out again.
    A.fromArray(p, c[t] * 3); B.fromArray(p, c[t + 1] * 3); C.fromArray(p, c[t + 2] * 3);
    ray.origin.copy(A).add(B).add(C).divideScalar(3);
    ray.direction.crossVectors(U.subVectors(C, A), V.subVectors(B, A));
    const area = ray.direction.length();
    if (area === 0) continue;
    ray.direction.divideScalar(area);
    const { x: ox, y: oy, z: oz } = ray.origin, { x: dx, y: dy, z: dz } = ray.direction;
    let last = -1, near = most, to = -1;
    for (let s = 0; s <= 2; s++) {
      const k = key(at(ox + (dx * most * s) / 2), at(oy + (dy * most * s) / 2), at(oz + (dz * most * s) / 2));
      if (k === last) continue;
      last = k;
      for (const o of grid.get(k) ?? []) {
        if (o === t) continue;
        A.fromArray(p, c[o] * 3); B.fromArray(p, c[o + 1] * 3); C.fromArray(p, c[o + 2] * 3);
        if (!ray.intersectTriangle(A, C, B, true, hit)) continue; // (turned about: only skin seen from inside counts, the way out)
        const d = hit.distanceTo(ray.origin);
        if (d < 1e-4 || d >= near) continue;
        near = d; to = o; out.copy(hit);
      }
    }
    for (let k = 0; k < 3; k++) {
      const i = c[t + k];
      all[i] += area;
      if (to < 0) continue;
      share[i] += area;
      for (let m = 0; m < 3; m++) { const j = c[to + m], d = apart(p, i, j); if (j !== i && d < best[i]) { best[i] = d; across[i] = j; } }
    }
  }
  for (let i = 0; i < count; i++) share[i] = all[i] > 0 ? share[i] / all[i] : 0;
  return { share, across };
}

/** Lay the net under a body's loose cloth. Null when it has none. */
export function findCloth(b: Body): ClothNet | null {
  const count = b.points.length / 3, owner = (i: number) => { let best = 0; for (let k = 1; k < 4; k++) if (b.weights[i * 4 + k] > b.weights[i * 4 + best]) best = k; return b.boneNames[b.bones[i * 4 + best]] ?? ""; };
  const may = new Uint8Array(count), onHead = new Uint8Array(count);
  for (let i = 0; i < count; i++) { const o = owner(i); may[i] = NEVER.test(o) ? 0 : 1; onHead[i] = HEAD.test(o) ? 1 : 0; }
  const { share, across } = thinness(b, Float32Array.from(may, (m, i) => (m ? (onHead[i] ? CLOTH.thinOnHead : CLOTH.thin) : 0)));

  const pairs: number[] = [], seen = new Set<number>();
  const join = (i: number, j: number) => { const k = i < j ? i * count + j : j * count + i; if (i !== j && !seen.has(k)) { seen.add(k); pairs.push(i, j); } };
  for (let t = 0; t < b.corners.length; t += 3) for (let k = 0; k < 3; k++) join(b.corners[t + k], b.corners[t + ((k + 1) % 3)]);
  const skin = roads(count, pairs, b.points);

  // Thin, and with thin all round it (a stray thick reading in a skirt does not make a hole in it).
  let thin = Uint8Array.from(share, (x, i) => (may[i] && x >= 0.5 ? 1 : 0));
  for (let pass = 0; pass < 3; pass++) thin = thin.map((was, i) => {
    if (!may[i]) return 0;
    let yes = was, all = 1;
    for (let k = skin.start[i]; k < skin.start[i + 1]; k++) { yes += thin[skin.to[k]]; all++; }
    return yes * 2 > all || (was && yes * 2 === all) ? 1 : 0;
  });

  // Its two sides are one: the way along it may go through it.
  for (let i = 0; i < count; i++) if (thin[i] && across[i] >= 0 && thin[across[i]] && apart(b.points, i, across[i]) < CLOTH.thin * 1.5) join(i, across[i]);
  const cloth = roads(count, pairs, b.points), truly = thin.slice(), reach = new Float32Array(count).fill(Infinity);

  // A thick part of it (a knot, a rolled hem, the edge of a sash) is cloth too, unless it is right by the body: only the body holds cloth up.
  const lump = new Int32Array(count).fill(-1), speck = new Uint8Array(count);
  for (let i = 0, id = 0; i < count; i++) {
    if (thin[i] || lump[i] !== -1) continue;
    const all = [i];
    lump[i] = ++id;
    for (let q = 0; q < all.length; q++) for (let k = skin.start[all[q]]; k < skin.start[all[q] + 1]; k++) { const j = skin.to[k]; if (!thin[j] && lump[j] === -1) { lump[j] = id; all.push(j); } }
    if (all.length < count * (all.some((j) => onHead[j]) ? CLOTH.fewOnHead : CLOTH.fewOf) && all.every((j) => may[j]) && across3(b.points, all) < CLOTH.speck) for (const j of all) { speck[j] = 1; thin[j] = 1; }
  }
  const beside = (i: number) => { for (let k = skin.start[i]; k < skin.start[i + 1]; k++) if (!thin[skin.to[k]]) return true; return false; };
  const edge = new Uint8Array(count);
  for (let i = 0; i < count; i++) if (thin[i] && beside(i)) edge[i] = 1;
  walk(cloth, [...edge.keys()].filter((i) => edge[i]), thin, reach);
  for (let i = 0; i < count; i++) if (speck[i] && reach[i] < CLOTH.byBody) edge[i] = 1;
  reach.fill(Infinity);
  // Above the hips what lies close on the body is worn, not hanging (a belt, a jacket).
  const snug = closeBy(b.points, (i) => !thin[i], CLOTH.snug), onScalp = closeBy(b.points, (i) => !thin[i] && onHead[i] === 1, CLOTH.snug);
  for (let i = 0; i < count; i++) if (thin[i] && (onHead[i] ? onScalp(i) : b.points[i * 3 + 1] > b.hips && snug(i))) edge[i] = 1;

  // Keep the pieces that hang far enough.
  const piece = new Int32Array(count).fill(-1), near3 = closeBy(b.points, (i) => !thin[i], CLOTH.touch);
  let kept = 0;
  for (let i = 0; i < count; i++) {
    if (!thin[i] || piece[i] !== -1) continue;
    const all = [i];
    piece[i] = -2;
    let head = 0, real = 0;
    for (let q = 0; q < all.length; q++) { const a = all[q]; head += onHead[a]; real += truly[a]; for (let k = cloth.start[a]; k < cloth.start[a + 1]; k++) { const j = cloth.to[k]; if (thin[j] && piece[j] === -1) { piece[j] = -2; all.push(j); } } }
    let held = all.filter((a) => edge[a]), against = held;
    if (held.length === 0 && across3(b.points, all) >= CLOTH.reach) {
      // Modelled on its own, just laid against the body: fastened where it touches it, near the top (a belt all over, a sash by its knot).
      against = all.filter((a) => near3(a));
      const top = against.reduce((m, a) => Math.max(m, b.points[a * 3 + 1]), -Infinity);
      held = against.filter((a) => b.points[a * 3 + 1] > top - CLOTH.belt);
    }
    walk(cloth, held, thin, reach);
    let far = 0;
    for (const a of all) if (reach[a] < Infinity) far = Math.max(far, reach[a]);
    // On the head only what hangs from one end: a patch of hair held all round its edge stays.
    const isHead = head * 2 > all.length, enough = isHead ? far >= CLOTH.reachOnHead && across3(b.points, against) < across3(b.points, all) * CLOTH.narrow : far >= CLOTH.reach;
    const id = enough && real * 2 > all.length ? kept++ : -3;
    for (const a of all) piece[a] = id;
  }
  if (kept === 0) return null;
  const kept1 = Uint8Array.from(piece, (x) => (x >= 0 ? 1 : 0)), loose = Float32Array.from(reach, (r, i) => (kept1[i] ? ramp(CLOTH.heldTo, CLOTH.freeFrom, r === Infinity ? 0 : r) : 0));
  // The net need only reach a little way in under what is held.
  const toLoose = new Float32Array(count).fill(Infinity);
  walk(cloth, [...loose.keys()].filter((i) => loose[i] > 0), kept1, toLoose);
  const on = Uint8Array.from(kept1, (k, i) => (k && toLoose[i] < CLOTH.spacing ? 1 : 0));

  // Points of the net: each time the place furthest from all those so far.
  const near = new Float32Array(count).fill(Infinity), whose = new Int32Array(count).fill(-1), spots: number[] = [];
  let next = -1, first = -1;
  for (let i = 0; i < count; i++) if (on[i] && reach[i] < Infinity && reach[i] > first) { first = reach[i]; next = i; }
  while (next >= 0 && spots.length < CLOTH.mostNodes) {
    walk(cloth, [next], on, near, whose, spots.length);
    spots.push(next);
    next = -1;
    let far: number = CLOTH.spacing;
    for (let i = 0; i < count; i++) if (on[i] && near[i] > far) { far = near[i]; next = i; }
  }

  const n = spots.length, nodes = new Float32Array(n * 3), free = new Float32Array(n), howFar = new Float32Array(n), members = new Float32Array(n), sum = Array.from({ length: n }, () => new Map<number, number>());
  for (let i = 0; i < count; i++) {
    const w = whose[i];
    if (w < 0) continue;
    members[w]++; free[w] += loose[i]; howFar[w] += reach[i] === Infinity ? 0 : reach[i];
    for (let k = 0; k < 3; k++) nodes[w * 3 + k] += b.points[i * 3 + k];
    for (let k = 0; k < 4; k++) if (b.weights[i * 4 + k] > 0) sum[w].set(b.bones[i * 4 + k], (sum[w].get(b.bones[i * 4 + k]) ?? 0) + b.weights[i * 4 + k]);
  }
  const bones = new Uint16Array(n * 4), weights = new Float32Array(n * 4);
  for (let w = 0; w < n; w++) {
    for (let k = 0; k < 3; k++) nodes[w * 3 + k] /= members[w];
    free[w] = free[w] / members[w] < 0.06 ? 0 : free[w] / members[w];
    howFar[w] /= members[w];
    const top = [...sum[w]].sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, 4), all = top.reduce((s, x) => s + x[1], 0);
    top.forEach(([bone, x], k) => { bones[w * 4 + k] = bone; weights[w * 4 + k] = x / all; });
  }

  const gap = new Float32Array(n).fill(Infinity);
  for (let i = 0; i < count; i++) if (!thin[i]) for (let w = 0; w < n; w++) {
    const x = b.points[i * 3] - nodes[w * 3], y = b.points[i * 3 + 1] - nodes[w * 3 + 1], z = b.points[i * 3 + 2] - nodes[w * 3 + 2];
    gap[w] = Math.min(gap[w], x * x + y * y + z * z);
  }
  for (let w = 0; w < n; w++) gap[w] = Math.sqrt(gap[w]);

  // Threads between neighbours, and lighter ones past them that keep it from crumpling.
  const next1 = Array.from({ length: n }, () => new Set<number>());
  for (let i = 0; i < count; i++) if (whose[i] >= 0) for (let k = cloth.start[i]; k < cloth.start[i + 1]; k++) { const a = whose[i], o = whose[cloth.to[k]]; if (o >= 0 && o !== a) { next1[a].add(o); next1[o].add(a); } }
  const threads: number[] = [], lengths: number[] = [], firm: number[] = [];
  const tie = (a: number, o: number, f: number) => { if (free[a] === 0 && free[o] === 0) return; threads.push(a, o); lengths.push(apart(nodes, a, o)); firm.push(f); };
  for (let a = 0; a < n; a++) for (const o of next1[a]) if (a < o) tie(a, o, 1);
  const taut = firm.length;
  for (let a = 0; a < n; a++) {
    const past = new Set<number>();
    for (const o of next1[a]) for (const q of next1[o]) if (q > a && !next1[a].has(q)) past.add(q);
    for (const q of past) tie(a, q, CLOTH.stiffness);
  }
  const toward = Uint16Array.from({ length: n }, (_, a) => { let best = a; if (free[a] > 0) for (const o of next1[a]) if (howFar[o] < howFar[best]) best = o; return best; });

  // What each point of the body moves with: the nearest few points of the net around its own.
  const ties = new Uint16Array(count * 4), tieWeights = new Float32Array(count * 4), P = b.points;
  for (let i = 0; i < count; i++) {
    const w = whose[i];
    if (w < 0) continue;
    const close = [w, ...next1[w]].map((o) => [o, Math.hypot(P[i * 3] - nodes[o * 3], P[i * 3 + 1] - nodes[o * 3 + 1], P[i * 3 + 2] - nodes[o * 3 + 2])] as const).sort((x, y) => x[1] - y[1]).slice(0, 4);
    const wide = CLOTH.spacing * 2.1, pull = close.map(([, d]) => Math.max(1e-4, 1 - d / wide) ** 2), all = pull.reduce((x, y) => x + y);
    close.forEach(([o], k) => { ties[i * 4 + k] = o; tieWeights[i * 4 + k] = pull[k] / all; });
  }
  return { nodes, free, reach: howFar, gap, toward, threads: Uint16Array.from(threads), lengths: Float32Array.from(lengths), firm: Float32Array.from(firm), taut, bones, weights, loose, ties, tieWeights };
}
