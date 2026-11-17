"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useLoader } from "@react-three/fiber";
import * as THREE from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { CLIP_FILES, firstFrameHipsY, jumpWindow, prepareClip } from "../animation/clips";
import type { ClipName } from "../animation/clips";
import { JUMP_SPEED, PLAYER } from "./playerConfig";
import { GRAVITY } from "./playerConfig";
import { playerState } from "./playerState";

export const HERO_MODEL = "/models/kael/kael.fbx";

// The capsule is 2 * (halfHeight + radius) tall; the model is scaled to
// that height and its feet are placed on the capsule's bottom.
const CAPSULE_HEIGHT = 2 * (PLAYER.halfHeight + PLAYER.radius);

const FADE = 0.18; // seconds to cross-fade between clips
const RUN_TIMESCALE = 0.95; // run clip speed at walkSpeed
const SPRINT_TIMESCALE = 1.45; // and at sprintSpeed
const LAND_MIN_SECONDS = 0.12; // landing time before running off
const LAND_MAX_SECONDS = 0.55; // landing time when standing still
const LAND_TIMESCALE = 1.5; // the landing clip is slow; play it quicker

// Time the physics jump takes to reach its apex: v / g.
const RISE_SECONDS = JUMP_SPEED / -GRAVITY;

const CLIP_NAMES = Object.keys(CLIP_FILES) as ClipName[];

export function PlayerModel() {
  // The character and clip FBX files are used as they are (same skeleton).
  const scene = useLoader(FBXLoader, HERO_MODEL);
  const fbx = useLoader(FBXLoader, CLIP_NAMES.map((n) => CLIP_FILES[n]));

  const { object, scale, offsetY, clips } = useMemo(() => {
    const object = clone(scene);
    object.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        // Skinned bounds don't follow the pose; never cull the character.
        o.frustumCulled = false;
      }
    });
    // This rig rests centred on the hips, but its animation stands on the
    // ground. So size and place the model from the idle clip's first frame,
    // not from the rest pose.
    const idleIndex = CLIP_NAMES.indexOf("idle");
    const standingHipsY = firstFrameHipsY(fbx[idleIndex]);
    const clips = {} as Record<ClipName, THREE.AnimationClip>;
    CLIP_NAMES.forEach((name, i) => {
      clips[name] = prepareClip(object, fbx[i], name, standingHipsY);
    });

    const probe = new THREE.AnimationMixer(object);
    probe.clipAction(clips.idle).play();
    probe.update(0);
    object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(object, true);
    probe.stopAllAction();
    probe.uncacheRoot(object);

    const height = box.max.y - box.min.y;
    const scale = height > 0 ? CAPSULE_HEIGHT / height : 1;
    return { object, scale, offsetY: -CAPSULE_HEIGHT / 2 - box.min.y * scale, clips };
  }, [scene, fbx]);

  const mixer = useRef<THREE.AnimationMixer | null>(null);
  const actions = useRef<Partial<Record<ClipName, THREE.AnimationAction>>>({});
  const current = useRef<ClipName | null>(null);
  const landedAt = useRef(0);
  const wasGrounded = useRef(true);

  useEffect(() => {
    const m = new THREE.AnimationMixer(object);
    const a: Partial<Record<ClipName, THREE.AnimationAction>> = {};
    for (const name of CLIP_NAMES) a[name] = m.clipAction(clips[name]);
    for (const name of ["jump", "land"] as const) {
      a[name]!.setLoop(THREE.LoopOnce, 1);
      a[name]!.clampWhenFinished = true;
    }
    mixer.current = m;
    actions.current = a;
    current.current = null;
    return () => {
      m.stopAllAction();
      m.uncacheRoot(object);
      mixer.current = null;
    };
  }, [object, clips]);

  function play(name: ClipName, timeScale = 1, startAt = 0) {
    const next = actions.current[name];
    if (!next) return;
    next.timeScale = timeScale;
    if (current.current === name) return;
    const prev = current.current ? actions.current[current.current] : null;
    next.reset().fadeIn(FADE).play();
    next.time = startAt;
    prev?.fadeOut(FADE);
    current.current = name;
  }

  useFrame(({ clock }, delta) => {
    const m = mixer.current;
    if (!m) return;
    const s = playerState;
    const now = clock.elapsedTime;

    const justLanded = s.grounded && !wasGrounded.current;
    wasGrounded.current = s.grounded;
    if (justLanded) landedAt.current = now;

    if (!s.grounded) {
      if (s.vy > 0.5) {
        // Start at the push-off and fit the clip's rise to the physics rise.
        const rise = Math.max(0.1, jumpWindow.apex - jumpWindow.start);
        play("jump", Math.min(3, Math.max(0.8, rise / RISE_SECONDS)), jumpWindow.start);
      } else {
        play("fall");
      }
    } else if (justLanded) {
      play("land", LAND_TIMESCALE);
    } else if (
      current.current === "land" &&
      now - landedAt.current < (s.moving ? LAND_MIN_SECONDS : LAND_MAX_SECONDS)
    ) {
      // Landing still playing: hold it a moment, shorter if the player runs off.
    } else if (!s.moving || s.speed < 0.5) {
      play("idle");
    } else {
      play("run", s.sprinting ? SPRINT_TIMESCALE : RUN_TIMESCALE);
    }

    m.update(delta);
  });

  return (
    <group position={[0, offsetY, 0]} scale={scale}>
      <primitive object={object} />
    </group>
  );
}
