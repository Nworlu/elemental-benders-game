import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { patternMaterial } from "./arenaKit";

const COLOUR = "vec3 patternColor(vec2 p) { return vec3(0.5); }";
const ROUGHNESS = "float patternRoughness(vec2 p) { return 0.3; }";

/** The fragment shader three.js would build for a pattern, from its own standard one. */
function fragmentOf(pattern: string, opts?: Parameters<typeof patternMaterial>[1]): string {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
  const shader = { uniforms: {}, vertexShader, fragmentShader } as unknown as Parameters<THREE.Material["onBeforeCompile"]>[0];
  patternMaterial(pattern, opts).onBeforeCompile(shader, null as unknown as THREE.WebGLRenderer);
  return shader.fragmentShader;
}

describe("a floor's roughness map", () => {
  it("takes the place of the one roughness when the pattern draws one", () => {
    const shader = fragmentOf(`${COLOUR}\n${ROUGHNESS}`);
    const set = shader.indexOf("roughnessFactor = clamp(patternRoughness(");
    expect(set).toBeGreaterThan(shader.indexOf("#include <roughnessmap_fragment>"));
    // (before the light is worked out with it)
    expect(set).toBeLessThan(shader.indexOf("#include <lights_physical_fragment>"));
  });

  it("leaves a pattern without one as it was", () => {
    expect(fragmentOf(COLOUR)).not.toContain("patternRoughness");
  });
});

describe("a ground's ambient occlusion", () => {
  const JOINTS = "float patternOcclusion(vec2 p) { return 0.5; }";

  it("is worked into the light, after it is gathered and before it is added up", () => {
    const shader = fragmentOf(`${COLOUR}\n${JOINTS}`, { ground: true });
    const at = shader.indexOf("float open = groundOcclusion(");
    expect(at).toBeGreaterThan(shader.indexOf("#include <lights_fragment_end>"));
    expect(at).toBeLessThan(shader.indexOf("vec3 totalDiffuse"));
    expect(shader).toContain("open *= patternOcclusion(vPatternPos);");
  });

  it("is only for the ground, and does not share a program with the same pattern elsewhere", () => {
    expect(fragmentOf(COLOUR)).not.toContain("groundOcclusion");
    expect(patternMaterial(COLOUR, { ground: true }).customProgramCacheKey()).not.toBe(patternMaterial(COLOUR).customProgramCacheKey());
  });
});
