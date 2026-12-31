// Ambient occlusion for the ground: how much of the light from all round is kept
// from a spot by what stands near it (the foot of a column, a step, a boulder).
//
// High graphics works this out for the whole picture, every frame (N8AO, in
// Lighting.tsx). This is for low graphics, and costs next to nothing: nothing in
// an arena moves, so it is measured once, from above, into one texture which the
// ground then reads. The fighters do move: each darkens the ground under their feet.

import * as THREE from "three";

export const OCCLUSION = {
  /** The square of ground measured: from -half to +half, in metres, and how many texels across. */
  half: 27,
  texels: 1024,
  /** What stands at each of these heights (m) darkens the ground out to `reach` (m) from it, by `depth` at most: a low step a little and close by, a wall further out. */
  layers: [{ height: 0.05, reach: 0.4, depth: 0.7 }, { height: 0.45, reach: 0.9, depth: 0.55 }, { height: 1.3, reach: 1.8, depth: 0.45 }],
  /** How much of it falls on sunlight too. (Only light from all round is really held back, but drawn shade shows everywhere.) */
  onSun: 0.6,
  /** Under a fighter's feet: how dark, how wide (m), and how high above the ground they no longer matter (m). */
  feet: { depth: 0.5, width: 0.34, height: 1.1 },
} as const;

/** The most fighters the ground darkens under. */
export const FEET = 2;

export type OcclusionUniforms = {
  uOcclusion: { value: THREE.Texture | null };
  /** 1 where the ground does this for itself, 0 where the whole picture is done (high graphics) or it is not measured yet. */
  uOccluded: { value: number };
  /** Each fighter's feet: x, height above the ground, z. */
  uFeet: { value: THREE.Vector3[] };
};

/** Nobody's feet: too high to darken anything. */
export const AWAY = 1e3;
export const noOcclusion = (): OcclusionUniforms => ({
  uOcclusion: { value: null }, uOccluded: { value: 0 }, uFeet: { value: Array.from({ length: FEET }, () => new THREE.Vector3(0, AWAY, 0)) },
});

/** For a ground's fragment shader: how much light reaches a spot of it (x and z in the world), 1 where nothing is near. */
export const OCCLUSION_GLSL = /* glsl */ `
  uniform sampler2D uOcclusion; uniform float uOccluded; uniform vec3 uFeet[${FEET}];
  float groundOcclusion(vec2 at) {
    if (uOccluded < 0.5) return 1.0;
    vec2 uv = at / ${(OCCLUSION.half * 2).toFixed(1)} + 0.5;
    float open = uv == clamp(uv, 0.0, 1.0) ? texture2D(uOcclusion, uv).r : 1.0;
    for (int i = 0; i < ${FEET}; i++) {
      float d = distance(at, uFeet[i].xz) / ${OCCLUSION.feet.width.toFixed(2)};
      open *= 1.0 - ${OCCLUSION.feet.depth.toFixed(2)} * exp(-d * d) * (1.0 - smoothstep(0.0, ${OCCLUSION.feet.height.toFixed(2)}, uFeet[i].y));
    }
    return open;
  }
`;

/**
 * Does it stand solid in the arena? Painted-on skies and water are not standard materials, and
 * cloth, leaves and roofs are single sheets drawn from both sides: none of those is measured.
 */
export function isSolid(o: THREE.Object3D): o is THREE.Mesh {
  if (!(o instanceof THREE.Mesh)) return false;
  const materials: THREE.Material[] = Array.isArray(o.material) ? o.material : [o.material];
  return materials.every((m) => m instanceof THREE.MeshStandardMaterial && m.side === THREE.FrontSide);
}

/** A layer no camera of the game looks at. */
const LAYER = 7;
/** Above everything that could stand over the ground. */
const SKYWARD = 80;

