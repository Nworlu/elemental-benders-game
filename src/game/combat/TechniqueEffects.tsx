"use client";

// The techniques drawn: a bolt of lightning, a whip of fire or water, the
// tentacles of an octopus form, ground split open into lava, a sphere of wind,
// and blades of wind in flight. CombatSystem decides what they hit; this only
// draws them, from the same curves (effectsState) the hits are judged by.

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import {
  PROJECTILE_COUNT, TECH_COUNT, TENTACLES, dragonWeave, projectiles, techniques, tentaclePoint, whipPoint,
} from "./effectsState";
import { gameNow } from "../clock";
import { useGameFrame } from "../useGameFrame";
import { clearOfCamera } from "./nearFade";
import type { Technique } from "./effectsState";
import { windMaterial } from "./AirEffects";

// --- tubes: one shape for a whip, a tentacle, a strand of lightning ----------

const SEG = 24; // rings along it
const RAD = 7; // vertices round each ring
const TUBE_COUNT = 28;

function makeTube(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const uv = new Float32Array(SEG * RAD * 2);
  for (let i = 0; i < SEG; i++) {
    for (let j = 0; j < RAD; j++) {
      uv[(i * RAD + j) * 2] = i / (SEG - 1);
      uv[(i * RAD + j) * 2 + 1] = j / RAD;
    }
  }
  const index: number[] = [];
  for (let i = 0; i < SEG - 1; i++) {
    for (let j = 0; j < RAD; j++) {
      const a = i * RAD + j, b = i * RAD + ((j + 1) % RAD), c = (i + 1) * RAD + j, d = (i + 1) * RAD + ((j + 1) % RAD);
      index.push(a, c, b, b, c, d);
    }
  }
  g.setIndex(index);
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SEG * RAD * 3), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(SEG * RAD * 3), 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g;
}

type P3 = { x: number; y: number; z: number };
const _t = new THREE.Vector3();
const _n = new THREE.Vector3();
const _b = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** Lay a tube along `n` points (n <= SEG), `radius(s)` thick at each share s of its length. */
function fillTube(g: THREE.BufferGeometry, pts: P3[], n: number, radius: (s: number) => number) {
  const pos = g.getAttribute("position") as THREE.BufferAttribute;
  const nor = g.getAttribute("normal") as THREE.BufferAttribute;
  for (let i = 0; i < SEG; i++) {
    const k = Math.min(i, n - 1);
    const p = pts[k];
    const a = pts[Math.max(0, k - 1)], b = pts[Math.min(n - 1, k + 1)];
    _t.set(b.x - a.x, b.y - a.y, b.z - a.z);
    if (_t.lengthSq() < 1e-8) _t.set(0, 0, 1);
    _t.normalize();
    _n.crossVectors(_t, UP);
    if (_n.lengthSq() < 1e-6) _n.set(1, 0, 0);
    _n.normalize();
    _b.crossVectors(_t, _n);
    const r = i < n ? radius(k / Math.max(1, n - 1)) : 0;
    for (let j = 0; j < RAD; j++) {
      const ang = (j / RAD) * Math.PI * 2;
      const c = Math.cos(ang), s = Math.sin(ang);
      const ox = _n.x * c + _b.x * s, oy = _n.y * c + _b.y * s, oz = _n.z * c + _b.z * s;
      const v = i * RAD + j;
      pos.setXYZ(v, p.x + ox * r, p.y + oy * r, p.z + oz * r);
      nor.setXYZ(v, ox, oy, oz);
    }
  }
  pos.needsUpdate = true;
  nor.needsUpdate = true;
}

