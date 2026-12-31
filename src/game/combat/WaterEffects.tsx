"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { clearOfCamera } from "./nearFade";
import { gameNow } from "../clock";
import { useGameFrame } from "../useGameFrame";
import { allFighters, bindFighter } from "../fighters/fighter";
import type { Fighter } from "../fighters/fighter";
import {
  ICE_SHELL_COUNT, ICE_TILE_COUNT, ICE_TILE_LIFE_MS, PROJECTILE_COUNT, RIBBON_COUNT, RIBBON_LIFE_MS, RIBBON_POINTS, SPLASH_COUNT, SPLASH_LIFE_MS,
  WAVE_COUNT, WAVE_FALL_MS, WAVE_RISE_MS, GEYSER_COUNT, GEYSER_RISE_MS, geysers,
  RING_MS, VORTEX_GATHER_MS, VORTEX_MS, VORTEX_RADIUS, iceShells, iceTiles, projectiles, pushRibbon, ribbons, shatter, spawnSpark, spawnSplash, splashes, waveDistance, waves,
} from "./effectsState";
import { FLAME } from "./shaderNoise";
import { moveElapsed } from "./combatState";
import { cutsSlash } from "../player/strikeSlash";

/** Up to this many fighters each get their own spout and water ring. */
const FIGHTER_SLOTS = 2;

/*
 * Water as liquid surfaces, not sprites:
 *   - ribbons: flowing strips that trail the hands and a thrown stream;
 *   - orbs: a rippling, translucent ball at the head of a water serpent;
 *   - splashes: a crown of water that rises and falls at an impact.
 * Teal and mostly transparent, lighter at the edges, with streaks flowing along
 * the surface and white foam only on the ragged edges.
 */

const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.0; a *= 0.5; } return v; }
  // Distance to the nearest of a field of drifting points: its ridges are the
  // bright web of lines seen on moving water.
  float cells(vec2 p, float t) {
    vec2 i = floor(p); vec2 f = fract(p); float d1 = 8.0; float d2 = 8.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = vec2(hash(i + g), hash(i + g + 17.0));
      o = 0.5 + 0.4 * sin(t + 6.2831 * o);
      float d = length(g + o - f);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
    }
    return d2 - d1;
  }
`;

const RIBBON_VERT = /* glsl */ `
  attribute vec2 aAge; // how old this point is (0..1), and what the ribbon is made of (RIBBON_LOOK)
  varying vec2 vUv;
  varying float vAge;
  varying float vLook;
  void main() {
    vUv = uv;
    vAge = aAge.x;
    vLook = aAge.y;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }
`;

const RIBBON_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying float vAge;
  varying float vLook;
  ${NOISE}
  ${FLAME}
  // Fire off a hand or a foot: noise races back along it and wears it into tongues toward its tail.
  void drawFlame(float across, float along) {
    float torn = smoothstep(0.15, 0.75, fbm(vec2(vUv.x * 7.0 - uTime * 6.5, vUv.y * 1.5 + 3.0)));
    float lick = smoothstep(0.2, 0.8, fbm(vec2(vUv.x * 17.0 - uTime * 11.0, vUv.y * 2.6 - 7.0)));
    float left = torn * 0.7 + lick * 0.3 + 0.42 - max(vAge, along) * 1.1 - across * across * 0.75;
    float a = smoothstep(0.0, 0.07, left);
    if (a < 0.01) discard;
    // White-gold along its spine by the hand, red at the tail; its torn edges (where a tube's Fresnel would be) burn orange.
    vec3 col = flame(clamp(left * 0.95 + (1.0 - along) * 0.22 - across * 0.2, 0.0, 1.0));
    col = mix(col, vec3(2.2, 0.72, 0.08), (1.0 - smoothstep(0.02, 0.14, left)) * 0.8 * (1.0 - along * 0.6));
    gl_FragColor = vec4(col, a);
  }
  void main() {
    float across = abs(vUv.y);
    float along = vUv.x;
    if (vLook > 1.5) { drawFlame(across, along); return; }
    float fade = (1.0 - along) * (1.0 - vAge);
    // A hard, wavering edge (stylized water is clipped, not blurred), thinning toward the tail.
    float wob = fbm(vec2(vUv.x * 6.0 - uTime * 3.0, vUv.y * 2.0)) - 0.5;
    float width = 0.78 * (0.35 + 0.65 * fade) * sqrt(clamp(along / 0.12, 0.0, 1.0)); // (its head is round, not cut square)
    if (across > width + wob * 0.35) discard;
    // Three tones of water, and a bright web of flow lines carried along it.
    float depth = 1.0 - across / max(width, 0.05);
    vec3 col = mix(vec3(0.16, 0.56, 0.74), vec3(0.05, 0.32, 0.52), step(0.45, depth));
    col = mix(col, vec3(0.55, 0.86, 0.96), step(0.86, 1.0 - depth));
    float lines = 1.0 - smoothstep(0.03, 0.09, cells(vec2(vUv.x * 5.0 - uTime * 3.2, vUv.y * 1.6), uTime * 2.0));
    col = mix(col, vec3(0.93, 0.99, 1.0), lines * 0.85);
    float a = 0.92;
    if (vLook > 0.5) {
      // A special's ribbon: noise racing along it wears it away into wisps toward its tail, and its
      // rim (it always faces the camera, so its edge is where a tube's Fresnel would be) and the
      // torn edges are seafoam, brighter than white.
      float torn = smoothstep(0.15, 0.75, fbm(vec2(vUv.x * 8.0 - uTime * 4.5, vUv.y * 1.8 + 3.0)));
      float left = torn + 0.16 - max(vAge, along * along) * 1.2;
      a = smoothstep(0.0, 0.08, left);
      if (a < 0.01) discard;
      float rim = pow(clamp(across / max(width, 0.05), 0.0, 1.0), 3.0);
      float wisp = 1.0 - smoothstep(0.02, 0.2, left);
      col = mix(col, vec3(0.56, 1.0, 0.88) * 1.9, clamp(rim * 0.85 + wisp, 0.0, 1.0));
    }
    gl_FragColor = vec4(col, a);
  }
`;

