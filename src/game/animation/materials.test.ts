import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { TOON, addFill, patchShader, toToonMaterials, toonBands } from "./materials";

type Shader = Parameters<THREE.Material["onBeforeCompile"]>[0];
const compile = (m: THREE.Material): Shader => {
  const shader = { uniforms: {}, vertexShader: "", fragmentShader: "#include <common>\n#include <lights_toon_pars_fragment>\n#include <lights_fragment_begin>" } as Shader;
  m.onBeforeCompile(shader, null as unknown as THREE.WebGLRenderer);
  return shader;
};

describe("cel shading", () => {
  it("has three bands, from dark to fully lit, with hard edges", () => {
    const bands = toonBands();
    expect(bands.image.width).toBe(3);
    expect([...TOON.steps]).toEqual([...TOON.steps].sort((a, b) => a - b));
    expect(TOON.steps[2]).toBe(1);
    expect(bands.magFilter).toBe(THREE.NearestFilter);
  });

  it("repaints a model and keeps its colours and pictures", () => {
    const map = new THREE.Texture();
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), [
      new THREE.MeshStandardMaterial({ map, color: "#336699" }),
      new THREE.MeshBasicMaterial({ color: "#ffffff" }),
    ]);
    toToonMaterials(new THREE.Group().add(mesh));
    const [cloth, glow] = mesh.material as unknown as THREE.Material[];
    expect(cloth).toBeInstanceOf(THREE.MeshToonMaterial);
    expect((cloth as THREE.MeshToonMaterial).map).toBe(map);
    expect((cloth as THREE.MeshToonMaterial).color.getHexString()).toBe("336699");
    expect(glow).toBeInstanceOf(THREE.MeshBasicMaterial);
  });
});

describe("adding to a material's shader", () => {
  it("keeps what was there: a recolouring, then a light, then a rim", () => {
    const m = new THREE.MeshToonMaterial();
    m.onBeforeCompile = (s) => { s.fragmentShader += "|recolour"; };
    patchShader(m, "light", (s) => { s.fragmentShader += "|light"; });
    patchShader(m, "rim", (s) => { s.fragmentShader += "|rim"; });
    expect(compile(m).fragmentShader).toMatch(/\|recolour\|light\|rim$/);
  });

  it("replaces a patch of the same name instead of adding it twice", () => {
    const m = new THREE.MeshToonMaterial();
    patchShader(m, "rim", (s) => { s.fragmentShader += "|old"; });
    patchShader(m, "rim", (s) => { s.fragmentShader += "|new"; });
    expect(compile(m).fragmentShader).toMatch(/\|new$/);
    expect(compile(m).fragmentShader).not.toContain("|old");
  });

  it("does not let differently patched materials share a program", () => {
    const plain = new THREE.MeshToonMaterial(), lit = new THREE.MeshToonMaterial();
    addFill([lit]);
    expect(lit.customProgramCacheKey()).not.toBe(plain.customProgramCacheKey());
  });

  it("caps what a flash of fire close by can add, in the installed three.js", () => {
    const m = new THREE.MeshToonMaterial();
    addFill([m]);
    expect(compile(m).fragmentShader).toContain(`min(1.0, ${TOON.brightest.toFixed(2)} /`);
  });

  it("lights all of a fighter's materials from one colour", () => {
    const a = new THREE.MeshToonMaterial(), b = new THREE.MeshToonMaterial();
    const fill = addFill([a, b]);
    expect(compile(a).uniforms.uToonFill).toBe(fill);
    expect(compile(b).uniforms.uToonFill).toBe(fill);
    expect(compile(a).fragmentShader).toContain("irradiance += uToonFill");
  });
});
