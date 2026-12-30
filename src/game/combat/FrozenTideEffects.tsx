"use client";

// Frozen Tide drawn: the wave that surges out round the caster and freezes, and
// the ring of frost that spreads across the ground under it. (Its timing is in
// tide.ts; the ribbons off the caster's hands are pushed by PlayerModel, and the
// spray and ice thrown out with it by tideFx in effectsState.)
//
// Nothing here fades by going see-through. Each surface is worn away by noise
// that scrolls over it, so it tears into wisps with sharp, burning edges; the
// seafoam on its crest, its rim and those edges is brighter than white, which is
// what the bloom picks out.

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { gameNow } from "../clock";
import { useGameFrame } from "../useGameFrame";
import { borrowLook, restoreLook, shatter } from "./effectsState";
import { TIDE, TIDE_COUNT, TIDE_MS, newTideShape, tideShape, tides } from "./tide";
import type { Tide } from "./tide";

const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  // The same, repeating every "per" across: it closes on itself round a ring.
  float ringNoise(vec2 p, float per) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    float a = mod(i.x, per), b = mod(i.x + 1.0, per);
    return mix(mix(hash(vec2(a, i.y)), hash(vec2(b, i.y)), f.x), mix(hash(vec2(a, i.y + 1.0)), hash(vec2(b, i.y + 1.0)), f.x), f.y);
  }
  float ringFbm(vec2 p, float per) {
    float v = 0.0, a = 0.5;
    for (int k = 0; k < 4; k++) { v += a * ringNoise(p, per); p *= 2.0; per *= 2.0; a *= 0.5; }
    return smoothstep(0.18, 0.78, v); // (spread over the whole of 0..1)
  }
  // How far a point is from the seams between a field of scattered cells: cracks in ice.
  float seams(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); float d1 = 8.0, d2 = 8.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = 0.1 + 0.8 * vec2(hash(i + g), hash(i + g + 17.0));
      float d = length(g + o - f);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
    }
    return d2 - d1;
  }
  // (a direction of nothing must never reach normalize: a pixel that is not a
  // number spreads through the bloom into a black square)
  vec3 safeDir(vec3 v, vec3 other) { float l = length(v); return l > 1e-5 ? v / l : other; }
`;

/** For the fragment shaders only. */
const FOAM = /* glsl */ `
  // An effect right in front of the camera is worn away too, so it never hides the fight.
  float tooNear() { return 1.0 - smoothstep(0.9, 3.4, 1.0 / gl_FragCoord.w); }
  const vec3 SEAFOAM = vec3(0.56, 1.0, 0.88);