const SURFACE_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uWobble;
  uniform float uRipple;
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec3 vObj;
  ${NOISE}
  void main() {
    vObj = position;
    float n = noise(position.xy * 2.5 + position.z * 1.7 + uTime * 1.6);
    // Ripples running up the surface (a spout's column surging).
    vec3 p = position + normal * ((n - 0.5) * uWobble + sin(position.y * 14.0 - uTime * 11.0) * uRipple);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vView = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

const SURFACE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uAlpha;
  uniform float uFoamTop;
  uniform float uBase;
  uniform float uSwirl;
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec3 vObj;
  ${NOISE}
  void main() {
    // A crown breaks up at its rim: a ragged edge that sinks as the splash ages.
    float ang = atan(vObj.z, vObj.x);
    float rag = fbm(vec2(ang * 3.0 + uTime * 0.7, uTime * 1.5));
    float rim = 0.45 + rag * 0.55 - (1.0 - uAlpha) * 0.35;
    if (uFoamTop > 0.5 && vObj.y > rim) discard;
    vec3 n = normalize(vNormal);
    vec3 v = normalize(vView);
    float fres = pow(max(0.0, 1.0 - abs(dot(n, v))), 2.0);
    float flow = fbm(vec2(vObj.x * 2.0 + vObj.z * 1.3 - uTime * 1.8, vObj.y * 2.6 + uTime * 0.6));
    float streak = smoothstep(0.55, 0.85, fbm(vec2(vObj.y * 7.0 - uTime * 3.0, vObj.x * 2.0 + vObj.z * 2.0)));
    vec3 col = mix(vec3(0.07, 0.30, 0.46), vec3(0.22, 0.58, 0.74), flow);
    col = mix(col, vec3(0.78, 0.94, 0.99), fres * 0.75 + streak * 0.35);
    float foam = smoothstep(0.62, 0.9, fbm(vObj.xy * 6.0 + uTime * 2.0 + vObj.z * 4.0)) * (0.35 + uFoamTop * smoothstep(0.2, 1.0, vObj.y)) ;
    col = mix(col, vec3(0.97, 1.0, 1.0), clamp(foam, 0.0, 1.0));
    float web = 1.0 - smoothstep(0.03, 0.1, cells(vec2(vObj.x * 3.0 + vObj.z * 2.0, vObj.y * 3.0 - uTime * 2.4) * (1.0 + uBase * 5.0), uTime * 1.6));
    col = mix(col, vec3(0.93, 0.99, 1.0), web * (0.7 - uBase * 0.9));
    float nearRim = uFoamTop * smoothstep(rim - 0.18, rim, vObj.y);
    col = mix(col, vec3(0.97, 1.0, 1.0), nearRim * 0.8);
    float body = mix(0.30 + 0.5 * fres + 0.35 * foam, 0.16 + 0.45 * fres + 0.4 * foam + 0.5 * nearRim, uFoamTop) + uBase;
    // A body of water deepens toward its base (uBase > 0): solid blue below, bright crest above.
    col = mix(col, vec3(0.06, 0.33, 0.52), uBase * (1.0 - smoothstep(0.0, 0.7, vObj.y)) * 0.8);
    // Bright bands spiralling up and around as the column spins.
    float band = smoothstep(0.72, 0.95, sin(ang * 5.0 + vObj.y * 9.0 - uTime * 16.0)) * uSwirl;
    col = mix(col, vec3(0.92, 0.99, 1.0), band * 0.8);
    body += band * 0.35;
    // Going, it is torn apart from its thin places, foam along every tear: it never fades.
    float left = fbm(vec2(ang * 2.0 + vObj.y * 1.5, vObj.y * 3.0 - uTime * 1.2)) * 0.9 + 0.08 - (1.0 - uAlpha);
    if (left < 0.0) discard;
    float tear = (1.0 - smoothstep(0.02, 0.10, left)) * step(uAlpha, 0.999);
    gl_FragColor = vec4(mix(col, vec3(1.05, 1.5, 1.6), tear), clamp(body + tear * 0.6, 0.0, 1.0));
  }
`;

// Ice: pale and faceted, bright on its edges, a few cracks.
const ICE_VERT = /* glsl */ `
  attribute float aFreeze;
  uniform float uFreeze;
  varying float vFreeze;
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec3 vObj;
  void main() {
    vObj = position;
    vec4 local = vec4(position, 1.0);
    vFreeze = uFreeze;
    #ifdef USE_INSTANCING
      local = instanceMatrix * local; // each ice tile has its own place and size
      vFreeze = aFreeze;
    #endif
    vec4 mv = modelViewMatrix * local;
    vNormal = normalize(normalMatrix * normal);
    vView = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;
const ICE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uAlpha;
  varying float vFreeze;
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec3 vObj;
  ${NOISE}
  void main() {
    // (never more than 1, and never a direction of nothing: one pixel that is not a
    // number spreads through the glow into a black square on the screen)
    vec3 v = normalize(vView);
    vec3 n = cross(dFdx(vView), dFdy(vView));
    float len = length(n);
    n = len > 0.0 ? n / len : v;
    float facing = min(1.0, abs(dot(n, v)));
    float fres = pow(1.0 - facing, 1.5);
    vec3 col = mix(vec3(0.62, 0.86, 0.96), vec3(0.88, 0.97, 1.0), step(0.55, facing));
    col = mix(col, vec3(0.38, 0.66, 0.86), step(0.82, facing) * 0.5);
    float crack = 1.0 - smoothstep(0.02, 0.06, cells(vObj.xy * 4.0 + vObj.z * 3.0, 0.0));
    col = mix(col, vec3(1.0), max(fres * 0.8, crack * 0.6));
    float a = clamp((0.42 + 0.45 * fres + 0.3 * crack) * uAlpha, 0.0, 1.0);
    // Before it freezes it is water: deep, flowing blue, with no cracks yet.
    float flow = fbm(vObj.xz * 3.0 + vObj.y * 2.0 - uTime * 2.0);
    vec3 water = mix(vec3(0.07, 0.32, 0.50), vec3(0.30, 0.66, 0.82), flow);
    water = mix(water, vec3(0.85, 0.96, 1.0), fres * 0.6);
    float f = smoothstep(0.0, 1.0, vFreeze);
    gl_FragColor = vec4(mix(water, col, f), mix(0.75 * uAlpha, a, f));
  }
`;

const _a = new THREE.Vector3();
const _d = new THREE.Vector3();
const _side = new THREE.Vector3();
const _side2 = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

/** Points past the live ones collapse onto the last live point, so they draw nothing. */
function collapseUnused(pos: THREE.BufferAttribute, n: number) {
  const k = 4 * (n - 1);
  const x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k);
  for (let v = 4 * n; v < RIBBON_POINTS * 4; v++) pos.setXYZ(v, x, y, z);
}

/** Rebuild every live ribbon's strip, facing the camera. */
/** The ribbon's line with its corners rounded off: each point drawn toward its neighbours, both ends where they were. */
const _line = Array.from({ length: RIBBON_POINTS }, () => new THREE.Vector3());
function roundCorners(pts: readonly { x: number; y: number; z: number }[]) {
  const n = pts.length;
  for (let j = 0; j < n; j++) {
    const reach = Math.min(3, j, n - 1 - j), at = _line[j].set(0, 0, 0);
    let sum = 0;
    for (let i = -reach; i <= reach; i++) {
      const q = pts[j + i], w = reach + 1 - Math.abs(i);
      at.x += q.x * w; at.y += q.y * w; at.z += q.z * w; sum += w;
    }
    at.divideScalar(sum);
  }
}

function updateRibbons(geoms: THREE.BufferGeometry[], now: number, cam: THREE.Vector3, materials: THREE.ShaderMaterial[], time: number) {
  for (const m of materials) m.uniforms.uTime.value = time;
  for (let r = 0; r < RIBBON_COUNT; r++) {
    const rb = ribbons[r];
    const g = geoms[r];
    while (rb.pts.length && now - rb.pts[0].t > RIBBON_LIFE_MS) rb.pts.shift();
    if (!rb.pts.length) rb.alive = false;
    const n = rb.pts.length;
    if (!rb.alive || n < 2) {
      g.setDrawRange(0, 0);
      continue;
    }
    const pos = g.getAttribute("position") as THREE.BufferAttribute;
    const uv = g.getAttribute("uv") as THREE.BufferAttribute;
    const age = g.getAttribute("aAge") as THREE.BufferAttribute;
    roundCorners(rb.pts);
    for (let j = 0; j < n; j++) {
      const p = _line[j];
      const p0 = _line[Math.max(j - 1, 0)];
      const p1 = _line[Math.min(j + 1, n - 1)];
      _d.set(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z).normalize();
      _a.set(cam.x - p.x, cam.y - p.y, cam.z - p.z).normalize();
      _side.crossVectors(_d, _a);
      if (_side.lengthSq() < 0.05) _side.crossVectors(_d, _up); // flying straight away: lie flat
      _side.normalize();
      _side2.crossVectors(_d, _side).normalize();
      const u = (n - 1 - j) / (n - 1);
      const a = Math.min(1, (now - rb.pts[j].t) / RIBBON_LIFE_MS);
      const w = rb.width * (0.2 + 0.8 * Math.pow(1 - u, 0.55)) * (0.6 + 0.4 * (1 - a));
      const w2 = w * 0.7;
      const k = 4 * j;
      pos.setXYZ(k, p.x - _side.x * w, p.y - _side.y * w, p.z - _side.z * w);
      pos.setXYZ(k + 1, p.x + _side.x * w, p.y + _side.y * w, p.z + _side.z * w);
      pos.setXYZ(k + 2, p.x - _side2.x * w2, p.y - _side2.y * w2, p.z - _side2.z * w2);
      pos.setXYZ(k + 3, p.x + _side2.x * w2, p.y + _side2.y * w2, p.z + _side2.z * w2);
      for (let q = 0; q < 4; q++) {
        uv.setXY(k + q, u, q % 2 === 0 ? -1 : 1);
        age.setXY(k + q, a, rb.look);
      }
    }
    pos.needsUpdate = true; uv.needsUpdate = true; age.needsUpdate = true;
    // Both strips: the index buffer holds strip A for all points, then strip B.
    g.setDrawRange(0, (RIBBON_POINTS - 1) * 12);
    collapseUnused(pos, n);
  }
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _axisY = new THREE.Vector3(0, 1, 0);
const _q2 = new THREE.Quaternion();

// --- the held stream ---------------------------------------------------------
// Once drawn, the water stays with her: it coils around her while she fights,
// gathers at the striking hand on the wind-up, lashes out toward the target on
// the strike and snaps back, and falls to the ground when she stops.
const HELD_MS = 3500;
type Held = { x: number; y: number; z: number; until: number; dropped: boolean };
const heldBy = new Map<string, Held>();
const _t = new THREE.Vector3();

function updateHeld(f: Fighter, now: number, dt: number, time: number) {
  const rb = f.body.current;
  if (!rb) return;
  const combat = f.combat;
  let held = heldBy.get(f.id);
  if (!held) { held = { x: 0, y: 0, z: 0, until: 0, dropped: true }; heldBy.set(f.id, held); }
  const key = "held:" + f.id;
  const p = rb.translation();
  const mx = combat.muzzleX, my = combat.muzzleY, mz = combat.muzzleZ;

  // 1. Being drawn from the pool or the flask: arc it into her hands.
  const dtNorm = (now - combat.drawStartedAt) / combat.drawMs;
  if (dtNorm >= 0 && dtNorm <= 1) {
    const e = dtNorm * dtNorm * (3 - 2 * dtNorm);
    const sx = combat.drawX, sy = combat.drawY, sz = combat.drawZ;
    const lift = Math.min(2.2, 0.6 + Math.hypot(mx - sx, mz - sz) * 0.25);
    const cx = (sx + mx) / 2, cy = Math.max(sy, my) + lift, cz = (sz + mz) / 2;
    const a = (1 - e) * (1 - e), b = 2 * (1 - e) * e, c = e * e;
    held.x = a * sx + b * cx + c * mx; held.y = a * sy + b * cy + c * my; held.z = a * sz + b * cz + c * mz;
    held.until = now + HELD_MS; held.dropped = false;
    pushRibbon(key, now, held.x, held.y, held.z, 0.16);
    return;
  }
  if (now > held.until) {
    // She lets it go: it falls and splashes.
    if (!held.dropped) {
      held.dropped = true;
      spawnSplash(now, held.x, p.y - 0.85, held.z, 0.55);
      for (let i = 0; i < 10; i++) spawnSpark(now, held.x, held.y, held.z, (Math.random() - 0.5) * 3, -1 - Math.random() * 2, (Math.random() - 0.5) * 3, 0.07, 500);
    }
    return;
  }

  // 2. Where the water wants to be.
  let width = 0.13;
  let follow = 12;
  const a = combat.actionId ? f.kit.abilities.get(combat.actionId) : undefined;
  if (a && a.kind === "dash") {
    // Ice Slide: the water runs down to her feet, ahead of her, where it freezes.
    held.until = now + HELD_MS;
    _t.set(p.x + combat.dashDirX * 0.9, p.y - 0.8 + combat.dashDirY * 0.9, p.z + combat.dashDirZ * 0.9);
    width = 0.22;
    follow = 28;
  } else if (a) {
    held.until = now + HELD_MS;
    const since = moveElapsed(combat, now) - a.windupMs;
    if (since < 0) {
      _t.set(mx, my, mz); // gather at the striking hand
      follow = 16;
    } else {
      // The lash: out toward the target and back. (A blow that cuts a crescent has its stroke in that: the water stays at the hand.)
      const u = since / (a.activeMs + 300);
      const reach = cutsSlash(a) ? 0 : a.kind === "melee" ? a.range + 1.6 : 2.2;
      const ext = u < 1 ? Math.sin(Math.PI * Math.min(1, u)) : 0;
      _t.set(mx + combat.aimDirX * reach * ext, my + 0.15 * ext, mz + combat.aimDirZ * reach * ext);
      width = 0.2;
      follow = 30;
    }
  } else {
    // Coiling around her waist, rising and falling as it turns.
    const ang = time * Math.PI * 2 * 0.85;
    _t.set(p.x + Math.cos(ang) * 0.8, p.y + 0.1 + Math.sin(ang * 2) * 0.3, p.z + Math.sin(ang) * 0.8);
    width = 0.17;
  }
  const k = Math.min(1, dt * follow);
  held.x += (_t.x - held.x) * k; held.y += (_t.y - held.y) * k; held.z += (_t.z - held.z) * k;
  pushRibbon(key, now, held.x, held.y, held.z, width);
}

const spoutFxBy = new Map<string, { top: number; base: number }>();

/**
 * The water spout: a spinning column from the ground up to her waist (she rides
 * inside it, swallowed in water from the waist down), capped by a churning surface, with streams spiralling up it, a churning ring at
 * its base and spray thrown off its sides.
 */
function updateVortex(f: Fighter | undefined, m: THREE.Mesh | null, mat: THREE.ShaderMaterial, now: number, dt: number, time: number, gather: THREE.Mesh | null, gatherMat: THREE.ShaderMaterial, cap: THREE.Mesh | null) {
  if (!m || !gather || !cap) return;
  if (!f) { m.visible = false; gather.visible = false; cap.visible = false; return; }
  const vortex = f.fx.vortex;
  let spoutFx = spoutFxBy.get(f.id);
  if (!spoutFx) { spoutFx = { top: 0, base: 0 }; spoutFxBy.set(f.id, spoutFx); }
  if (!vortex.alive) { m.visible = false; gather.visible = false; cap.visible = false; return; }
  // First a big circle of water swirls up around her and closes in...
  const g = (now - vortex.bornAt) / VORTEX_GATHER_MS;
  if (g < 1.25) {
    gather.visible = true;
    gather.position.set(vortex.x, vortex.groundY, vortex.z);
    gather.rotation.y += dt * 7;
    const r = 3.6 - 2.6 * Math.min(1, g);
    gather.scale.set(r, 0.5 + 1.2 * Math.sin(Math.min(1, g) * Math.PI * 0.85), r);
    gatherMat.uniforms.uAlpha.value = g < 1 ? 1 : 1 - (g - 1) / 0.25;
    for (let k = 0; k < 2; k++) {
      const a = time * 9 + k * Math.PI;
      pushRibbon("gather:" + f.id + k, now, vortex.x + Math.cos(a) * r, vortex.groundY + 0.5, vortex.z + Math.sin(a) * r, 0.22);
    }
  } else {
    gather.visible = false;
  }
  // ...then the column rises out of it.
  if (g < 1) { m.visible = false; cap.visible = false; return; }
  const rb = f.body.current;
  // The column rises to her waist: she rides inside it, swallowed in water from the waist down.
  const waist = rb ? rb.translation().y + 0.05 : vortex.groundY + 1;
  const age = (now - vortex.bornAt) / VORTEX_MS;
  const grow = Math.min(1, (now - vortex.bornAt - VORTEX_GATHER_MS) / 250);
  const fade = age > 0.9 ? (1 - age) / 0.1 : 1;
  const h = Math.max(0.6, waist - vortex.groundY);
  m.visible = true;
  m.position.set(vortex.x, vortex.groundY, vortex.z);
  m.rotation.y += dt * 10;
  m.scale.set(1.05 * grow, h, 1.05 * grow);
  // The water's surface across the top of the column, at her waist.
  cap.visible = true;
  cap.position.set(vortex.x, vortex.groundY + h, vortex.z);
  cap.rotation.y -= dt * 6;
  cap.scale.set(0.9 * grow, 1, 0.9 * grow);
  mat.uniforms.uAlpha.value = Math.max(0, fade);
  for (let k = 0; k < 3; k++) {
    const ang = time * 8 + k * 2.094;
    const y = h * (0.5 + 0.48 * Math.sin(time * 2.4 + k * 2.1));
    const r = (0.55 + (y / h) * 0.6) * grow;
    pushRibbon("vortex:" + f.id + k, now, vortex.x + Math.cos(ang) * r, vortex.groundY + y, vortex.z + Math.sin(ang) * r, 0.2);
  }
  // Foam boiling up around her waist, and a splash churning at the base now and then.
  for (let i = 0; i < 3; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 0.5 + Math.random() * 0.4;
    spawnSpark(now, vortex.x + Math.cos(a) * r, vortex.groundY + h, vortex.z + Math.sin(a) * r, Math.cos(a) * 2.5 - Math.sin(a) * 3, 1.5 + Math.random() * 2, Math.sin(a) * 2.5 + Math.cos(a) * 3, 0.1, 420);
  }
  if (now - spoutFx.top > 260) { spoutFx.top = now; spawnSplash(now, vortex.x, vortex.groundY + h - 0.35, vortex.z, 0.75); }
  if (now - spoutFx.base > 420) { spoutFx.base = now; spawnSplash(now, vortex.x, vortex.groundY + 0.1, vortex.z, 1.2); }
  if (Math.random() < 0.9) {
    // Spray thrown off the column, and a churning ring where it meets the ground.
    const a = Math.random() * Math.PI * 2;
    const y = Math.random() * h;
    spawnSpark(now, vortex.x + Math.cos(a) * 0.9, vortex.groundY + y, vortex.z + Math.sin(a) * 0.9, -Math.sin(a) * 5 + Math.cos(a) * 2, 0.5, Math.cos(a) * 5 + Math.sin(a) * 2, 0.08, 500);
    const b = Math.random() * Math.PI * 2;
    spawnSpark(now, vortex.x + Math.cos(b) * VORTEX_RADIUS * 0.6, vortex.groundY + 0.1, vortex.z + Math.sin(b) * VORTEX_RADIUS * 0.6, Math.cos(b) * 3, 2.5, Math.sin(b) * 3, 0.09, 450);
  }
}

/** Geysers: a column bursts up, foams at its crown, and falls; a maelstrom spins high, then crashes down. */
function updateGeysers(cols: (THREE.Mesh | null)[], crowns: (THREE.Mesh | null)[], mats: THREE.ShaderMaterial[], now: number, dt: number, time: number) {
  for (let i = 0; i < GEYSER_COUNT; i++) {
    const m = cols[i], c = crowns[i], g = geysers[i];
    if (!m || !c) continue;
    if (!g.alive) { m.visible = false; c.visible = false; continue; }
    const age = now - g.bornAt;
    const rise = 1 - Math.pow(1 - Math.min(1, age / GEYSER_RISE_MS), 3);
    const fade = Math.max(0, Math.min(1, (g.ms - age) / 260));
    // (a maelstrom collapses fast once it has slammed its catch down)
    const collapse = g.maelstrom && g.slammed ? Math.max(0, 1 - (now - g.slamAt) / 200) : 1;
    const h = Math.max(0.05, g.height * rise * (g.maelstrom ? collapse : 0.35 + 0.65 * fade));
    const w = g.width * (g.maelstrom ? 1 + 0.08 * Math.sin(time * 9) : 0.8 + 0.25 * (1 - rise));
    m.visible = true;
    m.position.set(g.x, g.y, g.z);
    m.rotation.y += dt * (g.maelstrom ? 14 : 5);
    m.scale.set(w, h, w);
    mats[i].uniforms.uAlpha.value = g.maelstrom ? Math.min(fade, 0.62 * collapse) : fade; // (see-through: whoever it holds shows inside)
    c.visible = true;
    c.position.set(g.x, g.y + h - 0.25, g.z);
    c.scale.set(w * 0.9, 0.5 + 0.3 * Math.sin(time * 14), w * 0.9);
    // Spray off the crown, and for a maelstrom streams racing up round it.
    if (Math.random() < 0.8) {
      const a = Math.random() * Math.PI * 2;
      spawnSpark(now, g.x + Math.cos(a) * w * 0.6, g.y + h, g.z + Math.sin(a) * w * 0.6, Math.cos(a) * 3, 2 + Math.random() * 3, Math.sin(a) * 3, 0.1, 520);
    }
    if (g.maelstrom && collapse > 0) {
      for (let k = 0; k < 3; k++) {
        const ang = time * 11 + k * 2.094;
        const y = h * (0.5 + 0.48 * Math.sin(time * 3 + k * 2.1));
        const r = (0.7 + (y / Math.max(0.1, h)) * 0.8) * g.width;
        pushRibbon("geyser:" + i + ":" + k, now, g.x + Math.cos(ang) * r, g.y + y, g.z + Math.sin(ang) * r, 0.24);
      }
    }
  }
}

/** The ring of water at her waist: spinning, rippling, with two streams racing around it. */
function updateWaistRing(f: Fighter | undefined, m: THREE.Mesh | null, mat: THREE.ShaderMaterial, now: number, dt: number, time: number) {
  if (!m) return;
  const rb = f?.body.current;
  const waterRing = f?.fx.waterRing;
  if (!f || !waterRing || !waterRing.alive || !rb) { m.visible = false; return; }
  const p = rb.translation();
  const age = (now - waterRing.bornAt) / RING_MS;
  const grow = Math.min(1, age / 0.08);
  m.visible = true;
  m.position.set(p.x, p.y + 0.05, p.z);
  m.rotation.set(Math.PI / 2, 0, m.rotation.z + dt * 6);
  m.scale.setScalar(0.85 * grow);
  mat.uniforms.uAlpha.value = age > 0.9 ? (1 - age) / 0.1 : 1;
  for (let k = 0; k < 2; k++) {
    const a = time * 8 + k * Math.PI;
    pushRibbon("ring:" + f.id + k, now, p.x + Math.cos(a) * 0.85 * grow, p.y + 0.05 + Math.sin(time * 5 + k) * 0.06, p.z + Math.sin(a) * 0.85 * grow, 0.13);
  }
}

/** The rolling waves: rise, roll forward, crash. Spray comes off the crest as it goes. */
function updateWaves(meshes: (THREE.Mesh | null)[], mats: THREE.ShaderMaterial[], now: number, crashed: boolean[]) {
  for (let i = 0; i < WAVE_COUNT; i++) {
    const m = meshes[i];
    const w = waves[i];
    if (!m) continue;
    const age = now - w.bornAt;
    const total = WAVE_RISE_MS + w.travelMs + WAVE_FALL_MS;
    if (!w.alive || age > total) { m.visible = false; continue; }
    if (age < 30) crashed[i] = false;
    m.visible = true;
    const d = waveDistance(w, now);
    const rise = Math.min(1, age / WAVE_RISE_MS);
    const fall = Math.max(0, (age - WAVE_RISE_MS - w.travelMs) / WAVE_FALL_MS);
    const h = w.height * (rise * rise * (3 - 2 * rise)) * (1 - 0.85 * fall);
    m.position.set(w.x + w.dx * d, w.y, w.z + w.dz * d);
    m.rotation.set(0, Math.atan2(w.dx, w.dz), 0);
    m.scale.set(w.width * (0.7 + 0.3 * rise), Math.max(0.01, h), w.height * 0.9);
    mats[i].uniforms.uAlpha.value = 1 - fall * fall;
    // Spray off the crest.
    if (fall < 1 && Math.random() < 0.9) {
      const lat = (Math.random() - 0.5) * w.width;
      const cx = m.position.x - w.dz * lat + w.dx * 0.5, cz = m.position.z + w.dx * lat + w.dz * 0.5;
      spawnSpark(now, cx, w.y + h, cz, w.dx * 4 + (Math.random() - 0.5) * 2, 1 + Math.random() * 2.5, w.dz * 4 + (Math.random() - 0.5) * 2, 0.08, 520);
    }
    // It crashes down at the end: splashes along its front.
    if (fall > 0 && !crashed[i]) {
      crashed[i] = true;
      for (let s = -1; s <= 1; s++) {
        spawnSplash(now, m.position.x - w.dz * s * w.width * 0.33 + w.dx * 0.6, w.y + 0.3, m.position.z + w.dx * s * w.width * 0.33 + w.dz * 0.6, 1.1);
      }
    }
  }
}

/** Ice on the ground: each tile shrinks away at the end of its life. */
function updateIceTiles(mesh: THREE.InstancedMesh, now: number) {
  const freeze = mesh.geometry.getAttribute("aFreeze") as THREE.InstancedBufferAttribute;
  for (let i = 0; i < ICE_TILE_COUNT; i++) {
    const t = iceTiles[i];
    const age = t.alive ? (now - t.bornAt) / ICE_TILE_LIFE_MS : 2;
    if (age >= 1) t.alive = false;
    const k = age >= 1 ? 0 : t.size * (age < 0.05 ? age / 0.05 : 1 - Math.max(0, (age - 0.75) / 0.25));
    // Lie along the slide: flat on level ground, tilted into a ramp when she slides up.
    _d.set(t.dx, t.dy, t.dz);
    if (_d.lengthSq() < 1e-4) _d.set(0, 0, 1);
    _d.normalize();
    _side.crossVectors(_d, _up);
    if (_side.lengthSq() < 1e-4) _side.set(1, 0, 0);
    _side.normalize();
    _side2.crossVectors(_side, _d).normalize(); // the plate's normal
    _a.crossVectors(_side, _side2);
    _m.makeBasis(_side, _side2, _a);
    _q.setFromRotationMatrix(_m).multiply(_q2.setFromAxisAngle(_axisY, t.rot));
    _m.compose(_p.set(t.x, t.y, t.z), _q, _s.set(k, 1, k));
    mesh.setMatrixAt(i, _m);
    freeze.setX(i, t.alive ? Math.min(1, (now - t.bornAt) / 220) : 1);
  }
  mesh.instanceMatrix.needsUpdate = true;
  freeze.needsUpdate = true;
}

/** Shells of ice on frozen targets: they grow in, hold, then shatter. */
function updateIceShells(meshes: (THREE.Mesh | null)[], mats: THREE.ShaderMaterial[], now: number) {
  for (let i = 0; i < ICE_SHELL_COUNT; i++) {
    const m = meshes[i];
    const sh = iceShells[i];
    if (!m) continue;
    if (!sh.alive) { m.visible = false; continue; }
    const age = now - sh.bornAt;
    if (age >= sh.ms) {
      sh.alive = false;
      m.visible = false;
      shatter(now, sh.x, sh.y, sh.z, true);
      continue;
    }
    m.visible = true;
    const grow = Math.min(1, age / 140);
    m.position.set(sh.x, sh.y - 0.15, sh.z);
    m.scale.set(sh.r * 1.45 * grow, sh.r * 2.5 * grow, sh.r * 1.45 * grow);
    m.rotation.y = i * 1.3;
    mats[i].uniforms.uAlpha.value = 1 - Math.max(0, (age - sh.ms + 120) / 120) * 0.6;
    mats[i].uniforms.uFreeze.value = Math.min(1, Math.max(0, (age - 60) / 260)); // a coat of water, then it freezes
  }
}

/** Each crown fades as it falls back. */
function fadeSplashes(mats: THREE.ShaderMaterial[], now: number) {
  for (let i = 0; i < SPLASH_COUNT; i++) {
    const s = splashes[i];
    const t = Math.min(1, (now - s.bornAt) / SPLASH_LIFE_MS);
    mats[i].uniforms.uAlpha.value = s.alive ? 1 - t * t : 0;
  }
}

export function WaterEffects() {
  const orbRefs = useRef<(THREE.Mesh | null)[]>([]);
  const splashRefs = useRef<(THREE.Mesh | null)[]>([]);
  const iceRefs = useRef<(THREE.Mesh | null)[]>([]);
  const spearRefs = useRef<(THREE.Mesh | null)[]>([]);
  const waveRefs = useRef<(THREE.Mesh | null)[]>([]);
  const crashed = useRef<boolean[]>([]);
  const vortexRefs = useRef<(THREE.Mesh | null)[]>([]);
  const gatherRefs = useRef<(THREE.Mesh | null)[]>([]);
  const ringRefs = useRef<(THREE.Mesh | null)[]>([]);
  const capRefs = useRef<(THREE.Mesh | null)[]>([]);
  const geyserRefs = useRef<(THREE.Mesh | null)[]>([]);
  const crownRefs = useRef<(THREE.Mesh | null)[]>([]);

  const { ribbonGeoms, ribbonMat, orbGeom, orbMat, splashGeom, splashMats, iceMats, tileMat, iceGeom, tileGeom, tiles, spearGeom, waveMats, waveGeom, vortexMats, vortexGeom, gatherMats, ringMats, ringGeom, capGeom, geyserMats } = useMemo(() => {
    const geoms = Array.from({ length: RIBBON_COUNT }, () => {
      const g = new THREE.BufferGeometry();
      // Two crossed strips per ribbon, so a stream has body from any angle
      // (one camera-facing strip vanishes when the stream flies straight away).
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(RIBBON_POINTS * 4 * 3), 3));
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(RIBBON_POINTS * 4 * 2), 2));
      g.setAttribute("aAge", new THREE.BufferAttribute(new Float32Array(RIBBON_POINTS * 4 * 2), 2));
      const idx: number[] = [];
      for (const o of [0, 2]) {
        for (let j = 0; j < RIBBON_POINTS - 1; j++) {
          const a = 4 * j + o, b = 4 * (j + 1) + o;
          idx.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
      g.setIndex(idx);
      g.setDrawRange(0, 0);
      return g;
    });
    const base = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending } as const;
    const ribbonMat = new THREE.ShaderMaterial({ vertexShader: RIBBON_VERT, fragmentShader: clearOfCamera(RIBBON_FRAG), uniforms: { uTime: { value: 0 } }, ...base });
    const orbMat = new THREE.ShaderMaterial({
      vertexShader: SURFACE_VERT, fragmentShader: clearOfCamera(SURFACE_FRAG),
      uniforms: { uTime: { value: 0 }, uWobble: { value: 0.35 }, uAlpha: { value: 1 }, uFoamTop: { value: 0 }, uBase: { value: 0 } }, ...base,
    });
    const splashMats = Array.from({ length: SPLASH_COUNT }, () => new THREE.ShaderMaterial({
      vertexShader: SURFACE_VERT, fragmentShader: clearOfCamera(SURFACE_FRAG),
      uniforms: { uTime: { value: 0 }, uWobble: { value: 0.12 }, uAlpha: { value: 1 }, uFoamTop: { value: 1 }, uBase: { value: 0.3 } }, ...base,
    }));
    const iceMats = Array.from({ length: ICE_SHELL_COUNT }, () => new THREE.ShaderMaterial({
      vertexShader: ICE_VERT, fragmentShader: clearOfCamera(ICE_FRAG), uniforms: { uTime: { value: 0 }, uAlpha: { value: 1 }, uFreeze: { value: 1 } }, ...base,
    }));
    const tileMat = new THREE.ShaderMaterial({ vertexShader: ICE_VERT, fragmentShader: clearOfCamera(ICE_FRAG), uniforms: { uTime: { value: 0 }, uAlpha: { value: 0.85 }, uFreeze: { value: 1 } }, ...base });
    const iceGeom = new THREE.IcosahedronGeometry(1, 0);
    const tileGeom = new THREE.CircleGeometry(0.7, 6);
    tileGeom.rotateX(-Math.PI / 2);
    // How frozen each plate is (0 water .. 1 ice): it lands as water and freezes.
    tileGeom.setAttribute("aFreeze", new THREE.InstancedBufferAttribute(new Float32Array(ICE_TILE_COUNT).fill(1), 1));
    const tiles = new THREE.InstancedMesh(tileGeom, tileMat, ICE_TILE_COUNT);
    tiles.frustumCulled = false;
    tiles.renderOrder = 9;
    for (let i = 0; i < ICE_TILE_COUNT; i++) tiles.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 1, 0));
    // An ice spear: a long, faceted shard pointing along +Y.
    const spearGeom = new THREE.OctahedronGeometry(1, 0);
    spearGeom.scale(0.28, 1.4, 0.28);
    const waveMats = Array.from({ length: WAVE_COUNT }, () => new THREE.ShaderMaterial({
      vertexShader: SURFACE_VERT, fragmentShader: clearOfCamera(SURFACE_FRAG),
      uniforms: { uTime: { value: 0 }, uWobble: { value: 0.08 }, uAlpha: { value: 1 }, uFoamTop: { value: 1 }, uBase: { value: 0.5 } }, ...base,
    }));
    // A wall of water, 1 wide and 1 tall, whose top curls forward (+z) into a crest.
    const waveGeom = new THREE.PlaneGeometry(1, 1, 40, 20);
    waveGeom.translate(0, 0.5, 0);
    {
      const pos = waveGeom.getAttribute("position") as THREE.BufferAttribute;
      for (let v = 0; v < pos.count; v++) {
        const x = pos.getX(v), y = pos.getY(v);
        const edge = 1 - Math.pow(Math.abs(x) * 2, 4); // lower at its two ends
        pos.setY(v, y * (0.55 + 0.45 * edge));
        pos.setZ(v, 0.6 * Math.pow(y, 2.2) - 0.25 * (1 - y));
      }
      waveGeom.computeVertexNormals();
    }
    const vortexMats = Array.from({ length: FIGHTER_SLOTS }, () => new THREE.ShaderMaterial({
      vertexShader: SURFACE_VERT, fragmentShader: clearOfCamera(SURFACE_FRAG),
      // A solid column (no ragged rim: that is for splashes), denser toward its base.
      uniforms: {
        uTime: { value: 0 }, uWobble: { value: 0.14 }, uAlpha: { value: 1 }, uFoamTop: { value: 0 }, uBase: { value: 0.5 },
        uSwirl: { value: 1 }, uRipple: { value: 0.05 },
      }, ...base,
    }));
    // A funnel, wider at the top, twisted into a spiral.
    const vortexGeom = new THREE.CylinderGeometry(0.85, 0.6, 1, 48, 24, true);
    vortexGeom.translate(0, 0.5, 0);
    {
      const pos = vortexGeom.getAttribute("position") as THREE.BufferAttribute;
      for (let v = 0; v < pos.count; v++) {
        const x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v);
        const t = y * 1.4;
        pos.setXYZ(v, x * Math.cos(t) - z * Math.sin(t), y, x * Math.sin(t) + z * Math.cos(t));
      }
      vortexGeom.computeVertexNormals();
    }
    const geyserMats = Array.from({ length: GEYSER_COUNT }, () => new THREE.ShaderMaterial({
      vertexShader: SURFACE_VERT, fragmentShader: clearOfCamera(SURFACE_FRAG),
      uniforms: {
        uTime: { value: 0 }, uWobble: { value: 0.16 }, uAlpha: { value: 1 }, uFoamTop: { value: 0 }, uBase: { value: 0.5 },
        uSwirl: { value: 1 }, uRipple: { value: 0.05 },
      }, ...base,
    }));
    const gatherMats = Array.from({ length: FIGHTER_SLOTS }, () => new THREE.ShaderMaterial({
      vertexShader: SURFACE_VERT, fragmentShader: clearOfCamera(SURFACE_FRAG),
      uniforms: {
        uTime: { value: 0 }, uWobble: { value: 0.12 }, uAlpha: { value: 1 }, uFoamTop: { value: 1 }, uBase: { value: 0.25 },
        uSwirl: { value: 1 }, uRipple: { value: 0 },
      }, ...base,
    }));
    const ringMats = Array.from({ length: FIGHTER_SLOTS }, () => new THREE.ShaderMaterial({
      vertexShader: SURFACE_VERT, fragmentShader: clearOfCamera(SURFACE_FRAG),
      uniforms: {
        uTime: { value: 0 }, uWobble: { value: 0.25 }, uAlpha: { value: 1 }, uFoamTop: { value: 0 }, uBase: { value: 0.45 },
        uSwirl: { value: 1 }, uRipple: { value: 0.02 },
      }, ...base,
    }));
    const ringGeom = new THREE.TorusGeometry(1, 0.13, 14, 72);
    const capGeom = new THREE.CircleGeometry(1, 40);
    capGeom.rotateX(-Math.PI / 2);
    const orbGeom = new THREE.SphereGeometry(1, 28, 20);
    // A crown: an open, flared cylinder from y = 0 to 1.
    const splashGeom = new THREE.CylinderGeometry(1.25, 0.5, 1, 40, 8, true);
    splashGeom.translate(0, 0.5, 0);
    return { ribbonGeoms: geoms, ribbonMat, orbGeom, orbMat, splashGeom, splashMats, iceMats, tileMat, iceGeom, tileGeom, tiles, spearGeom, waveMats, waveGeom, vortexMats, vortexGeom, gatherMats, ringMats, ringGeom, capGeom, geyserMats };
  }, []);

  useEffect(
    () => () => {
      ribbonGeoms.forEach((g) => g.dispose());
      ribbonMat.dispose(); orbMat.dispose(); splashMats.forEach((m) => m.dispose()); orbGeom.dispose(); splashGeom.dispose();
      iceMats.forEach((m) => m.dispose()); tileMat.dispose(); iceGeom.dispose(); tileGeom.dispose(); tiles.dispose(); spearGeom.dispose();
      waveMats.forEach((m) => m.dispose()); waveGeom.dispose(); vortexMats.forEach((m) => m.dispose()); vortexGeom.dispose();
      gatherMats.forEach((m) => m.dispose()); ringMats.forEach((m) => m.dispose()); ringGeom.dispose(); capGeom.dispose();
      geyserMats.forEach((m) => m.dispose());
    },
    [ribbonGeoms, ribbonMat, orbMat, splashMats, orbGeom, splashGeom, iceMats, tileMat, iceGeom, tileGeom, tiles, spearGeom, waveMats, waveGeom, vortexMats, vortexGeom, gatherMats, ringMats, ringGeom, capGeom, geyserMats],
  );

  useGameFrame(({ camera }, delta, time) => {
    const now = gameNow();
    const dt = Math.min(delta, 0.05);
    const fighters = allFighters();
    for (let i = 0; i < FIGHTER_SLOTS; i++) {
      const f = fighters[i];
      // (spray made here takes that fighter's look)
      if (f) bindFighter(f);
      if (f && f.kit.element === "water") updateHeld(f, now, dt, time);
      updateVortex(f, vortexRefs.current[i], vortexMats[i], now, dt, time, gatherRefs.current[i], gatherMats[i], capRefs.current[i]);
      updateWaistRing(f, ringRefs.current[i], ringMats[i], now, dt, time);
    }
    updateRibbons(ribbonGeoms, now, camera.position, [ribbonMat, orbMat, ...vortexMats, ...gatherMats, ...ringMats, ...geyserMats, tileMat, ...splashMats, ...waveMats, ...iceMats], time);
    updateWaves(waveRefs.current, waveMats, now, crashed.current);
    updateGeysers(geyserRefs.current, crownRefs.current, geyserMats, now, dt, time);
    updateIceTiles(tiles, now);
    updateIceShells(iceRefs.current, iceMats, now);
    fadeSplashes(splashMats, now);

    // An ice spear in flight, and the head of a water serpent. (A plain shot is a crescent: SlashEffects.)
    for (let i = 0; i < orbRefs.current.length; i++) {
      const m = orbRefs.current[i];
      if (!m) continue;
      const pr = projectiles[i];
      const sp = spearRefs.current[i];
      if (sp) {
        if (pr && pr.alive && pr.elem === 1 && pr.ice) {
          sp.visible = true;
          sp.position.set(pr.x, pr.y, pr.z);
          const v = Math.hypot(pr.vx, pr.vy, pr.vz) || 1;
          sp.quaternion.setFromUnitVectors(_axisY, _p.set(pr.vx / v, pr.vy / v, pr.vz / v));
          const grow = Math.min(1, (gameNow() - pr.bornAt) / 120);
          sp.scale.setScalar(Math.max(0.4, pr.radius * 1.6) * (0.3 + 0.7 * grow));
        } else {
          sp.visible = false;
        }
      }
      if (pr && pr.alive && pr.elem === 1 && pr.snake) {
        m.visible = true;
        m.position.set(pr.x, pr.y, pr.z);
        const grow = Math.min(1, (gameNow() - pr.bornAt) / 160);
        m.scale.setScalar(Math.max(0.12, pr.radius * 0.6) * (0.25 + 0.75 * grow));
      } else {
        m.visible = false;
      }
    }

    // Impact crowns.
    for (let i = 0; i < SPLASH_COUNT; i++) {
      const m = splashRefs.current[i];
      if (!m) continue;
      const s = splashes[i];
      const t = s.alive ? (now - s.bornAt) / SPLASH_LIFE_MS : 2;
      if (t >= 1) {
        s.alive = false;
        m.visible = false;
        continue;
      }
      m.visible = true;
      m.position.set(s.x, s.y - 0.3, s.z);
      const grow = 1 - Math.pow(1 - t, 2);
      m.scale.set(s.size * (0.3 + 1.2 * grow), s.size * (0.3 + 1.1 * Math.sin(Math.min(1, t * 1.2) * Math.PI * 0.6)), s.size * (0.3 + 1.2 * grow));
      m.renderOrder = 11;
    }
  });

  return (
    <>
      {ribbonGeoms.map((g, i) => (
        <mesh key={`r${i}`} geometry={g} material={ribbonMat} frustumCulled={false} renderOrder={11} />
      ))}
      {Array.from({ length: PROJECTILE_COUNT }, (_, i) => (
        <mesh key={`o${i}`} ref={(m) => { orbRefs.current[i] = m; }} geometry={orbGeom} material={orbMat} visible={false} frustumCulled={false} renderOrder={11} />
      ))}
      <primitive object={tiles} />
      {Array.from({ length: FIGHTER_SLOTS }, (_, i) => (
        <group key={`f${i}`}>
          <mesh ref={(m) => { vortexRefs.current[i] = m; }} geometry={vortexGeom} material={vortexMats[i]} visible={false} frustumCulled={false} renderOrder={11} />
          <mesh ref={(m) => { gatherRefs.current[i] = m; }} geometry={splashGeom} material={gatherMats[i]} visible={false} frustumCulled={false} renderOrder={11} />
          <mesh ref={(m) => { ringRefs.current[i] = m; }} geometry={ringGeom} material={ringMats[i]} visible={false} frustumCulled={false} renderOrder={11} />
          <mesh ref={(m) => { capRefs.current[i] = m; }} geometry={capGeom} material={ringMats[i]} visible={false} frustumCulled={false} renderOrder={12} />
        </group>
      ))}
      {Array.from({ length: WAVE_COUNT }, (_, i) => (
        <mesh key={`w${i}`} ref={(m) => { waveRefs.current[i] = m; }} geometry={waveGeom} material={waveMats[i]} visible={false} frustumCulled={false} renderOrder={11} />
      ))}
      {Array.from({ length: GEYSER_COUNT }, (_, i) => (
        <group key={`g${i}`}>
          <mesh ref={(m) => { geyserRefs.current[i] = m; }} geometry={vortexGeom} material={geyserMats[i]} visible={false} frustumCulled={false} renderOrder={11} />
          <mesh ref={(m) => { crownRefs.current[i] = m; }} geometry={splashGeom} material={geyserMats[i]} visible={false} frustumCulled={false} renderOrder={11} />
        </group>
      ))}
      {Array.from({ length: ICE_SHELL_COUNT }, (_, i) => (
        <mesh key={`i${i}`} ref={(m) => { iceRefs.current[i] = m; }} geometry={iceGeom} material={iceMats[i]} visible={false} frustumCulled={false} renderOrder={12} />
      ))}
      {Array.from({ length: PROJECTILE_COUNT }, (_, i) => (
        <mesh key={`p${i}`} ref={(m) => { spearRefs.current[i] = m; }} geometry={spearGeom} material={tileMat} visible={false} frustumCulled={false} renderOrder={12} />
      ))}
      {Array.from({ length: SPLASH_COUNT }, (_, i) => (
        <mesh key={`s${i}`} ref={(m) => { splashRefs.current[i] = m; }} geometry={splashGeom} material={splashMats[i]} visible={false} frustumCulled={false} renderOrder={11} />
      ))}
    </>
  );
}
