import { beforeEach, describe, expect, it } from "vitest";
import { CLOTH } from "./clothConfig";
import type { ClothNet } from "./clothNet";
import { Cloth, emptyPose } from "./clothSim";
import type { ClothPose } from "./clothSim";

const LINKS = 6, GAP = 0.06, TOP = 1;
/** A strip of cloth: one held point at the top and `LINKS` free ones hanging below it. */
function strip(): ClothNet {
  const n = LINKS + 1, seq = (f: (i: number) => number) => Float32Array.from({ length: n }, (_, i) => f(i));
  return {
    nodes: Float32Array.from({ length: n * 3 }, (_, k) => (k % 3 === 1 ? TOP - Math.floor(k / 3) * GAP : k % 3 === 2 ? 0.12 : 0)), free: seq((i) => (i === 0 ? 0 : 1)), reach: seq((i) => i * GAP), gap: seq(() => 0.03),
    toward: Uint16Array.from({ length: n }, (_, i) => Math.max(0, i - 1)), threads: Uint16Array.from({ length: LINKS * 2 }, (_, k) => Math.floor(k / 2) + (k % 2)), lengths: new Float32Array(LINKS).fill(GAP), firm: new Float32Array(LINKS).fill(1), taut: LINKS,
    bones: new Uint16Array(n * 4), weights: new Float32Array(n * 4), loose: new Float32Array(0), ties: new Uint16Array(0), tieWeights: new Float32Array(0),
  };
}
let net: ClothNet, pose: ClothPose, cloth: Cloth;
const RADII = Float32Array.from([0.07]);
/** Put the body at `x`, upright, its one limb down the middle behind the strip. */
function stand(x = 0, y = 0): void {
  for (let i = 0; i <= LINKS; i++) { pose.at.set([net.nodes[i * 3] + x, net.nodes[i * 3 + 1] + y, net.nodes[i * 3 + 2]], i * 3); pose.out.set([0, 0, 1], i * 3); pose.down.set([0, -1, 0], i * 3); }
  pose.limbs.set([x, 1 + y, 0, x, 0.5 + y, 0]);
  pose.feet.set([x, 0.1, 0, x, 0.1, x + 5, 0.1, 0, x + 5, 0.1]);
}
const tip = (axis: number) => cloth.x[LINKS * 3 + axis];
const FRAME = 1 / 60;
const wait = (seconds: number, each?: (t: number) => void) => { for (let t = 0; t < seconds; t += FRAME) { each?.(t); cloth.move(pose, FRAME); } };

beforeEach(() => { net = strip(); pose = emptyPose(LINKS + 1, 1); cloth = new Cloth(net, RADII); stand(); cloth.move(pose, FRAME); });

