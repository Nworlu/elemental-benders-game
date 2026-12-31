// The arena upside down in its own floor. Ice, water and polished stone all lie
// at the same height, so one mirror does for all of them: the fight is drawn a
// second time from under the floor, where the camera's own reflection stands,
// and each shiny surface shows the part of that picture that lies behind it.

import * as THREE from "three";

export const MIRROR = {
  /** The height (m) of the mirror. (The surfaces lie within a centimetre or two of it; the flooded sea a little lower.) */
  height: 0.012,
  /** The mirror's picture is this big beside the real one, across and down, and never more than so many dots tall. */
  size: 0.5, tallest: 720,
  /** Edges are smoothed with this many samples a dot: at half size they would crawl without. */
  samples: 4,
  /** Drawn after everything in the arena has moved, and before the picture itself (EffectComposer's turn is 1). */
  turn: 0.5,
  /** Draw it this many frames whether it is seen or not, so that the graphics card is ready for it before the fight. */
  warmUp: 45,
  /** As smooth as `sharp`, a surface is a full mirror; as rough as `dull`, it is none. */
  sharp: 0.12, dull: 0.72,
  /** How fast a reflection goes soft with the roughness of the surface, and with how far (m) the thing stands from it, up to `far`. */
  spread: 0.3, far: 14,
  /** Things drawn on this layer are not in the mirror: marks for the player, which are not really there. */
  hidden: 3,
} as const;

/** How strongly a surface mirrors, seen from straight above (`face`) and from low down (`edge`): 0 to 1. */
export type Shine = { face: number; edge: number };
export const SHINE = {
  ice: { face: 0.58, edge: 0.95 },
  water: { face: 0.48, edge: 0.94 },
  /** (Water that can be bent: it must keep its blue, to be found at a glance.) */
  pool: { face: 0.24, edge: 0.55 },
  stone: { face: 0.52, edge: 0.88 },
  glass: { face: 0.42, edge: 0.85 },
} satisfies Record<string, Shine>;

/** What a surface's shader reads (see MIRROR_GLSL). Each surface has its own set. */
export type MirrorUniforms = {
  uMirror: { value: THREE.Texture | null };
  uMirrorDepth: { value: THREE.Texture | null };
  /** From the world into the mirror's picture, and back out of it. */
  uMirrorTo: { value: THREE.Matrix4 };
  uMirrorFrom: { value: THREE.Matrix4 };
  /** Its height in dots, its shape (height over width), and how much of its height a metre fills one metre away. */
  uMirrorLens: { value: THREE.Vector3 };
  /** 1 while there is a mirror. */
  uMirrored: { value: number };
  uShine: { value: THREE.Vector2 };
};

/** A surface that could be a mirror, before there is one. */
export function noMirror(shine: Shine): MirrorUniforms {
  return {
    uMirror: { value: null }, uMirrorDepth: { value: null },
    uMirrorTo: { value: new THREE.Matrix4() }, uMirrorFrom: { value: new THREE.Matrix4() },
    uMirrorLens: { value: new THREE.Vector3(1, 1, 1) }, uMirrored: { value: 0 },
    uShine: { value: new THREE.Vector2(shine.face, shine.edge) },
  };
}

/**
 * For the shader of a surface: `mirrorShare(eye, roughness)`, how much of what
 * is seen there is reflection, and `mirrorSeen(at, eye, tilt, roughness)`, the
 * reflection itself. `eye` points to the camera; `tilt` is how far ripples lean
 * the surface there, along x and z. A reflection is sharp where a thing touches
 * the surface and goes soft with its height above it, the more so the rougher.
 */
