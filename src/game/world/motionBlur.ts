// Motion blur: what moves fast leaves a streak along its path, as on film.
//
// For every dot of the picture we find how far what is seen there moved while
// the shutter was open: the fighters from the pose they were in a frame ago
// (their cloth too), everything else from where the camera was. Then each dot
// gathers what passed over it. So a kick smears along its arc over a sharp
// arena, and a fighter the camera keeps up with stays sharp over a streaked one.
//
// A blow snaps it all sharp: whoever is held in a hit pause leaves no streak, not
// even the one who was struck, shuddering.
//
// The gathering follows McGuire et al., "A Reconstruction Filter for Plausible
// Motion Blur" (2012).

import { Pass } from "postprocessing";
import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

export const BLUR = {
  /** How long the shutter is open (ms). In time, not frames, so a streak is as long on a fast screen as on a slow one. */
  shutterMs: 11,
  /** A streak reaches at most this far to each side, as a share of the picture's height. */
  most: 0.024,
  /** ...and a fighter's at most this far (m), so that they can still be read when they are small in the picture. */
  body: 0.06,
  /** Of that, going somewhere as a whole (a dash, being thrown, the camera turning) makes at most this much (m): it is the arms and legs that should streak. */
  travel: 0.02,
  /** How much of the camera's own movement streaks the arena: all of it (1) makes a fight hard to look at. */
  world: 0.5,
  /** The camera shaking harder than this (its trauma, 0 to 1) leaves no streaks at all: a blow must land on a sharp picture. */
  steady: 0.25,
  /** Looks along each streak, and how far apart dots side by side take them (a share of the gap): 0 shows copies, 1 shows grain. */
  looks: 15, grain: 0.35,
  /** Movement is kept at this share of the picture's size. */
  size: 0.5,
  /** Faster than this and it was not movement but a cut of the camera (m/s, degrees/s), or a fighter put somewhere else (m/s). */
  cut: { metres: 70, degrees: 1500 }, leap: 50,
  /** Nothing is made of a longer gap between two pictures than this (ms): the game was held up. */
  gapMs: 150,
  /** The ink line round a fighter goes with the body: it reaches this far out from it (m). */
  ink: 0.014,
  /** How far one thing must be behind another (m) to be hidden by it. */
  behind: 0.15,
} as const;

/** What share of the movement between two pictures `gapMs` apart is seen in one of them. */
export function shutterShare(gapMs: number): number {
  return gapMs > 0 && gapMs <= BLUR.gapMs ? Math.min(1, BLUR.shutterMs / gapMs) : 0;
}

