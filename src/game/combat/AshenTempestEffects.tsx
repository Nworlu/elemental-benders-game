"use client";

// Ashen Tempest drawn: the wall of flame that bursts out round the caster, the
// whirl of fire that climbs from its heart, and the scorched ground under them.
// (Its timing is in tempest.ts; the ribbons of flame off his hands and feet are
// pushed by PlayerModel, and the sparks and ash thrown out with it by tempestFx
// in effectsState.)
//
// Nothing here fades by going see-through. Noise races up through the flames and
// wears them into tongues; as they burn out, a glowing line eats across them and
// leaves ash behind it, like paper burning.

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { gameNow } from "../clock";
import { useGameFrame } from "../useGameFrame";
import { embersOff } from "./effectsState";
import { FLAME, NOISE, TOO_NEAR } from "./shaderNoise";
import { TEMPEST, TEMPEST_COUNT, TEMPEST_MS, newTempestShape, tempestShape, tempests } from "./tempest";
import type { Tempest } from "./tempest";

// --- the flames: the wall, and the whirl ---------------------------------------------

const AROUND = 160;
const UP = 28;

/** How a surface of flame stands: `place` puts the point at an angle round it and a height (0 foot, 1 tip) up it. */
const flameVert = (place: string) => /* glsl */ `
  uniform float uRadius; uniform float uHeight; uniform float uFlow; uniform float uSeed;
  varying vec2 vUv; varying vec3 vNormal; varying vec3 vView;
  ${NOISE}
  ${place}
  void main() {
    vUv = uv;
    float ang = uv.x * 6.2831853;
    vec3 p = place(ang, uv.y);
    vec3 along = place(ang + 0.02, uv.y) - p, up = place(ang, uv.y + 0.03) - p;
    vNormal = normalMatrix * safeDir(cross(up, along), vec3(0.0, 1.0, 0.0));
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vView = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

const WALL_VERT = flameVert(/* glsl */ `
  vec3 place(float ang, float v) {
    vec2 dir = vec2(cos(ang), sin(ang));
    // Great tongues and small ones, leaping at different heights round it.
    float swell = noise(dir * 2.6 + uSeed + uFlow * 1.4);
    float leap = noise(dir * 7.0 - uSeed + vec2(uFlow * 2.6, -uFlow * 1.8));
    float h = uHeight * (0.4 + 0.8 * swell + 0.6 * leap);
    // The foot runs ahead; the tips are dragged back and round, licking in and out.
    float lick = noise(dir * 9.0 + vec2(v * 3.0 - uFlow * 6.0, uSeed)) - 0.5;
    float r = max(0.05, uRadius - 0.55 * v * v * h + lick * 0.6 * h * v);
    float a = ang + v * v * 0.35;
    return vec3(cos(a) * r, h * v, sin(a) * r);
  }
`);

const WHIRL_VERT = flameVert(/* glsl */ `
  // (uRadius: its width at the top; it stands on a narrow foot)
  vec3 place(float ang, float v) {
    float a = ang - v * 2.6 + uFlow * 7.0;
    vec2 dir = vec2(cos(a), sin(a));
    float lump = noise(dir * 2.0 + vec2(uSeed, v * 4.0 - uFlow * 5.0));
    float r = mix(uRadius * 0.28, uRadius, pow(max(v, 0.0), 1.5)) * (0.7 + 0.6 * lump);
    // Its spine sways as it climbs.
    vec2 sway = vec2(sin(v * 4.0 - uFlow * 6.0 + uSeed), cos(v * 3.4 - uFlow * 5.0)) * 0.22 * uRadius * v;
    return vec3(dir.x * r + sway.x, uHeight * v * (0.85 + 0.3 * lump * v), dir.y * r + sway.y);
  }