export const MIRROR_GLSL = /* glsl */ `
  uniform sampler2D uMirror; uniform highp sampler2D uMirrorDepth;
  uniform mat4 uMirrorTo; uniform mat4 uMirrorFrom; uniform vec3 uMirrorLens; uniform float uMirrored; uniform vec2 uShine;
  float mirrorShare(vec3 eye, float roughness) {
    float low = 1.0 - clamp(eye.y, 0.0, 1.0);
    return uMirrored * clamp((${MIRROR.dull.toFixed(2)} - roughness) / ${(MIRROR.dull - MIRROR.sharp).toFixed(2)}, 0.0, 1.0) * mix(uShine.x, uShine.y, low * low * low);
  }
  vec3 mirrorPlace(vec3 p) { vec4 c = uMirrorTo * vec4(p, 1.0); return vec3(c.xy / c.w * 0.5 + 0.5, c.w); }
  float mirrorReach(vec2 uv, vec3 at) {
    vec4 p = uMirrorFrom * vec4(vec3(uv, textureLod(uMirrorDepth, uv, 0.0).r) * 2.0 - 1.0, 1.0);
    return min(distance(p.xyz / p.w, at), ${MIRROR.far.toFixed(1)});
  }
  vec3 mirrorSeen(vec3 at, vec3 eye, vec2 tilt, float roughness) {
    vec3 spot = mirrorPlace(at);
    vec2 uv = spot.xy;
    float reach = mirrorReach(uv, at);
    if (dot(tilt, tilt) > 0.0) {
      vec3 gone = normalize(reflect(-eye, vec3(0.0, 1.0, 0.0)) + 2.0 * vec3(tilt.x, 0.0, tilt.y));
      gone.y = max(gone.y, 0.02);
      uv = mirrorPlace(at + gone * reach).xy;
    }
    float soft = roughness * roughness * ${MIRROR.spread.toFixed(2)} * uMirrorLens.z / spot.z;
    // (the distance of what is round about counts too, or the soft edge of a thing would end in a line)
    vec2 wide = vec2(uMirrorLens.y, 1.0) * min(soft * 1.2, 0.06);
    if (soft * uMirrorLens.x > 1.0) {
      reach = 0.2 * (reach + mirrorReach(uv + wide * vec2(0.9, 0.4), at) + mirrorReach(uv + wide * vec2(-0.4, 0.9), at)
        + mirrorReach(uv + wide * vec2(-0.9, -0.4), at) + mirrorReach(uv + wide * vec2(0.4, -0.9), at));
    }
    float size = soft * spot.z * reach / (spot.z + reach);
    float lod = log2(max(size * uMirrorLens.x, 1.0));
    vec3 seen = textureLod(uMirror, uv, lod).rgb;
    if (lod < 0.4) return seen;
    vec2 r = vec2(uMirrorLens.y, 1.0) * size;
    seen += textureLod(uMirror, uv + r * vec2(1.0, 0.0), lod).rgb + textureLod(uMirror, uv - r * vec2(1.0, 0.0), lod).rgb;
    seen += textureLod(uMirror, uv + r * vec2(0.5, 0.87), lod).rgb + textureLod(uMirror, uv - r * vec2(0.5, 0.87), lod).rgb;
    seen += textureLod(uMirror, uv + r * vec2(-0.5, 0.87), lod).rgb + textureLod(uMirror, uv - r * vec2(-0.5, 0.87), lod).rgb;
    return seen / 7.0;
  }
`;

/** How big the mirror's picture is, for a picture of so many dots. */
export function mirrorSize(width: number, height: number): { width: number; height: number } {
  const size = Math.min(MIRROR.size, MIRROR.tallest / height);
  return { width: Math.max(1, Math.round(width * size)), height: Math.max(1, Math.round(height * size)) };
}

const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _basis = new THREE.Matrix4();
const _floor = new THREE.Plane(), _corner = new THREE.Vector4(), _cut = new THREE.Vector4();

/**
 * Stand `mirror` where the reflection of the camera `view` in a floor at
 * `height` stands: as far under it as the camera is above. Its picture is the
 * camera's, turned left to right. What lies under the floor is cut away (its
 * near side is the floor itself), so it never shows.
 */
