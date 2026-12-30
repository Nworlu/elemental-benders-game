"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { gameNow } from "../clock";
import { useGameFrame } from "../useGameFrame";
import { allFighters } from "../fighters/fighter";
import { GLOW_BLENDING, clearOfCamera } from "./nearFade";
import { AirEffects } from "./AirEffects";
import { EarthEffects } from "./EarthEffects";
import { ShieldEffects } from "./ShieldEffects";
import { TechniqueEffects } from "./TechniqueEffects";
import { WaterEffects } from "./WaterEffects";
import { PARTICLE_COUNT, TORN_FIRE, particles, projectiles } from "./effectsState";
import { FLAME, NOISE } from "./shaderNoise";
import { TEMPEST_MS, newTempestShape, tempestShape, tempests } from "./tempest";

/*
 * Fire as camera-facing flame puffs, drawn procedurally in a shader.
 *
 * Each puff is a teardrop that licks upward, its edge torn by scrolling noise,
 * coloured in hard bands (deep red, orange, yellow, white-hot) so it reads as
 * hand-drawn fire, not a soft glow. Heat falls as the puff ages, so a flame
 * cools from white-hot at birth to red at the tip before it fades.
 * Each particle remembers the element of whoever made it, so a fire bender and
 * a water bender can fight side by side: the same particles are drawn in
 * three passes (fire glowing, water and dust solid), each pass
 * keeping only its own element's particles. (An ultimate's fire has a pass of
 * its own: see TORN_FRAGMENT.)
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
  uniform float uTorn;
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
    if (uTorn > 0.5 && aKind < 2.5) {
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

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.0; a *= 0.5; }
    return v;
  }

  void main() {
    vec2 p = vUv * 2.0 - 1.0;

    if (vKind > 0.5 && vKind < 1.5) {
      // Spark: a tiny hot dot that cools as it falls.
      float d = length(p);
      float a = smoothstep(1.0, 0.25, d) * (1.0 - vLife);
      vec3 c = mix(vec3(1.0, 0.95, 0.65), vec3(1.0, 0.42, 0.08), vLife);
      c = mix(c, vec3(0.80, 0.93, 0.98), uWater);
      c = mix(c, vec3(0.30, 0.24, 0.18), uEarth); // pebbles
      a = mix(a, smoothstep(1.0, 0.4, d) * (1.0 - vLife * 0.6), uEarth);
      a = mix(a, smoothstep(1.0, 0.15, d) * 0.75 * (1.0 - vLife), uWater);
      gl_FragColor = vec4(c, a);
      return;
    }

    if (uAir > 0.5) {
      // Air: a pale wisp, streaked along its motion, thin and torn at its edges,
      // a little blue-grey at the rim so it reads against a bright sky.
      float n = fbm(vec2(p.x * 2.6 + vSeed * 9.0, p.y * 0.9 - uTime * 1.2 + vSeed * 4.0));
      float side = 1.0 - abs(p.x);
      float lens = 1.0 - p.y * p.y;
      float body = smoothstep(0.1, 0.7, side * lens + (n - 0.5) * 0.7);
      // A cool blue-grey edge and a white core, so wind reads against snow and a bright sky as well as dark caldera rock.
      vec3 acol = mix(vec3(0.36, 0.55, 0.72), vec3(0.98, 1.0, 1.0), smoothstep(0.35, 0.95, body + n * 0.3));
      gl_FragColor = vec4(acol, body * 0.6 * (1.0 - vLife * vLife));
      return;
    }
    if (uEarth > 0.5) {
      // Earth: billowing dust, brown-grey and soft-edged, thinning as it spreads.
      float n = fbm(p * 2.2 + vec2(vSeed * 7.0, uTime * 0.3));
      float r = length(p) + (n - 0.5) * 0.45;
      float body = smoothstep(1.0, 0.35, r);
      vec3 dcol = mix(vec3(0.42, 0.34, 0.25), vec3(0.72, 0.64, 0.52), n);
      gl_FragColor = vec4(dcol, body * 0.6 * (1.0 - vLife));
      return;
    }
    if (uWater > 0.5) {
      // Water. Mostly transparent, desaturated teal-blue, lighter at its edges
      // (where it refracts), with white foam only at the leading tip. Moving
      // water is a flowing streak; slow water is a soft mist.
      float stream = step(1.3, vStretch);
      float wfade = 1.0 - vLife * vLife;
      float n = fbm(vec2(p.x * 2.2 + vSeed * 9.0, p.y * 0.7 - vLife * 2.2 * stream - uTime * 0.4 + vSeed * 5.0));
      float side = 1.0 - abs(p.x);
      float lens = 1.0 - p.y * p.y;
      float core = clamp(side * lens * 1.5 + (n - 0.5) * 0.55, 0.0, 1.0);
      float body = mix(smoothstep(0.0, 1.0, (1.0 - length(p))) * (0.5 + 0.9 * n), smoothstep(0.10, 0.5, core), stream);
      float flow = fbm(vec2(p.x * 3.0 + vSeed * 3.0, p.y * 1.2 - uTime * 1.5));
      vec3 wcol = mix(vec3(0.09, 0.30, 0.44), vec3(0.27, 0.57, 0.71), flow);
      wcol = mix(wcol, vec3(0.72, 0.90, 0.96), smoothstep(0.45, 0.0, side * lens) * 0.55 * stream);
      float foam = smoothstep(0.55, 0.95, n) * smoothstep(0.0, 0.9, p.y) * (1.0 - vLife) * stream;
      wcol = mix(wcol, vec3(0.95, 0.98, 1.0), foam);
      float walpha = body * mix(0.42, 0.9, stream) * wfade + foam * 0.5 * wfade;
      gl_FragColor = vec4(wcol, walpha);
      return;
    }

    // Flame puff: a teardrop, narrower toward the top, wider and rounder low.
    vec2 q = vec2(p.x, p.y + 0.18);
    float taper = 1.0 + 0.95 * clamp(q.y, -0.4, 1.0);
    vec2 w = vec2(q.x * taper, q.y * (q.y < 0.0 ? 1.1 : 0.78));
    // Noise scrolls upward, so the edge licks and flickers.
    float n = fbm(vec2(q.x * 2.3 + vSeed * 13.0, q.y * 2.1 - vLife * 2.6 - vSeed * 7.0 + uTime * 0.6));
    float shape = 1.0 - length(w) - 0.6 * n * (0.35 + 0.65 * vLife);
    shape -= 0.6 * smoothstep(0.7, 1.0, max(abs(p.x), abs(p.y))); // (rounded off before the edge of its square)

    // Heat: hottest in the middle of a young puff, cooling with age.
    float heat = clamp(shape * (1.8 - 0.9 * vLife) + 0.42 * (1.0 - vLife), 0.0, 1.0);
    // Jet flames (kind 2) never reach the white-hot band, and are softer, so a
    // dense stream of them stays orange and yellow instead of blowing out.
    float jet = step(1.5, vKind);
    heat = mix(heat, heat * 0.82, jet);
    vec3 col = vec3(0.52, 0.03, 0.0);                          // deep red
    col = mix(col, vec3(1.0, 0.27, 0.02), step(0.20, heat));   // red-orange
    col = mix(col, vec3(1.0, 0.60, 0.07), step(0.42, heat));   // orange
    col = mix(col, vec3(1.0, 0.87, 0.28), step(0.64, heat));   // yellow
    col = mix(col, vec3(1.0, 0.95, 0.66), step(0.94, heat));   // white-hot
    // Water: the same shape, coloured as deep blue, blue, cyan, pale and foam.
    vec3 wc = vec3(0.04, 0.20, 0.55);
    wc = mix(wc, vec3(0.10, 0.45, 0.92), step(0.20, heat));
    wc = mix(wc, vec3(0.30, 0.74, 1.00), step(0.42, heat));
    wc = mix(wc, vec3(0.66, 0.92, 1.00), step(0.64, heat));
    wc = mix(wc, vec3(0.96, 1.00, 1.00), step(0.86, heat));
    col = mix(col, wc, uWater);

    float edge = smoothstep(0.0, 0.07, shape);
    float fade = 1.0 - vLife * vLife;
    gl_FragColor = vec4(col, edge * fade * mix(1.0, 0.85, jet));
  }
`;

/**
 * An ultimate's fire: tongues of flame, sparks and flakes of ash. None of them
 * fades: noise racing up a flame tears it apart from its tip, a spark burns down
 * to nothing, and ash crumbles, the edge of each still glowing as it goes.
 */
