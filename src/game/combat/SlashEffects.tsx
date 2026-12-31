"use client";

// The curved slashes drawn (slash.ts decides where they lie and when): a crescent
// blade of water or wind that races along its arc as it is swept, and is torn away
// from its tail: nothing fades. A strike of fire has a FireSlashVFX of its own.
// The same crescent, whole, is the body of a shot of fire, water or wind.

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { VFX_TEXTURES, useMask } from "./vfxTextures";
import type { MaskUniforms } from "./vfxTextures";
import { gameNow } from "../clock";
import { useGameFrame } from "../useGameFrame";
import { PROJECTILE_COUNT, isCrescent, projectiles } from "./effectsState";
import { FireSlashVFX } from "./FireSlashVFX";
import type { FireSlashHandle } from "./FireSlashVFX";
import { FIRE_SLASH, progressOf } from "./fireSlash";
import { fireSlashGeometry, fireSlashMaterial } from "./fireSlashShader";
import { NOISE, TOO_NEAR } from "./shaderNoise";
import { SLASH, SLASH_COUNT, leanSide, leanToCamera, leaveSlash, shotShape, slashAge, slashShape, slashes, squareUp } from "./slash";
import type { Slash, SlashShape } from "./slash";
import { bladeGeometry } from "./slashBlade";

