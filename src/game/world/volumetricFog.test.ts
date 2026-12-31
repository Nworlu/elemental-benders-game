import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ARENAS } from "./arenas";
import { MIRROR } from "./planarReflection";
import { FOG, VolumetricFog, litLamps, mistNoise, newWake, seenThrough, trailWake } from "./volumetricFog";

describe("the mist of the arenas", () => {
  const FIGHT = 8, ACROSS = 25, CHEST = 1.2;

  it("never hides a fighter", () => {
    for (const a of ARENAS) expect(seenThrough(a.mist, FIGHT, CHEST), a.id).toBeGreaterThan(0.7);
  });

  it("leaves what stands above it clear across the whole arena", () => {
    for (const a of ARENAS) expect(seenThrough(a.mist, ACROSS, 5), a.id).toBeGreaterThan(0.75);
  });

  it("lies on the ground, and thickest outside the fight", () => {
    for (const a of ARENAS) {
      expect(seenThrough(a.mist, FIGHT, 0), a.id).toBeLessThan(seenThrough(a.mist, FIGHT, 2));
      expect(a.mist.banks[0], a.id).toBeGreaterThanOrEqual(16);
      expect(a.mist.banks[1], a.id).toBeGreaterThan(1);
    }
  });
});

describe("the noise it is torn by", () => {
  const N = 16, noise = mistNoise(N), at = (x: number, y: number, z: number) => noise[((z + N) % N) * N * N + ((y + N) % N) * N + ((x + N) % N)];

  it("is the same every time", () => {
    expect(mistNoise(N)).toEqual(noise);
  });

  it("has both thick and thin places", () => {
    expect(Math.min(...noise)).toBeLessThan(80);
    expect(Math.max(...noise)).toBeGreaterThan(175);
  });

  it("goes on without a seam past every face", () => {
    const step = (dx: number, dy: number, dz: number, over: boolean) => {
      let sum = 0;
      for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) {
        const e = over ? N - 1 : N / 2 - 1; // (across the face, or in the middle where cells meet as well)
        const p: [number, number, number] = dx ? [e, a, b] : dy ? [a, e, b] : [a, b, e];
        sum += Math.abs(at(p[0] + dx, p[1] + dy, p[2] + dz) - at(...p));
      }
      return sum / (N * N);
    };
    for (const [x, y, z] of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) expect(step(x, y, z, true)).toBeLessThan(step(x, y, z, false) * 1.5);
  });
});

describe("the way a fighter parts it", () => {
  it("trails behind a run, and closes once they stand still", () => {
    const wake = newWake();
    for (let t = 0; t <= 60; t++) trailWake(wake, { x: (t / 60) * 6, y: 0, z: 0 }, 1 / 60);
    const behind = wake.head.x - wake.tail.x;
    expect(behind).toBeGreaterThan(1.5);
    expect(behind).toBeLessThan(6 * FOG.body.closes + 0.1);
    for (let t = 0; t < 180; t++) trailWake(wake, { x: 6, y: 0, z: 0 }, 1 / 60);
    expect(wake.head.x - wake.tail.x).toBeLessThan(0.05);
  });

  it("closes as fast whatever the frame rate", () => {
    const run = (fps: number) => {
      const wake = newWake();
      trailWake(wake, { x: 0, y: 0, z: 0 }, 1 / fps);
      for (let t = 0; t < fps / 2; t++) trailWake(wake, { x: 3, y: 0, z: 0 }, 1 / fps);
      return wake.tail.x;
    };
    expect(run(30)).toBeCloseTo(run(120), 5);
  });

  it("does not stretch across the arena when a fighter is gone and comes back elsewhere", () => {
    const wake = newWake();
    trailWake(wake, { x: 0, y: 0, z: 0 }, 1 / 60);
    trailWake(wake, undefined, 1 / 60);
    expect(wake.here).toBe(false);
    trailWake(wake, { x: 12, y: 0, z: 5 }, 1 / 60);
    expect(wake.tail).toEqual(wake.head);
  });
});

describe("the lamps that light it", () => {
  const lamp = (intensity: number, visible = true) => { const l = new THREE.PointLight("#fff", intensity); l.visible = visible; return l; };

  it("are the brightest that are lit", () => {
    const [dim, out, bright, hidden, mid] = [lamp(2), lamp(0), lamp(90), lamp(50, false), lamp(18)];
    expect(litLamps([dim, out, bright, hidden, mid], 2)).toEqual([bright, mid]);
    expect(litLamps([dim, out, hidden], FOG.lamps)).toEqual([dim]);
  });
});

describe("the veil", () => {
  it("is laid over the scenery and the pools, before anything bent, and is not in the mirror", () => {
    const fog = new VolumetricFog(ARENAS[0]);
    expect(fog.veil.renderOrder).toBeGreaterThan(1);
    expect(fog.veil.renderOrder).toBeLessThan(2);
    expect(fog.veil.layers.mask).toBe(1 << MIRROR.hidden);
    fog.dispose();
  });
});
