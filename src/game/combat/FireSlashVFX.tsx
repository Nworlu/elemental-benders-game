"use client";

// A slash of fire, ready to put anywhere: a streak that whips along a curved
// blade and burns off it, embers struck off along the way, and a flickering
// light on whatever stands round it. fireSlash.ts has its numbers,
// fireSlashShader.ts its look.
//
// Played by a prop (it plays when `trigger` changes):
//
//   <FireSlashVFX trigger={hits} position={[0, 1.2, 0]} rotation={[0, 0, 0.4]} />
//
// or by hand, as the fight does, laid along the path of a fist or a foot:
//
//   const slash = useRef<FireSlashHandle>(null);
//   <FireSlashVFX ref={slash} light={false} />
//   slash.current?.play({ arc: 3, radius: 1.6 });
//   slash.current?.follow(arcOfTheKick);
//
// Its shape comes from noise, or from a painted mask (vfxTextures.ts):
//
//   <FireSlashVFX trigger={hits} mask="/textures/my-slash.png" />

import { useEffect, useImperativeHandle, useMemo, useRef } from "react";
import type { Ref } from "react";
import type { ThreeElements } from "@react-three/fiber";
import * as THREE from "three";
import { gameNow } from "../clock";
import { useGameFrame } from "../useGameFrame";
import { FIRE_SLASH, emberShape, fireGlow, fireProgress, strikeEmbers, whipped } from "./fireSlash";
import type { Ember, EmberShape } from "./fireSlash";
import { fireSlashGeometry, fireSlashMaterial } from "./fireSlashShader";
import { useMask } from "./vfxTextures";
import type { VfxMask } from "./vfxTextures";

/** The shape and the timing of one slash. What is left out is as the component's props have it. */
export type FireSlashCut = {
  /** How much of a circle it covers (radians), how far out it lies (m), and its width (a share of that). */
  arc?: number; radius?: number; width?: number;
  durationMs?: number;
  /** The share of that in which it whips from tail to tip; it burns off in the rest. */
  whipShare?: number;
  /** When it begins, on the fight's clock (gameNow, ms): now, unless told otherwise. */
  at?: number;
  /** Its own pattern of streaks and embers. */
  seed?: number;
};

/** Where a slash lies: the centre of its arc, the way to the arc's middle, the way it is whipped there, and out of its plane. */
export type FireSlashPath = {
  x: number; y: number; z: number;
  mid: THREE.Vector3; along: THREE.Vector3; normal: THREE.Vector3;
  arc: number; radius: number; width: number;
};

export type FireSlashHandle = {
  /** Cut a slash. One still burning gives way to it. */
  play(cut?: FireSlashCut): void;
  /** Lay it along a path, in the space the component stands in; call it every frame while the limb is still moving. */
  follow(path: FireSlashPath): void;
  /** Move when it began, and hold it as it is until a time on the fight's clock (whoever swung it is frozen in a hit pause). */
  keepTime(bornAt: number, heldUntil: number): void;
  /** Still burning, or its embers still in the air. */
  busy(): boolean;
  /** The light it throws now (0 none .. 1), and where from, in the world. */
  glow(at: THREE.Vector3): number;
};

export type FireSlashVFXProps = Omit<ThreeElements["group"], "ref" | "children"> & Omit<FireSlashCut, "at" | "seed"> & {
  ref?: Ref<FireSlashHandle>;
  /** It plays each time this changes, and as it appears if this is set. Leave it out to play it by hand. */
  trigger?: number | string;
  /** How bright its heart is. Over 1, the bloom takes it. */
  emissiveIntensity?: number;
  /** Its painted shape: a PNG under public/, or a texture. White is hottest; nothing burns where nothing is painted. */
  mask?: VfxMask;
  /** How many embers it strikes off. */
  embers?: number;
  /** Light up what stands round it. Every light in a scene costs a little in every pixel: where several slashes share one, turn it off. */
  light?: boolean;
};

/** One slash under way. */
type Burning = { bornAt: number; heldUntil: number; durationMs: number; whipShare: number; arc: number; radius: number; width: number; seed: number; embers: Ember[]; done: boolean };
type Parts = { group: THREE.Group | null; blade: THREE.Mesh | null; embers: THREE.InstancedMesh | null; light: THREE.PointLight | null };