// The mesh stands at the arc's centre: its x axis toward the arc's middle, y the
// way it is swept, z out of its plane, its scale the arc's radius.
const VERT = /* glsl */ `
  attribute float aLayer;
  uniform float uTime; uniform float uArc; uniform float uWidth; uniform float uSeed; uniform float uElem;
  varying vec2 vBlade; varying float vEcho; varying vec3 vNormalV; varying vec3 vView;
  ${NOISE}
  void main() {
    vBlade = position.xy; vEcho = aLayer;
    float u = position.x, v = position.y, face = position.z;
    // A crescent: widest a little before its tip, drawn out to a point at both ends.
    float moon = pow(max(0.0, sin(3.14159 * pow(u, 1.25))), 0.75);
    float wide = uWidth * moon * mix(1.0, 0.7, aLayer);
    // Its cutting edge is alive: water swells, wind stays keen.
    float lick = noise(vec2(u * 9.0 - uTime * 7.0, uSeed)) - 0.35;
    float live = uElem < 1.5 ? 0.09 : 0.03;
    float edge = 1.0 + lick * live * moon * v;
    float r = mix(1.0, 0.80, aLayer) * edge - wide * (1.0 - v);
    float a = (u - 0.5) * uArc - aLayer * 0.22;
    float inner = 1.0 - v;
    vec3 p = vec3(cos(a) * r, sin(a) * r, face * wide * ${SLASH.depth.toFixed(2)} * inner * (0.55 + 0.45 * inner));
    vec3 n = normalize(vec3(cos(a) * ${SLASH.depth.toFixed(2)}, sin(a) * ${SLASH.depth.toFixed(2)}, face));
    vNormalV = normalMatrix * n;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vView = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG = /* glsl */ `
  uniform float uTime; uniform float uSwipeProgress; uniform float uBurn; uniform float uSeed; uniform float uElem; uniform float uArc;
  varying vec2 vBlade; varying float vEcho; varying vec3 vNormalV; varying vec3 vView;
  ${NOISE}
  ${TOO_NEAR}
  float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 3.1; a *= 0.5; } return v; }
  // The colour of water by its heat, so to speak: deep, sea blue, cyan, foam. (Foam is brighter than white: the bloom takes it.)
  vec3 water(float k) {
    vec3 c = mix(vec3(0.012, 0.10, 0.30), vec3(0.02, 0.36, 0.78), smoothstep(0.10, 0.20, k));
    c = mix(c, vec3(0.07, 0.92, 1.45), smoothstep(0.42, 0.50, k));
    return mix(c, vec3(1.45, 1.95, 2.05), smoothstep(0.76, 0.84, k));
  }
  vec3 wind(float k) {
    vec3 c = mix(vec3(0.16, 0.34, 0.52), vec3(0.50, 0.74, 0.92), smoothstep(0.18, 0.28, k));
    return mix(c, vec3(1.75, 1.90, 1.95), smoothstep(0.62, 0.72, k));
  }
  void main() {
    float u = vBlade.x, v = vBlade.y;
    // The sweep: nothing ahead of its front, and the front itself is ragged.
    float ragged = noise(vec2(v * 5.0 + uSeed, uTime * 9.0)) * 0.07;
    float behind = uSwipeProgress * 1.08 - ragged - u;
    if (behind < 0.0) discard;
    // The element races along the arc in long streaks; faster while it is swept.
    float along = u * uArc;
    float race = uTime * (uElem < 1.5 ? 3.6 : 8.0) + uSwipeProgress * 2.5;
    float streak = fbm(vec2(along * (uElem > 2.5 ? 1.1 : 1.8) - race, v * (uElem > 2.5 ? 9.0 : 4.2) + uSeed));
    float fine = noise(vec2(along * 5.0 - race * 1.9, v * 9.0 - uSeed));
    float torn = streak * 0.78 + fine * 0.22;
    // What is left of it: whole at the cutting edge, thin toward the inner, and eaten from its tail and its inside.
    float worn = uBurn * (0.75 + 0.75 * (1.0 - u) + 0.35 * (1.0 - v)) + vEcho * 0.16;
    float hold = uElem > 2.5 ? 0.50 : 0.66;
    float left = v * hold + 0.14 + (torn - 0.5) * (uElem > 2.5 ? 1.75 : 1.25) - worn - tooNear() * 1.2;
    float a = smoothstep(0.0, 0.05, left);
    if (a < 0.01) discard;
    float front = 1.0 - smoothstep(0.0, 0.16, behind);
    float keen = smoothstep(0.80, 0.93, v); // (the cutting edge)
    float facing = abs(dot(safeDir(vNormalV, vec3(0.0, 0.0, 1.0)), safeDir(vView, vec3(0.0, 0.0, 1.0))));
    float rim = smoothstep(0.42, 0.80, 1.0 - facing);
    float k = clamp(v * 0.44 + (torn - 0.42) * 0.95 + keen * 0.42 * (1.0 - uBurn) + front * 0.35 * (1.0 - step(1.0, uSwipeProgress)) + rim * 0.2 - uBurn * 0.38 - vEcho * 0.26, 0.0, 1.0);
    vec3 col = uElem < 1.5 ? water(k) : wind(k);
    // Where it is being eaten away its edge catches the light: foam, a glint.
    float eaten = (1.0 - smoothstep(0.02, 0.11, left)) * smoothstep(0.02, 0.25, uBurn);
    vec3 glint = uElem < 1.5 ? vec3(0.75, 1.75, 1.95) : vec3(1.6, 1.8, 1.9);
    col = mix(col, glint, eaten * (1.0 - 0.6 * uBurn));
    gl_FragColor = vec4(col, a * (uElem < 1.5 ? 0.9 : 0.82));
  }
