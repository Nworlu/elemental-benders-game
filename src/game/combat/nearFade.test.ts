import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { clearOfCamera, clearStone } from "./nearFade";

describe("keeping the camera's view clear", () => {
  it("runs the effect's own shader first, then thins it out near the camera", () => {
    const out = clearOfCamera("uniform float a;\nvoid main() { gl_FragColor = vec4(a); }");
    expect(out).toContain("void drawEffect() { gl_FragColor = vec4(a); }");
    expect(out.match(/void main\(\)/g)).toHaveLength(1);
    expect(out.indexOf("drawEffect();")).toBeLessThan(out.indexOf("gl_FragColor.a *="));
  });
  it("lets fire hide a part of what is behind it, so stacked flames stop at a colour", () => {
    expect(clearOfCamera("void main() {}", true)).toMatch(/gl_FragColor\.rgb \* gl_FragColor\.a, gl_FragColor\.a \* 0\.6/);
    expect(clearOfCamera("void main() {}")).not.toContain("gl_FragColor.rgb");
  });
  it("says so when a shader has no main to wrap", () => {
    expect(() => clearOfCamera("void other() {}")).toThrow();
  });
  it("finds the place in three's own shader where solid stone is cut away", () => {
    const m = clearStone(new THREE.MeshStandardMaterial());
    const shader = { fragmentShader: THREE.ShaderLib.standard.fragmentShader } as Parameters<typeof m.onBeforeCompile>[0];
    m.onBeforeCompile(shader, null as unknown as THREE.WebGLRenderer);
    expect(shader.fragmentShader).toContain("float kept");
  });
});
