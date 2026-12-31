"use client";

// Building blocks shared by the arenas: a lit, shadowed material whose colour
// is drawn by a small GLSL function (floors, ice, lava), a sky dome, an
// invisible boundary that keeps fighters (and fliers) inside, drifting
// particles (snow, embers, petals), and instancing helpers.

import { useEffect, useMemo } from "react";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { clearStone } from "../combat/nearFade";
import { useGameFrame } from "../useGameFrame";
import { OCCLUSION, OCCLUSION_GLSL, noOcclusion } from "./occlusionMap";
import { MIRROR_GLSL, noMirror } from "./planarReflection";
import type { Shine } from "./planarReflection";

/** Noise and cell helpers for pattern functions. */
export const GLSL_LIB = /* glsl */ `
  float aHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float aNoise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(aHash(i), aHash(i + vec2(1.0, 0.0)), f.x), mix(aHash(i + vec2(0.0, 1.0)), aHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float aFbm(vec2 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 5; i++) { v += a * aNoise(p); p *= 2.03; a *= 0.5; } return v; }
  /** Voronoi cells: distance to the nearest edge, and an id for the cell. */
  void aCells(vec2 p, out float edge, out float id) {
    vec2 i = floor(p); vec2 f = fract(p); float d1 = 8.0; float d2 = 8.0; vec2 best = vec2(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = vec2(aHash(i + g), aHash(i + g + 17.0)) * 0.8 + 0.1;
      float d = length(g + o - f);
      if (d < d1) { d2 = d1; d1 = d; best = i + g; } else if (d < d2) { d2 = d; }
    }
    edge = d2 - d1; id = aHash(best);
  }
  /** How the slopes of rolling noise lean, for ripples: about 1 at the steepest. */
  vec2 aSlope(vec2 p) {
    float here = aNoise(p);
    return vec2(aNoise(p + vec2(0.1, 0.0)) - here, aNoise(p + vec2(0.0, 0.1)) - here) * 7.0;
  }
`;

type Uniforms = Record<string, { value: unknown }>;

/**
 * A MeshStandardMaterial (so it is lit and takes shadows) whose colour comes
 * from GLSL: `pattern` must define `vec3 patternColor(vec2 p)` and may define
 * `vec3 patternGlow(vec2 p)` for light it gives off, and
 * `float patternRoughness(vec2 p)`, a roughness map drawn from noise like the
 * rest (0 a mirror, 1 chalk) which takes the place of `roughness`, and
 * `float patternOcclusion(vec2 p)`, how much of the light from all round
 * reaches it (0 none, 1 all: less down in a joint). `ground` is for what the
 * fight stands on: see GroundOcclusion. `mirror` is for a floor that reflects
 * the arena where it is smooth enough: see ArenaReflections; it may define
 * `vec2 patternTilt(vec2 p)`, how far ripples lean it. `p` is the mesh's local
 * x/y (a ground plane laid flat: metres across the floor). uTime is provided.
 */
