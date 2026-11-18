"use client";

import { Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useLoader } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { CLIP_FILES, firstFrameHipsY, prepareClip } from "@/game/animation/clips";
import { skeletonHeight } from "@/game/animation/retarget";
import { applyHands, clipMovesFingers, createHands, resetHands } from "@/game/animation/hands";
import { dressGear, recolourBody } from "@/game/custom/applyLook";
import { BODIES, bodyModel, bodyRecolours } from "@/game/custom/bodies";
import type { Look } from "@/game/custom/customCharacter";

const HEIGHT = 1.8;

/** A fighter on a turntable: its body, in its fighting stance, wearing the look. Drag to turn it. */
export function FighterPreview({ look, stance, fist = 1 }: { look: Look; stance?: string; fist?: number }) {
  return (
    <Canvas shadows dpr={[1, 2]} camera={{ fov: 32, position: [0, 1.25, 5.2] }}>
      <color attach="background" args={["#10141c"]} />
      <hemisphereLight args={["#dfe8ff", "#2a2118", 0.9]} />
      <directionalLight position={[3, 5, 4]} intensity={2.2} castShadow shadow-mapSize={[1024, 1024]} />
      <directionalLight position={[-4, 2, -3]} intensity={0.9} color="#e3c27a" />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[1.6, 48]} />
        <meshStandardMaterial color="#1b2130" roughness={1} />
      </mesh>
      <Suspense fallback={null}>
        <PreviewModel look={look} stance={stance ?? CLIP_FILES.fightIdle} fist={fist} />
      </Suspense>
      <OrbitControls target={[0, 0.95, 0]} enablePan={false} enableZoom={false} minPolarAngle={1.1} maxPolarAngle={1.75} autoRotate autoRotateSpeed={0.8} />
    </Canvas>
  );
}

function PreviewModel({ look, stance, fist }: { look: Look; stance: string; fist: number }) {
  const model = useLoader(FBXLoader, bodyModel(look.body));
  const [idle, pose] = useLoader(FBXLoader, [CLIP_FILES.idle, stance]);

  const { object, scale, offsetY, clip, hands } = useMemo(() => {
    const object = clone(model);
    const hands = createHands(object); // (in the rest pose, before anything poses it)
    object.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.frustumCulled = false;
      }
    });
    // Clip hip heights converted to this body's skeleton, as in the fight (PlayerModel).
    const charHeight = skeletonHeight(clone(model));
    const scaleOf = (g: THREE.Group) => {
      const h = skeletonHeight(clone(g));
      return h > 0 ? charHeight / h : 1;
    };
    const standingHipsY = firstFrameHipsY(idle) * scaleOf(idle);
    const clip = prepareClip(object, pose, "fightIdle", standingHipsY, scaleOf(pose));
    // Size and place it from its standing pose.
    const probe = new THREE.AnimationMixer(object);
    probe.clipAction(prepareClip(object, idle, "idle", standingHipsY, scaleOf(idle))).play();
    probe.update(0);
    object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(object, true);
    probe.stopAllAction();
    probe.uncacheRoot(object);
    const h = box.max.y - box.min.y;
    const scale = h > 0 ? HEIGHT / h : 1;
    return { object, scale, offsetY: -box.min.y * scale, clip, hands };
  }, [model, idle, pose]);

  // The look changes without rebuilding the model.
  useEffect(() => {
    if (bodyRecolours(look.body)) recolourBody(object, BODIES[look.body], look);
    dressGear(object, look);
  }, [object, look]);

  const mixer = useRef<THREE.AnimationMixer | null>(null);
  useEffect(() => {
    const m = new THREE.AnimationMixer(object);
    m.clipAction(clip).play();
    mixer.current = m;
    return () => {
      m.stopAllAction();
      m.uncacheRoot(object);
    };
  }, [object, clip]);
  useFrame((_, dt) => {
    if (hands) resetHands(hands);
    mixer.current?.update(Math.min(dt, 0.05));
    if (hands) applyHands(hands, fist, dt, clipMovesFingers(clip));
  });

  return (
    <group position={[0, offsetY, 0]} scale={scale}>
      <primitive object={object} />
    </group>
  );
}