describe("loose cloth", () => {
  it("hangs much as it was drawn while the fighter stands still", () => {
    wait(4);
    for (let k = 0; k < cloth.x.length; k++) expect(Math.abs(cloth.x[k] - pose.at[k])).toBeLessThan(0.06);
  });

  it("trails behind a run, and swings back once it stops", () => {
    let x = 0;
    wait(1, () => stand((x += 5 * FRAME)));
    expect(tip(0)).toBeLessThan(x - 0.08);
    let furthest = -1;
    wait(0.5, () => { furthest = Math.max(furthest, tip(0) - x); });
    expect(furthest).toBeGreaterThan(0); // (past where it hangs, before it settles)
    wait(4);
    expect(Math.abs(tip(0) - x)).toBeLessThan(0.06);
  });

  it("lifts as the fighter falls", () => {
    let y = 2;
    stand(0, y); cloth.place(pose);
    wait(0.4, (t) => stand(0, (y -= 9.8 * t * FRAME)));
    expect(tip(1) - pose.at[LINKS * 3 + 1]).toBeGreaterThan(0.05);
  });

  it("keeps its threads near their length however hard it is thrown", () => {
    let x = 0, worst = 1;
    wait(3, (t) => { stand((x += (Math.floor(t * 4) % 2 ? 14 : -14) * FRAME)); for (let i = 1; i <= LINKS; i++) worst = Math.max(worst, Math.hypot(cloth.x[i * 3] - cloth.x[i * 3 - 3], cloth.x[i * 3 + 1] - cloth.x[i * 3 - 2], cloth.x[i * 3 + 2] - cloth.x[i * 3 - 1]) / GAP); });
    expect(worst).toBeLessThan(1.6);
    for (const v of cloth.x) expect(Number.isFinite(v)).toBe(true);
  });

  it("goes neither into the limb behind it, nor too far, nor through the floor", () => {
    pose.floor = TOP - LINKS * GAP - 0.02;
    let x = 0;
    wait(2, (t) => {
      stand((x += Math.sin(t * 9) * 9 * FRAME));
      for (let i = 1; i <= LINKS; i++) {
        const at = i * 3;
        // (measured where the limb was when it last moved)
        const off = Math.hypot(cloth.x[at] - (x - Math.sin(t * 9) * 9 * FRAME), cloth.x[at + 2]);
        if (t > 0) expect(off).toBeGreaterThan(RADII[0] - 0.005);
        expect(cloth.x[at + 1]).toBeGreaterThan(pose.floor - 1e-4);
      }
    });
    for (let i = 1; i <= LINKS; i++) expect(Math.hypot(...[0, 1, 2].map((k) => cloth.x[i * 3 + k] - pose.at[i * 3 + k]))).toBeLessThanOrEqual(CLOTH.mostStray + 0.02);
  });

  it("feels every foot that comes down, and a harder one more", () => {
    const stamp = (seconds: number) => {
      cloth = new Cloth(net, RADII); stand(); cloth.move(pose, FRAME); wait(2);
      const before = cloth.footfalls, still = tip(1);
      wait(0.15, () => { pose.feet[2] = 0.2; });
      wait(seconds, (t) => { pose.feet[2] = 0.2 * Math.max(0, 1 - (t + FRAME) / seconds); });
      let up = 0;
      wait(0.3, () => { pose.feet[2] = 0; up = Math.max(up, tip(1) - still, tip(2) - pose.at[LINKS * 3 + 2]); });
      expect(cloth.footfalls - before).toBe(1);
      return up;
    };
    const soft = stamp(0.5), hard = stamp(0.08);
    expect(hard).toBeGreaterThan(0.015);
    expect(hard).toBeGreaterThan(soft);
  });

  it("does not take standing, or a foot held up, for steps", () => {
    wait(2);
    expect(cloth.footfalls).toBe(0);
    wait(1, () => { pose.feet[2] = 0.4; });
    expect(cloth.footfalls).toBe(0);
  });

  it("moves the same at 30, 60 and 144 pictures a second", () => {
    const swung = [30, 60, 144].map((rate) => {
      cloth = new Cloth(net, RADII); stand(); cloth.move(pose, 1 / rate);
      for (let i = 1; i <= rate / 6; i++) { stand((4 * i) / rate); cloth.move(pose, 1 / rate); }
      return tip(0) - 4 / 6;
    });
    expect(swung[0]).toBeLessThan(-0.05);
    for (const s of swung) expect(Math.abs(s - swung[1])).toBeLessThan(0.005);
  });

  it("stands still while no time passes, and starts afresh where the fighter is put", () => {
    let x = 0;
    wait(0.5, () => stand((x += 5 * FRAME)));
    const held = tip(0);
    cloth.move(pose, 0); cloth.move(pose, 0);
    expect(tip(0)).toBe(held);
    stand(x + 8);
    cloth.move(pose, FRAME);
    expect(tip(0)).toBeCloseTo(x + 8, 5);
  });

  it("does not fly off after a long stall", () => {
    stand(0.3);
    cloth.move(pose, 2);
    expect(Math.abs(tip(0) - 0.3)).toBeLessThanOrEqual(CLOTH.mostStray);
    wait(3);
    expect(Math.abs(tip(0) - 0.3)).toBeLessThan(0.06);
  });
});
