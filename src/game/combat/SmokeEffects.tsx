"use client";

// The dust and smoke drawn (smoke.ts says where each puff is): low-poly balls, all
// in one draw, shaded in three flat bands of light by the arena's sun. They are
// solid, so a cluster reads as one drawn cloud, and noise eats them away.

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { gameNow } from "../clock";
import { useGameFrame } from "../useGameFrame";
import type { ArenaDef } from "../world/arenas";
import { NOISE } from "./shaderNoise";
import { PUFF_COUNT, puffShape, puffs } from "./smoke";
import type { PuffShape } from "./smoke";

const VERT = /* glsl */ `
  attribute vec4 aPuff;  // where it is, and its size
  attribute vec2 aState; // how far eaten away, and its seed
  varying vec3 vBall; varying vec3 vWorld; varying float vBurn; varying float vSeed;
  ${NOISE}
  void main() {
    vBurn = aState.x; vSeed = aState.y;
    // Lumpy: each ball swells and dents in its own places.
    float lump = noise(position.xy * 1.9 + vSeed) + noise(position.yz * 1.9 - vSeed * 1.7);
    vBall = position * (0.86 + 0.16 * lump);
    vec4 world = vec4(aPuff.xyz + vBall * aPuff.w, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const FRAG = /* glsl */ `
  uniform vec3 uSun; uniform vec3 uLight; uniform vec3 uMid; uniform vec3 uDark;
  varying vec3 vBall; varying vec3 vWorld; varying float vBurn; varying float vSeed;
  ${NOISE}
  void main() {
    // Eaten away from its shadow side, so what is left last is a curl of light; and broken up into dots
    // right in front of the camera.
    vec3 out1 = safeDir(vBall, vec3(0.0, 1.0, 0.0));
    float n = noise(vBall.xy * 2.1 + vSeed) * 0.5 + noise(vBall.yz * 2.1 - vSeed) * 0.5;
    float left = n * 0.42 + 0.46 * (dot(out1, uSun) * 0.5 + 0.5) + 0.12 - vBurn;
    if (left < 0.0) discard;
    float kept = smoothstep(1.2, 3.2, 1.0 / gl_FragCoord.w);
    if (kept < 1.0 && kept <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;
    // Three flat bands of light, their edges a little uneven, as if drawn. (Shaded round: faceted, it looks like rock.)
    vec3 facet = safeDir(cross(dFdx(vWorld), dFdy(vWorld)), vec3(0.0, 1.0, 0.0));
    vec3 normal = safeDir(mix(out1, facet, 0.12), vec3(0.0, 1.0, 0.0));
    float lit = dot(normal, uSun) * 0.5 + 0.5 + (n - 0.5) * 0.14;
    vec3 col = lit > 0.60 ? uLight : lit > 0.33 ? uMid : uDark;
    // A bright line round its outline (Fresnel), where light comes through thin smoke.
    float rim = 1.0 - abs(dot(out1, safeDir(cameraPosition - vWorld, vec3(0.0, 0.0, 1.0))));
    if (rim > 0.78) col = mix(col, uLight * 1.15, 0.75);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** The three bands of drawn dust, before the arena's light falls on them. */
const DUST = { light: "#f8ecd2", mid: "#dcc09a", dark: "#ab8a66" } as const;
/** How bright they stand under a sun of intensity 1.8 (a dimmer arena's are dimmer). */
const SUN_AT_FULL = 1.8;

const _shape: PuffShape = { x: 0, y: 0, z: 0, size: 0, burn: 0 };

/** The bands of dust under an arena's sun. (Its colour is taken half way: dust in a red dusk is still dust.) */
function lightSmoke(material: THREE.ShaderMaterial, sun: ArenaDef["sun"]): void {
  const u = material.uniforms;
  u.uSun.value.set(...sun.position).normalize();
  const tint = new THREE.Color(sun.color).lerp(new THREE.Color("#ffffff"), 0.5).multiplyScalar(0.55 + 0.45 * Math.min(1.1, sun.intensity / SUN_AT_FULL));
  u.uLight.value.set(DUST.light).multiply(tint);
  u.uMid.value.set(DUST.mid).multiply(tint);
  u.uDark.value.set(DUST.dark).multiply(tint);
}

/** Every puff there is now, into the one draw. */
function writePuffs(geometry: THREE.InstancedBufferGeometry, where: THREE.InstancedBufferAttribute, state: THREE.InstancedBufferAttribute, now: number): void {
  let n = 0;
  for (const p of puffs) {
    if (!p.alive) continue;
    if (!puffShape(p, now, _shape)) { p.alive = false; continue; }
    where.setXYZW(n, _shape.x, _shape.y, _shape.z, _shape.size);
    state.setXY(n, _shape.burn, p.seed);
    n++;
  }
  if (n === 0) where.setXYZW(0, 0, 0, 0, 0);
  geometry.instanceCount = Math.max(1, n);
  where.needsUpdate = true;
  state.needsUpdate = true;
}

export function SmokeEffects({ sun }: { sun: ArenaDef["sun"] }) {
  const { mesh, geometry, material, where, state } = useMemo(() => {
    const ball = new THREE.IcosahedronGeometry(1, 2);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute("position", ball.getAttribute("position"));
    const where = new THREE.InstancedBufferAttribute(new Float32Array(PUFF_COUNT * 4), 4).setUsage(THREE.DynamicDrawUsage);
    const state = new THREE.InstancedBufferAttribute(new Float32Array(PUFF_COUNT * 2), 2).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("aPuff", where);
    geometry.setAttribute("aState", state);
    geometry.instanceCount = 1; // (one, of no size, until there is dust: enough to have the shader ready)
    const material = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { uSun: { value: new THREE.Vector3(0, 1, 0) }, uLight: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uDark: { value: new THREE.Color() } },
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    return { mesh, geometry, material, where, state };
  }, []);

  useEffect(() => lightSmoke(material, sun), [material, sun]);
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);

  useGameFrame(() => writePuffs(geometry, where, state, gameNow()));

  return <primitive object={mesh} />;
}
