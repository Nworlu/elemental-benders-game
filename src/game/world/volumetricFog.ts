// The mist that lies in an arena, with depth to it. For each dot of the picture
// a ray is followed from the camera to what is seen there, and the mist along
// it gathers up: thicker near the ground, torn into wisps that drift on the
// wind, lit by the sun where nothing stands in its way (so shafts of light fall
// between the bamboo), and by fire. The fighters part it as they move.
//
// It is drawn once the solid things are, and before everything that is bent:
// water, fire, ice and air stay clear of it.

import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { SunLight } from "three/addons/lights/SunLight.js";
import { MIRROR } from "./planarReflection";

export const FOG = {
  /** The rays are followed at this share of the picture's size, and never more than so many dots tall; the edges are then found again at full size. */
  size: 0.36, tallest: 400,
  /** Stops along each ray, how far (m) it goes, and how much closer together the stops are near the camera (1: evenly spread). */
  stops: 15, far: 60, closer: 1.7,
  /** No mist this close to the camera (m), and all of it from `clearTo` on. */
  clearFrom: 1.5, clearTo: 5.5,
  /** Metres after which the noise repeats: the wisps, and the big patches they lie in. */
  wisp: 13, patch: 41,
  /** Fighters part the mist round them: all of it within `near` m, none beyond `wide`. It closes behind them in about `closes` s. */
  body: { near: 0.35, wide: 1.7, tall: 1.9, share: 0.9, closes: 0.55 },
  /** How much of the light of fires (and other lamps) the mist catches, and how many of them light it at once. */
  lampShare: 0.05, lamps: 4,
  /** How much more the mist lights up looking toward the sun: 0 not at all, toward 1 only there. */
  toSun: 0.55,
  /** Drawn after the pools (1), and before marks, scorched ground and everything bent (2 and up). */
  turn: 1.5,
} as const;

/** The mist of an arena. Densities are how much a metre of it hides (0.1: a tenth). */
export type Mist = {
  /** Its colour in the shade. */
  color: string;
  /** What lies on the ground: density, and the height (m) by which it has thinned to a third. */
  low: readonly [number, number];
  /** The thin air above, where shafts of light show: the same. */
  haze: readonly [number, number];
  /** How torn it is: 0 an even veil, 1 wisps with clear air between. */
  torn: number;
  /** The wind, m/s along x and z. */
  wind: readonly [number, number];
  /** How bright the sun is in it. */
  sun: number;
  /** It lies thicker from this far (m) from the middle, by so many times: round the fight, not in it. */
  banks: readonly [number, number];
};

/** How much of what stands `distance` m away is seen through the mist in the middle of the arena, looking level at `height` m: 1 all, 0 nothing. */
export function seenThrough(mist: Mist, distance: number, height: number): number {
  const [low, lowTall] = mist.low, [haze, hazeTall] = mist.haze;
  return Math.exp(-(low * Math.exp(-height / lowTall) + haze * Math.exp(-height / hazeTall)) * distance);
}

/** Rolling noise in a cube of `n` dots a side that goes on seamlessly past its faces: 0 to 255. The same every time. */
export function mistNoise(n: number): Uint8Array<ArrayBuffer> {
  const at = (x: number, y: number, z: number, o: number) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 - 1274126177) ^ Math.imul(o + 1, 1103515245);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const ease = (f: number) => f * f * (3 - 2 * f), mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const out = new Uint8Array(n * n * n);
  for (let z = 0, i = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
    let sum = 0, share = 0.57;
    for (let o = 0; o < 3; o++, share /= 2) {
      const cells = 4 << o, s = cells / n, wrap = (v: number) => v % cells;
      const cx = Math.floor(x * s), cy = Math.floor(y * s), cz = Math.floor(z * s), fx = ease(x * s - cx), fy = ease(y * s - cy), fz = ease(z * s - cz);
      const X = wrap(cx + 1), Y = wrap(cy + 1), Z = wrap(cz + 1);
      sum += share * mix(
        mix(mix(at(cx, cy, cz, o), at(X, cy, cz, o), fx), mix(at(cx, Y, cz, o), at(X, Y, cz, o), fx), fy),
        mix(mix(at(cx, cy, Z, o), at(X, cy, Z, o), fx), mix(at(cx, Y, Z, o), at(X, Y, Z, o), fx), fy), fz);
    }
    out[i] = Math.round(255 * Math.min(1, sum));
  }
  return out;
}