/** How much of the camera's movement shows, while it shakes this hard (0 to 1). */
export function worldShare(trauma: number): number {
  return BLUR.world * Math.max(0, 1 - trauma / BLUR.steady);
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3();

/** Has the picture cut to another place, rather than the camera moving there? Both are the camera's place in the world. */
export function isCut(before: THREE.Matrix4, now: THREE.Matrix4, gapMs: number): boolean {
  const seconds = Math.max(gapMs, 1) / 1000;
  if (_a.setFromMatrixPosition(before).distanceTo(_b.setFromMatrixPosition(now)) / seconds > BLUR.cut.metres) return true;
  return THREE.MathUtils.radToDeg(_a.setFromMatrixColumn(before, 2).angleTo(_b.setFromMatrixColumn(now, 2))) / seconds > BLUR.cut.degrees;
}

/** Was a body put somewhere else? `before` and `now`: the matrix of the bone it hangs from (or its own). */
export function leapt(before: ArrayLike<number>, now: ArrayLike<number>, gapMs: number): boolean {
  return Math.hypot(now[12] - before[12], now[13] - before[13], now[14] - before[14]) / (Math.max(gapMs, 1) / 1000) > BLUR.leap;
}

type Body = { held: () => boolean; stood: THREE.Vector3 };
const bodies = new Map<THREE.Object3D, Body>();
/** Blur this model by its own movement for as long as it is about, but for the moments when it is `held`. Returns how to stop. */
export function blurBody(model: THREE.Object3D, held: () => boolean): () => void {
  bodies.set(model, { held, stood: new THREE.Vector3().setFromMatrixPosition(model.matrixWorld) });
  return () => { bodies.delete(model); };
}

/** The meshes of a model that are seen, but for the ink lines round them (those go with the body). */
export function seenMeshes(model: THREE.Object3D, out: THREE.Mesh[]): THREE.Mesh[] {
  model.traverseVisible((o) => { if (o instanceof THREE.Mesh && !(o.material instanceof THREE.ShaderMaterial)) out.push(o); });
  return out;
}

const f = (n: number) => n.toFixed(4);
const FULL = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
const DEPTH = /* glsl */ `
  uniform highp sampler2D uDepth; uniform vec2 uNearFar;
  float ahead(vec2 uv) { float d = textureLod(uDepth, uv, 0.0).r; return uNearFar.x * uNearFar.y / (uNearFar.y - d * (uNearFar.y - uNearFar.x)); }
`;
/** From a step across the screen (-1 to 1) to half a streak, in picture heights, and never longer than `most`. */
const STREAK = /* glsl */ `
  uniform float uShare; uniform float uAspect;
  vec2 streak(vec2 moved, float most) {
    vec2 v = moved * vec2(uAspect, 1.0) * 0.25 * uShare; float l = length(v);
    return l > most ? v * most / l : v;
  }
`;

/** The arena: where each dot was, seen from where the camera was. */
const WORLD = /* glsl */ `
  varying vec2 vUv; uniform mat4 uFrom; uniform mat4 uSeeBefore; uniform float uWorld;
  ${DEPTH} ${STREAK}
  void main() {
    vec2 at = vUv * 2.0 - 1.0;
    vec4 p = uFrom * vec4(at, textureLod(uDepth, vUv, 0.0).r * 2.0 - 1.0, 1.0), was = uSeeBefore * (p / p.w);
    gl_FragColor = vec4(was.w > 0.0 ? streak((at - was.xy / was.w) * uWorld, ${f(BLUR.most)}) : vec2(0.0), ahead(vUv), 1.0);
  }
`;

/** A body: posed as it is now and as it was a frame ago. */
const BODY_VERT = /* glsl */ `
  #ifdef POSED
    attribute vec4 skinIndex; attribute vec4 skinWeight;
    uniform highp sampler2D uBones; uniform highp sampler2D uBonesBefore;
    mat4 bone(highp sampler2D t, float i) {
      int size = textureSize(t, 0).x, j = int(i) * 4; ivec2 at = ivec2(j % size, j / size);
      return mat4(texelFetch(t, at, 0), texelFetch(t, at + ivec2(1, 0), 0), texelFetch(t, at + ivec2(2, 0), 0), texelFetch(t, at + ivec2(3, 0), 0));
    }
    mat4 pose(highp sampler2D t) { return bone(t, skinIndex.x) * skinWeight.x + bone(t, skinIndex.y) * skinWeight.y + bone(t, skinIndex.z) * skinWeight.z + bone(t, skinIndex.w) * skinWeight.w; }
  #endif
  uniform mat4 uAt; uniform mat4 uAtBefore; uniform mat4 uSee; uniform mat4 uSeeBefore; uniform vec3 uTravel;
  varying vec4 vNow; varying vec4 vSame; varying vec4 vWas; varying vec4 vLimb;
  void main() {
    #ifdef POSED
      mat4 now = pose(uBones) * uAt, before = pose(uBonesBefore) * uAt;
    #else
      mat4 now = uAt, before = uAtBefore;
    #endif
    vec4 ink = vec4(normalize(mat3(now) * normal) * ${f(BLUR.ink)}, 0.0);
    vec4 to = now * vec4(position, 1.0) + ink, from = before * vec4(position, 1.0) + ink;
    vNow = uSee * to; vSame = uSee * from; vWas = uSeeBefore * from; vLimb = uSee * (from + vec4(uTravel, 0.0));
    gl_Position = vNow;
  }
`;
const BODY_FRAG = /* glsl */ `
  varying vec4 vNow; varying vec4 vSame; varying vec4 vWas; varying vec4 vLimb; uniform float uWorld; uniform vec2 uDot; uniform float uMetre;
  ${DEPTH} ${STREAK}
  void main() {
    if (vNow.w > ahead(gl_FragCoord.xy * uDot) + ${f(BLUR.behind)}) discard; // (something stands in front of it)
    vec2 now = vNow.xy / vNow.w, same = vSame.xy / vSame.w, was = vWas.xy / vWas.w;
    // Of what is really seen, and its own movement with the camera's share: whichever is less. So neither
    // someone the camera keeps up with, nor someone standing still while it shakes, is smeared.
    vec2 whole = now - was, own = now - same + uWorld * (same - was), seen = dot(whole, whole) < dot(own, own) ? whole : own;
    // What the arms and legs do shows in full; the body going somewhere only a little.
    vec2 limb = now - vLimb.xy / vLimb.w; float metre = uMetre / vNow.w;
    gl_FragColor = vec4(streak(limb, 1.0) + streak(seen - limb, ${f(BLUR.travel)} * metre), vNow.w, 1.0);
    float l = length(gl_FragColor.xy), most = min(${f(BLUR.most)}, ${f(BLUR.body)} * metre);
    if (l > most) gl_FragColor.xy *= most / l;
  }
`;

/** The longest streak in each row (then each column) of a tile. */
const TILE = /* glsl */ `
  uniform sampler2D uMoved; uniform ivec2 uAlong; uniform int uTile;
  void main() {
    ivec2 at = ivec2(gl_FragCoord.xy), from = at * (uAlong * uTile + 1 - uAlong), end = textureSize(uMoved, 0) - 1;
    vec2 most = vec2(0.0);
    for (int i = 0; i < uTile; i++) { vec2 v = texelFetch(uMoved, min(from + uAlong * i, end), 0).xy; if (dot(v, v) > dot(most, most)) most = v; }
    gl_FragColor = vec4(most, 0.0, 1.0);
  }
`;
/** ...and of the tiles round about, whose streaks reach into this one. */
const ROUND = /* glsl */ `
  uniform sampler2D uMoved;
  void main() {
    ivec2 at = ivec2(gl_FragCoord.xy), end = textureSize(uMoved, 0) - 1; vec2 most = vec2(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 v = texelFetch(uMoved, clamp(at + ivec2(x, y), ivec2(0), end), 0).xy; if (dot(v, v) > dot(most, most)) most = v; }
    gl_FragColor = vec4(most, 0.0, 1.0);
  }
`;

const GATHER = /* glsl */ `
  varying vec2 vUv; uniform sampler2D uPicture; uniform sampler2D uMoved; uniform sampler2D uTiles; uniform float uAspect; uniform float uTall; uniform vec2 uTileOf;
  float within(float far, float reach) { return 1.0 - smoothstep(0.95 * reach, 1.05 * reach, far); }
  void main() {
    vec4 here = textureLod(uPicture, vUv, 0.0);
    // Dots side by side look along the streak at different places, so the looks do not show as copies.
    vec2 g = floor(gl_FragCoord.xy); float jitter = fract(52.9829189 * fract(dot(g, vec2(0.06711056, 0.00583715)))) - 0.5;
    jitter *= ${f(BLUR.grain)};
    vec2 most = texelFetch(uTiles, min(ivec2(vUv * uTileOf), textureSize(uTiles, 0) - 1), 0).xy;
    float dotTall = 1.0 / uTall;
    if (length(most) < dotTall) { gl_FragColor = here; return; }
    vec3 mine = textureLod(uMoved, vUv, 0.0).xyz;
    float reachHere = max(length(mine.xy), 0.5 * dotTall);
    vec4 sum = vec4(0.0);
    for (int i = 0; i < ${BLUR.looks}; i++) {
      float t = mix(-1.0, 1.0, (float(i) + jitter + 1.0) / ${f(BLUR.looks + 1)});
      vec2 way = most * t; float far = length(way);
      vec2 uv = vUv + way / vec2(uAspect, 1.0);
      vec3 there = textureLod(uMoved, uv, 0.0).xyz;
      float reach = max(length(there.xy), 0.5 * dotTall);
      float infront = clamp(1.0 - (there.z - mine.z) / ${f(BLUR.behind)}, 0.0, 1.0), beyond = clamp(1.0 - (mine.z - there.z) / ${f(BLUR.behind)}, 0.0, 1.0);
      // It passed over here, or I moved on and it shows behind me. If neither, that part of the time it was me.
      float seen = min(infront * within(far, reach) + beyond * within(far, reachHere), 1.0);
      sum += mix(here, textureLod(uPicture, uv, 0.0), seen);
    }
    gl_FragColor = sum / ${f(BLUR.looks)};
  }
`;

const material = (vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>, more: THREE.ShaderMaterialParameters = {}) =>
  new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false, ...more });
