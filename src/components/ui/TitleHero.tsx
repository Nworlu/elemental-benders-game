"use client";

// The title screen's hero: one of the four, in 3D, in their own fighting stance,
// lit warm from behind and turning slowly, with embers drifting up. The model and
// clips are the fight's own (loaded once, see animation/assets.ts), so picking
// that hero later costs nothing more.

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { CLIP_NAMES, kitFiles, useFbx, useFbxs } from "@/game/animation/assets";
import { firstFrameHipsY, prepareClip } from "@/game/animation/clips";
import { skeletonHeight } from "@/game/animation/retarget";
import { toRealisticMaterials } from "@/game/animation/materials";
import { applyHands, createHands, resetHands } from "@/game/animation/hands";
import type { Kit } from "@/game/core/kit";
import { resolveCharacter } from "@/game/data/kitStore";

const HEIGHT = 1.8;

export function TitleHero({ heroId, glow }: { heroId: string; glow: string }) {
  // The hero's kit (its model and clips), found once per hero.
  const [kit, setKit] = useState<{ id: string; kit: Kit } | null>(null);
  useEffect(() => {
    let live = true;
    void resolveCharacter(heroId).then((r) => { if (live && r.ok) setKit({ id: heroId, kit: r.kit }); });
    return () => { live = false; };
  }, [heroId]);
  return (
    <Canvas
      dpr={[1, 2]} camera={{ fov: 30, position: [0, 1.25, 5.6] }} gl={{ antialias: true, alpha: true }} style={{ background: "transparent" }}
      // (the default camera looks at the origin, the hero's feet: aim it at their middle instead)
      onCreated={({ camera }) => camera.lookAt(0, 0.72, 0)}
    >
      <hemisphereLight args={["#bcd0ff", "#1a1208", 0.55]} />
      {/* (a warm key from the front-left, a gold rim from behind, a cool fill) */}
      <directionalLight position={[-2.5, 3, 3]} intensity={1.6} color="#ffe2b8" />
      <directionalLight position={[2, 2.5, -3]} intensity={3.2} color={glow} />
      <directionalLight position={[3, 1, 2]} intensity={0.5} color="#8fb0ff" />
      <Embers colour={glow} />
      {kit && kit.id === heroId && (
        <Suspense fallback={null}>
          <Hero key={heroId} kit={kit.kit} />
        </Suspense>
      )}
    </Canvas>
  );
}

function Hero({ kit }: { kit: Kit }) {
  const files = useMemo(() => kitFiles(kit), [kit]);
  const model = useFbx(files.model);
  const [idle, stance] = useFbxs(useMemo(() => [files.clips[CLIP_NAMES.indexOf("idle")], files.clips[CLIP_NAMES.indexOf("fightIdle")]], [files]));
  const group = useRef<THREE.Group>(null);

  const { object, clip, hands } = useMemo(() => {
    const object = clone(model);
    const hands = createHands(object);
    toRealisticMaterials(object);
    object.traverse((o) => {
      if (o instanceof THREE.Mesh) o.frustumCulled = false;
    });
    const charHeight = skeletonHeight(clone(model));
    const scaleOf = (g: THREE.Group) => { const h = skeletonHeight(clone(g)); return h > 0 ? charHeight / h : 1; };
    const standingHipsY = firstFrameHipsY(idle) * scaleOf(idle);
    const clip = prepareClip(object, stance, "fightIdle", standingHipsY, scaleOf(stance));
    return { object, clip, hands };
  }, [model, idle, stance]);

  const mixer = useMemo(() => new THREE.AnimationMixer(object), [object]);
  /** Sized and stood on the ground from its first posed frame (its own stance, measured as drawn). */
  const placed = useRef(false);
  useEffect(() => {
    mixer.clipAction(clip).play();
    return () => { mixer.stopAllAction(); mixer.uncacheRoot(object); };
  }, [mixer, clip, object]);

  useFrame(({ clock }, dt) => {
    if (hands) resetHands(hands);
    mixer.update(Math.min(dt, 0.05));
    if (hands) applyHands(hands, kit.element === "fire" || kit.element === "earth" ? 1 : 0.4, dt, false);
    const g = group.current;
    if (!g) return;
    if (!placed.current) {
      placed.current = true;
      g.scale.setScalar(1);
      g.position.set(0, 0, 0);
      g.updateMatrixWorld(true);
      // (from the bones, posed as soon as the clip has played a frame: the skinned mesh is only posed when drawn)
      const v = new THREE.Vector3();
      let top = -Infinity, bottom = Infinity;
      object.traverse((o) => {
        if (!(o as THREE.Bone).isBone) return;
        o.getWorldPosition(v);
        top = Math.max(top, v.y);
        bottom = Math.min(bottom, v.y);
      });
      const h = (top - bottom) * 1.05; // (a little over the bones: the soles, the top of the head)
      const k = Number.isFinite(h) && h > 0 ? HEIGHT / h : 1;
      g.scale.setScalar(k);
      g.position.y = -(bottom - h * 0.025) * k;
      g.visible = true;
    }
    // Turning slowly, a little to each side.
    g.rotation.y = -0.45 + Math.sin(clock.elapsedTime * 0.25) * 0.25;
  });

  return (
    <group ref={group} visible={false}>
      <primitive object={object} />
    </group>
  );
}

/** Embers rising slowly around the hero, in its element's colour. */
function Embers({ colour, count = 70 }: { colour: string; count?: number }) {
  const points = useRef<THREE.Points>(null);
  const { geom, speeds } = useMemo(() => {
    const pos = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    // (scattered by a fixed hash, the same every time)
    const r = (i: number, k: number) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (r(i, 1) - 0.5) * 3.4;
      pos[i * 3 + 1] = r(i, 2) * 3;
      pos[i * 3 + 2] = (r(i, 3) - 0.5) * 2 - 0.5;
      speeds[i] = 0.12 + r(i, 4) * 0.3;
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    return { geom, speeds };
  }, [count]);
  useEffect(() => () => geom.dispose(), [geom]);
  useFrame(({ clock }, dt) => {
    const a = geom.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < count; i++) {
      let y = a.getY(i) + speeds[i] * dt;
      if (y > 3) y = 0;
      a.setY(i, y);
      a.setX(i, a.getX(i) + Math.sin(clock.elapsedTime * 0.6 + i) * 0.0015);
    }
    a.needsUpdate = true;
  });
  return (
    <points ref={points} geometry={geom}>
      <pointsMaterial color={colour} size={0.035} transparent opacity={0.85} depthWrite={false} blending={THREE.AdditiveBlending} />
    </points>
  );
}