/** The way a fighter clears through the mist: from where they stand (`head`, their feet) back to where the mist has closed (`tail`). */
export type Wake = { head: THREE.Vector3; tail: THREE.Vector3; here: boolean };
export const newWake = (): Wake => ({ head: new THREE.Vector3(), tail: new THREE.Vector3(), here: false });

/** Move a wake on by `dt` seconds, with the fighter's feet at `feet` (undefined: they are gone). */
export function trailWake(wake: Wake, feet: { x: number; y: number; z: number } | undefined, dt: number): void {
  if (!feet) { wake.here = false; return; }
  wake.head.set(feet.x, feet.y, feet.z);
  if (!wake.here) wake.tail.copy(wake.head);
  else wake.tail.lerp(wake.head, 1 - Math.exp(-dt / FOG.body.closes));
  wake.here = true;
}

/** The brightest lamps that are lit, at most `most` of them. */
export function litLamps(lamps: readonly THREE.PointLight[], most: number): THREE.PointLight[] {
  return lamps.filter((l) => l.visible && l.intensity > 0).sort((a, b) => b.intensity - a.intensity).slice(0, most);
}

const FULL = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
/** How far off (m, straight ahead) what is seen at a place in the picture is. */
const DEPTH = /* glsl */ `
  uniform highp sampler2D uDepth; uniform vec2 uNearFar;
  float ahead(vec2 uv) { float d = textureLod(uDepth, uv, 0.0).r; return uNearFar.x * uNearFar.y / (uNearFar.y - d * (uNearFar.y - uNearFar.x)); }
`;

const f = (n: number) => n.toFixed(4);

