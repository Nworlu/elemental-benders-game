import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { FIRE_SLASH, emberShape, fireGlow, fireProgress, progressAt, progressOf, strikeEmbers, whipped } from "./fireSlash";
import type { EmberShape } from "./fireSlash";

const D = FIRE_SLASH.durationMs, W = FIRE_SLASH.whipShare;
const DOWN = new THREE.Vector3(0, -1, 0);
const shape = (): EmberShape => ({ at: new THREE.Vector3(), going: new THREE.Vector3(), heat: 0 });

describe("the fire of a slash", () => {
  it("runs from 0 to 1 over about 0.22 s, whatever the frame rate, and stays within them", () => {
    expect(D).toBeCloseTo(220, -1);
    expect(fireProgress(-50)).toBe(0);
    expect(fireProgress(D / 2)).toBeCloseTo(0.5, 5);
    expect(fireProgress(D * 3)).toBe(1);
  });
  it("whips from its tail to its tip, quick off the mark, before any of it burns off", () => {
    expect(whipped(0)).toBe(0);
    expect(whipped(W / 2)).toBeGreaterThan(0.5);
    expect(whipped(W)).toBe(1);
    expect(whipped(1)).toBe(1);
    for (const u of [0, 0.2, 0.5, 0.9, 1]) expect(whipped(progressAt(u))).toBeCloseTo(u, 5);
  });
  it("a shot's crescent opens, flies whole, and goes on from there to burn away", () => {
    expect(progressOf({ swipe: 0, burn: 0 })).toBe(0);
    expect(progressOf({ swipe: 1, burn: 0 })).toBeCloseTo(W, 5);
    expect(progressOf({ swipe: 1, burn: 0.5 })).toBeCloseTo(W + (1 - W) / 2, 5);
    expect(progressOf({ swipe: 1, burn: 1 })).toBe(1);
  });
});

describe("its embers", () => {
  const embers = strikeEmbers(3.7, FIRE_SLASH.embers.count, D);
  it("are 15 to 20, the same for the same seed, struck off all along it as the streak goes by", () => {
    expect(embers.length).toBeGreaterThanOrEqual(15);
    expect(embers.length).toBeLessThanOrEqual(20);
    expect(strikeEmbers(3.7, embers.length, D)).toEqual(embers);
    expect(strikeEmbers(9.1, embers.length, D)).not.toEqual(embers);
    for (const e of embers) expect(whipped(e.bornMs / D)).toBeCloseTo(e.u, 5);
  });
  it("fly off along the arc, the way it was whipped, and outward", () => {
    const out = shape();
    for (const e of embers) {
      expect(emberShape(e, e.bornMs + 1, 2.6, 1.4, DOWN, out)).toBe(true);
      const a = (e.u - 0.5) * 2.6;
      const tangent = new THREE.Vector3(-Math.sin(a), Math.cos(a), 0), away = new THREE.Vector3(Math.cos(a), Math.sin(a), 0);
      expect(out.going.dot(tangent)).toBeGreaterThan(FIRE_SLASH.embers.along[0] * 0.9);
      expect(out.going.dot(tangent)).toBeGreaterThan(out.going.dot(away));
      expect(out.going.dot(away)).toBeGreaterThan(0);
    }
  });
  it("cool all the way out over 0.4 s, and are nowhere before or after", () => {
    const e = embers[5], out = shape();
    expect(emberShape(e, e.bornMs - 1, 2.6, 1.4, DOWN, out)).toBe(false);
    let last = 2;
    for (let t = 0; t < 400; t += 10) {
      expect(emberShape(e, e.bornMs + t, 2.6, 1.4, DOWN, out)).toBe(true);
      expect(out.heat).toBeLessThan(last);
      last = out.heat;
    }
    expect(last).toBeLessThan(0.05);
    expect(emberShape(e, e.bornMs + 400, 2.6, 1.4, DOWN, out)).toBe(false);
  });
  it("fall the way down is, however the slash is turned", () => {
    const e = embers[2], level = shape(), falling = shape(), sideways = new THREE.Vector3(0, 0, 1);
    emberShape(e, e.bornMs + 300, 2.6, 1.4, new THREE.Vector3(), level);
    emberShape(e, e.bornMs + 300, 2.6, 1.4, sideways, falling);
    expect(falling.at.clone().sub(level.at).dot(sideways)).toBeGreaterThan(0.1);
  });
});

describe("its light", () => {
  it("jumps up with the streak, flickers, and is out soon after the slash", () => {
    expect(fireGlow(0)).toBe(0);
    expect(fireGlow(FIRE_SLASH.light.riseMs)).toBeGreaterThan(0.5);
    let turns = 0, was = 0, went = 0;
    for (let t = 5; t < D + FIRE_SLASH.light.lingerMs; t += 5) {
      const now = fireGlow(t);
      expect(now).toBeGreaterThanOrEqual(0);
      expect(now).toBeLessThanOrEqual(1);
      const goes = Math.sign(now - was);
      if (goes !== 0 && went !== 0 && goes !== went) turns++;
      if (goes !== 0) went = goes;
      was = now;
    }
    expect(turns).toBeGreaterThanOrEqual(2);
    expect(fireGlow(D + FIRE_SLASH.light.lingerMs)).toBe(0);
  });
});