const target = (depthBuffer = false) => new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });

/** A body's double, which draws its movement: it shares its shape and its bones, and remembers how it stood. */
type Double = { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; bones: THREE.DataTexture | null; at: THREE.Matrix4; drawn: number };

/** The pass that blurs what moves. Put it after the shading and before the glow. */
export class MotionBlurPass extends Pass {
  private readonly moved = target(true);
  private readonly rows = target();
  private readonly tiles = target();
  private readonly round = target();
  private readonly shared = {
    uDepth: { value: null as THREE.Texture | null }, uNearFar: { value: new THREE.Vector2() }, uShare: { value: 0 }, uAspect: { value: 1 }, uWorld: { value: 0 },
    uSee: { value: new THREE.Matrix4() }, uSeeBefore: { value: new THREE.Matrix4() }, uFrom: { value: new THREE.Matrix4() }, uDot: { value: new THREE.Vector2() },
    uMetre: { value: 1 }, // how tall a metre is a metre away, in picture heights
  };
  private readonly world = material(FULL, WORLD, this.shared);
  private readonly tile = material(FULL, TILE, { uMoved: { value: null }, uAlong: { value: new THREE.Vector2() }, uTile: { value: 1 } });
  private readonly near = material(FULL, ROUND, { uMoved: { value: this.tiles.texture } });
  private readonly gather = material(FULL, GATHER, {
    uPicture: { value: null }, uMoved: { value: this.moved.texture }, uTiles: { value: this.round.texture }, uAspect: this.shared.uAspect, uTall: { value: 1 }, uTileOf: { value: new THREE.Vector2() },
  });
  private readonly quad = new FullScreenQuad(this.world);
  private readonly stage = new THREE.Scene();
  private readonly doubles = new Map<THREE.Mesh, Double>();
  private readonly found: THREE.Mesh[] = [];
  private readonly eye = new THREE.Matrix4();
  private last = -Infinity;
  private count = 0;