export function FireSlashVFX({
  ref, trigger, arc = FIRE_SLASH.arc, radius = FIRE_SLASH.radius, width = FIRE_SLASH.width, durationMs = FIRE_SLASH.durationMs, whipShare = FIRE_SLASH.whipShare,
  emissiveIntensity = FIRE_SLASH.emissiveIntensity, mask, embers = FIRE_SLASH.embers.count, light = true, ...placed
}: FireSlashVFXProps) {
  const parts = useRef<Parts>({ group: null, blade: null, embers: null, light: null });
  const burning = useRef<Burning>({ bornAt: 0, heldUntil: 0, durationMs, whipShare, arc, radius, width, seed: 0, embers: [], done: true });
  const painted = useMask(mask);
  const { geometry, material, spark, glowing } = useMemo(() => ({
    geometry: fireSlashGeometry(),
    material: fireSlashMaterial(emissiveIntensity, painted),
    spark: new THREE.OctahedronGeometry(1, 0),
    glowing: new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, fog: false }),
  }), [emissiveIntensity, painted]);
  useEffect(() => () => { geometry.dispose(); material.dispose(); spark.dispose(); glowing.dispose(); }, [geometry, material, spark, glowing]);

  useImperativeHandle(ref, () => ({
    play: (cut) => kindle(burning.current, parts.current, { arc, radius, width, durationMs, whipShare, ...cut }, embers),
    follow: (path) => lay(burning.current, parts.current, path),
    keepTime: (bornAt, heldUntil) => { burning.current.bornAt = bornAt; burning.current.heldUntil = heldUntil; },
    busy: () => !burning.current.done,
    glow: (at) => glowOf(burning.current, parts.current, at),
  }), [arc, radius, width, durationMs, whipShare, embers]);

  useEffect(() => {
    if (trigger !== undefined) kindle(burning.current, parts.current, { arc, radius, width, durationMs, whipShare }, embers);
    // (a changed shape waits for the next slash: only `trigger` plays one)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trigger]);

  useGameFrame((_, __, time) => burn(burning.current, parts.current, time));

  return (
    <group {...placed} ref={(g) => { parts.current.group = g; }}>
      <mesh ref={(m) => { parts.current.blade = m; }} geometry={geometry} material={material} visible={false} frustumCulled={false} renderOrder={12} />
      <instancedMesh ref={(m) => { parts.current.embers = m; if (m) coldEmbers(m); }} args={[spark, glowing, embers]} visible={false} frustumCulled={false} renderOrder={13} />
      {/* (it is always there, dark: a light that came and went would have every shader in the scene made again) */}
      {light && <pointLight ref={(l) => { parts.current.light = l; }} color={FIRE_SLASH.light.color} intensity={0} distance={FIRE_SLASH.light.reach} decay={2} />}
    </group>
  );
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _size = new THREE.Vector3();
const _down = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _color = new THREE.Color();
const _glowAt = new THREE.Vector3();
const _ember: EmberShape = { at: new THREE.Vector3(), going: new THREE.Vector3(), heat: 0 };
const X = new THREE.Vector3(1, 0, 0);
const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0);

/** An ember's colour as it cools: white-yellow, orange, crimson, out. (They add light, so out is black.) */
const COOLING: readonly (readonly [number, THREE.Color])[] = [
  [0, new THREE.Color(0, 0, 0)], [0.25, new THREE.Color(0.55, 0.03, 0.005)], [0.6, new THREE.Color(2.1, 0.5, 0.03)], [1, new THREE.Color(2.8, 2.2, 1.0)],
];
function cooling(heat: number, out: THREE.Color): THREE.Color {
  let i = 1;
  while (i < COOLING.length - 1 && heat > COOLING[i][0]) i++;
  const [from, a] = COOLING[i - 1], [to, b] = COOLING[i];
  return out.lerpColors(a, b, (heat - from) / (to - from));
}

/** Give every ember its place and its colour from the start, so the graphics card has nothing left to prepare later. */
function coldEmbers(mesh: THREE.InstancedMesh): void {
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < mesh.count; i++) { mesh.setMatrixAt(i, NOWHERE); mesh.setColorAt(i, COOLING[0][1]); }
}

