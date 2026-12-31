"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { gameNow } from "../clock";
import { useGameFrame } from "../useGameFrame";
import { allFighters } from "../fighters/fighter";
import { clearOfCamera } from "./nearFade";
import { AirEffects } from "./AirEffects";
import { EarthEffects } from "./EarthEffects";
import { ShieldEffects } from "./ShieldEffects";
import { TechniqueEffects } from "./TechniqueEffects";
import { WaterEffects } from "./WaterEffects";
import { PARTICLE_COUNT, particles, projectiles } from "./effectsState";
import { FLAME, NOISE } from "./shaderNoise";
import { TEMPEST_MS, newTempestShape, tempestShape, tempests } from "./tempest";

/*
 * Flames, spray, pebbles and wisps of wind: camera-facing shapes drawn in a shader.
 *
 * None of them fades. Noise racing through each one tears it apart as it ages
 * until nothing is left, so its edge stays as sharp as drawn animation's.
 * Each particle remembers the element of whoever made it, so a fire bender and
 * a water bender can fight side by side: the same particles are drawn in one
 * pass per element, each keeping only its own. (Dust is not among them: it is
 * solid, see SmokeEffects.)
 */

const VERTEX = /* glsl */ `
  attribute vec3 aPos;
  attribute float aSize;
  attribute float aLife;
  attribute float aSeed;
  attribute float aKind;
  attribute vec3 aVel;
  attribute float aElem;
  uniform float uPass;
  uniform float uWater;
  uniform float uAir;
  uniform float uFire;
  varying vec2 vUv;
  varying float vLife;
  varying float vSeed;
  varying float vKind;
  varying float vStretch;
  void main() {
    if (abs(aElem - uPass) > 0.5) { gl_Position = vec4(0.0, 0.0, -2.0, 1.0); return; } // another element's pass
    vUv = uv;
    vLife = aLife;
    vSeed = aSeed;
    vKind = aKind;
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    float stretch = 1.0;
    float widthK = 1.0;
    if (uWater > 0.5 || uAir > 0.5) {
      // Moving water (and wind) is drawn as a streak along its direction of travel (a
      // stream, spray); slow water stays a soft round mist.
      float sp = length(aVel);
      vec2 d = vec2(dot(aVel, right), dot(aVel, up));
      float l = length(d);
      if (sp > 0.7 && l > 0.02) {
        d /= l;
        vec3 axis = right * d.x + up * d.y;
        // (across, axis) must keep the quad's handedness, or it is drawn back to front and culled
        vec3 across = right * d.y - up * d.x;
        bool droplet = aKind > 0.5 && aKind < 1.5;
        stretch = 1.0 + min(sp * (droplet ? 0.12 : 0.2), droplet ? 2.5 : 3.5);
        widthK = 0.55;
        right = across;
        up = axis;
      }
    }
    if (uFire > 0.5 && aKind < 2.5) {
      // A flame thrown out streaks along its path, its tongue trailing behind it; one left to
      // burn where it is stands upright. (A spark is a short streak of light.)
      vec2 d = vec2(dot(aVel, right), dot(aVel, up));
      float l = length(d);
      bool spark = aKind > 0.5 && aKind < 1.5;
      float thrown = spark ? step(0.5, l) : smoothstep(3.0, 6.0, l);
      if (thrown > 0.0) {
        vec2 axis2 = mix(vec2(0.0, 1.0), -d / max(l, 1e-3), thrown);
        axis2 /= max(length(axis2), 1e-3);
        vec3 r0 = right, u0 = up;
        right = r0 * axis2.y - u0 * axis2.x;
        up = r0 * axis2.x + u0 * axis2.y;
        stretch = 1.0 + min(l * (spark ? 0.22 : 0.07), spark ? 2.6 : 1.2) * thrown;
      }
      widthK = spark ? 0.42 : 1.0;
    }
    vStretch = stretch;
    vec3 world = aPos + (right * position.x * widthK + up * position.y * stretch) * aSize;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

/** Spray, pebbles and wind. */
const FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uWater;
  uniform float uEarth;
  uniform float uAir;
  varying vec2 vUv;
  varying float vLife;
  varying float vSeed;
  varying float vKind;
  varying float vStretch;
  ${NOISE}
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.0; a *= 0.5; }
    return v;
  }

  void main() {
    vec2 p = vUv * 2.0 - 1.0;

    if (vKind > 0.5 && vKind < 1.5) {
      // A droplet, a pebble, a mote of wind: whole, and smaller and smaller.
      float left = 1.0 - length(p) - vLife * vLife * 0.85;
      if (left < 0.0) discard;
      vec3 c = mix(vec3(0.80, 0.93, 0.98), vec3(0.34, 0.26, 0.19), uEarth);
      c = mix(c, vec3(0.62, 1.35, 1.6), uWater * smoothstep(0.2, 0.6, left));
      gl_FragColor = vec4(c, smoothstep(0.0, 0.2, left));
      return;
    }

    float side = 1.0 - abs(p.x);
    float lens = 1.0 - p.y * p.y;
    if (uAir > 0.5) {
      // Air: a pale wisp, streaked along its motion, with a cool edge and a white core, so
      // wind reads against snow and a bright sky as well as against dark caldera rock.
      float n = fbm(vec2(p.x * 2.6 + vSeed * 9.0, p.y * 0.9 - uTime * 1.2 + vSeed * 4.0));
      float left = side * lens * 1.05 + (n - 0.5) * 0.95 - 0.12 - vLife * vLife * 0.95;
      if (left < 0.0) discard;
      vec3 acol = mix(vec3(0.34, 0.54, 0.72), vec3(1.05, 1.12, 1.15), smoothstep(0.20, 0.34, left));
      gl_FragColor = vec4(acol, smoothstep(0.0, 0.07, left) * 0.72);
      return;
    }
    // Water: moving, a flowing streak with foam at its leading tip; slow, a tumbling blob. Three
    // flat blues, the lightest where it is thin and catches the light.
    float stream = step(1.3, vStretch);
    float n = fbm(vec2(p.x * 2.2 + vSeed * 9.0, p.y * mix(2.0, 0.7, stream) - vLife * 2.2 * stream - uTime * 0.9 + vSeed * 5.0));
    float body = mix((1.0 - length(p)) * 0.9, side * lens * 1.15, stream);
    float left = body + (n - 0.5) * 0.95 - 0.10 - vLife * vLife * 0.9;
    if (left < 0.0) discard;
    vec3 wcol = mix(vec3(0.10, 0.86, 1.30), vec3(0.03, 0.42, 0.80), smoothstep(0.09, 0.15, left));
    wcol = mix(wcol, vec3(0.02, 0.22, 0.50), smoothstep(0.34, 0.42, left));
    float foam = smoothstep(0.52, 0.60, n + p.y * 0.22 * stream) * (1.0 - vLife * 0.7);
    wcol = mix(wcol, vec3(1.25, 1.65, 1.75), foam);
    gl_FragColor = vec4(wcol, smoothstep(0.0, 0.05, left) * 0.88);
  }
`;

