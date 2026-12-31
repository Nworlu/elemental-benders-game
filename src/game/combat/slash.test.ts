import { beforeEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import { FIRE_SLASH } from "./fireSlash";
import {
  SLASH, SLASH_COUNT, clearSlashes, createArc, createLimbPath, cutSlash, fitArc, followLimb, leanSide, leanToCamera, leaveSlash, noteStrikePlane, shotPlane, shotShape, slashShape, slashes,
} from "./slash";
import type { SlashShape, Strike } from "./slash";

const FORWARD = new THREE.Vector3(0, 0, -1);
/** A limb swung level round its joint from `from` to `to` (radians), `r` metres long. */
function swung(from: number, to: number, r = 0.9, steps = 8) {
  const path = createLimbPath();
  for (let i = 0; i <= steps; i++) {
    const a = from + ((to - from) * i) / steps;
    followLimb(path, 1, Math.cos(a) * r, 0, Math.sin(a) * r);
  }
  return path;
}
/** A fist driven straight out from the shoulder. */
function driven(from = 0.2, to = 0.7, steps = 6) {
  const path = createLimbPath();
  for (let i = 0; i <= steps; i++) followLimb(path, 1, 0.05, -0.05, -(from + ((to - from) * i) / steps));
  return path;
}
const strike = (o: Partial<Strike> = {}): Strike => ({
  owner: "a", seq: 1, elem: 0, heavy: false, range: 1.6, landsInMs: 60, joint: { x: 0, y: 1, z: 0 }, limb: { x: 0, y: 1, z: -0.7 }, ...o,
});

beforeEach(clearSlashes);

describe("the arc of a strike", () => {
  it("lies in the plane the limb swung in, and is swept the way it went", () => {
    const arc = createArc();
    expect(fitArc(swung(0, -1.6), FORWARD, 1, arc)).toBe(true);
    expect(arc.swing).toBe(true);
    expect(Math.abs(arc.normal.y)).toBeCloseTo(1, 5);
    // (the end of the arc is past the limb, on the same circle, the way it was going)
    const end = arc.mid.clone().applyAxisAngle(arc.normal, arc.sweep / 2);
    const limb = new THREE.Vector3(Math.cos(-1.6), 0, Math.sin(-1.6));
    expect(end.angleTo(limb)).toBeCloseTo(SLASH.runOn, 5);
    expect(new THREE.Vector3().crossVectors(limb, end).dot(arc.normal)).toBeGreaterThan(0);
  });
  it("has three directions at right angles, whatever the strike", () => {
    for (const path of [swung(0, -1.6), swung(2, 0.4, 0.6), driven()]) {
      for (const side of [-1, 0, 1]) {
        const arc = createArc();
        expect(fitArc(path, FORWARD, side, arc)).toBe(true);
        for (const v of [arc.normal, arc.mid, arc.along]) expect(v.length()).toBeCloseTo(1, 5);
        expect(arc.normal.dot(arc.mid)).toBeCloseTo(0, 5);
        expect(arc.normal.dot(arc.along)).toBeCloseTo(0, 5);
        expect(arc.mid.dot(arc.along)).toBeCloseTo(0, 5);
        expect(new THREE.Vector3().crossVectors(arc.mid, arc.along).dot(arc.normal)).toBeCloseTo(1, 5); // (right-handed: a true turn, not a mirror)
      }
    }
  });
  it("never covers less than a crescent or as much as a ring", () => {
    const arc = createArc();
    fitArc(swung(0, -0.5), FORWARD, 1, arc);
    expect(arc.sweep).toBe(SLASH.minArc);
    fitArc(swung(0, -3), FORWARD, 1, arc);
    expect(arc.sweep).toBeGreaterThan(SLASH.minArc);
    expect(arc.sweep).toBeLessThanOrEqual(SLASH.maxArc);
    expect(SLASH.maxArc).toBeLessThan(Math.PI * 2);
  });
  it("opens ahead of the fist for a straight punch, tipped opposite ways for the two hands", () => {
    const right = createArc(), left = createArc();
    fitArc(driven(), FORWARD, 1, right);
    fitArc(driven(), FORWARD, -1, left);
    expect(right.swing).toBe(false);
    expect(right.mid.dot(FORWARD)).toBeCloseTo(1, 5);
    expect(right.along.x).toBeCloseTo(-left.along.x, 5); // (swept from opposite sides)
    expect(right.along.y).toBeCloseTo(left.along.y, 5);
    expect(Math.abs(right.along.y)).toBeGreaterThan(0.3);
  });
  it("waits until the limb has moved", () => {
    const path = createLimbPath();
    followLimb(path, 1, 0, 0, -0.5);
    expect(fitArc(path, FORWARD, 1, createArc())).toBe(false);
    followLimb(path, 1, 0, 0.001, -0.5);
    expect(fitArc(path, FORWARD, 1, createArc())).toBe(false);
  });
  it("starts a new path with each action, and keeps the newest of a long one", () => {
    const path = swung(0, -1, 0.9, 60);
    expect(path.used).toBe(path.points.length);
    expect(path.points[path.used - 1].x).toBeCloseTo(Math.cos(-1) * 0.9, 5);
    followLimb(path, 2, 1, 0, 0);
    expect(path.used).toBe(1);
  });
});

describe("slashes", () => {
  it("one strike cuts one slash, which follows the limb until the blow lands", () => {
    const arc = createArc();
    fitArc(swung(0, -1.6), FORWARD, 1, arc);
    const a = cutSlash(1000, arc, strike());
    const b = cutSlash(1016, arc, strike({ joint: { x: 0.2, y: 1, z: 0 } }));
    expect(b).toBe(a);
    expect(a.bornAt).toBe(1000);
    expect(a.x).toBe(0.2);
    expect(slashes.filter((s) => s.alive)).toHaveLength(1);
    cutSlash(1032, arc, strike({ seq: 2 }));
    expect(slashes.filter((s) => s.alive)).toHaveLength(2);
  });
  it("a heavy blow's is bigger, wider and lasts longer", () => {
    const arc = createArc();
    fitArc(swung(0, -1.6), FORWARD, 1, arc);
    const light = { ...cutSlash(0, arc, strike({ elem: 1 })) }, heavy = cutSlash(0, arc, strike({ elem: 1, seq: 2, heavy: true }));
    expect(heavy.radius).toBeGreaterThan(light.radius);
    expect(heavy.width).toBeGreaterThan(light.width);
    expect(heavy.burnMs).toBeGreaterThan(light.burnMs);
  });
  it("one of fire always takes the same quick time, and whips just as the blow lands", () => {
    const arc = createArc(), out: SlashShape = { swipe: 0, burn: 0 };
    fitArc(swung(0, -1.6), FORWARD, 1, arc);
    for (const [seq, landsInMs, heavy] of [[1, 20, false], [2, 60, true], [3, 200, false]] as const) {
      const s = cutSlash(1000, arc, strike({ seq, landsInMs, heavy })), ends = s.bornAt + FIRE_SLASH.durationMs;
      expect(s.bornAt).toBeGreaterThanOrEqual(1000);
      expect(slashShape(s, ends - 1 - s.bornAt, out)).toBe(true);
      expect(slashShape(s, ends - s.bornAt, out)).toBe(false);
      // Given the time, it is under way when the blow lands and whole soon after.
      const lands = 1000 + landsInMs;
      slashShape(s, lands - s.bornAt, out);
      expect(out.swipe).toBeGreaterThan(0);
      if (landsInMs >= 60) { expect(out.swipe).toBeLessThan(1); expect(s.bornAt + s.sweepMs).toBeCloseTo(Math.max(lands + FIRE_SLASH.followMs, 1000 + s.sweepMs), 5); }
    }
  });
  it("sweeps from nothing to whole, then wears away to nothing", () => {
    const s = { sweepMs: 100, burnMs: 200 }, out: SlashShape = { swipe: 0, burn: 0 };
    expect(slashShape(s, 0, out)).toBe(true);
    expect(out).toEqual({ swipe: 0, burn: 0 });
    let swipe = 0, burn = 0;
    for (let age = 0; age < 100 + SLASH.holdMs + 200; age += 5) {
      expect(slashShape(s, age, out)).toBe(true);
      expect(out.swipe).toBeGreaterThanOrEqual(swipe);
      expect(out.burn).toBeGreaterThanOrEqual(burn);
      if (out.burn > 0) expect(out.swipe).toBe(1); // (nothing is worn away before it is all there)
      swipe = out.swipe; burn = out.burn;
    }
    expect(slashShape(s, 100 + SLASH.holdMs + 200, out)).toBe(false);
  });
  it("what a shot leaves behind is whole and already wearing away", () => {
    const arc = createArc();
    leaveSlash(1000, { ...cutSlash(0, arc, strike()), elem: 3 });
    const left = slashes.find((s) => s.alive && s.elem === 3)!;
    const out: SlashShape = { swipe: 0, burn: 0 };
    slashShape(left, 1050 - left.bornAt, out);
    expect(out.swipe).toBe(1);
    expect(out.burn).toBeGreaterThan(0);
  });
  it("the oldest gives way when all are in use, and clearing leaves none", () => {
    const arc = createArc();
    for (let i = 0; i <= SLASH_COUNT; i++) cutSlash(i, arc, strike({ seq: i }));
    expect(slashes.some((s) => s.seq === 0)).toBe(false);
    clearSlashes();
    expect(slashes.some((s) => s.alive)).toBe(false);
  });
});

describe("a shot's crescent", () => {
  it("opens as it leaves the hand and is whole until the end of its flight", () => {
    const out: SlashShape = { swipe: 0, burn: 0 };
    shotShape(0, 850, out);
    expect(out).toEqual({ swipe: 0, burn: 0 });
    shotShape(400, 850, out);
    expect(out).toEqual({ swipe: 1, burn: 0 });
    shotShape(840, 850, out);
    expect(out.burn).toBeGreaterThan(0);
  });
  it("flies in the plane of the strike that threw it, square to the way it goes", () => {
    const n = new THREE.Vector3();
    noteStrikePlane("a", new THREE.Vector3(1, 1, 0).normalize());
    shotPlane("a", FORWARD, n);
    expect(n.x).toBeCloseTo(n.y, 5);
    expect(n.dot(FORWARD)).toBeCloseTo(0, 5);
    const flat = shotPlane("nobody", FORWARD, new THREE.Vector3());
    expect(flat.y).toBeCloseTo(1, 5);
  });
  it("lies level when the strike swung straight across its way (no plane to share), even thrown straight up", () => {
    noteStrikePlane("a", FORWARD.clone());
    expect(shotPlane("a", FORWARD, new THREE.Vector3()).y).toBeCloseTo(1, 5);
    const up = shotPlane("nobody", new THREE.Vector3(0, 1, 0), new THREE.Vector3());
    expect(up.length()).toBeCloseTo(1, 5);
    expect(up.y).toBeCloseTo(0, 5);
  });
  it("leans its face to a camera that would see it edge on, and no further than it must", () => {
    const behind = (y: number) => new THREE.Vector3(0, y, 0).addScaledVector(FORWARD, -1).normalize();
    const shown = (normal: THREE.Vector3, toCamera: THREE.Vector3) => {
      const n = normal.clone(), mid = FORWARD.clone();
      leanToCamera(n, mid, toCamera, leanSide(n, mid, toCamera));
      expect(n.length()).toBeCloseTo(1, 5);
      expect(n.dot(mid)).toBeCloseTo(0, 5);
      return { face: Math.abs(n.dot(toCamera)), turned: n.angleTo(normal) };
    };
    const UP = new THREE.Vector3(0, 1, 0);
    // From behind and a little above, a level crescent is a line until it leans.
    expect(shown(UP, behind(0.25)).face).toBeCloseTo(SLASH.shotFace, 4);
    // It never goes over further than it may, not even seen exactly edge on.
    expect(shown(UP, behind(0)).turned).toBeLessThanOrEqual(SLASH.shotLean + 1e-6);
    expect(shown(UP, behind(0)).face).toBeGreaterThan(0.5);
    // One seen from above shows its face already.
    expect(shown(UP, behind(3)).turned).toBeCloseTo(0, 5);
  });
});