`);

/** `tongues`: how many go round it; `slant`: how far they lean round it on the way up; `gaps`: how much of it is torn open. */
const flameFrag = (tongues: number, slant: number, gaps: number) => /* glsl */ `
  uniform float uBurn; uniform float uFlow; uniform float uSeed;
  varying vec2 vUv; varying vec3 vNormal; varying vec3 vView;
  ${NOISE}
  ${TOO_NEAR}
  ${FLAME}
  void main() {
    const float N = ${tongues.toFixed(1)};
    float lean = vUv.y * ${slant.toFixed(2)};
    // Fire racing up it: broad tongues, and finer ones that run faster.
    float broad = ringFbm(vec2(vUv.x * N + lean, vUv.y * 1.7 - uFlow * 3.0 + uSeed), N);
    float fine = ringFbm(vec2(vUv.x * N * 3.0 + lean * 3.0, vUv.y * 3.6 - uFlow * 5.6 - uSeed), N * 3.0);
    float torn = broad * 0.66 + fine * 0.34;

    // Erosion: whole at the foot, torn into tongues at the tips, and then all of it burns out.
    float left = torn + 0.42 - ${gaps.toFixed(2)} - vUv.y * vUv.y * 0.95 - uBurn * 1.45 - tooNear() * 1.5;
    float a = smoothstep(0.0, 0.045, left);
    if (a < 0.01) discard;

    vec3 v = safeDir(vView, vec3(0.0, 0.0, 1.0));
    vec3 n = safeDir(vNormal, v);
    float fres = pow(max(0.0, 1.0 - min(1.0, abs(dot(n, v)))), 2.6);

    // Hottest deep inside a tongue and low down; it cools toward its edges, its tips and its end.
    float heat = clamp(left * 0.80 + ${(gaps * 0.8).toFixed(2)} + (fine - 0.5) * 0.45 - vUv.y * 0.16 - uBurn * 0.2, 0.0, 1.0);
    vec3 col = flame(heat);
    // The rim catches the light (Fresnel).
    col += vec3(1.3, 0.30, 0.02) * fres * (1.0 - uBurn * 0.6);

    // Burning out: a glowing line eats across it, and what it has passed is ash.
    float spent = smoothstep(0.05, 0.3, uBurn);
    float ash = (1.0 - smoothstep(0.10, 0.16, left)) * spent;
    float line = smoothstep(0.08, 0.15, left) * (1.0 - smoothstep(0.17, 0.30, left)) * spent;
    col = mix(col, mix(vec3(0.030, 0.022, 0.020), vec3(0.17, 0.140, 0.125), fine), ash);
    col = mix(col, vec3(2.3, 0.62, 0.05), line * 0.85);
    // (and before that, its torn edges burn brightest)
    float edge = (1.0 - smoothstep(0.015, 0.09, left)) * (1.0 - spent);
    col = mix(col, vec3(2.0, 0.50, 0.03), edge * 0.8);

    gl_FragColor = vec4(col, a * mix(0.88, 1.0, clamp(heat + ash, 0.0, 1.0)));
  }