export function patternMaterial(pattern: string, opts: { uniforms?: Uniforms; roughness?: number; metalness?: number; glow?: boolean; ground?: boolean; mirror?: Shine; transparent?: boolean; opacity?: number } = {}): THREE.MeshStandardMaterial {
  const uniforms: Uniforms = { uTime: { value: 0 }, ...opts.uniforms };
  const m = new THREE.MeshStandardMaterial({
    roughness: opts.roughness ?? 0.9,
    metalness: opts.metalness ?? 0,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
  });
  const decl = Object.keys(uniforms).map((k) => `uniform ${typeof uniforms[k].value === "number" ? "float" : "vec3"} ${k};`).join("\n");
  const draws = (name: string) => new RegExp(`\\bfloat ${name}\\(`).test(pattern);
  const occlusion = opts.ground ? noOcclusion() : null;
  const mirror = opts.mirror ? noMirror(opts.mirror) : null;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, occlusion, mirror);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vPatternPos;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPatternPos = position.xy;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec2 vPatternPos;\n${decl}\n${GLSL_LIB}\n${pattern}`)
      .replace("vec4 diffuseColor = vec4( diffuse, opacity );", "vec4 diffuseColor = vec4( patternColor(vPatternPos), opacity );");
    if (draws("patternRoughness")) {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <roughnessmap_fragment>",
        "#include <roughnessmap_fragment>\nroughnessFactor = clamp(patternRoughness(vPatternPos), 0.0, 1.0);",
      );
    }
    if (occlusion) {
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec2 vGroundAt;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGroundAt = (modelMatrix * vec4(position, 1.0)).xz;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\nvarying vec2 vGroundAt;\n${OCCLUSION_GLSL}`)
        .replace("#include <aomap_fragment>", `
          float open = groundOcclusion(vGroundAt);
          reflectedLight.directDiffuse *= mix(1.0, open, ${OCCLUSION.onSun.toFixed(2)}); reflectedLight.directSpecular *= open;
          ${draws("patternOcclusion") ? "open *= patternOcclusion(vPatternPos);" : ""}
          reflectedLight.indirectDiffuse *= open; reflectedLight.indirectSpecular *= open;`);
    }
    if (mirror) {
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vMirrorAt;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMirrorAt = (modelMatrix * vec4(position, 1.0)).xyz;");
      // The reflection takes the place of the sky's colours in the surface; the sun's glint stays on top.
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\nvarying vec3 vMirrorAt;\n${MIRROR_GLSL}`)
        .replace("#include <opaque_fragment>", `
          vec3 eye = normalize(cameraPosition - vMirrorAt);
          float share = mirrorShare(eye, roughnessFactor);
          if (share > 0.004) {
            vec2 tilt = ${/\bvec2 patternTilt\(/.test(pattern) ? "patternTilt(vPatternPos) * vec2(1.0, -1.0)" : "vec2(0.0)"};
            vec3 glint = reflectedLight.directSpecular;
            outgoingLight = mix(outgoingLight - glint, mirrorSeen(vMirrorAt, eye, tilt, roughnessFactor), share) + glint;
          }
          #include <opaque_fragment>`);
    }
    if (opts.glow) {
      shader.fragmentShader = shader.fragmentShader.replace(
        "vec3 totalEmissiveRadiance = emissive;",
        "vec3 totalEmissiveRadiance = emissive + patternGlow(vPatternPos);",
      );
    }
  };
  // Every pattern material compiles its own program.
  m.customProgramCacheKey = () => `${occlusion ? "ground|" : ""}${mirror ? "mirror|" : ""}${pattern}`;
  m.userData.uniforms = uniforms;
  if (occlusion) m.userData.occlusion = occlusion;
  if (mirror) m.userData.mirror = mirror;
  return m;
}

/** Advance uTime on pattern materials. */
export function tickPatterns(materials: readonly THREE.Material[], time: number): void {
  for (const m of materials) {
    const u = (m.userData as { uniforms?: Uniforms }).uniforms;
    if (u?.uTime) u.uTime.value = time;
  }
}

/** A sky: a gradient dome from the zenith to the horizon, and below it. */
export function SkyDome({ top, horizon, bottom, sun }: { top: string; horizon: string; bottom: string; sun?: { dir: readonly [number, number, number]; color: string; size?: number } }) {
  const material = useMemo(() => new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(top) },
      uHorizon: { value: new THREE.Color(horizon) },
      uBottom: { value: new THREE.Color(bottom) },
      uSunDir: { value: new THREE.Vector3(...(sun?.dir ?? [0, 1, 0])).normalize() },
      uSunColor: { value: new THREE.Color(sun?.color ?? "#ffffff") },
      uSunSize: { value: sun ? sun.size ?? 0.035 : 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uBottom; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uSunSize;
      varying vec3 vDir;
      void main() {
        float h = vDir.y;
        vec3 col = h > 0.0 ? mix(uHorizon, uTop, pow(smoothstep(0.0, 0.75, h), 0.8)) : mix(uHorizon, uBottom, smoothstep(0.0, 0.25, -h));
        float d = 1.0 - dot(normalize(vDir), uSunDir);
        col += uSunColor * (smoothstep(uSunSize, uSunSize * 0.6, d) + 0.35 * exp(-d * 18.0)) * step(0.0001, uSunSize);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  }), [top, horizon, bottom, sun]);
  useEffect(() => () => material.dispose(), [material]);
  return (
    <mesh material={material} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[280, 32, 16]} />
    </mesh>
  );
}

/**
 * An invisible wall around the arena, tall enough that nobody, flying or
 * not, leaves it: `segments` boxes on a circle of `radius`.
 */
export function BoundaryWall({ radius, segments = 48, height = 40 }: { radius: number; segments?: number; height?: number }) {
  const boxes = useMemo(() => {
    const w = ((2 * Math.PI * radius) / segments) * 1.08;
    return Array.from({ length: segments }, (_, i) => {
      const a = (i / segments) * Math.PI * 2;
      return { x: Math.sin(a) * (radius + 0.5), z: Math.cos(a) * (radius + 0.5), a, w };
    });
  }, [radius, segments]);
  return (
    <RigidBody type="fixed" colliders={false}>
      {boxes.map((b, i) => (
        <CuboidCollider key={i} args={[b.w / 2, height / 2, 0.5]} position={[b.x, height / 2, b.z]} rotation={[0, b.a, 0]} />
      ))}
    </RigidBody>
  );
}