/**
 * Fire: tongues of flame, sparks and flakes of ash. Noise racing up a flame tears
 * it apart from its tip, a spark burns down to nothing, and ash crumbles, the edge
 * of each still glowing as it goes.
 */
const FIRE_FRAGMENT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying float vLife;
  varying float vSeed;
  varying float vKind;
  varying float vStretch;
  ${NOISE}
  ${FLAME}
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.0; a *= 0.5; }
    return v;
  }
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    if (vKind > 2.5) {
      // Ash: a ragged flake, turning over as it drifts.
      float turn = vSeed * 6.28 + uTime * (1.5 + 3.0 * vSeed);
      vec2 q = vec2(p.x * cos(turn) - p.y * sin(turn), p.x * sin(turn) + p.y * cos(turn));
      q.x /= 0.45 + 0.5 * abs(sin(turn * 0.7 + vSeed * 9.0));
      float rag = noise(q * 2.6 + vSeed * 31.0);
      float left = 0.78 - length(q) * 0.9 + (rag - 0.5) * 0.9 - vLife * vLife * 1.1;
      if (left < 0.0) discard;
      vec3 col = mix(vec3(0.05, 0.045, 0.045), vec3(0.26, 0.24, 0.23), rag);
      float hot = (1.0 - smoothstep(0.0, 0.22, left)) * (1.0 - smoothstep(0.15, 0.75, vLife));
      gl_FragColor = vec4(mix(col, vec3(2.3, 0.62, 0.07), hot), smoothstep(0.0, 0.08, left));
      return;
    }
    if (vKind > 0.5 && vKind < 1.5) {
      // A spark: white-gold, reddening as it burns down.
      float left = 1.0 - length(p) - vLife * vLife * 0.9;
      if (left < 0.0) discard;
      gl_FragColor = vec4(flame(1.0 - vLife * 0.75) * 1.25, smoothstep(0.0, 0.25, left));
      return;
    }
    // A tongue of flame: round at the foot, drawn out to a point that whips about.
    float up = vUv.y;
    float whip = (noise(vec2(up * 2.2 - uTime * 4.0, vSeed * 17.0)) - 0.5) * 1.1 * up;
    float halfWidth = 0.66 * pow(max(0.0, 1.0 - up), 0.75) * smoothstep(0.0, 0.26, up);
    float body = 1.0 - abs(p.x + whip) / max(halfWidth, 0.02);
    float n = fbm(vec2(p.x * 2.4 + vSeed * 13.0, up * 3.2 - uTime * 3.4 - vSeed * 7.0));
    float left = min(body, 1.0) * 0.75 + (n - 0.5) * 1.1 - vLife * (0.55 + 0.8 * up);
    float a = smoothstep(0.0, 0.07, left) * smoothstep(0.0, 0.12, body);
    // Close to the camera it is worn away too, so it never hides the fight.
    a *= step(n * 0.5 + 0.25, smoothstep(0.9, 3.2, 1.0 / gl_FragCoord.w) + 0.25);
    if (a < 0.01) discard;
    // (it goes by tearing apart, never by darkening: a dull red tongue looks like a dead leaf)
    float heat = clamp(left * 1.05 + 0.26 - vLife * 0.36 - up * 0.12, 0.14 + 0.62 * n, 1.0);
    if (vKind > 1.5) heat *= 0.82; // (a jet: so many at once that they would burn out to white)
    vec3 col = flame(heat);
    float edge = 1.0 - smoothstep(0.01, 0.12, left);
    col = mix(col, vec3(2.0, 0.55, 0.05), edge * 0.7 * (1.0 - vLife));
    gl_FragColor = vec4(col, a * 0.95);
  }
