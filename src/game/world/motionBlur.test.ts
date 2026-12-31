import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { BLUR, isCut, leapt, seenMeshes, shutterShare, worldShare } from "./motionBlur";

const FRAME = 1000 / 60;
const eye = (x: number, turn = 0) => new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(turn)).setPosition(x, 1, 0);

describe("how much of a movement is seen", () => {
  it("is as long a streak on a fast screen as on a slow one", () => {
    const speed = 12; // m/s
    const streak = (gap: number) => speed * (gap / 1000) * shutterShare(gap);
    expect(streak(1000 / 60)).toBeCloseTo(streak(1000 / 30), 6);
    expect(streak(1000 / 60)).toBeCloseTo((speed * BLUR.shutterMs) / 1000, 6);
  });
  it("never shows more than what moved between two pictures", () => {
    expect(shutterShare(1000 / 240)).toBe(1);
  });
  it("is nothing after the game was held up, or for the first picture", () => {
    expect(shutterShare(400)).toBe(0);
    expect(shutterShare(Infinity)).toBe(0);
    expect(shutterShare(0)).toBe(0);
  });
  it("leaves the arena sharp while the camera shakes from a blow", () => {
    expect(worldShare(0)).toBe(BLUR.world);
    expect(worldShare(BLUR.steady)).toBe(0);
    expect(worldShare(1)).toBe(0);
  });
});

describe("cuts", () => {
  it("a camera that follows or turns quickly is moving", () => {
    expect(isCut(eye(0), eye(0.5), FRAME)).toBe(false); // (30 m/s: beside a dash)
    expect(isCut(eye(0, 0), eye(0, 12), FRAME)).toBe(false); // (a flick of the stick)
  });
  it("one that is suddenly elsewhere, or looks elsewhere, has cut", () => {
    expect(isCut(eye(0), eye(3), FRAME)).toBe(true);
    expect(isCut(eye(0, 0), eye(0, 60), FRAME)).toBe(true);
  });
  it("a fighter put back at the start has not moved there; one dashing has", () => {
    const at = (x: number) => new THREE.Matrix4().setPosition(x, 0, 0).elements;
    expect(leapt(at(0), at(6), FRAME)).toBe(true);
    expect(leapt(at(0), at(28 * (FRAME / 1000)), FRAME)).toBe(false);
  });
});

describe("what is blurred of a fighter", () => {
  it("is what shows of the body and its gear, not the ink line or what is hidden", () => {
    const model = new THREE.Group(), body = new THREE.Mesh(), plate = new THREE.Mesh(), ink = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial());
    plate.visible = false;
    body.add(ink); model.add(body, plate);
    expect(seenMeshes(model, [])).toEqual([body]);
  });
});