/** Set a slash going. */
function kindle(b: Burning, parts: Parts, cut: FireSlashCut & Required<Pick<FireSlashCut, "arc" | "radius" | "width" | "durationMs" | "whipShare">>, embers: number): void {
  b.bornAt = cut.at ?? gameNow();
  b.heldUntil = 0;
  b.seed = cut.seed ?? Math.random() * 40;
  b.durationMs = cut.durationMs; b.whipShare = cut.whipShare; b.arc = cut.arc; b.radius = cut.radius; b.width = cut.width;
  b.embers = strikeEmbers(b.seed, embers, b.durationMs, b.whipShare);
  b.done = false;
  if (parts.blade) parts.blade.visible = false;
  if (parts.embers) parts.embers.visible = false;
}

/** How long it has burnt (ms), without the time it was held. */
const ageOf = (b: Burning) => Math.max(gameNow(), b.heldUntil) - b.bornAt;

/** Lay the slash along a path. */
function lay(b: Burning, parts: Parts, path: FireSlashPath): void {
  b.arc = path.arc; b.radius = path.radius; b.width = path.width;
  if (!parts.group) return;
  parts.group.position.set(path.x, path.y, path.z);
  parts.group.quaternion.setFromRotationMatrix(_m.makeBasis(path.mid, path.along, path.normal));
}

/** Where the light burns: following the head of the streak, well outside the blade (any nearer and it bleaches whoever swung it). In the slash's own frame. */
function headOf(b: Burning, age: number, out: THREE.Vector3): THREE.Vector3 {
  const a = (0.35 + 0.4 * whipped(fireProgress(age, b.durationMs), b.whipShare) - 0.5) * b.arc, r = b.radius * 1.45;
  return out.set(Math.cos(a) * r, Math.sin(a) * r, 0);
}

function glowOf(b: Burning, parts: Parts, at: THREE.Vector3): number {
  if (b.done || !parts.group) return 0;
  const age = ageOf(b), glow = fireGlow(age, b.durationMs, b.whipShare);
  if (glow > 0) {
    parts.group.updateWorldMatrix(true, false);
    headOf(b, age, at).applyMatrix4(parts.group.matrixWorld);
  }
  return glow;
}

/** Every frame: the blade, the embers and the light as they are now. */
function burn(b: Burning, parts: Parts, time: number): void {
  const { group, blade, embers, light } = parts;
  if (b.done || !group || !blade || !embers) return;
  const age = ageOf(b), progress = fireProgress(age, b.durationMs);

  blade.visible = progress > 0 && progress < 1;
  if (blade.visible) {
    blade.scale.setScalar(b.radius);
    const u = (blade.material as THREE.ShaderMaterial).uniforms;
    u.uTime.value = time; u.uProgress.value = progress; u.uWhip.value = b.whipShare; u.uSeed.value = b.seed; u.uArc.value = b.arc; u.uWidth.value = b.width;
  }

  // (embers fall down, whichever way the slash is turned)
  _down.set(0, -1, 0).applyQuaternion(group.getWorldQuaternion(_q).invert());
  let flying = 0;
  for (let i = 0; i < b.embers.length && i < embers.count; i++) {
    const e = b.embers[i];
    if (!emberShape(e, age, b.arc, b.radius, _down, _ember)) { embers.setMatrixAt(i, NOWHERE); continue; }
    flying++;
    const thick = e.thick * (0.35 + 0.65 * _ember.heat), speed = _ember.going.length();
    _q.setFromUnitVectors(X, _dir.copy(_ember.going).divideScalar(speed || 1));
    embers.setMatrixAt(i, _m.compose(_ember.at, _q, _size.set(thick + speed * FIRE_SLASH.embers.stretch, thick, thick)));
    embers.setColorAt(i, cooling(_ember.heat, _color));
  }
  embers.visible = flying > 0;
  embers.instanceMatrix.needsUpdate = true;
  if (embers.instanceColor) embers.instanceColor.needsUpdate = true;

  if (light) {
    light.intensity = FIRE_SLASH.light.power * fireGlow(age, b.durationMs, b.whipShare);
    light.position.copy(headOf(b, age, _glowAt));
  }
  b.done = age > b.durationMs + Math.max(FIRE_SLASH.embers.lifeMs, FIRE_SLASH.light.lingerMs);
  if (b.done) { blade.visible = false; embers.visible = false; if (light) light.intensity = 0; }
}