const MARCH = /* glsl */ `
  precision highp sampler3D; precision highp sampler2DShadow;
  varying vec2 vUv;
  uniform highp sampler2D uDepth; uniform mat4 uFrom; uniform vec3 uEye; uniform float uTime;
  uniform sampler3D uNoise; uniform sampler2DShadow uSunMap; uniform mat4 uSunTo; uniform float uSunMapped;
  uniform vec3 uToSun; uniform vec3 uSunLight; uniform vec3 uColor;
  uniform vec4 uLow; uniform vec4 uAir; uniform vec4 uBanks; // low: density, height, torn; air: density, height; banks: from, times, terrace x, z
  uniform vec2 uWind;
  uniform vec4 uHeads[2]; uniform vec4 uTails[2];
  uniform vec4 uLamps[${FOG.lamps}]; uniform vec3 uLampLight[${FOG.lamps}];

  /** 1 beside a fighter, or where one has just been, to 0 where the mist lies undisturbed. */
  float parted(vec3 p) {
    float open = 0.0;
    for (int i = 0; i < 2; i++) {
      vec2 way = uTails[i].xz - uHeads[i].xz, to = p.xz - uHeads[i].xz;
      float along = clamp(dot(to, way) / max(dot(way, way), 1e-4), 0.0, 1.0);
      float feet = mix(uHeads[i].y, uTails[i].y, along);
      float off = length(vec2(length(to - way * along), max(max(feet - p.y, p.y - feet - ${f(FOG.body.tall)}), 0.0)));
      open = max(open, uHeads[i].w * (1.0 - 0.6 * along) * (1.0 - smoothstep(${f(FOG.body.near)}, ${f(FOG.body.wide)}, off)));
    }
    return open;
  }
  float mistAt(vec3 p) {
    float up = max(p.y, 0.0);
    // Round the fight it lies in banks; past the edge of a terrace it pours down.
    float out1 = uBanks.z > 0.0 ? max(abs(p.x) / uBanks.z, abs(p.z) / uBanks.w) * uBanks.x : length(p.xz);
    float bank = mix(1.0, uBanks.y, smoothstep(uBanks.x * 0.75, uBanks.x * 1.25, out1));
    vec3 blown = vec3(p.x - uWind.x * uTime, p.y * 1.6 - uTime * 0.05, p.z - uWind.y * uTime);
    float wisps = textureLod(uNoise, blown / ${f(FOG.wisp)}, 0.0).r;
    float patches = textureLod(uNoise, (blown.zyx + vec3(uTime * 0.07, 0.0, 3.0)) / ${f(FOG.patch)}, 0.0).r;
    // It is worn away from its edges, not faded, so that a wisp keeps a shape: the higher up, the more of it is gone.
    float tall = uLow.y * (0.6 + 1.2 * patches), rise = up / tall;
    float body = smoothstep(0.0, 0.16, wisps * 0.6 + patches * 0.4 - 0.43 - 0.045 * rise);
    float low = uLow.x * exp(-rise) * mix(1.0, body * 2.2, uLow.z) * bank;
    float air = uAir.x * exp(-up / uAir.y) * (0.5 + patches);
    return (low + air) * (1.0 - ${f(FOG.body.share)} * parted(p));
  }
  float sunAt(vec3 p) {
    vec3 s = (uSunTo * vec4(p, 1.0)).xyz;
    vec2 in2 = step(vec2(0.502, 0.002), s.xy) * step(s.xy, vec2(0.998, 0.998));
    return uSunMapped * in2.x * in2.y * step(s.z, 1.0) > 0.0 ? textureLod(uSunMap, s, 0.0) : 1.0;
  }
  vec3 lampsAt(vec3 p) {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < ${FOG.lamps}; i++) {
      if (uLamps[i].w <= 0.0) continue;
      vec3 to = uLamps[i].xyz - p; float d2 = dot(to, to), r = d2 / (uLamps[i].w * uLamps[i].w), ends = clamp(1.0 - r * r, 0.0, 1.0);
      sum += uLampLight[i] * ends * ends / (d2 + 0.6);
    }
    return sum;
  }
  void main() {
    vec4 seen = uFrom * vec4(vec3(vUv, textureLod(uDepth, vUv, 0.0).r) * 2.0 - 1.0, 1.0);
    vec3 ray = seen.xyz / seen.w - uEye;
    float reach = length(ray); ray /= reach; reach = min(reach, ${f(FOG.far)});
    // Every dot in a square of four by four starts a little further along; the square is averaged afterwards.
    ivec2 q = ivec2(gl_FragCoord.xy) & 3; int a = q.x ^ q.y;
    float start = (float(((a & 1) << 3) | ((q.y & 1) << 2) | (a & 2) | ((q.y & 2) >> 1)) + 0.5) / 16.0;
    float facing = dot(ray, uToSun), g = ${f(FOG.toSun)};
    float aim = 0.35 + 0.65 * (1.0 - g) * (1.0 - g) * (1.0 - g) / pow(1.0 + g * g - 2.0 * g * facing, 1.5) * 1.6;
    vec3 light = vec3(0.0); float left = 1.0, from = 0.0;
    for (int i = 0; i < ${FOG.stops}; i++) {
      float to = reach * pow((float(i) + 1.0) / ${f(FOG.stops)}, ${f(FOG.closer)});
      float at = mix(from, to, start), span = to - from; from = to;
      vec3 p = uEye + ray * at;
      float d = mistAt(p) * smoothstep(${f(FOG.clearFrom)}, ${f(FOG.clearTo)}, at);
      if (d < 1e-5) continue;
      float hides = 1.0 - exp(-d * span);
      light += left * hides * (uColor + uSunLight * aim * sunAt(p) + lampsAt(p));
      left *= 1.0 - hides;
    }
    gl_FragColor = vec4(light, left);
  }
`;

/** Averages each square of four by four starts, but never across the edge of a thing. */
const SMOOTH = /* glsl */ `
  varying vec2 vUv; uniform sampler2D uFog; uniform vec2 uDot;
  ${DEPTH}
  void main() {
    float here = ahead(vUv); vec4 sum = vec4(0.0); float all = 0.0;
    for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
      vec2 uv = vUv + vec2(float(x), float(y)) * uDot;
      float w = max(0.002, 1.0 - abs(ahead(uv) - here) / (0.12 * here + 0.15));
      sum += textureLod(uFog, uv, 0.0) * w; all += w;
    }
    gl_FragColor = sum / all;
  }
`;