`;

// --- the wave ------------------------------------------------------------------

const AROUND = 160;
const UP = 20;

const TIDE_VERT = /* glsl */ `
  uniform float uRadius; uniform float uHeight; uniform float uFlow; uniform float uSeed;
  varying vec2 vUv; varying vec3 vNormal; varying vec3 vView;
  ${NOISE}
  // The wall of water at an angle round the ring and a height (0 foot, 1 lip) up its face.
  vec3 wall(float ang, float v) {
    vec2 dir = vec2(cos(ang), sin(ang));
    // Crests of different heights travel round it, and ripples run up the face.
    float swell = noise(dir * 2.4 + uSeed + uFlow * 0.8);
    float chop = noise(dir * 8.0 - uSeed + vec2(uFlow * 1.6, -uFlow));
    float h = uHeight * (0.45 + 0.65 * swell + 0.3 * chop);
    float ripple = noise(dir * 13.0 + vec2(v * 4.0 - uFlow * 5.0, uSeed)) - 0.5;
    // The foot drags behind; the lip curls over ahead.
    float lean = (0.8 * v * v * v - 0.5 * (1.0 - v) * (1.0 - v)) * h;
    float r = uRadius + lean + ripple * 0.28 * h * v;
    return vec3(dir.x * r, h * sin(v * 1.95), dir.y * r);
  }
  void main() {
    vUv = uv;
    float ang = uv.x * 6.2831853;
    vec3 p = wall(ang, uv.y);
    vec3 along = wall(ang + 0.02, uv.y) - p, up = wall(ang, uv.y + 0.03) - p;
    vNormal = normalMatrix * safeDir(cross(up, along), vec3(0.0, 1.0, 0.0));
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vView = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

const TIDE_FRAG = /* glsl */ `
  uniform float uErode; uniform float uFreeze; uniform float uFlow; uniform float uSeed;
  varying vec2 vUv; varying vec3 vNormal; varying vec3 vView;
  ${NOISE}
  ${FOAM}
  void main() {
    // Water climbing the face: broad currents, and finer streaks that run faster.
    float body = ringFbm(vec2(vUv.x * 14.0, vUv.y * 2.0 - uFlow * 1.7 + uSeed), 14.0);
    float fine = ringFbm(vec2(vUv.x * 44.0, vUv.y * 4.0 - uFlow * 3.6 - uSeed), 44.0);
    float torn = body * 0.62 + fine * 0.38;

    // It freezes from the foot up, along a ragged line.
    float ice = smoothstep(-0.08, 0.08, uFreeze * 1.5 - 0.2 - vUv.y - (body - 0.5) * 0.4);

    // Erosion: the lip is always in tatters (ice holds together better), and the rest follows.
    float gone = uErode * 1.3 + smoothstep(0.66, 1.0, vUv.y) * mix(0.62, 0.3, ice) + tooNear() * 1.3;
    float left = torn + 0.14 - gone;
    float a = smoothstep(0.0, 0.06, left);
    if (a < 0.01) discard;
    float wisp = 1.0 - smoothstep(0.02, 0.17, left);

    vec3 v = safeDir(vView, vec3(0.0, 0.0, 1.0));
    vec3 flatN = safeDir(cross(dFdx(vView), dFdy(vView)), v);
    vec3 n = safeDir(mix(safeDir(vNormal, v), flatN, ice * 0.6), v);
    float face = min(1.0, abs(dot(n, v)));
    float fres = pow(max(0.0, 1.0 - face), 2.8);

    // Water: deep at the foot, clear toward the crest, bright lines carried along it.
    vec3 water = mix(vec3(0.015, 0.13, 0.27), vec3(0.05, 0.44, 0.60), clamp(vUv.y * 0.75 + body * 0.45, 0.0, 1.0));
    float line = smoothstep(0.86, 0.98, 1.0 - abs(2.0 * fine - 1.0));
    water = mix(water, SEAFOAM * 0.95, line * 0.45);

    // Ice: pale plates, darker where they face you, cracked.
    float crack = 1.0 - smoothstep(0.02, 0.09, seams(vec2(vUv.x * 60.0, vUv.y * 3.4 + uSeed)));
    vec3 frozen = mix(vec3(0.70, 0.90, 0.98), vec3(0.26, 0.55, 0.76), smoothstep(0.35, 0.95, face));
    frozen = mix(frozen, vec3(0.95, 1.05, 1.1), crack * 0.7);

    vec3 col = mix(water, frozen, ice);
    // Seafoam, brighter than white: the crest, the rim (Fresnel) and the edges tearing away.
    float crest = smoothstep(0.62, 0.95, vUv.y + (fine - 0.5) * 0.5);
    col = mix(col, SEAFOAM * 1.6, crest * mix(0.8, 0.35, ice));
    col += SEAFOAM * fres * mix(1.7, 1.1, ice);
    col = mix(col, vec3(0.80, 1.0, 0.95) * 2.1, wisp * 0.9);
    // (the line where water is turning to ice)
    col += vec3(0.7, 1.0, 1.0) * 1.6 * ice * (1.0 - ice) * 4.0 * step(0.001, uFreeze);

    gl_FragColor = vec4(col, a * mix(0.84, 0.97, clamp(fres + wisp + crest, 0.0, 1.0)));
  }
`;

// --- the frost on the ground -------------------------------------------------------

const FROST_VERT = /* glsl */ `
  uniform float uSize;
  varying vec2 vAt; varying vec3 vWorld;
  void main() {
    vAt = position.xz * uSize;
    vec4 w = modelMatrix * vec4(position.x * uSize, position.y, position.z * uSize, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const FROST_FRAG = /* glsl */ `
  uniform float uFront; uniform float uMelt; uniform float uEdge; uniform float uFlow; uniform float uSeed; uniform vec2 uGround;
  varying vec2 vAt; varying vec3 vWorld;
  ${NOISE}
  ${FOAM}
  // The frost's surface: plates with needles of ice growing outward across them.
  float frostAt(vec2 p) {
    float r = length(p);
    vec2 dir = p / max(r, 1e-4);
    float needles = noise(dir * 30.0 + vec2(uSeed, r * 0.7));
    float flecks = noise(p * 7.0 + uSeed);
    return needles * 0.55 + flecks * 0.45;
  }
  void main() {
    if (abs(vWorld.x) > uGround.x || abs(vWorld.z) > uGround.y) discard; // (nothing hangs over an open drop)
    float r = length(vAt);
    vec2 dir = vAt / max(r, 1e-4);
    // The front is jagged: some crystals run out ahead of the rest.
    float jag = (noise(dir * 11.0 + uSeed) - 0.6) * 0.9 + (noise(dir * 37.0 - uSeed) - 0.6) * 0.5;
    float in_ = uFront + jag * min(1.0, uFront * 0.4) - r;
    if (in_ < 0.0) discard;

    float frost = frostAt(vAt);
    float plate = seams(vAt * 1.5 + uSeed);
    float crack = 1.0 - smoothstep(0.02, 0.07, plate);
    float feather = 1.0 - smoothstep(0.02, 0.10, seams(vAt * 4.5 - uSeed));
    // Worn by noise that creeps outward over it. A ring: thick behind its edge, thin near the caster.
    float creep = noise(dir * 9.0 + vec2(r * 1.4 - uFlow * 0.9, uSeed));
    float solid = frost * 0.6 + creep * 0.4 + crack * 0.35 + feather * 0.12;
    float thin = smoothstep(0.9, max(1.6, uFront * 0.9), in_) * 0.72;
    float left = solid + 0.06 - thin - uMelt * 1.45 - tooNear();
    float a = smoothstep(0.0, 0.08, left);
    if (a < 0.01) discard;
    float wisp = (1.0 - smoothstep(0.02, 0.14, left)) * smoothstep(0.0, 0.1, uMelt);

    // Fresnel off the frost's rough surface: it catches the light toward the far side.
    vec2 e = vec2(0.03, 0.0);
    vec3 n = normalize(vec3(frost - frostAt(vAt + e.xy), 0.09, frost - frostAt(vAt + e.yx)));
    vec3 v = safeDir(cameraPosition - vWorld, vec3(0.0, 1.0, 0.0));
    float fres = pow(max(0.0, 1.0 - abs(dot(n, v))), 3.0);

    vec3 col = mix(vec3(0.30, 0.58, 0.76), vec3(0.80, 0.93, 0.98), smoothstep(0.25, 0.8, solid));
    col = mix(col, vec3(0.97, 1.0, 1.0), max(crack, feather * 0.5) * 0.7);
    col += SEAFOAM * fres * 0.5;
    // The leading edge burns while it is still spreading, and so do the edges melting away.
    float rim = 1.0 - smoothstep(0.03, 0.32, in_);
    col = mix(col, SEAFOAM * 2.2, rim * uEdge);
    col = mix(col, SEAFOAM * 1.7, wisp * 0.7);
    // (glints, winking as the frost creeps)
    col += vec3(0.9, 1.0, 1.0) * 1.4 * smoothstep(0.93, 0.99, noise(vAt * 19.0 + uFlow * 0.5)) * (1.0 - uMelt);
    gl_FragColor = vec4(col, a * mix(0.72, 0.95, max(rim * uEdge, crack)));
  }
`;

const EVERYWHERE = 1e4;

function makeResources() {
  const wall = new THREE.PlaneGeometry(1, 1, AROUND, UP);
  const ground = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2);
  const look = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending } as const;
  const value = (names: string[]) => Object.fromEntries(names.map((n) => [n, { value: 0 }]));
  const walls = Array.from({ length: TIDE_COUNT }, () => new THREE.ShaderMaterial({
    vertexShader: TIDE_VERT, fragmentShader: TIDE_FRAG, ...look,
    uniforms: value(["uRadius", "uHeight", "uFlow", "uSeed", "uErode", "uFreeze"]),
  }));
  const frosts = Array.from({ length: TIDE_COUNT }, () => new THREE.ShaderMaterial({
    vertexShader: FROST_VERT, fragmentShader: FROST_FRAG, ...look, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    uniforms: { ...value(["uSize", "uFront", "uMelt", "uEdge", "uFlow", "uSeed"]), uGround: { value: new THREE.Vector2(EVERYWHERE, EVERYWHERE) } },
  }));
  return { wall, ground, walls, frosts };
}
type Resources = ReturnType<typeof makeResources>;
type Meshes = (THREE.Mesh | null)[];

const shape = newTideShape();

/** The standing ice gives way: shards thrown off all round it. */
function breakUp(t: Tide, now: number) {
  t.broke = true;
  const was = borrowLook("water");
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + t.seed;
    shatter(now, t.x + Math.cos(a) * t.reach, t.y + t.height * 0.5, t.z + Math.sin(a) * t.reach, false);
  }
  restoreLook(was);
}

function drawTides(res: Resources, walls: Meshes, frosts: Meshes, now: number, terrace: { x: number; z: number } | undefined) {
  tides.forEach((t, i) => {
    const wall = walls[i], frost = frosts[i];
    if (!wall || !frost) return;
    const age = now - t.bornAt;
    if (t.alive && age > TIDE_MS) t.alive = false;
    if (!t.alive || age < 0) { wall.visible = frost.visible = false; return; }
    const s = tideShape(t, age, shape);
    if (t.freezes && !t.broke && age >= TIDE.breakAt) breakUp(t, now);
    wall.visible = s.erode < 1 && s.height > 0.01;
    if (wall.visible) {
      wall.position.set(t.x, t.y, t.z);
      const u = res.walls[i].uniforms;
      u.uRadius.value = s.radius; u.uHeight.value = s.height; u.uFlow.value = s.flow; u.uSeed.value = t.seed;
      u.uErode.value = s.erode; u.uFreeze.value = s.freeze;
    }
    frost.visible = s.melt < 1;
    if (frost.visible) {
      // (each one a hair above the last, where two rings overlap)
      frost.position.set(t.x, t.y + 0.035 + i * 0.004, t.z);
      const u = res.frosts[i].uniforms;
      u.uSize.value = t.frost + 0.7; u.uFront.value = s.front; u.uMelt.value = s.melt; u.uEdge.value = s.edge;
      u.uFlow.value = age / 1000; u.uSeed.value = t.seed;
      (u.uGround.value as THREE.Vector2).set(terrace?.x ?? EVERYWHERE, terrace?.z ?? EVERYWHERE);
    }
  });
}

/** `terrace`: where the arena's ground ends at an open drop (half its width and depth), if it does. */
export function FrozenTideEffects({ terrace }: { terrace?: { x: number; z: number } }) {
  const walls = useRef<Meshes>([]);
  const frosts = useRef<Meshes>([]);
  const res = useMemo(() => makeResources(), []);

  useEffect(
    () => () => {
      res.wall.dispose();
      res.ground.dispose();
      for (const m of [...res.walls, ...res.frosts]) m.dispose();
    },
    [res],
  );

  useGameFrame(() => drawTides(res, walls.current, frosts.current, gameNow(), terrace));

  return (
    <>
      {res.frosts.map((mat, i) => (
        <mesh key={`f${i}`} ref={(m) => { frosts.current[i] = m; }} geometry={res.ground} material={mat} visible={false} frustumCulled={false} renderOrder={3} />
      ))}
      {res.walls.map((mat, i) => (
        <mesh key={`w${i}`} ref={(m) => { walls.current[i] = m; }} geometry={res.wall} material={mat} visible={false} frustumCulled={false} renderOrder={10} />
      ))}
    </>
  );
}