const TUBE_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vN;
  void main() {
    vUv = uv;
    vN = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const NOISE = /* glsl */ `
  float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
`;

// Fire and lightning: a hot core with a glowing edge, flickering along its length.
const GLOW_FRAG = /* glsl */ `
  uniform float uTime; uniform float uAlpha; uniform vec3 uCore; uniform vec3 uEdge;
  varying vec2 vUv; varying vec3 vN;
  ${NOISE}
  void main() {
    float face = abs(vN.z);
    float flick = n(vec2(vUv.x * 14.0 - uTime * 11.0, vUv.y * 5.0));
    // (solid, not added on: it must read against a pale floor as well as a dark sky)
    vec3 col = mix(uEdge, uCore, clamp(pow(face, 1.5) * 1.1 + flick * 0.3 - 0.15, 0.0, 1.0));
    float a = uAlpha * clamp(0.55 + 0.45 * face + 0.25 * flick, 0.0, 1.0);
    gl_FragColor = vec4(col, a);
  }
`;

// Water: deep blue, pale at the silhouette, with bright streaks running along it.
const WATER_FRAG = /* glsl */ `
  uniform float uTime; uniform float uAlpha;
  varying vec2 vUv; varying vec3 vN;
  ${NOISE}
  void main() {
    float rim = pow(max(0.0, 1.0 - abs(vN.z)), 1.5);
    float streak = smoothstep(0.62, 0.9, n(vec2(vUv.x * 10.0 - uTime * 5.0, vUv.y * 6.0)));
    // It comes and goes by being worn away (uAlpha is how much of it is there), never by fading; its tip is always torn.
    float torn = n(vec2(vUv.x * 9.0 - uTime * 4.0, vUv.y * 4.0)) * 0.6 + n(vec2(vUv.x * 21.0 - uTime * 7.0, vUv.y * 8.0)) * 0.4;
    float left = torn + 0.1 - (1.0 - clamp(uAlpha, 0.0, 1.0)) * 1.15 - smoothstep(0.78, 1.0, vUv.x) * 0.45;
    float a = smoothstep(0.0, 0.07, left);
    if (a < 0.01) discard;
    float wisp = 1.0 - smoothstep(0.02, 0.16, left);
    vec3 col = mix(vec3(0.05, 0.30, 0.56), vec3(0.72, 0.93, 1.0), clamp(rim * 0.5 + streak * 0.6, 0.0, 1.0));
    // Seafoam on its rim (Fresnel) and its torn edges, bright enough to glow.
    vec3 foam = vec3(0.56, 1.0, 0.88);
    col += foam * pow(rim, 2.2) * 1.5;
    col = mix(col, foam * 1.9, wisp * 0.85);
    gl_FragColor = vec4(col, a * clamp(0.66 + 0.35 * rim + 0.2 * streak + wisp, 0.0, 0.96));
  }
`;

function glowMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: TUBE_VERT, fragmentShader: clearOfCamera(GLOW_FRAG), transparent: true, depthWrite: false, toneMapped: false,
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 1 }, uCore: { value: new THREE.Color("#fff3c4") }, uEdge: { value: new THREE.Color("#ff5a12") } },
  });
}
function waterMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: TUBE_VERT, fragmentShader: clearOfCamera(WATER_FRAG), transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 1 } },
  });
}

// --- lava: cracks glowing through the ground, then a molten pool ---------------