const TORN_FRAGMENT = /* glsl */ `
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
    float heat = clamp(left * 1.05 + 0.16 - vLife * 0.55 - up * 0.12, 0.0, 1.0);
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

    // One pass per element: fire glows; water and dust read as solid against the bright sky.
    const pass = (elem: number) => new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: clearOfCamera(FRAGMENT, elem === 0),
      uniforms: { uTime: { value: 0 }, uPass: { value: elem }, uWater: { value: elem === 1 ? 1 : 0 }, uEarth: { value: elem === 2 ? 1 : 0 }, uAir: { value: elem === 3 ? 1 : 0 }, uTorn: { value: 0 } },
      transparent: true,
      depthWrite: false,
      ...(elem === 0 ? GLOW_BLENDING : { blending: THREE.NormalBlending }),
      side: THREE.DoubleSide,
    });
    const torn = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: TORN_FRAGMENT,
      uniforms: { uTime: { value: 0 }, uPass: { value: TORN_FIRE }, uWater: { value: 0 }, uEarth: { value: 0 }, uAir: { value: 0 }, uTorn: { value: 1 } },
      transparent: true, depthWrite: false, blending: THREE.NormalBlending, side: THREE.DoubleSide,
    });
    return { geometry: g, materials: [pass(0), pass(1), pass(2), pass(3), torn], attrs };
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