`;

// --- the scorched ground -----------------------------------------------------------------

const SCORCH_VERT = /* glsl */ `
  uniform float uSize;
  varying vec2 vAt; varying vec3 vWorld;
  void main() {
    vAt = position.xz * uSize;
    vec4 w = modelMatrix * vec4(position.x * uSize, position.y, position.z * uSize, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const SCORCH_FRAG = /* glsl */ `
  uniform float uFront; uniform float uHeat; uniform float uEdge; uniform float uGone; uniform float uFlow; uniform float uSeed; uniform vec2 uGround;
  varying vec2 vAt; varying vec3 vWorld;
  ${NOISE}
  ${TOO_NEAR}
  ${FLAME}
  // The burnt crust: lumps, and streaks blown outward from the blast.
  float crustAt(vec2 p) {
    float r = length(p);
    vec2 dir = p / max(r, 1e-4);
    return noise(p * 2.4 + uSeed) * 0.45 + noise(p * 8.0 - uSeed) * 0.27 + noise(p * 21.0 + uSeed) * 0.13 + noise(dir * 16.0 + vec2(uSeed, r * 1.6)) * 0.15;
  }
  void main() {
    if (abs(vWorld.x) > uGround.x || abs(vWorld.z) > uGround.y) discard; // (nothing hangs over an open drop)
    float r = length(vAt);
    vec2 dir = vAt / max(r, 1e-4);
    // The front runs out in tongues; none of it passes the reach of the blast.
    float jag = (noise(dir * 7.0 + uSeed) - 1.0) * 0.8 + (noise(dir * 26.0 - uSeed + uFlow * 1.5) - 1.0) * 0.45;
    float in_ = uFront + jag * min(1.0, uFront * 0.4) - r;
    if (in_ < 0.0) discard;

    float crust = crustAt(vAt);
    // Cracks: bent out of true by noise, wide in places and closed in others.
    vec2 bent = vAt + (vec2(noise(vAt * 1.7 + uSeed), noise(vAt * 1.7 - uSeed + 9.0)) - 0.5) * 1.1 + (vec2(noise(vAt * 6.0), noise(vAt * 6.0 + 5.0)) - 0.5) * 0.22;
    float open = smoothstep(0.30, 0.72, noise(vAt * 0.9 - uSeed));
    float crack = 1.0 - smoothstep(0.01, 0.02 + 0.11 * open, seams(bent * 0.95 + uSeed));
    float hair = (1.0 - smoothstep(0.01, 0.08, seams(bent * 2.7 - uSeed))) * smoothstep(0.45, 0.8, noise(vAt * 1.4 + uSeed * 2.0));
    // Worn by noise that creeps outward over it: a ring, thick behind its edge and thin near the caster.
    float creep = noise(dir * 8.0 + vec2(r * 1.3 - uFlow * 0.8, uSeed));
    float solid = crust * 0.62 + creep * 0.38 + crack * 0.2;
    float thin = smoothstep(0.9, max(1.6, uFront * 0.95), in_) * 0.16;
    float left = solid + 0.24 - thin - uGone * 1.55 - tooNear();
    float a = smoothstep(0.0, 0.09, left);
    if (a < 0.01) discard;

    // Fresnel off the rough crust: its far slopes catch the fire's light while it is hot.
    vec2 e = vec2(0.04, 0.0);
    vec3 n = normalize(vec3(crust - crustAt(vAt + e.xy), 0.07, crust - crustAt(vAt + e.yx)));
    vec3 v = safeDir(cameraPosition - vWorld, vec3(0.0, 1.0, 0.0));
    float fres = pow(max(0.0, 1.0 - abs(dot(n, v))), 3.0);

    // Char, going to pale ash as it cools.
    vec3 col = mix(vec3(0.012, 0.009, 0.008), vec3(0.060, 0.048, 0.043), smoothstep(0.3, 0.7, crust));
    col = mix(col, vec3(0.19, 0.172, 0.165), smoothstep(0.52, 0.78, crust) * (1.0 - uHeat) * 0.75);
    col += vec3(0.55, 0.11, 0.01) * fres * uHeat;
    // (the heat still in it, spreading out from the cracks)
    col += vec3(0.42, 0.06, 0.004) * (1.0 - smoothstep(0.0, 0.35, seams(bent * 0.95 + uSeed))) * uHeat * open;

    // Fire breathing in the cracks: the broad ones hold their heat longest.
    float breath = 0.65 + 0.35 * noise(vAt * 1.6 + vec2(uFlow * 1.7, -uFlow));
    float glow = crack * smoothstep(0.0, 0.45, uHeat) + hair * 0.75 * smoothstep(0.3, 0.9, uHeat);
    col = mix(col, flame(clamp(0.22 + uHeat * 0.75 * breath, 0.0, 1.0)), clamp(glow * breath * 1.2, 0.0, 1.0));
    // The leading edge burns while it spreads, and so do the edges being blown away.
    float rim = 1.0 - smoothstep(0.03, 0.38, in_);
    col = mix(col, vec3(2.3, 0.72, 0.06), rim * uEdge);
    float wisp = (1.0 - smoothstep(0.02, 0.10, left)) * smoothstep(0.0, 0.1, uGone);
    col = mix(col, vec3(1.5, 0.26, 0.015), wisp * 0.75 * (1.0 - uGone));

    gl_FragColor = vec4(col, a * mix(0.86, 1.0, clamp(rim * uEdge + glow, 0.0, 1.0)));
  }
`;

const EVERYWHERE = 1e4;

function makeResources() {
  const sheet = new THREE.PlaneGeometry(1, 1, AROUND, UP);
  const ground = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2);
  const look = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending } as const;
  const value = (names: string[]) => Object.fromEntries(names.map((n) => [n, { value: 0 }]));
  const flames = (vertexShader: string, fragmentShader: string) => Array.from({ length: TEMPEST_COUNT }, () => new THREE.ShaderMaterial({
    vertexShader, fragmentShader, ...look, uniforms: value(["uRadius", "uHeight", "uFlow", "uSeed", "uBurn"]),
  }));
  const walls = flames(WALL_VERT, flameFrag(18, 1.2, 0));
  const whirls = flames(WHIRL_VERT, flameFrag(7, 3.2, 0.42));
  const scorches = Array.from({ length: TEMPEST_COUNT }, () => new THREE.ShaderMaterial({
    vertexShader: SCORCH_VERT, fragmentShader: SCORCH_FRAG, ...look, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    uniforms: { ...value(["uSize", "uFront", "uHeat", "uEdge", "uGone", "uFlow", "uSeed"]), uGround: { value: new THREE.Vector2(EVERYWHERE, EVERYWHERE) } },
  }));
  return { sheet, ground, walls, whirls, scorches };
}
type Resources = ReturnType<typeof makeResources>;
type Meshes = (THREE.Mesh | null)[];