`;

type Attrs = Record<"pos" | "size" | "life" | "seed" | "kind" | "vel" | "elem", THREE.InstancedBufferAttribute>;

/** Write the live particles into the instance buffers (runs every frame). */
function updateParticles(attrs: Attrs, materials: THREE.ShaderMaterial[], now: number, time: number) {
  for (const m of materials) m.uniforms.uTime.value = time;
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const p = particles[i];
    let size = 0;
    // Water and dust fall; flames rise; wind just drifts.
    const water = p.elem === 1;
    const earth = p.elem === 2 || p.elem === 3;
    const airK = p.elem === 3 ? 0.08 : 1;
    attrs.elem.setX(i, p.elem);
    if (p.alive) {
      const age = now - p.bornAt;
      const t = age / p.lifeMs;
      if (t >= 1) {
        p.alive = false;
      } else {
        const s = age / 1000;
        // (wind slows as it spreads)
        const drag = p.elem === 3 ? 1 / (1 + s * 2.2) : 1;
        attrs.pos.setXYZ(i, p.x + p.vx * s * drag, p.y + p.vy * s * drag + 0.5 * (water || earth ? -1.7 * p.rise * airK : p.rise) * s * s, p.z + p.vz * s * drag);
        attrs.life.setX(i, t);
        attrs.seed.setX(i, p.seed);
        attrs.kind.setX(i, p.kind);
        attrs.vel.setXYZ(i, p.vx * drag * drag, p.vy * drag * drag + (water || earth ? -1.7 * p.rise * airK : p.rise) * s, p.vz * drag * drag);
        // Flames swell a little, then shrink as they cool; sparks just shrink.
        size = p.kind !== 1
          ? p.size * (0.75 + 0.5 * Math.sin(Math.min(1, t * 1.6) * Math.PI * 0.5)) * (1 - 0.4 * t)
          : p.size * (1 - 0.6 * t);
        if (water && p.kind !== 1) size *= 0.85; // water is finer than fire, but must still read

      }
    }
    attrs.size.setX(i, size);
  }
  attrs.pos.needsUpdate = true;
  attrs.size.needsUpdate = true;
  attrs.life.needsUpdate = true;
  attrs.seed.needsUpdate = true;
  attrs.kind.needsUpdate = true;
  attrs.vel.needsUpdate = true;
  attrs.elem.needsUpdate = true;
}

const _tempest = newTempestShape();
/** The blast of a tempest lights what stands round it: put `light` at its heart (false: none is burning). */
function lightTempest(light: THREE.PointLight, now: number): boolean {
  const t = tempests.find((q) => q.alive && now - q.bornAt < TEMPEST_MS && tempestShape(q, now - q.bornAt, _tempest).light > 0);
  if (!t) return false;
  light.position.set(t.x, t.y + 1.5, t.z);
  light.color.set(SHOT_LIGHT[0]);
  light.distance = t.radius * 2.4;
  light.intensity = 90 * tempestShape(t, now - t.bornAt, _tempest).light * (0.9 + 0.2 * Math.sin(now * 0.05));
  return true;
}

/** How far a shot's light carries (m). */
const SHOT_LIGHT_REACH = 8;
/** Point-light colour for a shot of each element (fire, water, earth). */
const SHOT_LIGHT = ["#ff8a2a", "#4aa8ff", "#c8a070", "#dff3ff"];
const SHOT_LIGHT_POWER = [18, 3, 0, 2];

export function Effects() {
  const lightRef = useRef<THREE.PointLight>(null);
  const flightLightRef = useRef<THREE.PointLight>(null);

  const { geometry, materials, attrs } = useMemo(() => {
    const quad = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute("position", quad.getAttribute("position"));
    g.setAttribute("uv", quad.getAttribute("uv"));
    const mk = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(PARTICLE_COUNT * n), n);
    const attrs = { pos: mk(3), size: mk(1), life: mk(1), seed: mk(1), kind: mk(1), vel: mk(3), elem: mk(1) };
    for (const a of Object.values(attrs)) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("aPos", attrs.pos);
    g.setAttribute("aSize", attrs.size);
    g.setAttribute("aLife", attrs.life);
    g.setAttribute("aSeed", attrs.seed);
    g.setAttribute("aKind", attrs.kind);
    g.setAttribute("aVel", attrs.vel);
    g.setAttribute("aElem", attrs.elem);
    g.instanceCount = PARTICLE_COUNT;

    // One pass per element: fire, water, pebbles, wind.
    const pass = (elem: number) => new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: elem === 0 ? FIRE_FRAGMENT : clearOfCamera(FRAGMENT),
      uniforms: { uTime: { value: 0 }, uPass: { value: elem }, uWater: { value: elem === 1 ? 1 : 0 }, uEarth: { value: elem === 2 ? 1 : 0 }, uAir: { value: elem === 3 ? 1 : 0 }, uFire: { value: elem === 0 ? 1 : 0 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    return { geometry: g, materials: [pass(0), pass(1), pass(2), pass(3)], attrs };
  }, []);

  useEffect(() => () => { geometry.dispose(); materials.forEach((m) => m.dispose()); }, [geometry, materials]);

  useGameFrame((_, __, time) => {
    const now = gameNow();
    updateParticles(attrs, materials, now, time);

    // A warm light rides the first live fireball so it lights the ground and
    // the dummies. The light always exists (intensity 0 when idle) so the
    // scene's shaders never recompile mid-fight.
    // A warm light under him while the jets burn, brighter on a boost, so the
    // ground and his body glow with it. (Always present, so shaders never recompile.)
    const fl = flightLightRef.current;
    if (fl) {
      // Under whichever fighter is flying (the first one found).
      const flier = allFighters().find((f) => f.body.current && (f.combat.flightOn || now < f.combat.boostUntil));
      if (flier && flier.body.current) {
        const boosting = now < flier.combat.boostUntil;
        const t = flier.body.current.translation();
        fl.position.set(t.x, t.y - 0.9, t.z);
        // Fire's jets glow; wind does not.
        fl.intensity = flier.kit.element === "fire" ? (boosting ? 46 : 20) * (0.9 + 0.2 * Math.sin(now * 0.05)) : 0;
      } else {
        fl.intensity = 0;
      }
    }

    const light = lightRef.current;
    if (light) {
      const p = projectiles.find((q) => q.alive);
      if (lightTempest(light, now)) {
        // (a blast outshines any shot in the air)
      } else if (p) {
        light.distance = SHOT_LIGHT_REACH;
        light.position.set(p.x, p.y, p.z);
        light.color.set(SHOT_LIGHT[p.elem] ?? SHOT_LIGHT[0]);
        light.intensity = (SHOT_LIGHT_POWER[p.elem] ?? 18) * Math.min(2.6, p.radius / 0.35) * (0.9 + 0.2 * Math.sin(now * 0.04));
      } else {
        light.intensity = 0;
      }
    }
  });

  return (
    <>
      {materials.map((m, i) => (
        <mesh key={i} geometry={geometry} material={m} frustumCulled={false} renderOrder={10} />
      ))}
      <WaterEffects />
      <EarthEffects />
      <AirEffects />
      <TechniqueEffects />
      <ShieldEffects />
      <pointLight ref={lightRef} color="#ff8a2a" intensity={0} distance={SHOT_LIGHT_REACH} decay={2} />
      <pointLight ref={flightLightRef} color="#ff9a30" intensity={0} distance={11} decay={2} />
    </>
  );
}