const LAVA_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const LAVA_FRAG = /* glsl */ `
  uniform float uTime; uniform float uMolten; uniform float uCrack; uniform float uAlpha;
  varying vec2 vUv;
  ${NOISE}
  float fbm(vec2 p) { return 0.5 * n(p) + 0.25 * n(p * 2.1) + 0.125 * n(p * 4.3); }
  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;
    float edge = 1.0 - smoothstep(0.7, 1.0, r);
    vec3 hot = mix(vec3(1.0, 0.3, 0.04), vec3(1.0, 0.86, 0.35), fbm(p * 5.0 - uTime * 0.35));
    // Cracks: thin bright seams that run out from the middle as it opens.
    float seam = 1.0 - smoothstep(0.0, 0.07, abs(fbm(p * 3.2 + 7.0) - 0.5));
    float crackA = seam * step(r, uCrack) * edge;
    // The pool: molten rock under a dark crust that drifts and breaks up.
    float f = fbm(p * 3.6 + vec2(uTime * 0.12, -uTime * 0.08));
    float crust = smoothstep(0.4, 0.5, f);
    // (bright seams of molten rock between the plates of crust, pulsing)
    float vein = 1.0 - smoothstep(0.0, 0.05, abs(f - 0.4));
    vec3 deep = mix(vec3(0.75, 0.12, 0.02), vec3(1.0, 0.45, 0.06), fbm(p * 6.0 - uTime * 0.5));
    vec3 pool = mix(deep, vec3(0.07, 0.035, 0.03), crust * 0.92);
    pool += vec3(1.0, 0.65, 0.2) * vein * (0.7 + 0.3 * sin(uTime * 4.0 + r * 6.0));
    // (the rim cools first: a dark ring of rock round the pool)
    pool = mix(pool, vec3(0.08, 0.05, 0.04), smoothstep(0.78, 0.95, r));
    vec3 col = mix(hot, pool, uMolten);
    float a = max(crackA, uMolten * edge);
    gl_FragColor = vec4(col, a * uAlpha);
  }
`;

// --- bolts: jagged, re-drawn every few frames so it crackles -------------------

type BoltShape = { at: number; main: P3[]; forks: P3[][] };
const BOLT_POINTS = 18;
const FORK_POINTS = 7;
const newPts = (n: number): P3[] => Array.from({ length: n }, () => ({ x: 0, y: 0, z: 0 }));

function shapeBolt(t: Technique, shape: BoltShape) {
  const dx = t.tx - t.x, dy = t.ty - t.y, dz = t.tz - t.z;
  const len = Math.hypot(dx, dy, dz) || 1;
  // Two directions across the bolt to jag it along.
  _t.set(dx / len, dy / len, dz / len);
  _n.crossVectors(_t, UP);
  if (_n.lengthSq() < 1e-6) _n.set(1, 0, 0);
  _n.normalize();
  _b.crossVectors(_t, _n);
  const amp = Math.min(0.9, 0.07 * len);
  for (let i = 0; i < BOLT_POINTS; i++) {
    const s = i / (BOLT_POINTS - 1);
    const env = Math.sin(Math.PI * s);
    const u = (Math.random() - 0.5) * 2 * amp * env, v = (Math.random() - 0.5) * 2 * amp * env;
    const p = shape.main[i];
    p.x = t.x + dx * s + _n.x * u + _b.x * v;
    p.y = t.y + dy * s + _n.y * u + _b.y * v;
    p.z = t.z + dz * s + _n.z * u + _b.z * v;
  }
  for (const fork of shape.forks) {
    const from = shape.main[3 + Math.floor(Math.random() * (BOLT_POINTS - 6))];
    const flen = 1 + Math.random() * 2;
    const sx = _t.x + (Math.random() - 0.5) * 1.4, sy = _t.y + (Math.random() - 0.6) * 1.2, sz = _t.z + (Math.random() - 0.5) * 1.4;
    const sl = Math.hypot(sx, sy, sz) || 1;
    for (let i = 0; i < FORK_POINTS; i++) {
      const s = i / (FORK_POINTS - 1);
      const p = fork[i];
      const j = 0.18 * s;
      p.x = from.x + (sx / sl) * flen * s + (Math.random() - 0.5) * j;
      p.y = from.y + (sy / sl) * flen * s + (Math.random() - 0.5) * j;
      p.z = from.z + (sz / sl) * flen * s + (Math.random() - 0.5) * j;
    }
  }
  shape.at = gameNow();
}

// --- dragons of fire: a body that follows the head's weaving path -------------