`;

function bladeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 }, uSwipeProgress: { value: 0 }, uBurn: { value: 0 }, uSeed: { value: 0 }, uElem: { value: 1 }, uArc: { value: 2 }, uWidth: { value: 0.4 },
    },
  });
}

const _m = new THREE.Matrix4();
const _shape: SlashShape = { swipe: 0, burn: 0 };
/** Slash.elem of a slash of fire. */
const FIRE = 0;

type Blade = { x: number; y: number; z: number; normal: THREE.Vector3; mid: THREE.Vector3; along: THREE.Vector3; arc: number; radius: number; width: number; elem: number; seed: number };

/** What a crescent can be drawn as: the meshes all start as water or wind, and one of fire borrows the other pair. */
type Looks = { plain: { geometry: THREE.BufferGeometry; materials: THREE.ShaderMaterial[] }; fire: { geometry: THREE.BufferGeometry; materials: THREE.ShaderMaterial[] } };
function createLooks(count: number, painted: MaskUniforms): Looks {
  return {
    plain: { geometry: bladeGeometry([1, 0]), materials: Array.from({ length: count }, bladeMaterial) },
    fire: { geometry: fireSlashGeometry(), materials: Array.from({ length: count }, () => fireSlashMaterial(undefined, painted)) },
  };
}
function disposeLooks(looks: Looks): void {
  for (const l of [looks.plain, looks.fire]) { l.geometry.dispose(); l.materials.forEach((m) => m.dispose()); }
}

/** Lay the `i`th crescent on its arc. */
function lay(mesh: THREE.Mesh, i: number, looks: Looks, b: Blade, time: number, shape: SlashShape): void {
  const fire = b.elem === FIRE, look = fire ? looks.fire : looks.plain;
  mesh.visible = true;
  mesh.geometry = look.geometry; mesh.material = look.materials[i];
  mesh.position.set(b.x, b.y, b.z);
  _m.makeBasis(b.mid, b.along, b.normal);
  mesh.quaternion.setFromRotationMatrix(_m);
  mesh.scale.setScalar(b.radius);
  const u = look.materials[i].uniforms;
  u.uTime.value = time; u.uSeed.value = b.seed; u.uArc.value = b.arc; u.uWidth.value = b.width;
  if (fire) u.uProgress.value = progressOf(shape);
  else { u.uSwipeProgress.value = shape.swipe; u.uBurn.value = shape.burn; u.uElem.value = b.elem; }
}

/** A shot's crescent as last drawn, so what is left of it can be left hanging where it struck. */
type ShotBlade = Blade & { flying: boolean; bornAt: number; side: 1 | -1 };

export function SlashEffects() {
  const cuts = useRef<(THREE.Mesh | null)[]>([]);
  const shots = useRef<(THREE.Mesh | null)[]>([]);
  const painted = useMask(VFX_TEXTURES.fireSlash);
  const { cutLooks, shotLooks, blades } = useMemo(() => ({
    cutLooks: createLooks(SLASH_COUNT, painted),
    shotLooks: createLooks(PROJECTILE_COUNT, painted),
    blades: Array.from({ length: PROJECTILE_COUNT }, (): ShotBlade => ({
      flying: false, bornAt: 0, side: 1, x: 0, y: 0, z: 0, normal: new THREE.Vector3(0, 1, 0), mid: new THREE.Vector3(0, 0, 1), along: new THREE.Vector3(1, 0, 0),
      arc: SLASH.shotArc, radius: 1, width: SLASH.width, elem: 0, seed: 0,
    })),
  }), [painted]);
  useEffect(() => () => { disposeLooks(cutLooks); disposeLooks(shotLooks); }, [cutLooks, shotLooks]);

  useGameFrame(({ camera }, _, time) => {
    const now = gameNow();
    drawShots(shots.current, shotLooks, blades, now, time, camera.position);
    for (let i = 0; i < SLASH_COUNT; i++) {
      const s = slashes[i], mesh = cuts.current[i];
      if (!mesh) continue;
      if (s.alive && !slashShape(s, slashAge(s, now), _shape)) s.alive = false;
      if (s.alive && !struckByFire(s)) lay(mesh, i, cutLooks, s, time, _shape);
      else mesh.visible = false;
    }
  });

  return (
    <>
      {cutLooks.plain.materials.map((mat, i) => (
        <mesh key={`c${i}`} ref={(m) => { cuts.current[i] = m; }} geometry={cutLooks.plain.geometry} material={mat} visible={false} frustumCulled={false} renderOrder={12} />
      ))}
      {shotLooks.plain.materials.map((mat, i) => (
        <mesh key={`s${i}`} ref={(m) => { shots.current[i] = m; }} geometry={shotLooks.plain.geometry} material={mat} visible={false} frustumCulled={false} renderOrder={12} />
      ))}
      <FireStrikes />
    </>
  );
}

/** A slash cut by somebody's strike of fire (not what a fiery shot left behind). */
const struckByFire = (s: Slash) => s.elem === FIRE && s.owner !== "";

/** Enough for both fighters to strike again while the embers of their last blow are still in the air. */
const FIRE_STRIKES = 4;
type Played = { slash: Slash; seed: number; bornAt: number } | null;

/** The strikes of fire: each gets a FireSlashVFX, and they share one light, which goes to the brightest. */
function FireStrikes() {
  const players = useRef<(FireSlashHandle | null)[]>([]);
  const played = useRef<Played[]>(Array.from({ length: FIRE_STRIKES }, () => null));
  const light = useRef<THREE.PointLight>(null);
  useGameFrame(() => {
    for (const s of slashes) if (s.alive && struckByFire(s)) playStrike(s, players.current, played.current);
    if (light.current) shareLight(light.current, players.current);
  });
  return (
    <>
      {Array.from({ length: FIRE_STRIKES }, (_, i) => <FireSlashVFX key={i} ref={(h) => { players.current[i] = h; }} light={false} mask={VFX_TEXTURES.fireSlash} />)}
      <pointLight ref={light} color={FIRE_SLASH.light.color} intensity={0} distance={FIRE_SLASH.light.reach} decay={2} />
    </>
  );
}

/** Keep a strike's slash on its path. A new one takes the place of whichever has burnt out, or has burnt longest. */
function playStrike(s: Slash, players: (FireSlashHandle | null)[], played: Played[]): void {
  let i = played.findIndex((p) => p?.slash === s && p.seed === s.seed);
  if (i < 0) {
    i = players.findIndex((p) => p && !p.busy());
    if (i < 0) i = played.reduce((a, p, j) => ((p?.bornAt ?? 0) < (played[a]?.bornAt ?? 0) ? j : a), 0);
    played[i] = { slash: s, seed: s.seed, bornAt: s.bornAt };
    const durationMs = s.sweepMs + SLASH.holdMs + s.burnMs;
    players[i]?.play({ at: s.bornAt, seed: s.seed, durationMs, whipShare: s.sweepMs / durationMs });
  }
  players[i]?.follow(s);
  players[i]?.keepTime(s.bornAt, s.heldUntil);
}

const _glowAt = new THREE.Vector3();
function shareLight(light: THREE.PointLight, players: (FireSlashHandle | null)[]): void {
  let most = 0;
  for (const p of players) {
    const glow = p?.glow(_glowAt) ?? 0;
    if (glow > most) { most = glow; light.position.copy(_glowAt); }
  }
  light.intensity = most * FIRE_SLASH.light.power;
}

const _toCamera = new THREE.Vector3();

/** The shots in flight: each a crescent, its belly leading. One that has struck is left behind to wear away. */
function drawShots(meshes: (THREE.Mesh | null)[], looks: Looks, blades: ShotBlade[], now: number, time: number, camera: THREE.Vector3): void {
  for (let i = 0; i < PROJECTILE_COUNT; i++) {
    const pr = projectiles[i], b = blades[i], mesh = meshes[i];
    if (!mesh) continue;
    const flying = pr.alive && isCrescent(pr);
    if (b.flying && (!flying || pr.bornAt !== b.bornAt)) {
      leaveSlash(now, b);
      b.flying = false;
    }
    if (!flying) {
      mesh.visible = false;
      continue;
    }
    b.mid.set(pr.vx, pr.vy, pr.vz).normalize();
    b.normal.copy(squareUp(pr.plane, b.mid));
    _toCamera.set(camera.x - pr.x, camera.y - pr.y, camera.z - pr.z).normalize();
    if (!b.flying) {
      b.flying = true;
      b.bornAt = pr.bornAt;
      b.seed = (i * 7.31 + pr.bornAt * 0.013) % 40;
      b.side = leanSide(b.normal, b.mid, _toCamera); // (for its whole flight, or it would flip over as it passes)
    }
    leanToCamera(b.normal, b.mid, _toCamera, b.side);
    b.along.crossVectors(b.normal, b.mid);
    b.elem = pr.elem;
    b.radius = pr.radius * SLASH.shotScale;
    b.width = pr.radius > 0.5 ? SLASH.heavyWidth : SLASH.width;
    // (its middle is where the shot is: the arc's centre trails behind)
    const back = b.radius * 0.8;
    b.x = pr.x - b.mid.x * back; b.y = pr.y - b.mid.y * back; b.z = pr.z - b.mid.z * back;
    shotShape(now - pr.bornAt, pr.lifetimeMs, _shape);
    lay(mesh, i, looks, b, time, _shape);
  }
}