export function placeMirror(mirror: THREE.PerspectiveCamera, view: THREE.PerspectiveCamera, height: number): void {
  view.matrixWorld.extractBasis(_x, _y, _z);
  // (each axis turned over, and x once more, as a camera cannot be a mirror image itself)
  _basis.makeBasis(_x.set(-_x.x, _x.y, -_x.z), _y.set(_y.x, -_y.y, _y.z), _z.set(_z.x, -_z.y, _z.z));
  mirror.position.setFromMatrixPosition(view.matrixWorld);
  mirror.position.y = 2 * height - mirror.position.y;
  mirror.quaternion.setFromRotationMatrix(_basis);
  mirror.near = view.near;
  mirror.far = view.far;
  mirror.fov = view.fov;
  mirror.aspect = view.aspect;
  mirror.projectionMatrix.copy(view.projectionMatrix);
  const p = mirror.projectionMatrix.elements;
  p[8] *= -1;
  mirror.updateMatrixWorld();

  // The floor as the near side of the view (Lengyel, "Oblique View Frustum Depth Projection and Clipping").
  _floor.setComponents(0, 1, 0, -height).applyMatrix4(mirror.matrixWorldInverse);
  _cut.set(_floor.normal.x, _floor.normal.y, _floor.normal.z, _floor.constant);
  _corner.set((Math.sign(_cut.x) + p[8]) / p[0], (Math.sign(_cut.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
  _cut.multiplyScalar(2 / _cut.dot(_corner));
  p[2] = _cut.x;
  p[6] = _cut.y;
  p[10] = _cut.z + 1;
  p[14] = _cut.w;
  mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
}

const _frustum = new THREE.Frustum(), _seen = new THREE.Matrix4();

/** Whether the camera has any of these in view. */
export function anyInView(view: THREE.Camera, surfaces: readonly THREE.Mesh[]): boolean {
  _frustum.setFromProjectionMatrix(_seen.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse));
  return surfaces.some((s) => _frustum.intersectsObject(s));
}

/** The surfaces under `root` that can mirror. */
export function mirrorsIn(root: THREE.Object3D): THREE.Mesh[] {
  const found: THREE.Mesh[] = [];
  root.traverse((o) => { if (o instanceof THREE.Mesh && mirrorOf(o)) found.push(o); });
  return found;
}

/** What the shader of a surface reads, if it can mirror. */
export function mirrorOf(surface: THREE.Mesh): MirrorUniforms | undefined {
  return Array.isArray(surface.material) ? undefined : ((surface.material as THREE.Material).userData.mirror as MirrorUniforms | undefined);
}

/** The mirror of an arena: draws the picture in it, and shows it to the surfaces. */
export class ArenaMirror {
  readonly camera = new THREE.PerspectiveCamera();
  private readonly target: THREE.WebGLRenderTarget;
  private readonly to = new THREE.Matrix4();
  private readonly from = new THREE.Matrix4();
  private readonly dots = new THREE.Vector2();
  private drawn = 0;

  constructor(private readonly surfaces: readonly THREE.Mesh[]) {
    this.camera.name = "mirror";
    this.target = new THREE.WebGLRenderTarget(2, 2, {
      type: THREE.HalfFloatType, samples: MIRROR.samples, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
      depthTexture: new THREE.DepthTexture(2, 2),
    });
    for (const u of this.uniforms()) { u.uMirror.value = this.target.texture; u.uMirrorDepth.value = this.target.depthTexture; }
  }

  private uniforms(): MirrorUniforms[] {
    return this.surfaces.map((s) => mirrorOf(s)!);
  }

  /** Draw what `view` will see in the mirror. Nothing is drawn while no surface is in view. */
  draw(gl: THREE.WebGLRenderer, scene: THREE.Scene, view: THREE.PerspectiveCamera): void {
    view.updateMatrixWorld();
    const above = view.matrixWorld.elements[13] > MIRROR.height + view.near;
    if (!above || (this.drawn >= MIRROR.warmUp && !anyInView(view, this.surfaces))) return;
    this.drawn++;
    gl.getDrawingBufferSize(this.dots);
    const { width, height } = mirrorSize(this.dots.x, this.dots.y);
    this.target.setSize(width, height);
    placeMirror(this.camera, view, MIRROR.height);
    this.to.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.from.copy(this.to).invert();

    // The surfaces are not in their own picture (nor could they be: they read it).
    const shown = this.surfaces.filter((s) => s.visible);
    for (const s of shown) s.visible = false;
    // The shadows are the last frame's: they are drawn for the camera, not for its reflection.
    const into = gl.getRenderTarget(), { autoClear, shadowMap: { autoUpdate } } = gl;
    gl.shadowMap.autoUpdate = false;
    gl.autoClear = true;
    gl.setRenderTarget(this.target);
    gl.render(scene, this.camera);
    gl.setRenderTarget(into);
    gl.autoClear = autoClear;
    gl.shadowMap.autoUpdate = autoUpdate;
    for (const s of shown) s.visible = true;

    for (const u of this.uniforms()) {
      u.uMirrorTo.value.copy(this.to);
      u.uMirrorFrom.value.copy(this.from);
      u.uMirrorLens.value.set(height, height / width, view.projectionMatrix.elements[5] / 2);
      u.uMirrored.value = 1;
    }
  }

  dispose(): void {
    for (const u of this.uniforms()) { u.uMirrored.value = 0; u.uMirror.value = null; u.uMirrorDepth.value = null; }
    this.target.depthTexture?.dispose();
    this.target.dispose();
  }
}