type Trail = { bornAt: number; lastAt: number; n: number; pts: P3[] };
const dragonTrails: Trail[] = Array.from({ length: PROJECTILE_COUNT }, () => ({ bornAt: -1, lastAt: 0, n: 0, pts: newPts(SEG) }));

/** Where this dragon's head has been, newest first (a point every few ms, so its length does not depend on the frame rate). */
function trackDragon(i: number, now: number): Trail | null {
  const pr = projectiles[i];
  const tr = dragonTrails[i];
  if (!pr || !pr.alive || !pr.dragon) { tr.bornAt = -1; return null; }
  if (tr.bornAt !== pr.bornAt) { tr.bornAt = pr.bornAt; tr.n = 0; tr.lastAt = 0; }
  if (now - tr.lastAt >= 16 || tr.n === 0) {
    tr.lastAt = now;
    const last = tr.pts[SEG - 1];
    for (let k = SEG - 1; k > 0; k--) tr.pts[k] = tr.pts[k - 1];
    tr.pts[0] = last;
    const sp = Math.hypot(pr.vx, pr.vz) || 1;
    const w = dragonWeave(now - pr.bornAt);
    last.x = pr.x - (pr.vz / sp) * w.side; last.y = pr.y + w.up; last.z = pr.z + (pr.vx / sp) * w.side;
    tr.n = Math.min(SEG, tr.n + 1);
  }
  return tr.n >= 2 ? tr : null;
}

// -------------------------------------------------------------------------------

function makeResources() {
  const tubes = Array.from({ length: TUBE_COUNT }, makeTube);
  const glows = Array.from({ length: TUBE_COUNT }, glowMaterial);
  const waters = Array.from({ length: TUBE_COUNT }, waterMaterial);
  const disc = new THREE.CircleGeometry(1, 48);
  disc.rotateX(-Math.PI / 2);
  const lavaMats = Array.from({ length: TECH_COUNT }, () => new THREE.ShaderMaterial({
    vertexShader: LAVA_VERT, fragmentShader: LAVA_FRAG, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { uTime: { value: 0 }, uMolten: { value: 0 }, uCrack: { value: 0 }, uAlpha: { value: 1 } },
  }));
  const sphereGeom = new THREE.SphereGeometry(1, 28, 18);
  const sphereMats = Array.from({ length: TECH_COUNT }, () => windMaterial(5));
  // A blade of wind: half a ring, lying flat, its curve facing the way it flies.
  const bladeGeom = new THREE.TorusGeometry(1, 0.1, 6, 28, Math.PI);
  bladeGeom.rotateX(Math.PI / 2);
  bladeGeom.translate(0, 0, -0.4);
  const bladeMat = windMaterial(9);
  const bolts: BoltShape[] = Array.from({ length: TECH_COUNT }, () => ({ at: 0, main: newPts(BOLT_POINTS), forks: [newPts(FORK_POINTS), newPts(FORK_POINTS)] }));
  return { tubes, glows, waters, disc, lavaMats, sphereGeom, sphereMats, bladeGeom, bladeMat, bolts };
}
type Resources = ReturnType<typeof makeResources>;

type Refs = { tubes: (THREE.Mesh | null)[]; lavas: (THREE.Mesh | null)[]; spheres: (THREE.Mesh | null)[]; blades: (THREE.Mesh | null)[] };