  /** `view`: the camera the picture is taken with. `trauma`: how hard it shakes now (0 to 1). `clock`: the time, in ms. */
  constructor(private readonly view: THREE.Camera, private readonly trauma: () => number, private readonly clock: () => number = () => performance.now()) {
    super("MotionBlurPass");
    this.needsDepthTexture = true;
    this.stage.matrixWorldAutoUpdate = false;
  }

  override setDepthTexture(depth: THREE.Texture | null): void { this.shared.uDepth.value = depth; }

  override setSize(width: number, height: number): void {
    const w = Math.max(1, Math.round(width * BLUR.size)), h = Math.max(1, Math.round(height * BLUR.size)), tile = Math.max(1, Math.ceil(BLUR.most * h));
    this.moved.setSize(w, h);
    this.rows.setSize(Math.ceil(w / tile), h);
    this.tiles.setSize(Math.ceil(w / tile), Math.ceil(h / tile));
    this.round.setSize(Math.ceil(w / tile), Math.ceil(h / tile));
    this.tile.uniforms.uTile.value = tile;
    this.shared.uDot.value.set(1 / w, 1 / h);
    this.shared.uAspect.value = width / height;
    this.gather.uniforms.uTall.value = height;
    (this.gather.uniforms.uTileOf.value as THREE.Vector2).set(w / tile, h / tile);
  }

  override render(gl: THREE.WebGLRenderer, picture: THREE.WebGLRenderTarget, out: THREE.WebGLRenderTarget | null): void {
    const camera = this.view, u = this.shared;
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const time = this.clock(), gap = time - this.last;
    this.last = time;
    u.uShare.value = shutterShare(gap);
    u.uWorld.value = worldShare(this.trauma());
    u.uNearFar.value.set(camera.near, camera.far);
    u.uMetre.value = camera.projectionMatrix.elements[5] / 2;
    u.uSee.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    u.uFrom.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    const cut = isCut(this.eye, camera.matrixWorld, gap);
    if (cut) u.uSeeBefore.value.copy(u.uSee.value);

    this.follow(gap, cut);
    const clears = gl.autoClear;
    gl.autoClear = false;
    this.draw(gl, this.world, this.moved);
    gl.clearDepth();
    gl.render(this.stage, camera);
    this.longest(gl, this.moved, this.rows, 1, 0);
    this.longest(gl, this.rows, this.tiles, 0, 1);
    this.draw(gl, this.near, this.round);
    this.gather.uniforms.uPicture.value = picture.texture;
    this.draw(gl, this.gather, this.renderToScreen ? null : out);
    gl.autoClear = clears;

    this.remember();
    this.eye.copy(camera.matrixWorld);
    u.uSeeBefore.value.copy(u.uSee.value);
  }

  private longest(gl: THREE.WebGLRenderer, from: THREE.WebGLRenderTarget, into: THREE.WebGLRenderTarget, x: number, y: number): void {
    this.tile.uniforms.uMoved.value = from.texture;
    (this.tile.uniforms.uAlong.value as THREE.Vector2).set(x, y);
    this.draw(gl, this.tile, into);
  }