/**
 * Particles drifting through the arena, wrapping around a box: snow falling,
 * embers rising, petals carried on the wind. All the motion is in the shader.
 */
export function DriftParticles({
  count, area, center = [0, 0, 0], velocity, sway = 0.5, size = 0.08, color, additive = false, opacity = 0.9,
}: {
  count: number; area: readonly [number, number, number]; center?: readonly [number, number, number];
  velocity: readonly [number, number, number]; sway?: number; size?: number; color: string; additive?: boolean; opacity?: number;
}) {
  const { geometry, material } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    let s = 1234567;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = rnd() * area[0];
      pos[i * 3 + 1] = rnd() * area[1];
      pos[i * 3 + 2] = rnd() * area[2];
      seed[i] = rnd();
    }
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(...center), Math.hypot(...area));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uArea: { value: new THREE.Vector3(...area) },
        uCenter: { value: new THREE.Vector3(...center) },
        uVel: { value: new THREE.Vector3(...velocity) },
        uSway: { value: sway },
        uSize: { value: size },
        uColor: { value: new THREE.Color(color) },
        uOpacity: { value: opacity },
      },
      vertexShader: /* glsl */ `
        uniform float uTime; uniform vec3 uArea; uniform vec3 uCenter; uniform vec3 uVel; uniform float uSway; uniform float uSize;
        attribute float aSeed;
        varying float vSeed;
        void main() {
          vSeed = aSeed;
          vec3 p = position + uVel * uTime * (0.7 + 0.6 * aSeed);
          p.x += sin(uTime * (0.8 + aSeed) + aSeed * 40.0) * uSway;
          p.z += cos(uTime * (0.6 + aSeed) + aSeed * 23.0) * uSway;
          p = mod(p, uArea) - uArea * 0.5 + uCenter;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = uSize * (0.6 + aSeed * 0.8) * 900.0 / -mv.z;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uOpacity;
        varying float vSeed;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.15, d) * uOpacity;
          gl_FragColor = vec4(uColor * (0.85 + 0.3 * vSeed), a);
        }
      `,
    });
    return { geometry: g, material: m };
  }, [count, area, center, velocity, sway, size, color, additive, opacity]);
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  useGameFrame((_, __, time) => tickDrift(material, time));
  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={5} />;
}

function tickDrift(m: THREE.ShaderMaterial, t: number) {
  m.uniforms.uTime.value = t;
}

/** Where a copy goes. It is turned by `ry` and then tilted by `rx`/`rz`; with `tiltFirst`, tilted and then turned (leaves round a stem). */
export type Placement = { x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number; rx?: number; rz?: number; tiltFirst?: boolean };

/** One instanced mesh for many copies of a geometry. */
export function instanced(geometry: THREE.BufferGeometry, material: THREE.Material, items: readonly Placement[], shadows = true): THREE.InstancedMesh {
  if (material instanceof THREE.MeshStandardMaterial && !material.userData.uniforms) clearStone(material); // (never in front of the fight)
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  items.forEach((b, i) => {
    q.setFromEuler(e.set(b.rx ?? 0, b.ry, b.rz ?? 0, b.tiltFirst ? "YXZ" : "XYZ"));
    m.compose(new THREE.Vector3(b.x, b.y, b.z), q, new THREE.Vector3(b.sx, b.sy, b.sz));
    mesh.setMatrixAt(i, m);
  });
  mesh.castShadow = shadows;
  mesh.receiveShadow = shadows;
  return mesh;
}

/** The same for things that come in several `shapes`, dealt out in turn, so that no two side by side are alike. */
export function instancedMix(shapes: readonly THREE.BufferGeometry[], material: THREE.Material, items: readonly Placement[], shadows = true): THREE.InstancedMesh[] {
  return shapes.map((g, k) => instanced(g, material, items.filter((_, i) => i % shapes.length === k), shadows)).filter((m) => m.count > 0);
}

/** A repeatable random sequence (so an arena looks the same every time). */
export function seeded(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Dispose geometries and materials when an arena unmounts. */
export function useDisposeAll(items: readonly { dispose(): void }[]): void {
  useEffect(() => () => items.forEach((i) => i.dispose()), [items]);
}