/** Up to full size: of the four dots round about, those as far off as what is seen here count. */
const WIDEN = /* glsl */ `
  varying vec2 vUv; uniform sampler2D uFog; uniform vec2 uDot;
  ${DEPTH}
  void main() {
    // (each averaged square has its middle half a dot down and to the left of its own dot, at that dot's corner)
    vec2 at = vUv / uDot, corner = floor(at), share = at - corner;
    float here = ahead(vUv); vec4 sum = vec4(0.0); float all = 0.0;
    for (int i = 0; i < 4; i++) {
      vec2 o = vec2(float(i & 1), float(i >> 1)), uv = (corner + o + 0.5) * uDot;
      vec2 s = mix(1.0 - share, share, o);
      float w = (s.x * s.y + 0.01) / (0.02 + abs(ahead(uv) - here) / here);
      sum += textureLod(uFog, uv, 0.0) * w; all += w;
    }
    gl_FragColor = sum / all;
  }
`;

const target = () => new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader: FULL, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending });

/** What the fog needs to know of an arena. */
export type FogPlace = { mist: Mist; sun: { color: string; intensity: number; position: readonly [number, number, number] }; terrace?: { readonly x: number; readonly z: number } };

/** The mist in a scene. Add `veil` to the scene, and call `tick` as the game moves on: the rest happens as the picture is drawn. */
export class VolumetricFog {
  /** Lays the mist over the picture so far. (On the mirror's hidden layer: it cannot be drawn from there.) */
  readonly veil: THREE.Mesh;
  readonly wakes: readonly Wake[] = [newWake(), newWake()];
  private readonly rays = target();
  private readonly smooth = target();
  private readonly full = target();
  private readonly noise: THREE.Data3DTexture;
  private readonly march: THREE.ShaderMaterial;
  private readonly even: THREE.ShaderMaterial;
  private readonly widen: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;
  private lamps: THREE.PointLight[] = [];
  private sun: SunLight | null = null;
  private looked = 0;

