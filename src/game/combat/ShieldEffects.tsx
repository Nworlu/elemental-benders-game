"use client";

// Element shields (hold G): what each element raises in front of the fighter.
//   fire  - a curved wall of flame, licking upward;
//   water - a curved sheet of water, flowing and catching the light;
//   earth - a slab of rock torn up out of the ground.
// A blocked hit makes the shield flash.

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { gameNow } from "../clock";
import { useGameFrame } from "../useGameFrame";
import { allFighters, bindFighter } from "../fighters/fighter";
import type { Fighter } from "../fighters/fighter";
import { PLAYER } from "../player/playerConfig";
import { clearOfCamera } from "./nearFade";
import { dust, spawnFlame, spawnSpark } from "./effectsState";

const SLOTS = 2;
const FEET = PLAYER.halfHeight + PLAYER.radius;

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

// One shader for the fire, water and wind sheets (uWater picks the look: 0 fire, 1 water, 2 wind).
const FRAG = /* glsl */ `
  uniform float uTime; uniform float uWater; uniform float uAlpha; uniform float uFlash;
  varying vec2 vUv;
  float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 4; i++) { v += a * n(p); p *= 2.1; a *= 0.5; } return v; }
  void main() {
    vec2 uv = vUv;
    float edge = smoothstep(0.0, 0.12, uv.x) * smoothstep(1.0, 0.88, uv.x); // soft sides
    if (uWater < 0.5) {
      // Fire: flames licking up, hottest low down, torn at the top.
      float f = fbm(vec2(uv.x * 6.0, uv.y * 3.0 - uTime * 2.6));
      float body = smoothstep(0.0, 0.7, (1.0 - uv.y) * 1.25 + (f - 0.5) * 0.9);
      vec3 col = mix(vec3(0.9, 0.18, 0.02), vec3(1.0, 0.75, 0.2), body);
      col = mix(col, vec3(1.0, 0.97, 0.8), smoothstep(0.85, 1.0, body) + uFlash * 0.6);
      gl_FragColor = vec4(col, body * edge * uAlpha);
    } else if (uWater > 1.5) {
      // Wind: streaks whipping round the front of her, pale and torn.
      float f = fbm(vec2(uv.x * 4.0 - uTime * 3.0, uv.y * 7.0));
      float lines = smoothstep(0.5, 0.85, f);
      vec3 col = mix(vec3(0.6, 0.72, 0.82), vec3(1.0), lines + uFlash * 0.6);
      float a = (0.12 + 0.6 * lines) * edge * smoothstep(1.0, 0.85, uv.y) * smoothstep(0.0, 0.1, uv.y) * uAlpha;
      gl_FragColor = vec4(col, a);
    } else {
      // Water: a sheet running downward, lighter streaks, foam along the top.
      float f = fbm(vec2(uv.x * 5.0, uv.y * 2.0 + uTime * 1.4));
      vec3 col = mix(vec3(0.08, 0.36, 0.58), vec3(0.45, 0.78, 0.92), f);
      float foam = smoothstep(0.86, 0.98, uv.y + (f - 0.5) * 0.12);
      col = mix(col, vec3(0.95, 0.99, 1.0), max(foam, uFlash * 0.7));
      float a = (0.55 + 0.3 * f) * edge * smoothstep(1.0, 0.94, uv.y + (f - 0.5) * 0.08) * uAlpha;
      gl_FragColor = vec4(col, a);
    }
  }
`;

/** What a shield slot remembers between frames. */
type SlotState = { raise: number; lastFx: number; wasUp: boolean };