function drawFrame(res: Resources, refs: Refs, pts: P3[], now: number, time: number) {
  let tube = 0;
  /** The next free tube, dressed in fire (or lightning) or water. */
  const takeTube = (glow: boolean, alpha: number, core?: string, edge?: string): THREE.Mesh | null => {
    const m = refs.tubes[tube];
    if (!m) return null;
    const mat = glow ? res.glows[tube] : res.waters[tube];
    tube++;
    m.material = mat;
    mat.uniforms.uTime.value = time;
    mat.uniforms.uAlpha.value = alpha;
    if (glow) {
      (mat.uniforms.uCore.value as THREE.Color).set(core ?? "#fff3c4");
      (mat.uniforms.uEdge.value as THREE.Color).set(edge ?? "#ff5a12");
    }
    m.visible = true;
    return m;
  };

  for (let i = 0; i < TECH_COUNT; i++) {
    const t = techniques[i];
    const lava = refs.lavas[i], sphere = refs.spheres[i];
    const age = now - t.bornAt;
    const live = t.alive && age <= t.ms;

    // Lava.
    if (lava) {
      if (live && t.kind === "lava") {
        const mat = res.lavaMats[i];
        const erupt = 420;
        lava.visible = true;
        lava.position.set(t.x, t.y + 0.04, t.z);
        const grow = age < erupt ? 0.85 : Math.min(1, 0.85 + (age - erupt) / 1200);
        lava.scale.setScalar(t.reach * grow);
        mat.uniforms.uTime.value = time;
        mat.uniforms.uCrack.value = Math.min(1, age / erupt);
        mat.uniforms.uMolten.value = age < erupt ? 0 : Math.min(1, (age - erupt) / 220);
        mat.uniforms.uAlpha.value = Math.min(1, Math.max(0, (t.ms - age) / 600));
      } else lava.visible = false;
    }

    // The sphere of wind.
    if (sphere) {
      if (live && t.kind === "sphere") {
        const mat = res.sphereMats[i];
        const form = Math.min(1, age / 240);
        const burst = age > t.ms - 120 ? 1 + (age - (t.ms - 120)) / 60 : 1;
        sphere.visible = true;
        sphere.position.set(t.x, t.y, t.z);
        sphere.scale.setScalar(t.reach * (0.3 + 0.7 * form) * burst);
        sphere.rotation.set(time * 3, time * 7, time * 2);
        mat.uniforms.uTime.value = time;
        mat.uniforms.uAlpha.value = Math.min(1, (t.ms - age) / 150) * 1.2;
      } else sphere.visible = false;
    }

    if (!live) continue;

    if (t.kind === "whip" && tube < TUBE_COUNT) {
      const fire = t.elem === 0;
      const m = takeTube(fire, Math.min(1, (t.ms - age) / 120), "#ffc94a", "#e8320a");
      if (m) {
        for (let k = 0; k < SEG; k++) whipPoint(t, k / (SEG - 1), now, pts[k]);
        const thick = fire ? 0.2 : 0.18;
        fillTube(m.geometry as THREE.BufferGeometry, pts, SEG, (s) => thick * (1 - 0.7 * s));
      }
    } else if (t.kind === "tentacles") {
      for (let k = 0; k < TENTACLES && tube < TUBE_COUNT; k++) {
        const m = takeTube(false, Math.min(1, age / 200, (t.ms - age) / 220));
        if (!m) break;
        for (let j = 0; j < SEG; j++) tentaclePoint(t, k, j / (SEG - 1), now, pts[j]);
        fillTube(m.geometry as THREE.BufferGeometry, pts, SEG, (s) => 0.26 * (1 - 0.8 * s) + 0.04);
      }
    } else if (t.kind === "bolt") {
      const shape = res.bolts[i];
      if (now - shape.at > 45) shapeBolt(t, shape);
      // It flickers: bright, dimmer, bright again, then gone.
      const fade = Math.max(0, 1 - age / t.ms);
      const flick = 0.55 + 0.45 * Math.sin(age * 0.09) ** 2;
      const alpha = fade * flick * 1.3;
      const main = takeTube(true, alpha, "#ffffff", "#2f6bff");
      if (main) fillTube(main.geometry as THREE.BufferGeometry, shape.main, BOLT_POINTS, (s) => 0.09 * (1 - 0.4 * s) + 0.03);
      for (const fork of shape.forks) {
        if (tube >= TUBE_COUNT) break;
        const m = takeTube(true, alpha * 0.85, "#f2f7ff", "#3b62ff");
        if (m) fillTube(m.geometry as THREE.BufferGeometry, fork, FORK_POINTS, (s) => 0.04 * (1 - 0.7 * s));
      }
    }
  }
  // Dragons of fire: a glowing body, thick behind the head and thinning to the tail.
  for (let i = 0; i < PROJECTILE_COUNT && tube < TUBE_COUNT; i++) {
    const tr = trackDragon(i, now);
    if (!tr) continue;
    const m = takeTube(true, 1, "#ffe6a3", "#ff3c08");
    if (m) fillTube(m.geometry as THREE.BufferGeometry, tr.pts, tr.n, (s) => 0.05 + 0.3 * Math.pow(1 - s, 0.7) * Math.min(1, s * 6 + 0.5));
  }
  for (let k = tube; k < TUBE_COUNT; k++) {
    const m = refs.tubes[k];
    if (m) m.visible = false;
  }

  // Blades of wind in flight.
  res.bladeMat.uniforms.uTime.value = time;
  for (let i = 0; i < PROJECTILE_COUNT; i++) {
    const m = refs.blades[i];
    const pr = projectiles[i];
    if (!m) continue;
    if (!pr || !pr.alive || !pr.blade) { m.visible = false; continue; }
    m.visible = true;
    m.position.set(pr.x, pr.y, pr.z);
    m.rotation.set(0, Math.atan2(pr.vx, pr.vz), Math.sin(time * 20) * 0.08);
    const grow = Math.min(1, (now - pr.bornAt) / 100);
    m.scale.setScalar(pr.radius * 2.4 * (0.5 + 0.5 * grow));
  }
}