  constructor({ mist, sun, terrace }: FogPlace) {
    const n = 32;
    this.noise = new THREE.Data3DTexture(mistNoise(n), n, n, n);
    this.noise.format = THREE.RedFormat;
    this.noise.wrapS = this.noise.wrapT = this.noise.wrapR = THREE.RepeatWrapping;
    this.noise.minFilter = this.noise.magFilter = THREE.LinearFilter;
    this.noise.needsUpdate = true;
    const vec4s = (count: number) => Array.from({ length: count }, () => new THREE.Vector4());
    this.march = pass(MARCH, {
      uDepth: { value: null }, uFrom: { value: new THREE.Matrix4() }, uEye: { value: new THREE.Vector3() }, uTime: { value: 0 },
      uNoise: { value: this.noise }, uSunMap: { value: null }, uSunTo: { value: new THREE.Matrix4() }, uSunMapped: { value: 0 },
      uToSun: { value: new THREE.Vector3(...sun.position).normalize() },
      uSunLight: { value: new THREE.Color(sun.color).multiplyScalar(sun.intensity * mist.sun) },
      uColor: { value: new THREE.Color(mist.color) },
      uLow: { value: new THREE.Vector4(...mist.low, mist.torn, 0) }, uAir: { value: new THREE.Vector4(...mist.haze, 0, 0) },
      uBanks: { value: new THREE.Vector4(...mist.banks, terrace?.x ?? 0, terrace?.z ?? 0) }, uWind: { value: new THREE.Vector2(...mist.wind) },
      uHeads: { value: vec4s(2) }, uTails: { value: vec4s(2) },
      uLamps: { value: vec4s(FOG.lamps) }, uLampLight: { value: Array.from({ length: FOG.lamps }, () => new THREE.Color()) },
    });
    const sized = (fog: THREE.Texture) => ({ uFog: { value: fog }, uDot: { value: new THREE.Vector2() }, uDepth: { value: null }, uNearFar: { value: new THREE.Vector2() } });
    this.even = pass(SMOOTH, sized(this.rays.texture));
    this.widen = pass(WIDEN, sized(this.smooth.texture));
    this.quad = new FullScreenQuad(this.march);

    const veil = new THREE.ShaderMaterial({
      vertexShader: FULL,
      fragmentShader: "uniform sampler2D uFog; uniform float uDrawn; void main() { gl_FragColor = uDrawn > 0.5 ? texelFetch(uFog, ivec2(gl_FragCoord.xy), 0) : vec4(0.0, 0.0, 0.0, 1.0); }",
      uniforms: { uFog: { value: this.full.texture }, uDrawn: { value: 0 } },
      transparent: true, depthTest: false, depthWrite: false,
      // What is behind is let through by as much as the mist leaves of it, and the mist's own light is added.
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    const triangle = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.veil = new THREE.Mesh(triangle, veil);
    this.veil.name = "mist";
    this.veil.frustumCulled = false;
    this.veil.renderOrder = FOG.turn;
    this.veil.layers.set(MIRROR.hidden);
    this.veil.onBeforeRender = (gl, scene, camera) => { veil.uniforms.uDrawn.value = camera instanceof THREE.PerspectiveCamera && this.gather(gl, scene as THREE.Scene, camera) ? 1 : 0; };
  }

  /** Move the mist on: `time` in seconds, `dt` since the last, and where the fighters' feet are. */
  tick(time: number, dt: number, feet: readonly ({ x: number; y: number; z: number } | undefined)[]): void {
    const u = this.march.uniforms;
    u.uTime.value = time;
    this.wakes.forEach((w, i) => {
      trailWake(w, feet[i], dt);
      (u.uHeads.value as THREE.Vector4[])[i].set(w.head.x, w.head.y, w.head.z, w.here ? 1 : 0);
      (u.uTails.value as THREE.Vector4[])[i].set(w.tail.x, w.tail.y, w.tail.z, 0);
    });
  }

  /** Find the sun and the lamps. (Now and then: effects bring lamps of their own.) */
  private lookRound(scene: THREE.Scene): void {
    if (this.looked++ % 90) return;
    this.lamps = [];
    this.sun = null;
    scene.traverse((o) => {
      if (o instanceof THREE.PointLight) this.lamps.push(o);
      else if (o instanceof SunLight) this.sun = o;
    });
  }

  /** Follow the rays, as far as what has been drawn so far. False if there is no telling how far that is. */
  private gather(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): boolean {
    const picture = gl.getRenderTarget(), depth = picture?.depthTexture;
    if (!picture || !depth) return false;
    this.lookRound(scene);
    const { width, height } = picture, size = Math.min(FOG.size, FOG.tallest / height), w = Math.max(1, Math.round(width * size)), h = Math.max(1, Math.round(height * size));
    this.rays.setSize(w, h);
    this.smooth.setSize(w, h);
    this.full.setSize(width, height);

    const u = this.march.uniforms;
    u.uDepth.value = depth;
    (u.uFrom.value as THREE.Matrix4).multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    (u.uEye.value as THREE.Vector3).setFromMatrixPosition(camera.matrixWorld);
    const shadow = this.sun?.shadow, map = shadow?.map?.depthTexture ?? null;
    u.uSunMap.value = map;
    u.uSunMapped.value = map ? 1 : 0;
    if (shadow && map) (u.uSunTo.value as THREE.Matrix4).copy(shadow.getMatrix(1));
    const lit = litLamps(this.lamps, FOG.lamps);
    (u.uLamps.value as THREE.Vector4[]).forEach((lamp, i) => {
      const l = lit[i];
      if (!l) { lamp.w = 0; return; }
      const p = l.matrixWorld.elements;
      lamp.set(p[12], p[13], p[14], l.distance || FOG.far);
      (u.uLampLight.value as THREE.Color[])[i].copy(l.color).multiplyScalar(l.intensity * FOG.lampShare);
    });
    for (const m of [this.even, this.widen]) {
      m.uniforms.uDepth.value = depth;
      (m.uniforms.uDot.value as THREE.Vector2).set(1 / w, 1 / h);
      (m.uniforms.uNearFar.value as THREE.Vector2).set(camera.near, camera.far);
    }
    this.draw(gl, this.march, this.rays);
    this.draw(gl, this.even, this.smooth);
    this.draw(gl, this.widen, this.full);
    gl.setRenderTarget(picture);
    return true;
  }

  private draw(gl: THREE.WebGLRenderer, material: THREE.ShaderMaterial, into: THREE.WebGLRenderTarget): void {
    gl.setRenderTarget(into);
    this.quad.material = material;
    this.quad.render(gl);
  }

  dispose(): void {
    for (const t of [this.rays, this.smooth, this.full]) t.dispose();
    for (const m of [this.march, this.even, this.widen, this.veil.material as THREE.Material]) m.dispose();
    this.veil.geometry.dispose();
    this.noise.dispose();
  }
}