  private draw(gl: THREE.WebGLRenderer, m: THREE.ShaderMaterial, into: THREE.WebGLRenderTarget | null): void {
    gl.setRenderTarget(into);
    this.quad.material = m;
    this.quad.render(gl);
  }

  /** Put the doubles where the bodies are. On a cut nobody streaks: they may have been put elsewhere too. */
  private follow(gap: number, cut: boolean): void {
    this.count++;
    for (const [model, body] of bodies) {
      _b.setFromMatrixPosition(model.matrixWorld);
      _a.copy(_b).sub(body.stood);
      body.stood.copy(_b);
      this.found.length = 0;
      this.pose(seenMeshes(model, this.found), cut || body.held(), gap, _a);
    }
    for (const [mesh, double] of this.doubles) if (double.drawn !== this.count) this.forget(mesh, double);
  }

  private pose(meshes: readonly THREE.Mesh[], held: boolean, gap: number, travel: THREE.Vector3): void {
    for (const mesh of meshes) {
      const double = this.doubles.get(mesh) ?? this.double(mesh), skeleton = mesh instanceof THREE.SkinnedMesh ? mesh.skeleton : null;
      if (skeleton && !skeleton.boneTexture) { double.mesh.visible = false; continue; } // (not drawn yet)
      let still = held || double.drawn !== this.count - 1;
      const { uniforms } = double.mesh.material;
      if (skeleton && double.bones) {
        const now = skeleton.boneMatrices as Float32Array, before = double.bones.image.data as Float32Array;
        still ||= leapt(before, now, gap);
        if (still) { before.set(now); double.bones.needsUpdate = true; }
        uniforms.uBones.value = skeleton.boneTexture;
        uniforms.uAt.value = (mesh as THREE.SkinnedMesh).bindMatrix;
      } else {
        still ||= leapt(double.at.elements, mesh.matrixWorld.elements, gap);
        if (still) double.at.copy(mesh.matrixWorld);
        uniforms.uAt.value = mesh.matrixWorld;
      }
      if (still) uniforms.uTravel.value.set(0, 0, 0); else uniforms.uTravel.value.copy(travel);
      double.mesh.geometry = mesh.geometry; // (it changes with the graphics setting)
      double.mesh.visible = true;
      double.drawn = this.count;
    }
  }

  /** How they stand now is how they stood, for the next picture. */
  private remember(): void {
    for (const [mesh, double] of this.doubles) {
      if (mesh instanceof THREE.SkinnedMesh && double.bones) {
        (double.bones.image.data as Float32Array).set(mesh.skeleton.boneMatrices as Float32Array);
        double.bones.needsUpdate = true;
      } else double.at.copy(mesh.matrixWorld);
    }
  }

  private double(of: THREE.Mesh): Double {
    const texture = of instanceof THREE.SkinnedMesh ? of.skeleton.boneTexture : null;
    let bones: THREE.DataTexture | null = null;
    if (texture) {
      const { width, height } = texture.image;
      bones = new THREE.DataTexture(new Float32Array(width * height * 4), width, height, THREE.RGBAFormat, THREE.FloatType);
    }
    const at = new THREE.Matrix4();
    const look = material(BODY_VERT, BODY_FRAG, { ...this.shared, uBones: { value: null }, uBonesBefore: { value: bones }, uAt: { value: at }, uAtBefore: { value: at }, uTravel: { value: new THREE.Vector3() } }, { depthTest: true, depthWrite: true, side: THREE.DoubleSide, defines: bones ? { POSED: "" } : {} });
    const mesh = new THREE.Mesh(of.geometry, look);
    mesh.frustumCulled = false;
    const double: Double = { mesh, bones, at, drawn: -1 };
    this.stage.add(mesh);
    this.doubles.set(of, double);
    return double;
  }

  private forget(of: THREE.Mesh, double: Double): void {
    this.stage.remove(double.mesh);
    double.mesh.material.dispose();
    double.bones?.dispose();
    this.doubles.delete(of);
  }

  override dispose(): void {
    for (const [mesh, double] of [...this.doubles]) this.forget(mesh, double);
    for (const t of [this.moved, this.rows, this.tiles, this.round]) t.dispose();
    for (const m of [this.world, this.tile, this.near, this.gather]) m.dispose();
    this.quad.dispose();
  }
}