// Looking straight up from a height, a solid thing's surface is left once more than it is entered if (and only if) that
// spot is inside it. So: +1 for every face left, -1 for every face entered.
const INSIDE = () => new THREE.ShaderMaterial({
  vertexShader: `
    #include <common>
    void main() {
      #include <begin_vertex>
      #include <project_vertex>
    }`,
  fragmentShader: "uniform vec3 uLayer; void main() { gl_FragColor = vec4(gl_FrontFacing ? -uLayer : uLayer, 1.0); }",
  uniforms: { uLayer: { value: new THREE.Vector3() } },
  side: THREE.DoubleSide, forceSinglePass: true, depthTest: false, depthWrite: false,
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
});

const TAPS = 64;
// How much of a disc round each spot is taken up, for each height: points spread evenly over it (a sunflower's seeds), the near ones counting most.
const SPREAD = () => new THREE.ShaderMaterial({
  vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
  fragmentShader: /* glsl */ `
    uniform sampler2D uSolid; varying vec2 vUv;
    float taken(vec3 which, float reach) {
      float sum = 0.0, all = 0.0;
      for (int i = 0; i < ${TAPS}; i++) {
        float r = sqrt((float(i) + 0.5) / ${TAPS}.0), a = float(i) * 2.399963;
        float w = 1.0 - r * r;
        sum += w * clamp(dot(texture2D(uSolid, vUv + vec2(cos(a), sin(a)) * r * reach).rgb, which), 0.0, 1.0);
        all += w;
      }
      return sum / all;
    }
    void main() {
      float open = 1.0;
      ${OCCLUSION.layers.map((l, i) => `open *= 1.0 - ${l.depth.toFixed(2)} * taken(vec3(${[0, 1, 2].map((k) => (k === i ? "1.0" : "0.0")).join(", ")}), ${(l.reach / (OCCLUSION.half * 2)).toFixed(5)});`).join("\n      ")}
      gl_FragColor = vec4(vec3(open), 1.0);
    }`,
  uniforms: { uSolid: { value: null } }, depthTest: false, depthWrite: false,
});

/** Measure the ground under `arena` (part of `scene`). The caller disposes of the result. */
export function measureOcclusion(gl: THREE.WebGLRenderer, scene: THREE.Scene, arena: THREE.Object3D): THREE.WebGLRenderTarget {
  const { half, texels, layers } = OCCLUSION;
  const solid = new THREE.WebGLRenderTarget(texels, texels, { type: THREE.HalfFloatType, depthBuffer: false });
  const result = new THREE.WebGLRenderTarget(texels, texels, { depthBuffer: false });
  const inside = INSIDE(), spread = SPREAD();
  const page = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), spread);
  page.frustumCulled = false;
  const marked: THREE.Object3D[] = [];
  arena.traverseVisible((o) => { if (isSolid(o)) { o.layers.enable(LAYER); marked.push(o); } });
  // From below, looking up, with x to the right: z then runs down the picture's v, as `at` is read in groundOcclusion.
  const camera = new THREE.OrthographicCamera(-half, half, half, -half, 0, SKYWARD);
  camera.up.set(0, 0, 1);
  camera.layers.set(LAYER);

  const was = { target: gl.getRenderTarget(), autoClear: gl.autoClear, override: scene.overrideMaterial, background: scene.background, colour: gl.getClearColor(new THREE.Color()), alpha: gl.getClearAlpha() };
  gl.setRenderTarget(solid);
  gl.setClearColor(0, 0);
  gl.clear();
  gl.autoClear = false;
  scene.background = null;
  scene.overrideMaterial = inside;
  layers.forEach((l, i) => {
    camera.position.set(0, l.height, 0);
    camera.lookAt(0, l.height + 1, 0);
    camera.updateMatrixWorld();
    inside.uniforms.uLayer.value.set(i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0);
    inside.uniformsNeedUpdate = true;
    gl.render(scene, camera);
  });
  scene.overrideMaterial = was.override;
  scene.background = was.background;
  spread.uniforms.uSolid.value = solid.texture;
  gl.setRenderTarget(result);
  gl.render(page, new THREE.Camera());
  gl.setRenderTarget(was.target);
  gl.setClearColor(was.colour, was.alpha);
  gl.autoClear = was.autoClear;

  for (const o of marked) o.layers.disable(LAYER);
  solid.dispose(); inside.dispose(); spread.dispose(); page.geometry.dispose();
  return result;
}
