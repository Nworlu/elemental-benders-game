import { describe, expect, it } from "vitest";
import { CLOTH } from "./clothConfig";
import { findCloth } from "./clothNet";
import type { Body } from "./clothNet";

const BONES = ["mixamorigHips", "mixamorigSpine2", "mixamorigHead", "mixamorigLeftHand"];

/** A body put together from boxes, each made of small squares and tied to one bone. */
function build(boxes: { lo: [number, number, number]; hi: [number, number, number]; bone: number }[], hips = 1): Body {
  const points: number[] = [], corners: number[] = [], bones: number[] = [];
  const known = new Map<string, number>(), far = 0.02;
  const put = (p: number[], bone: number) => {
    const key = p.map((x) => x.toFixed(5)).join();
    let i = known.get(key);
    if (i === undefined) { i = points.length / 3; known.set(key, i); points.push(...p); bones.push(bone); }
    return i;
  };
  for (const { lo, hi, bone } of boxes) for (let axis = 0; axis < 3; axis++) for (const end of [0, 1]) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3, nu = Math.max(1, Math.round((hi[u] - lo[u]) / far)), nv = Math.max(1, Math.round((hi[v] - lo[v]) / far));
    const at = (i: number, j: number) => { const p = [0, 0, 0]; p[axis] = end ? hi[axis] : lo[axis]; p[u] = lo[u] + ((hi[u] - lo[u]) * i) / nu; p[v] = lo[v] + ((hi[v] - lo[v]) * j) / nv; return put(p, bone); };
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      corners.push(...(end ? [a, b, c, a, c, d] : [a, c, b, a, d, c])); // (facing out)
    }
  }
  const count = points.length / 3;
  return { hips, points: Float32Array.from(points), corners: Uint32Array.from(corners), boneNames: BONES, bones: Uint16Array.from({ length: count * 4 }, (_, k) => (k % 4 ? 0 : bones[k / 4])), weights: Float32Array.from({ length: count * 4 }, (_, k) => (k % 4 ? 0 : 1)) };
}
const TRUNK = { lo: [-0.15, 0.9, -0.1] as [number, number, number], hi: [0.15, 1.5, 0.1] as [number, number, number], bone: 0 };
/** A panel hanging from under the trunk, 1 cm thick and 40 cm long. */
const FLAP = { lo: [-0.1, 0.5, 0.08] as [number, number, number], hi: [0.1, 0.9, 0.09] as [number, number, number], bone: 0 };

describe("finding the loose cloth on a body", () => {
  it("finds none on a plain body", () => {
    expect(findCloth(build([TRUNK]))).toBeNull();
  });

  it("finds a thin panel that hangs, and leaves the body alone", () => {
    const body = build([TRUNK, FLAP]), net = findCloth(body)!;
    expect(net).not.toBeNull();
    for (let i = 0; i < net.loose.length; i++) if (body.points[i * 3 + 1] > 0.95) expect(net.loose[i]).toBe(0);
    let hem = 0;
    for (let i = 0; i < net.loose.length; i++) if (body.points[i * 3 + 1] < 0.55) { expect(net.loose[i]).toBeGreaterThan(0.95); hem++; }
    expect(hem).toBeGreaterThan(20);
  });

  it("holds it at the top and lets it hang free from there", () => {
    const net = findCloth(build([TRUNK, FLAP]))!;
    const high: number[] = [], low: number[] = [];
    net.free.forEach((f, i) => (net.nodes[i * 3 + 1] > 0.87 ? high : net.nodes[i * 3 + 1] < 0.7 ? low : []).push(f));
    expect(Math.max(...high)).toBeLessThan(0.3);
    expect(Math.min(...low)).toBeGreaterThan(0.9);
    // Every free point leads back, neighbour by neighbour, to where the cloth is held.
    net.free.forEach((f, i) => { if (f === 0) return; let at = i, steps = 0; while (net.toward[at] !== at && steps++ < 50) at = net.toward[at]; expect(net.reach[at]).toBeLessThan(CLOTH.freeFrom); });
  });

  it("ties every loose point of the body to the net, whole", () => {
    const net = findCloth(build([TRUNK, FLAP]))!;
    net.loose.forEach((l, i) => { if (l > 0) expect(net.tieWeights.slice(i * 4, i * 4 + 4).reduce((a, b) => a + b)).toBeCloseTo(1, 5); });
    for (let i = 0; i < net.free.length; i++) expect(net.weights.slice(i * 4, i * 4 + 4).reduce((a, b) => a + b)).toBeCloseTo(1, 5);
    expect(net.free.length).toBeLessThanOrEqual(CLOTH.mostNodes);
  });

  it("does not take a short edge, or a hand, for cloth", () => {
    expect(findCloth(build([TRUNK, { ...FLAP, lo: [-0.1, 0.84, 0.08] }]))).toBeNull(); // (a hem of 6 cm)
    expect(findCloth(build([TRUNK, { ...FLAP, bone: 3 }]))).toBeNull();
  });

  it("holds what is worn close above the hips", () => {
    const vest = { lo: [-0.1, 1.05, 0.11] as [number, number, number], hi: [0.1, 1.4, 0.12] as [number, number, number], bone: 0 };
    expect(findCloth(build([TRUNK, vest], 0.95))).toBeNull();
  });
});