export function TechniqueEffects() {
  const tubeRefs = useRef<(THREE.Mesh | null)[]>([]);
  const lavaRefs = useRef<(THREE.Mesh | null)[]>([]);
  const sphereRefs = useRef<(THREE.Mesh | null)[]>([]);
  const bladeRefs = useRef<(THREE.Mesh | null)[]>([]);

  const res = useMemo(() => makeResources(), []);

  useEffect(
    () => () => {
      res.tubes.forEach((g) => g.dispose());
      res.glows.forEach((m) => m.dispose());
      res.waters.forEach((m) => m.dispose());
      res.disc.dispose();
      res.lavaMats.forEach((m) => m.dispose());
      res.sphereGeom.dispose();
      res.sphereMats.forEach((m) => m.dispose());
      res.bladeGeom.dispose();
      res.bladeMat.dispose();
    },
    [res],
  );

  const pts = useMemo(() => newPts(SEG), []);

  useGameFrame((_, __, time) => {
    drawFrame(res, { tubes: tubeRefs.current, lavas: lavaRefs.current, spheres: sphereRefs.current, blades: bladeRefs.current }, pts, gameNow(), time);
  });

  return (
    <>
      {res.tubes.map((g, i) => (
        <mesh key={`tb${i}`} ref={(m) => { tubeRefs.current[i] = m; }} geometry={g} material={res.glows[i]} visible={false} frustumCulled={false} renderOrder={12} />
      ))}
      {res.lavaMats.map((mat, i) => (
        <mesh key={`lv${i}`} ref={(m) => { lavaRefs.current[i] = m; }} geometry={res.disc} material={mat} visible={false} frustumCulled={false} renderOrder={2} />
      ))}
      {res.sphereMats.map((mat, i) => (
        <mesh key={`sp${i}`} ref={(m) => { sphereRefs.current[i] = m; }} geometry={res.sphereGeom} material={mat} visible={false} frustumCulled={false} renderOrder={11} />
      ))}
      {Array.from({ length: PROJECTILE_COUNT }, (_, i) => (
        <mesh key={`bl${i}`} ref={(m) => { bladeRefs.current[i] = m; }} geometry={res.bladeGeom} material={res.bladeMat} visible={false} frustumCulled={false} renderOrder={11} />
      ))}
    </>
  );
}