const shape = newTempestShape();

/** Set one sheet of flame, or put it out. */
function drawFlame(mesh: THREE.Mesh, mat: THREE.ShaderMaterial, t: Tempest, flow: number, radius: number, height: number, burn: number) {
  mesh.visible = burn < 1 && height > 0.01;
  if (!mesh.visible) return;
  mesh.position.set(t.x, t.y, t.z);
  const u = mat.uniforms;
  u.uRadius.value = radius; u.uHeight.value = height; u.uBurn.value = burn; u.uFlow.value = flow; u.uSeed.value = t.seed;
}

function drawTempests(res: Resources, walls: Meshes, whirls: Meshes, scorches: Meshes, now: number, terrace: { x: number; z: number } | undefined) {
  tempests.forEach((t, i) => {
    const wall = walls[i], whirl = whirls[i], scorch = scorches[i];
    if (!wall || !whirl || !scorch) return;
    const age = now - t.bornAt;
    if (t.alive && age > TEMPEST_MS) t.alive = false;
    if (!t.alive || age < 0) { wall.visible = whirl.visible = scorch.visible = false; return; }
    const s = tempestShape(t, age, shape);
    const flow = age / 1000;
    drawFlame(wall, res.walls[i], t, flow, s.wallRadius, s.wallHeight, s.wallBurn);
    drawFlame(whirl, res.whirls[i], t, flow, s.whirlWidth, s.whirlHeight, s.whirlBurn);
    // Embers drift up off the burnt ground while it is hot (as many however fast the frames come).
    while (age < TEMPEST.embersUntil && now - t.emberAt >= TEMPEST.emberEveryMs) {
      t.emberAt += TEMPEST.emberEveryMs;
      embersOff(now, t.x, t.y, t.z, s.front);
    }
    scorch.visible = s.gone < 1;
    if (scorch.visible) {
      // (each one a hair above the last, where two overlap)
      scorch.position.set(t.x, t.y + 0.03 + i * 0.004, t.z);
      const u = res.scorches[i].uniforms;
      u.uSize.value = t.radius; u.uFront.value = s.front; u.uHeat.value = s.heat; u.uEdge.value = s.edge; u.uGone.value = s.gone;
      u.uFlow.value = flow; u.uSeed.value = t.seed;
      (u.uGround.value as THREE.Vector2).set(terrace?.x ?? EVERYWHERE, terrace?.z ?? EVERYWHERE);
    }
  });
}

/** `terrace`: where the arena's ground ends at an open drop (half its width and depth), if it does. */
export function AshenTempestEffects({ terrace }: { terrace?: { x: number; z: number } }) {
  const walls = useRef<Meshes>([]);
  const whirls = useRef<Meshes>([]);
  const scorches = useRef<Meshes>([]);
  const res = useMemo(() => makeResources(), []);

  useEffect(
    () => () => {
      res.sheet.dispose();
      res.ground.dispose();
      for (const m of [...res.walls, ...res.whirls, ...res.scorches]) m.dispose();
    },
    [res],
  );

  useGameFrame(() => drawTempests(res, walls.current, whirls.current, scorches.current, gameNow(), terrace));

  return (
    <>
      {res.scorches.map((mat, i) => (
        <mesh key={`s${i}`} ref={(m) => { scorches.current[i] = m; }} geometry={res.ground} material={mat} visible={false} frustumCulled={false} renderOrder={3} />
      ))}
      {res.whirls.map((mat, i) => (
        <mesh key={`h${i}`} ref={(m) => { whirls.current[i] = m; }} geometry={res.sheet} material={mat} visible={false} frustumCulled={false} renderOrder={9} />
      ))}
      {res.walls.map((mat, i) => (
        <mesh key={`w${i}`} ref={(m) => { walls.current[i] = m; }} geometry={res.sheet} material={mat} visible={false} frustumCulled={false} renderOrder={10} />
      ))}
    </>
  );
}
