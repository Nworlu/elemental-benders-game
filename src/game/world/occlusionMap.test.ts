import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { OCCLUSION, isSolid, noOcclusion } from "./occlusionMap";

const box = (material: THREE.Material | THREE.Material[]) => new THREE.Mesh(new THREE.BoxGeometry(), material);

describe("what darkens the ground", () => {
  it("is stone, wood and rock", () => {
    expect(isSolid(box(new THREE.MeshStandardMaterial()))).toBe(true);
  });

  it("is not cloth, leaves or roofs, which are single sheets", () => {
    expect(isSolid(box(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide })))).toBe(false);
    expect(isSolid(box([new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide })]))).toBe(false);
  });

  it("is not the sky, water, snow in the air, or a fighter", () => {
    expect(isSolid(box(new THREE.ShaderMaterial()))).toBe(false);
    expect(isSolid(box(new THREE.MeshToonMaterial()))).toBe(false);
    expect(isSolid(new THREE.Points())).toBe(false);
    expect(isSolid(new THREE.Group())).toBe(false);
  });
});

describe("the ground's ambient occlusion", () => {
  it("darkens nothing until it has been measured", () => {
    const none = noOcclusion();
    expect(none.uOccluded.value).toBe(0);
    for (const feet of none.uFeet.value) expect(feet.y).toBeGreaterThan(OCCLUSION.feet.height);
  });

  it("reaches further from what stands taller, and never goes black", () => {
    const { layers } = OCCLUSION;
    for (let i = 1; i < layers.length; i++) {
      expect(layers[i].height).toBeGreaterThan(layers[i - 1].height);
      expect(layers[i].reach).toBeGreaterThan(layers[i - 1].reach);
    }
    // (at the foot of a long wall half of what is near is wall)
    expect(layers.reduce((open, l) => open * (1 - l.depth / 2), 1)).toBeGreaterThan(0.3);
  });
});
