// How the fighters are painted: like drawn characters, in flat bands of light
// (cel shading), not with the soft shading of the arena round them.

import * as THREE from "three";

/** The bands, from the side turned away from the sun to the side it falls on: how much of its light each one gets. */
export const TOON = {
  steps: [0.5, 0.78, 1],
  /** Light from all round, as a share of the arena's ambient light: a toon material takes none of the bounced light the arena is lit by. */
  fill: 2.4,
  /** The most any one light gives (the strongest sun is 2.2). A band takes its whole share however far it is turned away, so a burst of fire at arm's length would wash the fighter out to one flat colour. */
  brightest: 2.2,
} as const;

let bands: THREE.DataTexture | null = null;
/** The gradient map of the bands: hard edges between them. One for every fighter. */
export function toonBands(): THREE.DataTexture {
  if (!bands) {
    bands = new THREE.DataTexture(new Uint8Array(TOON.steps.map((k) => Math.round(k * 255))), TOON.steps.length, 1, THREE.RedFormat);
    bands.minFilter = bands.magFilter = THREE.NearestFilter;
    bands.generateMipmaps = false;
    bands.needsUpdate = true;
  }
  return bands;
}

type Shaded = THREE.MeshPhongMaterial | THREE.MeshLambertMaterial | THREE.MeshStandardMaterial;
const shaded = (m: THREE.Material): m is Shaded =>
  m instanceof THREE.MeshPhongMaterial || m instanceof THREE.MeshLambertMaterial || m instanceof THREE.MeshStandardMaterial;

/** Repaint a model's materials in bands, keeping their textures and colours. Each mesh gets its own copies. */
export function toToonMaterials(object: THREE.Object3D): void {
  object.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const swap = (m: THREE.Material): THREE.Material => {
      if (!shaded(m)) return m;
      if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
      return new THREE.MeshToonMaterial({
        name: m.name, color: m.color, map: m.map, normalMap: m.normalMap ?? null, gradientMap: toonBands(),
        transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest, side: m.side,
      });
    };
    o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
  });
}

type Shader = Parameters<THREE.Material["onBeforeCompile"]>[0];
type Patches = Map<string, (shader: Shader) => void>;
const patched = new WeakMap<THREE.Material, Patches>();

/**
 * Add something to a material's shader, after whatever has been added to it
 * already (a recolouring, a rim). The same `name` again takes the place of the last.
 */
export function patchShader(m: THREE.Material, name: string, patch: (shader: Shader) => void): void {
  let patches = patched.get(m);
  if (!patches) {
    const own: Patches = (patches = new Map());
    patched.set(m, own);
    const before = m.onBeforeCompile, key = Object.hasOwn(m, "customProgramCacheKey") ? m.customProgramCacheKey() : "";
    m.onBeforeCompile = (shader, renderer) => {
      before.call(m, shader, renderer);
      for (const add of own.values()) add(shader);
    };
    m.customProgramCacheKey = () => [key, ...own.keys()].join("|");
  }
  patches.set(name, patch);
  m.needsUpdate = true;
}

const CAPPED_LIGHT = THREE.ShaderChunk.lights_toon_pars_fragment.replace(
  "* directLight.color;",
  `* directLight.color * min(1.0, ${TOON.brightest.toFixed(2)} / max(max(directLight.color.r, max(directLight.color.g, directLight.color.b)), 1e-4));`,
);

export type FillUniform = { value: THREE.Color };

/** Give a fighter's materials light from all round, and keep any one light from washing them out. They share the uniform returned: set its colour to the arena's. */
export function addFill(materials: readonly THREE.Material[]): FillUniform {
  const fill: FillUniform = { value: new THREE.Color(0, 0, 0) };
  for (const m of materials) {
    patchShader(m, "toon-fill", (shader) => {
      shader.uniforms.uToonFill = fill;
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform vec3 uToonFill;")
        .replace("#include <lights_toon_pars_fragment>", CAPPED_LIGHT)
        .replace("#include <lights_fragment_begin>", "#include <lights_fragment_begin>\n#ifdef RE_IndirectDiffuse\n  irradiance += uToonFill;\n#endif");
    });
  }
  return fill;
}

/** The light from all round in an arena: its ambient light, tinted by its sky. */
export function fillOf(arena: { ambient: number; sky: string }, out: THREE.Color): THREE.Color {
  return out.set(arena.sky).lerp(WHITE, 0.6).multiplyScalar(arena.ambient * TOON.fill);
}
const WHITE = new THREE.Color(1, 1, 1);