export function ShieldEffects() {
  const { sheetGeom, rockGeom, rockMat, mats } = useMemo(() => {
    // A curved sheet: part of an open cylinder around the front of the fighter.
    const sheetGeom = new THREE.CylinderGeometry(1, 1, 2.1, 32, 1, true, -1.15, 2.3);
    sheetGeom.translate(0, 1.05, 0);
    const rockGeom = new THREE.BoxGeometry(1.9, 2.1, 0.4, 3, 3, 1);
    {
      // Roughen the slab so it reads as broken rock, not a box.
      const pos = rockGeom.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const k = Math.sin(x * 7.1 + y * 3.3) * 0.06 + Math.sin(y * 9.7 - x * 2.1) * 0.05;
        pos.setXYZ(i, x + k * 0.5, y + (y > 1 ? Math.sin(x * 5) * 0.15 : 0), z + k);
      }
      rockGeom.translate(0, 1.05, 0);
      rockGeom.computeVertexNormals();
    }
    const rockMat = new THREE.MeshStandardMaterial({ color: "#7b6a55", roughness: 0.95, flatShading: true });
    const mats = Array.from({ length: SLOTS }, () => new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: clearOfCamera(FRAG), transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uWater: { value: 0 }, uAlpha: { value: 1 }, uFlash: { value: 0 } },
    }));
    return { sheetGeom, rockGeom, rockMat, mats };
  }, []);
  const sheets = useRef<(THREE.Mesh | null)[]>([]);
  const rocks = useRef<(THREE.Mesh | null)[]>([]);
  const state = useRef<SlotState[]>(Array.from({ length: SLOTS }, () => ({ raise: 0, lastFx: 0, wasUp: false })));

  useEffect(
    () => () => {
      sheetGeom.dispose(); rockGeom.dispose(); rockMat.dispose();
      mats.forEach((m) => m.dispose());
    },
    [sheetGeom, rockGeom, rockMat, mats],
  );

  useGameFrame((_, delta, time) => {
    const fighters = allFighters();
    for (let i = 0; i < SLOTS; i++) {
      updateShield(state.current[i], sheets.current[i], rocks.current[i], mats[i], fighters[i], time, Math.min(delta, 0.05));
    }
  });

  return (
    <>
      {mats.map((mat, i) => (
        <group key={i}>
          <mesh ref={(m) => { sheets.current[i] = m; }} geometry={sheetGeom} material={mat} visible={false} frustumCulled={false} renderOrder={12} />
          <mesh ref={(m) => { rocks.current[i] = m; }} geometry={rockGeom} material={rockMat} visible={false} castShadow receiveShadow />
        </group>
      ))}
    </>
  );
}

function updateShield(s: SlotState, sheet: THREE.Mesh | null, rock: THREE.Mesh | null, mat: THREE.ShaderMaterial, f: Fighter | undefined, time: number, dt: number) {
  const rb = f?.body.current;
  const up = !!f && !!rb && f.combat.guardMode === "element";
  s.raise += ((up ? 1 : 0) - s.raise) * Math.min(1, dt * (up ? 14 : 8));
  const shown = s.raise > 0.02 && !!f && !!rb;
  const earth = f?.kit.element === "earth";
  if (sheet) sheet.visible = shown && !earth;
  if (rock) rock.visible = shown && earth;
  if (!shown || !f || !rb) { s.wasUp = false; return; }

  const p = rb.translation();
  const yaw = f.combat.bodyYaw;
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const feet = p.y - FEET;
  const now = gameNow();
  const flash = Math.max(0, 1 - (now - f.combat.blockedAt) / 160);
  bindFighter(f); // the sparks and dust it throws take this fighter's look

  if (earth && rock) {
    // The slab bursts up out of the ground in front of him.
    rock.position.set(p.x + fx * 0.95, feet - 2.1 * (1 - s.raise), p.z + fz * 0.95);
    rock.rotation.set(-0.08, yaw, 0);
    if (up && !s.wasUp) dust(now, p.x + fx * 0.95, feet + 0.1, p.z + fz * 0.95, 12, 1.0);
    if (flash > 0.9) dust(now, p.x + fx * 1.15, feet + 1.2, p.z + fz * 1.15, 5, 0.5);
  } else if (sheet) {
    sheet.position.set(p.x, feet, p.z);
    sheet.rotation.set(0, yaw, 0);
    const k = 0.25 + 0.75 * s.raise;
    sheet.scale.set(1.05, k, 1.05);
    mat.uniforms.uTime.value = time;
    mat.uniforms.uWater.value = f.kit.element === "water" ? 1 : f.kit.element === "air" ? 2 : 0;
    mat.uniforms.uAlpha.value = s.raise;
    mat.uniforms.uFlash.value = flash;
    // Flames (or spray) thrown off the shield now and then.
    if (up && now - s.lastFx > 45) {
      s.lastFx = now;
      const a = (Math.random() - 0.5) * 2.2;
      const sx = p.x + Math.sin(yaw + a) * 1.05, sz = p.z + Math.cos(yaw + a) * 1.05;
      if (f.kit.element === "fire") spawnFlame(now, sx, feet + Math.random() * 1.6, sz, 0, 1.2, 0, 0.55, 380, 1.4);
      else if (f.kit.element === "air") spawnFlame(now, sx, feet + 0.3 + Math.random() * 1.6, sz, Math.cos(yaw) * 4, 0.3, -Math.sin(yaw) * 4, 0.45, 300, 0);
      else spawnSpark(now, sx, feet + 1.9, sz, (Math.random() - 0.5) * 1.5, -1, (Math.random() - 0.5) * 1.5, 0.07, 500);
    }
  }
  s.wasUp = up;
}
