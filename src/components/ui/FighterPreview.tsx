"use client";

import { Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { CLIP_FILES, firstFrameHipsY, prepareClip } from "@/game/animation/clips";
import { useFbx, useFbxs } from "@/game/animation/assets";
import { createWindowRetargeter, skeletonHeight } from "@/game/animation/retarget";
import type { Ability } from "@/game/core/abilities";
import { applyHands, clipMovesFingers, createHands, resetHands } from "@/game/animation/hands";
import { toToonMaterials } from "@/game/animation/materials";
import { dressGear, recolourBody } from "@/game/custom/applyLook";
import { FighterOutlines } from "@/game/player/FighterOutlines";
import { showBodiesAt } from "@/game/player/fineMesh";
import { useQuality } from "@/game/graphics";
import { BODIES, bodyModel, bodyRecolours } from "@/game/custom/bodies";
import type { Look } from "@/game/custom/customCharacter";

const HEIGHT = 1.8;

/** A fighter on a turntable: its body, in its fighting stance, wearing the look. Drag to turn it. */
/** A combo to show: its moves in order; a new `seq` plays it again. */
export type ComboDemo = { moves: readonly Ability[]; seq: number };

export function FighterPreview({ look, stance, fist = 1, demo = null, onStep }: {
  look: Look; stance?: string; fist?: number;
  /** Play this combo on the fighter (then back to the stance). */
  demo?: ComboDemo | null;
  /** Which move of the demo is playing (its index), or -1 when it is over. */
  onStep?: (i: number) => void;
}) {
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
        <PreviewModel look={look} stance={stance ?? CLIP_FILES.fightIdle} fist={fist} demo={demo} onStep={onStep} />
      </Suspense>
      <OrbitControls target={[0, 0.95, 0]} enablePan={false} enableZoom={false} minPolarAngle={1.1} maxPolarAngle={1.75} autoRotate autoRotateSpeed={0.8} />
    </Canvas>
  );
}

function PreviewModel({ look, stance, fist, demo, onStep }: {
  look: Look; stance: string; fist: number; demo: ComboDemo | null; onStep?: (i: number) => void;
}) {
  const model = useFbx(bodyModel(look.body));
  const [idle, pose] = useFbxs([CLIP_FILES.idle, stance]);

  const { object, scale, offsetY, clip, hands, standingHipsY } = useMemo(() => {
    const object = clone(model);
    const hands = createHands(object); // (in the rest pose, before anything poses it)
    object.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.frustumCulled = false;
      }
    });
    toToonMaterials(object); // (as in the fight)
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
    return { object, scale, offsetY: -box.min.y * scale, clip, hands, standingHipsY };
  }, [model, idle, pose]);

  const quality = useQuality();
  useMemo(() => showBodiesAt(object, quality), [object, quality]); // (as in the fight)

  // The look changes without rebuilding the model.
  useEffect(() => {
    if (bodyRecolours(look.body)) recolourBody(object, BODIES[look.body], look);
    dressGear(object, look);
  }, [object, look]);

  const mixer = useRef<THREE.AnimationMixer | null>(null);
  const stanceAction = useRef<THREE.AnimationAction | null>(null);
  /** Whether a demo clip is playing (it moves the fingers itself, or the hands follow its move). */
  const demoMove = useRef<Ability | null>(null);
  useEffect(() => {
    const m = new THREE.AnimationMixer(object);
    stanceAction.current = m.clipAction(clip);
    stanceAction.current.play();
    mixer.current = m;
    return () => {
      m.stopAllAction();
      m.uncacheRoot(object);
    };
  }, [object, clip]);
  useFrame((_, dt) => {
    if (hands) resetHands(hands);
    mixer.current?.update(Math.min(dt, 0.05));
    if (hands) {
      const d = demoMove.current;
      applyHands(hands, d ? (/palm|gust|push|lash/i.test(d.name) ? 0.12 : fist) : fist, dt, !d && clipMovesFingers(clip));
    }
  });

  return (
    <group position={[0, offsetY, 0]} scale={scale}>
      <primitive object={object} />
      <FighterOutlines key={quality} model={object} scale={scale} quality={quality} />
      {demo && demo.moves.length > 0 && (
        <Suspense fallback={null}>
          <ComboPlayer key={demo.seq} model={model} mixer={mixer} stance={stanceAction} demo={demo} standingHipsY={standingHipsY} current={demoMove} onStep={onStep} />
        </Suspense>
      )}
    </group>
  );
}

/**
 * Plays a combo on the preview: each move's clip, cut and retargeted onto this
 * body as in a fight, at the move's own speed, each flowing into the next (as a
 * combo cancel would), then back to the stance.
 */
function ComboPlayer({ model, mixer, stance, demo, standingHipsY, current, onStep }: {
  model: THREE.Group; mixer: React.RefObject<THREE.AnimationMixer | null>; stance: React.RefObject<THREE.AnimationAction | null>;
  demo: ComboDemo; standingHipsY: number; current: React.RefObject<Ability | null>; onStep?: (i: number) => void;
}) {
  const moves = useMemo(() => demo.moves.filter((m) => m.anim), [demo]);
  // (the step callback is read through a ref, so a new one from the parent does not restart the combo)
  const step = useRef(onStep);
  useEffect(() => {
    step.current = onStep;
  }, [onStep]);
  const files = useMemo(() => [...new Set(moves.map((m) => m.anim!.file))], [moves]);
  const loaded = useFbxs(files);
  const clips = useMemo(() => {
    const retarget = createWindowRetargeter(model);
    return moves.map((m, i) => {
      const a = m.anim!;
      return retarget(loaded[files.indexOf(a.file)], `demo-${demo.seq}-${i}`, a.start, a.end, a.hips ? { mode: a.hips, standingY: standingHipsY } : undefined);
    });
  }, [model, moves, loaded, files, demo.seq, standingHipsY]);

  useEffect(() => {
    const m = mixer.current;
    if (!m) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const actions: THREE.AnimationAction[] = [];
    let prev: THREE.AnimationAction | null = stance.current;
    const play = (i: number) => {
      if (i >= clips.length) {
        // Back to the stance.
        current.current = null;
        stance.current?.reset().fadeIn(0.25).play();
        prev?.fadeOut(0.25);
        step.current?.(-1);
        return;
      }
      const move = moves[i];
      const total = (move.windupMs + move.activeMs + move.recoveryMs) / 1000;
      const a = m.clipAction(clips[i]);
      a.reset();
      a.setLoop(THREE.LoopOnce, 1);
      a.clampWhenFinished = true;
      a.timeScale = clips[i].duration / total;
      a.fadeIn(0.1).play();
      prev?.fadeOut(0.1);
      prev = a;
      actions.push(a);
      current.current = move;
      step.current?.(i);
      // The next move cuts in as the recovery starts to run out, as a combo does.
      timers.push(setTimeout(() => play(i + 1), move.windupMs + move.activeMs + move.recoveryMs * 0.45));
    };
    play(0);
    return () => {
      for (const t of timers) clearTimeout(t);
      for (const a of actions) a.stop();
      current.current = null;
      stance.current?.reset().play();
    };
  }, [clips, moves, mixer, stance, current]);
  return null;
}
