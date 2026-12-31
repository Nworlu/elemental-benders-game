"use client";

import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import * as THREE from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { clockRate, gameNow, playNow } from "../clock";
import { lessMotion } from "../motion";
import { useGameFrame } from "../useGameFrame";
import { AIR_FLIP, BRAKE_PUSH, firstFrameHipsY, jumpWindow, knockoutClip, prepareClip } from "../animation/clips";
import { KNOCKDOWN_MS } from "../combat/combatState";
import type { ClipName } from "../animation/clips";
import { CLIP_NAMES, kitFiles, useFbx, useFbxs } from "../animation/assets";
import { createWindowRetargeter, pingPong, skeletonHeight } from "../animation/retarget";
import { applyHands, clipMovesFingers, createHands, resetHands } from "../animation/hands";
import { dashTimeScale, followThrough, formTimeScale, ownTimingMs, strikeStartsAt } from "../animation/form";
import { applyTwist, createTwist, hipsAimOf, legsFor, undoTwist } from "../animation/legs";
import type { HipsAim } from "../animation/legs";
import { applyInertia, undoInertia, beginInertia, createInertia, inertiaSeconds } from "../animation/inertia";
import { addFill, fillOf, toToonMaterials } from "../animation/materials";
import { FighterOutlines } from "./FighterOutlines";
import { blurBody } from "../world/motionBlur";
import { showBodiesAt } from "./fineMesh";
import { wearCloth } from "./cloth/clothBody";
import { useQuality } from "../graphics";
import { arenaById } from "../world/arenas";
import { combat, moveElapsed } from "../combat/combatState";
import { IMPACT, shudder } from "../combat/impact";
import { KO } from "../camera/moments";
import { RIBBON_LOOK, coilOnLimb, dust, emitLimbFlame, pushRibbon, spawnIceShell, spawnJet, spawnShockwave, spawnSpark, vortex, waterLook } from "../combat/effectsState";
import type { IceShell } from "../combat/effectsState";
import { publishLimbPose } from "../combat/meleeLimbContact";
import { SMOKE, dashSmoke, heelSmoke } from "../combat/smoke";
import { getTarget } from "../combat/targets";
import type { Ability } from "../core/abilities";
import type { Kit } from "../core/kit";
import { sampleJabContact } from "../debug/jabContactProbe";
import { dressGear, recolourBody } from "../custom/applyLook";
import { BODIES, bodyRecolours } from "../custom/bodies";
import { bindFighter, getFighter } from "../fighters/fighter";
import { humanInput } from "../input/input";
import { GRAVITY, JUMP_SPEED, PLAYER, ROLL } from "./playerConfig";
import { LAYERED_STEP, STANCE_STEP_SPEED, WALK_FOOTWORK_SCALE } from "./footwork";
import {
  STRAFE_LEFT_CONTINUOUS,
  strafeCompareLeftTimescale,
  strafeCompareUsesContinuousLeft,
} from "../debug/strafeCompare";
import {
  COMBAT_ADVANCE_C32,
  COMBAT_RUN_LEFT_C32,
  COMBAT_RUN_RIGHT_C32,
  c32CompareUsesCombatRunLeft,
  c32CompareUsesCombatRunRight,
  c32DurationFixEnabled,
  calmStepHips,
  c32ForwardTimescale,
  c32SidestepTimescale,
  c32SprintSwitchTime,
  keepHipsSway,
  c32ForwardSwitchTime,
  noteForwardStride,
  noteForwardSwitch,
  raiseStepHips,
  retimeClip,
  retimeEvenTravel,
  sprintSideStep,
  trimC32LoopClip,
} from "../debug/c32Compare";
import { moveFeelBlendSeconds } from "../debug/moveFeel";
import { emitFootfall, followFoot, footInAir, newFoot } from "./footfall";
import { playerState } from "./playerState";
import { addRim, easeRim, rimStrength } from "./rimGlow";
import { createStrikeSlash, followStrike } from "./strikeSlash";
import { getMatch, subscribeMatch } from "../match/matchStore";
import { EMOTE_FILES, EMOTES } from "../story/emotes";
import { victoryPoseOf } from "../progress/wear";


// The capsule is 2 * (halfHeight + radius) tall; the model is scaled to
// that height and its feet are placed on the capsule's bottom.
const CAPSULE_HEIGHT = 2 * (PLAYER.halfHeight + PLAYER.radius);

const FADE = 0.18; // seconds to cross-fade between clips
const ATTACK_FADE = 0.12; // attacks blend in quicker than walking, but flow from the last move rather than snap
const COMBO_FADE = 0.1; // one strike of a combo straight into the next
const DODGE_FADE = 0.08; // a dash or dodge out of anything: at once
/** The ribbons an ultimate trails: off these bones (a foot only when it kicks), this wide (m), until this long after a blow (ms). */
const ULTIMATE_RIBBON = { bones: ["mixamorigRightHand", "mixamorigLeftHand", "mixamorigRightFoot", "mixamorigLeftFoot"], width: 0.13, striking: 0.18, afterMs: 90 } as const;
const RUN_TIMESCALE = 0.95; // run clip speed at walkSpeed
const SPRINT_TIMESCALE = 1.45; // and at sprintSpeed
const LAND_MIN_SECONDS = 0.12; // landing time before running off
const LAND_MAX_SECONDS = 0.55; // landing time when standing still
const LAND_TIMESCALE = 1.5; // the landing clip is slow; play it quicker
const DIVE_HOLD = 0.12; // a dive holds this far (seconds of clip) before its impact until it reaches the ground

// Time the physics jump takes to reach its apex: v / g.
const RISE_SECONDS = JUMP_SPEED / -GRAVITY;


/** A clip or layer name: a locomotion clip, a move id, "<move id>:upper", or a lower-body layer. */
type ActionKey = string;
type LowerKey =
  | "idleLower"
  | "runLower"
  | "walkLower"
  | "fallLower"
  | "stepLeftLower"
  | "stepRightLower"
  | "stepGroundedLower"
  | "strafeLeftContinuousLower"
  | "combatRunLeftC32Lower"
  | "combatRunLeftC32LowerRaw"
  | "combatRunRightC32Lower"
  | "combatRunLeftC32Legs"
  | "combatRunLeftC32LegsRaw"
  | "combatRunRightC32Legs";

/** Playback rate of Kael's side steps while the capsule moves at the stance pace. */
const SIDE_STEP_TIMESCALE = 1.35;

/**
 * Live Kael sidesteps are off after a visual regression (lean, floaty legs).
 * Clips still load for the comparison harness. Strafe falls back to the shared walk.
 */
const KAEL_SIDESTEPS_LIVE = false;

/** Experimental grounded left step (Step 1.8E). Dev preview only — not used for A/D strafe. */
const GROUNDED_STEP_LEFT = "/animations/kael/dev/step-left-grounded.fbx";

/** Playback speed that lands a move's strike at the end of its wind-up. */
function cutTimeScale(a: Ability): number {
  return a.anim ? (a.anim.peak - a.anim.start) / (a.windupMs / 1000) : 1;
}

const _world = new THREE.Vector3();
const _turn = new THREE.Quaternion();
const _aim = new THREE.Quaternion();
/** Characters whose model's hands need wrapped fists, and the wraps' colour. */
const FIST_WRAPS: Readonly<Record<string, string>> = { zhara: "#7e2b22" };
/** A wrapped fist's size, in metres (across the knuckles, along the hand, palm to back). */
const FIST_SIZE = { width: 0.066, length: 0.085, depth: 0.058 };
const _hand2 = new THREE.Vector3();

// Arms that swing out to the sides while flying (blended toward the rest pose,
// which is a T-pose, so the jets burn from both sides of the body).
const ARM_BONES = ["mixamorigLeftArm", "mixamorigRightArm", "mixamorigLeftForeArm", "mixamorigRightForeArm"] as const;
const ARM_SPREAD = 0.15; // arms hang almost relaxed in flight, only a little out

// Lower body = hips and legs. In the air, hand strikes are layered: the strike
// plays on the upper body while the legs hang straight in a hover, so he does
// not fight in a ground stance with nothing under his feet.
const LOWER_BONE = /^mixamorig(Hips|(Left|Right)(UpLeg|Leg|Foot|ToeBase|Toe_End))$/;

/**
 * Legs only (no hips). C32 combat-run was authored with a side-run pelvis yaw;
 * driving that hips track under fightIdleUpper (hips excluded) twists the waist
 * and makes the legs look broken. Guard keeps fight-idle hips; C32 drives legs.
 */
const LEGS_ONLY_BONE = /^mixamorig(Left|Right)(UpLeg|Leg|Foot|ToeBase|Toe_End)$/;

/** Development only: hand a value to test scripts on window (outside render, so React's rules hold). */
function devPublish(key: string, value: unknown): void {
  if (typeof window !== "undefined") (window as unknown as Record<string, unknown>)[key] = value;
}

/** Run `fn` with a loaded FBX's first animation swapped for `clip`, then put the original back. */
function withFirstAnimation<T>(group: THREE.Group, clip: THREE.AnimationClip, fn: () => T): T {
  const anims = group.animations;
  const saved = anims[0];
  anims.splice(0, 1, clip);
  try {
    return fn();
  } finally {
    anims.splice(0, 1, saved);
  }
}

/** Development only: each model's foot and hips positions last frame, for the foot-slide readout. */
const slidePrev = new WeakMap<THREE.Object3D, { L: THREE.Vector3; R: THREE.Vector3; H: THREE.Vector3 }>();

function splitClip(clip: THREE.AnimationClip, keep: (bone: string) => boolean, name: string): THREE.AnimationClip {
  const tracks = clip.tracks.filter((t) => keep(t.name.split(".")[0])).map((t) => t.clone());
  return new THREE.AnimationClip(name, clip.duration, tracks);
}

/** How long a hit flash lasts (ms). */
const HIT_FLASH_MS = 110;

const isHandStrike = (a: Ability) => !!a.limb?.bone.includes("Hand");

const PALM = /palm|gust|push|lash|wave|cast|tide/i;
const PUNCH = /jab|cross|hook|uppercut|punch|fist|haymaker|smash|claw|strike|blow/i;
/**
 * How closed the hands are (0 open, 1 a fist): a palm strike opens them, a
 * punch closes them; otherwise fire and earth fighters keep fists and air and
 * water fighters keep their hands relaxed.
 */
function handClosure(kit: Kit, a: Ability | undefined): number {
  const label = a ? `${a.id} ${a.name}` : "";
  if (a && PALM.test(label)) return 0.12;
  if (a && PUNCH.test(label)) return 1;
  // (a water or air guard is an open palm, the fingers together and softly curved)
  return kit.element === "fire" || kit.element === "earth" ? 1 : a ? 0.4 : 0.22;
}

/** This fighter's side has just won the round or the match (the knockout or result is showing). */
function wonJustNow(human: boolean): boolean {
  const m = getMatch();
  if (m.screen !== "versus" || (m.phase !== "ko" && m.phase !== "over")) return false;
  return m.banner?.tone === (human ? "win" : "lose");
}

export function PlayerModel({ fighterId, kit }: { fighterId: string; kit: Kit }) {
  // The character and the locomotion clips are used as they are (same
  // skeleton). The combat strikes are cut from long mocap files made for
  // Mixamo's default character and retargeted onto Kael.
  // (the files are listed in one place, assets.ts, so the loading screen can fetch the same ones first)
  const files = useMemo(() => kitFiles(kit), [kit]);
  const scene = useFbx(files.model);
  // Body clips, then (in development) grounded sidestep + Phase 2B continuous left strafe.
  const clipUrls = useMemo(
    () => (process.env.NODE_ENV !== "production"
      ? [...files.clips, GROUNDED_STEP_LEFT, STRAFE_LEFT_CONTINUOUS, COMBAT_RUN_LEFT_C32, COMBAT_RUN_RIGHT_C32, COMBAT_ADVANCE_C32]
      : files.clips),
    [files.clips],
  );
  const fbx = useFbxs(clipUrls);

  // The moves of the active kit (a character, a style): whatever has an
  // animation gets a clip. Swapping the kit rebuilds them.
  const moves = useMemo(() => [...kit.abilities.values()].filter((a) => a.anim), [kit]);
  const animFiles = files.moves;
  const combatFbx = useFbxs(animFiles);
  // The victory pose this fighter plays when it wins a round or the match (its player's choice; the stance plays nothing).
  const pose = useMemo(() => victoryPoseOf(fighterId, kit), [fighterId, kit]);
  const poseFbx = useFbxs(useMemo(() => (pose.anim ? [pose.anim.file] : []), [pose]));
  // In a story fight: the clips the scenes act with (a bow, calling the element, a stomp, a flip).
  const storyOn = useSyncExternalStore(subscribeMatch, () => getMatch().story !== null, () => false);
  const emoteFbx = useFbxs(useMemo(() => (storyOn ? [...EMOTE_FILES] : []), [storyOn]));

  const { object, scale, offsetY, clips, armRest, hands, fingerClips, groundedCurve } = useMemo(() => {
    let groundedCurve: null | { duration: number; stride: number; deltaAt: (t: number) => number } = null;
    const object = clone(scene);
    object.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = o.receiveShadow = true;
        // Skinned bounds don't follow the pose; never cull the character.
        o.frustumCulled = false;
      }
    });
    // Painted in flat bands of light, like a drawn character, before any recolouring.
    toToonMaterials(object);
    // A player-made fighter: its colours on the body, and its gear on the bones.
    if (kit.look) {
      if (bodyRecolours(kit.look.body)) recolourBody(object, BODIES[kit.look.body], kit.look);
      dressGear(object, kit.look);
    }

    // This rig rests centred on the hips, but its animation stands on the
    // ground. So size and place the model from the idle clip's first frame,
    // not from the rest pose.
    // Every clip's hip heights are converted to this character's skeleton
    // (rigs come in centimetres or metres, and in different sizes).
    const charHeight = skeletonHeight(clone(scene));
    const scaleOf = (g: THREE.Group) => {
      const h = skeletonHeight(clone(g));
      return h > 0 ? charHeight / h : 1;
    };
    const idleIndex = CLIP_NAMES.indexOf("idle");
    const standingHipsY = firstFrameHipsY(fbx[idleIndex]) * scaleOf(fbx[idleIndex]);
    const clips: Record<ActionKey, THREE.AnimationClip> = {};
    CLIP_NAMES.forEach((name, i) => {
      clips[name] = prepareClip(object, fbx[i], name, standingHipsY, scaleOf(fbx[i]));
    });
    const footCount = kit.footwork ? 3 : 0;
    (["footForward", "footBack", "footSide"] as const).forEach((name, j) => {
      const g = fbx[CLIP_NAMES.length + j];
      if (g) clips[name] = prepareClip(object, g, name as unknown as ClipName, standingHipsY, scaleOf(g));
    });
    if (kit.sideSteps) {
      const left = fbx[CLIP_NAMES.length + footCount];
      const right = fbx[CLIP_NAMES.length + footCount + 1];
      if (left) clips.stepLeft = prepareClip(object, left, "walk", standingHipsY, scaleOf(left));
      if (right) clips.stepRight = prepareClip(object, right, "walk", standingHipsY, scaleOf(right));
    }
    // Dev-only Step 1.8E: baked grounded left step for A/B/C compare harness.
    //   stepGroundedRaw      — A: authored lateral hips kept
    //   stepGrounded         — B: prepareClip (hips XZ pinned)
    //   stepGroundedCapsule  — C: same as B; Player.tsx drives capsule +0.12 m/cycle
    // Phase 2B: strafeLeftContinuous — A_fast loop, hips XZ pinned, lower-only under fightIdleUpper.
    if (process.env.NODE_ENV !== "production") {
      const grounded = fbx[files.clips.length];
      if (grounded?.animations[0]) {
        clips.stepGrounded = prepareClip(object, grounded, "walk", standingHipsY, scaleOf(grounded));
        // Raw: scale hips fully (including XZ) so authored 12 cm lateral travel remains.
        const rawSrc = grounded.animations[0];
        const rawTracks: THREE.KeyframeTrack[] = [];
        const s = scaleOf(grounded);
        for (const track of rawSrc.tracks) {
          const bone = track.name.split(".")[0];
          if (!object.getObjectByName(bone)) continue;
          if (track.name.endsWith(".quaternion")) rawTracks.push(track.clone());
          else if (track.name === "mixamorigHips.position") {
            const t = track.clone();
            for (let i = 0; i < t.values.length; i++) t.values[i] *= s;
            rawTracks.push(t);
          }
        }
        clips.stepGroundedRaw = new THREE.AnimationClip("stepGroundedRaw", rawSrc.duration, rawTracks);
        // Lower-body only: fight-idle guard stays on the upper body during the Step 1.9 trial.
        clips.stepGroundedLower = splitClip(clips.stepGrounded, (b) => LOWER_BONE.test(b), "stepGroundedLower");
        // Authored lateral hips curve (metres) for capsule sync (compare C + combat trial).
        const hipsPos = rawSrc.tracks.find((tr) => tr.name === "mixamorigHips.position");
        if (hipsPos) {
          const times = hipsPos.times;
          const values = hipsPos.values;
          const x0 = values[0];
          const xEnd = values[(times.length - 1) * 3];
          const span = xEnd - x0 || 1;
          // Mixamo tracks are centimetres; authored net lateral travel → metres for the capsule.
          const strideM = Math.abs(span) * (Math.abs(x0) > 5 || Math.abs(span) > 5 ? 0.01 : 1);
          groundedCurve = {
            duration: rawSrc.duration,
            stride: strideM,
            deltaAt: (t: number) => {
              const tt = Math.max(times[0], Math.min(times[times.length - 1], t));
              let i = 1;
              while (i < times.length && times[i] < tt) i++;
              const t0 = times[i - 1];
              const t1 = times[i];
              const u = t1 > t0 ? (tt - t0) / (t1 - t0) : 0;
              const x = values[(i - 1) * 3] * (1 - u) + values[i * 3] * u;
              return ((x - x0) / span) * strideM;
            },
          };
        }
      }
      const strafeCont = fbx[files.clips.length + 1];
      if (strafeCont?.animations[0]) {
        const prepared = prepareClip(object, strafeCont, "walk", standingHipsY, scaleOf(strafeCont));
        clips.strafeLeftContinuous = prepared;
        clips.strafeLeftContinuousLower = splitClip(prepared, (b) => LOWER_BONE.test(b), "strafeLeftContinuousLower");
      }
      // C32 left: Kael's Mixamo side step (full body). Its hips keep their sway but not their
      // travel (keepHipsSway), so the capsule carries the step; trimC32LoopClip starts it at 0.
      // Lower/legs splits only serve the layered modes (__c32FullBody=false). Sprint plays the
      // sprint version: even body speed, half the bob and rock, feet where the clip put them.
      const c32 = fbx[files.clips.length + 2];
      if (c32?.animations[0]) {
        const prepared = keepHipsSway(prepareClip(object, c32, "walk", standingHipsY, scaleOf(c32)), c32.animations[0], scaleOf(c32));
        const { clip: trimmed, timing } = trimC32LoopClip(prepared);
        clips.combatRunLeftC32 = trimmed;
        clips.combatRunLeftC32Lower = splitClip(trimmed, (b) => LOWER_BONE.test(b), "combatRunLeftC32Lower");
        clips.combatRunLeftC32LowerRaw = splitClip(prepared, (b) => LOWER_BONE.test(b), "combatRunLeftC32LowerRaw");
        clips.combatRunLeftC32Legs = splitClip(trimmed, (b) => LEGS_ONLY_BONE.test(b), "combatRunLeftC32Legs");
        clips.combatRunLeftC32LegsRaw = splitClip(prepared, (b) => LEGS_ONLY_BONE.test(b), "combatRunLeftC32LegsRaw");
        clips.combatRunLeftC32Sprint = sprintSideStep(prepareClip(object, c32, "walk", standingHipsY, scaleOf(c32)), c32.animations[0], scaleOf(c32), clone(scene));
        if (typeof window !== "undefined") {
          devPublish("__c32ClipTiming", { ...timing, side: "left" });
        }
      }
      // C32 right: the Mixamo side step to the right (same prep/trim as LEFT).
      const c32R = fbx[files.clips.length + 3];
      if (c32R?.animations[0]) {
        const prepared = keepHipsSway(prepareClip(object, c32R, "walk", standingHipsY, scaleOf(c32R)), c32R.animations[0], scaleOf(c32R));
        const { clip: trimmed, timing } = trimC32LoopClip(prepared);
        clips.combatRunRightC32 = trimmed;
        clips.combatRunRightC32Lower = splitClip(trimmed, (b) => LOWER_BONE.test(b), "combatRunRightC32Lower");
        clips.combatRunRightC32Legs = splitClip(trimmed, (b) => LEGS_ONLY_BONE.test(b), "combatRunRightC32Legs");
        clips.combatRunRightC32Sprint = sprintSideStep(prepareClip(object, c32R, "walk", standingHipsY, scaleOf(c32R)), c32R.animations[0], scaleOf(c32R), clone(scene));
        if (typeof window !== "undefined") {
          devPublish("__c32ClipTimingRight", { ...timing, side: "right" });
        }
      }
      // Forward: the Mixamo step, re-timed so it doesn't settle, then lifted to the fight-idle
      // hip height. The stride shrinks only as far as the raised legs can still reach the floor.
      const advance = fbx[files.clips.length + 4];
      if (advance?.animations[0] && clips.fightIdle) {
        const scale = scaleOf(advance);
        const saved = advance.animations[0];
        const walkTimed = retimeEvenTravel(saved, 2, 4, 0.5);
        // The step settles over its last frames. The sprint copy may speed that settle right up,
        // so at three times the pace the body keeps an even speed instead of hitching every step.
        const sprintTimed = retimeEvenTravel(saved, 2, 16, 0.5);
        const prepared = withFirstAnimation(advance, walkTimed.clip, () => keepHipsSway(prepareClip(object, advance, "walk", standingHipsY, scale), walkTimed.clip, scale));
        const raised = raiseStepHips(prepared.clone(), clips.fightIdle, clone(scene), 0.45);
        noteForwardStride(raised.stride);
        clips.combatAdvance = raised.clip;
        const sprintPoses = retimeClip(raised.clip.clone(), walkTimed.to, sprintTimed.to);
        clips.combatAdvanceSprint = calmStepHips(sprintPoses, clone(scene), 0.3, 0.35, 0.25);
        noteForwardSwitch(clips.combatAdvanceSprint, walkTimed.to, sprintTimed.to);
      }
    }

    // Combat strikes. Retargeting reads the rest pose, so do it before the
    // probe below poses the model.
    const retarget = createWindowRetargeter(scene);
    // A style's own stance often comes from another rig (Lian's Tai Chi form). Copied bone for
    // bone, as the shared body clips are, its rotations twist this skeleton (they hung her upside
    // down); retargeted like a strike, it fits whoever plays it.
    if (kit.stance) {
      const g = fbx[CLIP_NAMES.indexOf("fightIdle")];
      const d = g?.animations[0]?.duration ?? 0;
      // (only its guard, if the style names one: played forward and back, so it breathes)
      const cut = kit.stanceCut;
      if (g && d > 0) {
        const clip = retarget(g, "fightIdle", cut?.start ?? 0, Math.min(d, cut?.end ?? d), { mode: "clamp", standingY: standingHipsY });
        // (and without that rig's fingers, which splay this hand like a claw: the hands are shaped here instead)
        clip.tracks = clip.tracks.filter((t) => !/Hand(Thumb|Index|Middle|Ring|Pinky)\d/.test(t.name));
        clips.fightIdle = cut ? pingPong(clip) : clip;
      }
    }
    for (const m of moves) {
      const anim = m.anim!;
      clips[m.id] = retarget(
        combatFbx[animFiles.indexOf(anim.file)], m.id, anim.start, anim.end,
        anim.hips ? { mode: anim.hips, standingY: standingHipsY } : undefined,
      );
      if (m.mirrorWhen) {
        clips[`${m.id}:mirror`] = retarget(
          combatFbx[animFiles.indexOf(anim.file)], `${m.id}:mirror`, anim.start, anim.end,
          anim.hips ? { mode: anim.hips, standingY: standingHipsY } : undefined, true,
        );
      }
    }

    // The victory pose (its own hip height kept, so a flip rises and lands; it stays in place).
    if (pose.anim && poseFbx[0]) clips.victory = retarget(poseFbx[0], "victory", pose.anim.start, pose.anim.end);
    // The story's acting clips.
    if (emoteFbx.length) {
      for (const [name, c] of Object.entries(EMOTES)) {
        const g = emoteFbx[EMOTE_FILES.indexOf(c.file)];
        if (g) clips[`emote:${name}`] = retarget(g, `emote:${name}`, c.start, c.end);
      }
    }

    // Upper-body versions of the hand strikes, played over separate legs.
    for (const m of moves) {
      if (isHandStrike(m) || kit.onTheMove.has(m.id)) clips[`${m.id}:upper`] = splitClip(clips[m.id], (b) => !LOWER_BONE.test(b), `${m.id}:upper`);
    }
    clips.idleLower = splitClip(clips.idle, (b) => LOWER_BONE.test(b), "idleLower");
    // In the air the legs hang loose (the falling pose), not planted as if on the ground.
    clips.fallLower = splitClip(clips.fall, (b) => LOWER_BONE.test(b), "fallLower");
    // Slowing a fall: the arms and body push the air down while the legs hang in the falling pose.
    clips.brakeUpper = splitClip(clips.brake, (b) => !LOWER_BONE.test(b), "brakeUpper");
    clips.runLower = splitClip(clips.run, (b) => LOWER_BONE.test(b), "runLower");
    clips.walkLower = splitClip(clips.walk, (b) => LOWER_BONE.test(b), "walkLower");
    // The fighting guard on the upper body, for anyone: worn over stepping legs while locked on.
    if (clips.fightIdle) clips.fightIdleUpper = splitClip(clips.fightIdle, (b) => !LOWER_BONE.test(b), "fightIdleUpper");
    // Kael's side steps: the fighting stance on the upper body, these tracks on the legs.
    if (clips.stepLeft) {
      clips.fightIdleUpper = splitClip(clips.fightIdle, (b) => !LOWER_BONE.test(b), "fightIdleUpper");
      clips.stepLeftLower = splitClip(clips.stepLeft, (b) => LOWER_BONE.test(b), "stepLeftLower");
      clips.stepRightLower = splitClip(clips.stepRight, (b) => LOWER_BONE.test(b), "stepRightLower");
    }
    // Step 1.9 / 2B: guard upper when layered lower clips exist without legacy sideSteps.
    if ((clips.stepGroundedLower || clips.strafeLeftContinuousLower || clips.combatRunLeftC32Lower || clips.combatRunRightC32Lower) && !clips.fightIdleUpper && clips.fightIdle) {
      clips.fightIdleUpper = splitClip(clips.fightIdle, (b) => !LOWER_BONE.test(b), "fightIdleUpper");
    }
    // C32 path: guard includes hips; legs-only lower avoids side-run pelvis under idle spine.
    if (clips.fightIdle && (clips.combatRunLeftC32Legs || clips.combatRunRightC32Legs)) {
      clips.fightIdleGuard = splitClip(clips.fightIdle, (b) => !LEGS_ONLY_BONE.test(b), "fightIdleGuard");
    }

    // Rest rotations of the arm bones (before anything poses the model).
    const armRest = new Map<string, THREE.Quaternion>();
    for (const n of ARM_BONES) {
      const b = object.getObjectByName(n);
      if (b) armRest.set(n, b.quaternion.clone());
    }

    // The finger joints, measured in the rest pose (before anything poses the model).
    const hands = createHands(object);
    // Clips that move the fingers themselves (their hands are kept as they are).
    const fingerClips = new Set(Object.keys(clips).filter((k) => clipMovesFingers(clips[k])));

    const probe = new THREE.AnimationMixer(object);
    probe.clipAction(clips.idle).play();
    probe.update(0);
    object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(object, true);
    probe.stopAllAction();
    probe.uncacheRoot(object);

    const height = box.max.y - box.min.y;
    const scale = height > 0 ? CAPSULE_HEIGHT / height : 1;
    return { object, scale, offsetY: -CAPSULE_HEIGHT / 2 - box.min.y * scale, clips, armRest, hands, fingerClips, groundedCurve };
  }, [scene, fbx, combatFbx, moves, animFiles, kit.look, kit.footwork, kit.stance, kit.stanceCut, kit.onTheMove, pose, poseFbx, emoteFbx, files.clips.length, kit.sideSteps]);
  // Its loose cloth swings free (its bones are put where the cloth is when the fighter is drawn, after the animation).
  const clothes = useMemo(() => wearCloth(object), [object]);
  useGameFrame((_, delta) => {
    if (clothes && object.parent) clothes.advance(gameNow() < (getFighter(fighterId)?.combat.hitstopUntil ?? 0) ? delta * IMPACT.clothPace : delta, object.parent.getWorldPosition(_world).y - offsetY - CAPSULE_HEIGHT / 2);
  });
  // Fast limbs leave a streak (world/motionBlur.ts), but a blow frozen as it lands is sharp.
  useEffect(() => blurBody(object, () => {
    const c = getFighter(fighterId)?.combat;
    return !!c && (c.down ? clockRate() <= KO.freezeRate : gameNow() < c.hitstopUntil);
  }), [object, fighterId]);
  // How fine its body is drawn (the outlines below follow it: they are made again when this changes).
  const quality = useQuality();
  useMemo(() => showBodiesAt(object, quality), [object, quality]);

  /** Authored hips-X delta (metres) from the raw grounded clip — drives capsule sync for mode C. */
  const groundedHipsCurve = useRef<null | { duration: number; stride: number; deltaAt: (t: number) => number }>(null);
  useEffect(() => {
    groundedHipsCurve.current = groundedCurve;
    if (process.env.NODE_ENV !== "production") {
      (window as unknown as {
        __groundedSidestepCurve?: typeof groundedCurve;
      }).__groundedSidestepCurve = groundedCurve;
    }
  }, [groundedCurve]);

  // Bones that carry fire, looked up once.
  /**
   * Stone armour (earth, G): chunks of rock on the forearms, upper arms, shins
   * and chest, parented to the bones so they move with every strike. They grow
   * in when the armour goes on, crumble off one by one as it wears, and burst
   * apart when it shatters.
   */
  // (built and attached in an effect, not during render: attached once, removed when the model goes)
  const armourRef = useRef<{ plates: { mesh: THREE.Mesh; size: number; bone: THREE.Object3D }[] } | null>(null);
  useEffect(() => {
    if (kit.element !== "earth") return;
    const mat = new THREE.MeshStandardMaterial({ color: "#b3a48c", roughness: 0.9, metalness: 0, flatShading: true, emissive: "#3a2c1a", emissiveIntensity: 0.25 });
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const spans: [string, string, number][] = [
      ["LeftForeArm", "LeftHand", 0.055], ["RightForeArm", "RightHand", 0.055], ["LeftArm", "LeftForeArm", 0.06], ["RightArm", "RightForeArm", 0.06],
      ["LeftLeg", "LeftFoot", 0.06], ["RightLeg", "RightFoot", 0.06], ["LeftUpLeg", "LeftLeg", 0.065], ["RightUpLeg", "RightLeg", 0.065],
      ["Spine2", "Neck", 0.105], ["Spine1", "Spine2", 0.1],
    ];
    const plates: { mesh: THREE.Mesh; size: number; bone: THREE.Object3D }[] = [];
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const [b, c, size] of spans) {
      const bone = object.getObjectByName(`mixamorig${b}`), child = object.getObjectByName(`mixamorig${c}`);
      if (!bone || !child) continue;
      for (const t of [0.22, 0.5, 0.78]) {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.copy(child.position).multiplyScalar(t);
        mesh.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6);
        mesh.visible = false;
        mesh.castShadow = true;
        bone.add(mesh);
        plates.push({ mesh, size: size * (0.85 + rnd() * 0.3), bone });
      }
    }
    armourRef.current = { plates };
    return () => {
      for (const p of plates) p.bone.remove(p.mesh);
      geo.dispose();
      mat.dispose();
      armourRef.current = null;
    };
  }, [object, kit.element]);
  /**
   * Wrapped fists, for a model whose own hands came out as small, rough stubs
   * (Zhara's): a closed fist of normal size in cloth wraps, on each hand bone,
   * so she fights with proper fists. (Hand bones point along the hand: +Y.)
   */
  const fistsRef = useRef<{ mesh: THREE.Mesh; bone: THREE.Object3D }[] | null>(null);
  useEffect(() => {
    const colour = FIST_WRAPS[kit.characterId];
    if (!colour) return;
    const mat = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.85, metalness: 0 });
    const geo = new RoundedBoxGeometry(1, 1, 1, 3, 0.32);
    const fists: { mesh: THREE.Mesh; bone: THREE.Object3D }[] = [];
    for (const side of ["Left", "Right"]) {
      const bone = object.getObjectByName(`mixamorig${side}Hand`);
      if (!bone) continue;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      bone.add(mesh);
      fists.push({ mesh, bone });
    }
    fistsRef.current = fists;
    return () => {
      for (const f of fists) f.bone.remove(f.mesh);
      geo.dispose();
      mat.dispose();
      fistsRef.current = null;
    };
  }, [object, kit.characterId]);
  const armourGrow = useRef(0);
  const armourBroken = useRef(0);

  const bones = useMemo(() => {
    const names = new Set<string>([
      ...moves.flatMap((m) => (m.limb?.also ? [m.limb.also] : [])),
      "mixamorigRightHand", "mixamorigLeftHand", "mixamorigLeftFoot", "mixamorigRightFoot", "mixamorigHips",
      ...ARM_BONES,
      ...moves.flatMap((m) => (m.limb ? [m.limb.bone] : [])),
    ]);
    const map = new Map<string, THREE.Object3D>();
    for (const n of names) {
      const b = object.getObjectByName(n);
      if (b) map.set(n, b);
    }
    return map;
  }, [object, moves]);

  const mixer = useRef<THREE.AnimationMixer | null>(null);
  const actions = useRef<Partial<Record<ActionKey, THREE.AnimationAction>>>({});
  const current = useRef<ActionKey | null>(null);
  const currentSeq = useRef(-1);
  const landedAt = useRef(0);
  /** When the last move's clip ends (gameNow() ms), so it can finish after the move. */
  const clipTail = useRef(0);
  /** Cartwheel ice blocks: which action they belong to, which hands have planted, and each hand's last height. */
  const cartwheel = useRef({
    seq: -1, planted: new Set<string>(), lastY: new Map<string, number>(),
    /** The block under each hand while it is planted, and when it was planted. */
    under: new Map<string, { shell: IceShell; at: number; h: number }>(),
  });
  const wasGrounded = useRef(true);
  /** The hit flash: the last hit seen, when it landed, and whether the flash is still showing. */
  const flashSeq = useRef(0);
  const flashAt = useRef(-Infinity);
  const flashOn = useRef(false);
  /** The group the body stands in, and the freeze it is shuddering through: which, since when (playNow() ms) and for how long. */
  const body = useRef<THREE.Group>(null);
  const shaking = useRef({ at: -1e9, since: -1e9, ms: 0 });
  // This fighter's own materials (each fighter has copies of its own), lit white for an instant when hit.
  const flashMats = useMemo(() => {
    const out = new Set<THREE.MeshToonMaterial>();
    object.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m instanceof THREE.MeshToonMaterial) out.add(m);
    });
    return [...out];
  }, [object]);
  // Their outline burns in the colour of their element while they strike and charge (rimGlow.ts).
  const rim = useRef<ReturnType<typeof addRim>>(null);
  useEffect(() => { rim.current = addRim(flashMats, kit.element); }, [flashMats, kit.element]);
  // The light from all round them is the arena's (a toon material takes none of its bounced light by itself).
  const arena = useSyncExternalStore(subscribeMatch, () => getMatch().setup.arena, () => getMatch().setup.arena);
  useEffect(() => { fillOf(arenaById(arena), addFill(flashMats).value); }, [flashMats, arena]);
  const flightBlend = useRef(0);
  /** When the last ring of wind went out under an air bender braking her fall. */
  const brakeRing = useRef(0);
  const extra = useRef<THREE.AnimationAction | null>(null); // the lower-body layer of a strike in the air or on the run
  /** Striking on the run (animation/legs.ts): the waist's twist, how the legs run now, and where each strike turns its hips. */
  const twist = useRef<ReturnType<typeof createTwist>>(null);
  const stride = useRef({ on: false, turn: 0, back: false });
  const hipsAims = useMemo(() => {
    const out = new Map<string, HipsAim>();
    for (const id of kit.onTheMove.keys()) {
      const aim = clips[id] && hipsAimOf(clips[id]);
      if (aim) out.set(id, aim);
    }
    return out;
  }, [kit, clips]);
  /** The dive whose landing has been played (its action seq), so the jump to the impact happens once. */
  const diveLanded = useRef(-1);
  /** Dev compare harness: last __sidestepCompare mode, and a seq bump when stepGrounded is (re)entered. */
  const compareMode = useRef("");
  const groundedSeq = useRef(13);
  /** Previous post-mixer limb position (for swept-sphere contact checks). */
  /** The dash under way: which it is, and when it last left dust. */
  const dashDust = useRef({ seq: -1, at: 0 });
  /** Its feet, and whether each is off the ground. */
  const feet = useRef([["mixamorigLeftFoot", newFoot()], ["mixamorigRightFoot", newFoot()]] as const);
  /** The path of the strike under way, and the slash it cuts. */
  const strike = useRef<ReturnType<typeof createStrikeSlash>>(null);
  const limbPrev = useRef<{ bone: string; x: number; y: number; z: number; seq: number } | null>(null);

  const moveIds = useMemo(() => new Set(moves.map((m) => m.id)), [moves]);
  /** Inertial blending: each change of animation melts out of the pose on screen (animation/inertia.ts). */
  const inertia = useRef<ReturnType<typeof createInertia> | null>(null);

  useEffect(() => {
    const m = new THREE.AnimationMixer(object);
    const a: Partial<Record<ActionKey, THREE.AnimationAction>> = {};
    for (const name of Object.keys(clips) as ActionKey[]) a[name] = m.clipAction(clips[name]);
    for (const name of Object.keys(clips) as ActionKey[]) {
      if (["jump", "land", "roll", "hit", "parry", "koBack", "koDying", "knockedDown", "gettingUp", "stunned", "airFlip", "brakeUpper", "victory", "stepGrounded", "stepGroundedRaw", "stepGroundedLower"].includes(name) || moveIds.has(name) || name.endsWith(":upper") || name.startsWith("emote:")) {
        a[name]!.setLoop(THREE.LoopOnce, 1);
        a[name]!.clampWhenFinished = true;
      }
    }
    mixer.current = m;
    actions.current = a;
    current.current = null;
    inertia.current = createInertia(object);
    twist.current = createTwist(object);
    stride.current.on = false;
    return () => {
      m.stopAllAction();
      m.uncacheRoot(object);
      mixer.current = null;
    };
  }, [object, clips, moveIds]);

  /** Where in its step the run is (seconds): running into a strike and out of it again, the feet keep their rhythm. */
  const runTime = useRef(0);
  const runAt = (a: THREE.AnimationAction) => runTime.current % a.getClip().duration;

  /** `seq` makes a repeated attack restart even though its clip name is unchanged. */
  function play(name: ActionKey, timeScale = 1, startAt = 0, fade = FADE, seq = -1) {
    const next = actions.current[name];
    if (!next) return;
    next.timeScale = timeScale;
    if (current.current === name && currentSeq.current === seq) return;
    // Switch at once (as responsive as a cut), and let the pose on screen melt into the new one.
    if (inertia.current) beginInertia(inertia.current, inertiaSeconds(fade));
    extra.current?.stop();
    extra.current = null;
    const prev = current.current ? actions.current[current.current] : null;
    // (the same strike, that was being thrown on the run: it goes on from where it is)
    const from = prev && currentSeq.current === seq && current.current === `${name}:upper` ? prev.time : name === "run" ? runAt(next) : startAt;
    if (prev && prev !== next) prev.stop();
    next.reset().setEffectiveWeight(1).play();
    next.time = from;
    current.current = name;
    currentSeq.current = seq;
  }

  /** Kael's Mixamo side step (dev), its sprint version while sprinting, picked up mid-step when sprint changes. */
  function playSideStep(normal: ActionKey, sprint: ActionKey, sprinting: boolean, rate: number) {
    const sprintClip = clips[sprint];
    const next = sprinting && sprintClip ? sprint : normal;
    const other = next === sprint ? normal : sprint;
    const from = current.current === other ? actions.current[other] : null;
    const startAt = from && sprintClip ? c32SprintSwitchTime(sprintClip, from.time, next === sprint) : 0;
    play(next, rate, startAt, 0.1, 5);
  }

  /**
   * A hand strike on the upper body over a separate lower body: hovering legs in
   * the air, stepping legs when the move lunges, planted legs otherwise. The
   * upper layer only restarts for a new move; the lower layer can change at once.
   */
  function playLayered(key: ActionKey, timeScale: number, seq: number, lowerKey: LowerKey, lowerScale: number, startAt = 0, fade = ATTACK_FADE) {
    const upper = actions.current[key];
    const lower = actions.current[lowerKey];
    if (!upper || !lower) return;
    upper.timeScale = timeScale;
    const changing = current.current !== key || currentSeq.current !== seq || extra.current !== lower;
    if (changing && inertia.current) beginInertia(inertia.current, inertiaSeconds(fade));
    if (current.current !== key || currentSeq.current !== seq) {
      const prev = current.current ? actions.current[current.current] : null;
      const from = prev && currentSeq.current === seq && key === `${current.current}:upper` ? prev.time : startAt; // (see play)
      if (prev && prev !== upper) prev.stop();
      upper.reset().setEffectiveWeight(1).play();
      upper.time = from;
      current.current = key;
      currentSeq.current = seq;
    }
    if (extra.current !== lower) {
      const at = lowerKey === "runLower" ? runAt(lower) : 0;
      extra.current?.stop();
      lower.reset().setEffectiveWeight(1).play();
      lower.time = at;
      extra.current = lower;
    }
    lower.timeScale = lowerScale;
  }

  useGameFrame((_, delta, time) => {
    const m = mixer.current;
    const fighter = getFighter(fighterId);
    if (!m || !fighter) return;
    bindFighter(fighter);
    const s = playerState;
    const now = time;

    /** This frame, a strike is thrown on the run. */
    let striding = false;
    const justLanded = s.grounded && !wasGrounded.current;
    wasGrounded.current = s.grounded;
    if (justLanded) landedAt.current = now;

    const ability = combat.actionId ? kit.abilities.get(combat.actionId) : undefined;

    const tNow = gameNow();
    // In a story scene, the line may give this fighter something to do (the hero is the human, the foe the CPU).
    let sceneEmote: ActionKey | null = null;
    let sceneEmoteSeq = -1;
    const mt = getMatch();
    if (mt.phase === "scene" && mt.scene) {
      const b = mt.scene.beats[mt.scene.at];
      const e = b && !("choice" in b) ? (fighter.human ? b.hero : b.foe) : undefined;
      if (e) {
        const key = e === "victory" && actions.current.victory ? "victory" : `emote:${e}`;
        if (actions.current[key]) {
          sceneEmote = key;
          sceneEmoteSeq = mt.scene.seq * 1000 + mt.scene.at;
        }
      }
    }
    if (combat.down) {
      // Knocked out: falls back (or collapses) and stays down.
      const ko = knockoutClip(combat.downAt);
      play(ko.name, ko.speed, ko.from, 0.1, Math.floor(combat.downAt));
    } else if (tNow < combat.knockedDownAt + KNOCKDOWN_MS) {
      // Knocked down by a long combo: onto the floor, then back up.
      const t = tNow - combat.knockedDownAt;
      // (on her back by then; an acrobat kips up off it instead of standing up slowly)
      const up = kit.clips?.gettingUp;
      if (t < 1100) play("knockedDown", IMPACT.reaction.knockedDown.speed, IMPACT.reaction.knockedDown.caught, 0.08, Math.floor(combat.knockedDownAt));
      else play("gettingUp", up?.speed ?? 1.55, up?.start ?? 0.25, 0.15, Math.floor(combat.knockedDownAt) + 1);
    } else if (tNow < combat.hitUntil && tNow - combat.stunnedAt < 1600) {
      // Stunned (parried, or the guard broken): reeling, slowed down, held before it would collapse.
      play("stunned", IMPACT.reaction.stunned.speed, IMPACT.reaction.stunned.caught, 0.08, Math.floor(combat.stunnedAt));
      const st = actions.current.stunned;
      if (st && st.time > 0.5) st.time = 0.5;
    } else if (tNow < combat.hitUntil) {
      play("hit", IMPACT.reaction.hit.speed, IMPACT.reaction.hit.caught, 0.05, combat.hitSeq);
    } else if (sceneEmote) {
      // A story scene: what this fighter does on the line (a bow, a call, its victory pose), held at its end.
      play(sceneEmote, 1, 0, 0.3, sceneEmoteSeq);
    } else if (actions.current.victory && !combat.actionId && wonJustNow(fighter.human)) {
      // Won the round or the match: the victory pose, once, held at its end.
      play("victory", 1, 0, 0.25, getMatch().round);
    } else if (gameNow() < combat.parryEndsAt || combat.guardMode === "guard" || combat.guardMode === "element") {
      // The guard: snapped up fast (the clip raises it over 0.4 s; this takes 0.15),
      // and held up while blocking (the clip holds its guard from 0.45 s to 1.2 s).
      play("parry", 2.6, 0.05, 0.05, combat.parrySeq);
      const g = actions.current.parry;
      if (g && (combat.guardMode === "guard" || combat.guardMode === "element") && g.time > 0.8) g.time = 0.8;
    } else if (gameNow() < combat.rollUntil) {
      // Landing roll: the Falling To Roll clip (Player.tsx carries him along the ground).
      play("roll", 1, ROLL.startAt, 0.08, Math.floor(combat.rollStartedAt));
    } else if (ability?.kind === "dash") {
      if (ability.anim) {
        // The jets: the horizontal part of a dive, played over the whole jet.
        const span = ability.anim.end - ability.anim.start;
        const secs = Math.max(0.1, (ability.activeMs + ability.recoveryMs) / 1000);
        // A held slide holds its low, leaning pose until it is let go.
        const sinceStart = moveElapsed(combat, tNow);
        const holding = combat.actionExtraMs > 0 && gameNow() < combat.dashUntil && sinceStart > ability.activeMs * 0.5;
        play(ability.id, holding ? 0 : dashTimeScale(span, secs, sinceStart), 0, DODGE_FADE, combat.actionSeq);
      } else {
        play("fall", 1, 0, DODGE_FADE, combat.actionSeq); // no pose of its own: a falling pose
      }
    } else if (ability?.anim && (combat.slamming || combat.slamLandedAt >= combat.actionStartedAt)) {
      // A dive: the body winds up on the way down and holds just before its blow until
      // the ground comes; it lands with the feet, is held like any other, and then the
      // fighter comes up out of it over the rest of the move. (Drawn whole-body, a flip
      // down into a landing, if the hips are held by the physics; otherwise the arms
      // strike over legs that hang in the air.)
      const cutAnim = ability.anim;
      const impact = cutAnim.peak - cutAnim.start;
      const whole = cutAnim.hips === "clamp" || !isHandStrike(ability);
      const fade = ability.blendMs ? ability.blendMs / 1000 : ATTACK_FADE;
      if (combat.slamming) {
        if (whole) play(ability.id, cutTimeScale(ability), 0, fade, combat.actionSeq);
        else playLayered(`${ability.id}:upper`, cutTimeScale(ability), combat.actionSeq, "fallLower", 1, 0, fade);
        const act = actions.current[whole ? ability.id : `${ability.id}:upper`];
        if (act && act.time > impact - DIVE_HOLD) act.time = impact - DIVE_HOLD;
      } else {
        const follow = followThrough(cutAnim.end - cutAnim.peak, tNow - combat.slamLandedAt, ability.activeMs, ability.recoveryMs + combat.actionExtraMs);
        play(ability.id, follow.speed, 0, COMBO_FADE, combat.actionSeq);
        const act = actions.current[ability.id];
        if (act && diveLanded.current !== combat.actionSeq) {
          diveLanded.current = combat.actionSeq;
          act.time = Math.max(act.time, impact - 0.04);
        }
        clipTail.current = combat.slamLandedAt + follow.endsMs;
      }
    } else if (ability?.anim) {
      // The pace of a blow (animation/form.ts): a fast wind-up, a faster strike that
      // lands exactly when the hit does, its last pose held a moment, and then the
      // recovery, which ends as the move ends and flows into the next one.
      const sinceStart = moveElapsed(combat, tNow);
      const windupTs = cutTimeScale(ability);
      const follow = followThrough(ability.anim.end - ability.anim.peak, sinceStart - ability.windupMs, ability.activeMs, ability.recoveryMs + combat.actionExtraMs);
      // (a leap keeps the clip's own timing until it takes off, so the body and the jump
      // agree, and a charge until the point it is held at: see ownTimingMs)
      const pacedTs = sinceStart < ability.windupMs
        ? formTimeScale(windupTs, sinceStart, ability.windupMs, kit.feel?.weight ?? 1, ownTimingMs(ability))
        : follow.speed;
      // (a bend worked with X held: the arms hold their pose)
      const ts = tNow < combat.bendHeldUntil ? 0 : pacedTs;
      clipTail.current = combat.actionStartedAt + ability.windupMs + follow.endsMs;
      // One strike of a combo straight into the next: quicker than out of a run or the stance.
      const chained = current.current !== null && currentSeq.current !== combat.actionSeq && moveIds.has(current.current.split(":")[0]);
      const fade = Math.min(ability.blendMs ? ability.blendMs / 1000 : ATTACK_FADE, chained ? COMBO_FADE : Infinity);
      const pace = Math.hypot(s.strideX, s.strideZ);
      const stepping = ability.kind === "melee" && (Math.abs(ability.stepSpeed) >= LAYERED_STEP || (ability.stepSide ?? 0) >= LAYERED_STEP);
      // (a move with its own leap plays whole: its legs are part of it, like the fold of a jump smash)
      // (a dive slam built as a full-body jump attack, hips clamped, plays whole; any other hand strike in the air is layered)
      // (and a move drawn whole-body in the air, hips held by the physics, like a flip, plays whole)
      if (s.grounded && pace > 0.5 && kit.onTheMove.has(ability.id)) {
        // On the run: the legs run the way the keys take them, the body strikes the way it faces.
        const st = stride.current;
        const legs = legsFor(s.strideX, s.strideZ, combat.bodyYaw, st.on && st.back);
        st.turn = st.on ? st.turn + (legs.turn - st.turn) * Math.min(1, 14 * delta) : legs.turn;
        st.back = legs.back;
        st.on = striding = true;
        playLayered(`${ability.id}:upper`, ts, combat.actionSeq, "runLower", (legs.back ? -1 : 1) * RUN_TIMESCALE * Math.min(1.5, Math.max(0.72, pace / PLAYER.walkSpeed)), 0, fade);
      } else if (isHandStrike(ability) && !s.grounded && !(ability.kind === "melee" && ability.leap) && ability.anim.hips !== "clamp") {
        playLayered(`${ability.id}:upper`, ts, combat.actionSeq, "fallLower", 1); // airborne: the strike on the upper body, the legs hanging loose
      } else if (isHandStrike(ability) && stepping) {
        // A lunge: the legs step while the strike plays. Running steps for a
        // lunge forward or a slip sideways, walking backward for a retreat.
        const back = ability.kind === "melee" && ability.stepSpeed < 0;
        const moving = combat.phase === "windup";
        playLayered(`${ability.id}:upper`, ts, combat.actionSeq, !moving ? "idleLower" : back ? "walkLower" : "runLower", back ? -1.3 : 0.95);
      } else {
        // Drawn moving one way; mirrored when she moves the other way.
        const id = ability.mirrorWhen && combat.strafeSign === ability.mirrorWhen ? `${ability.id}:mirror` : ability.id;
        play(id, ts, 0, fade, combat.actionSeq);
      }
    } else if (vortex.alive || combat.waveRide) {
      // Riding the water spout (or her tidal wave): standing on it in her fighting stance.
      play("fightIdle");
    } else if (combat.flightOn && kit.traits.levitate) {
      // Levitating: calm and upright when hovering, flying level and head first at speed.
      play(s.soaring ? "fly" : "idle", 1, 0, 0.3);
    } else if (combat.flightOn) {
      // Upright and calm, legs straight over the jets (the lean is in Player.tsx).
      play("idle");
    } else if (s.braking && !s.grounded) {
      // Slowing a fall: both hands thrown up, then driven down at the ground and
      // held there, pumping a little as they push the air (or the fire) down; the
      // legs hang in the falling pose.
      playLayered("brakeUpper", BRAKE_PUSH.speed, -1, "fallLower", 1, BRAKE_PUSH.from);
      const up = actions.current.brakeUpper;
      if (up && up.time > BRAKE_PUSH.hold) up.time = BRAKE_PUSH.hold - 0.05 * (0.5 + 0.5 * Math.sin(now * 7));
    } else if (!s.grounded) {
      const sinceAirJump = gameNow() - s.airJumpAt;
      if (s.airJumpAt > 0) {
        // The double jump: a front flip off the burst of wind, then the falling pose.
        if (sinceAirJump < ((AIR_FLIP.to - AIR_FLIP.from) / AIR_FLIP.speed) * 1000) {
          play("airFlip", AIR_FLIP.speed, AIR_FLIP.from, 0.06, Math.floor(s.airJumpAt));
        } else {
          play("fall", 1, 0, 0.25);
        }
      } else if (s.vy > 0.5) {
        // Start at the push-off and fit the clip's rise to the physics rise.
        const rise = Math.max(0.1, jumpWindow.apex - jumpWindow.start);
        play("jump", Math.min(3, Math.max(0.8, rise / RISE_SECONDS)), jumpWindow.start);
      } else {
        play("fall");
      }
    } else if (justLanded) {
      const land = kit.clips?.land;
      play("land", land?.speed ?? LAND_TIMESCALE, land?.start ?? 0);
    } else if (
      current.current === "land" &&
      now - landedAt.current < (s.moving ? LAND_MIN_SECONDS : LAND_MAX_SECONDS)
    ) {
      // Landing still playing: hold it a moment, shorter if the player runs off.
    } else if (gameNow() < clipTail.current && (!s.moving || s.speed < 0.5)) {
      // The move is over but its clip is not (a cartwheel, a spinning kick):
      // let it finish rather than snapping back to the stance mid-motion.
      // Moving or attacking again cuts it short, so combos stay quick.
    } else if (
      process.env.NODE_ENV !== "production"
      && s.sidestepTrial
      && actions.current.fightIdleUpper
      && actions.current.stepGroundedLower
    ) {
      // Step 1.9: one-shot grounded left step under the fight-idle guard (natural speed).
      const trial = s.sidestepTrial;
      const lower = actions.current.stepGroundedLower;
      lower.setLoop(THREE.LoopOnce, 1);
      lower.clampWhenFinished = true;
      playLayered("fightIdleUpper", 1, trial.seq, "stepGroundedLower", 1);
    } else if (process.env.NODE_ENV !== "production" && (window as unknown as { __sidestepCompare?: string }).__sidestepCompare) {
      // Dev-only A/B/C harness for the grounded bake (Step 1.8E).
      const mode = (window as unknown as { __sidestepCompare: string }).__sidestepCompare;
      const groundedModes = new Set(["stepGrounded", "stepGroundedRaw", "stepGroundedCapsule"]);
      if (groundedModes.has(mode) && compareMode.current !== mode) groundedSeq.current += 1;
      compareMode.current = mode;
      if (mode === "idle") play("fightIdle");
      else if (mode === "stepFull" && actions.current.stepLeft) play("stepLeft", SIDE_STEP_TIMESCALE, 0, 0.15, 11);
      else if (mode === "layered" && actions.current.fightIdleUpper && actions.current.stepLeftLower) {
        playLayered("fightIdleUpper", 1, 12, "stepLeftLower", SIDE_STEP_TIMESCALE);
      } else if (mode === "stepGroundedRaw" && actions.current.stepGroundedRaw) {
        const a = actions.current.stepGroundedRaw;
        a.setLoop(THREE.LoopOnce, 1);
        a.clampWhenFinished = true;
        play("stepGroundedRaw", 1, 0, 0.12, groundedSeq.current);
      } else if ((mode === "stepGrounded" || mode === "stepGroundedCapsule") && actions.current.stepGrounded) {
        const a = actions.current.stepGrounded;
        if (mode === "stepGroundedCapsule") {
          a.setLoop(THREE.LoopRepeat, 3);
          a.clampWhenFinished = true;
        } else {
          a.setLoop(THREE.LoopOnce, 1);
          a.clampWhenFinished = true;
        }
        play("stepGrounded", 1, 0, 0.12, groundedSeq.current);
      } else play("fightIdle");
      // Keep capsule sync clock fresh every frame for mode C (authored hips curve, not linear).
      if (mode === "stepGroundedCapsule" && groundedHipsCurve.current) {
        const curve = groundedHipsCurve.current;
        (window as unknown as {
          __sidestepCapsule?: {
            duration: number;
            cycles: number;
            stride: number;
            deltaAt: (t: number) => number;
          };
        }).__sidestepCapsule = {
          duration: curve.duration,
          cycles: 3,
          stride: curve.stride,
          deltaAt: curve.deltaAt,
        };
      }
    } else if (s.mode === "footwork" && s.footwork && kit.footwork) {
      // Footwork in the style's own steps (the ginga), timed to the pace she moves at.
      const side = s.footwork === "sideLeft" || s.footwork === "sideRight";
      const name = s.footwork === "forward" ? "footForward" : s.footwork === "back" ? "footBack" : "footSide";
      const feelFade = moveFeelBlendSeconds();
      // (timed to the pace she really moves at, so the feet do not slide)
      const paceK = Math.max(0.6, s.pace / kit.footwork.speed);
      play(name, (side ? 1.3 : Math.max(0.8, kit.footwork.speed / 1.1)) * paceK, 0, feelFade ?? 0.25);
    } else if (
      KAEL_SIDESTEPS_LIVE
      && s.mode === "footwork"
      && (s.footwork === "sideLeft" || s.footwork === "sideRight")
      && kit.sideSteps
      && actions.current.fightIdleUpper
      && actions.current.stepLeftLower
      && actions.current.stepRightLower
    ) {
      // Kael's own left and right steps under the fighting stance. Forward and back stay on the walk.
      const lower = s.footwork === "sideLeft" ? "stepLeftLower" : "stepRightLower";
      playLayered("fightIdleUpper", 1, 3, lower, SIDE_STEP_TIMESCALE);
    } else if (
      process.env.NODE_ENV !== "production"
      && c32CompareUsesCombatRunLeft()
      && s.mode === "footwork"
      && s.footwork === "sideLeft"
      && actions.current.combatRunLeftC32
    ) {
      // C32 left (dev): the Mixamo step's own guard matches its legs, so it plays full body.
      // Layered modes only with __c32FullBody=false:
      //   __c32HipsFromIdle=true — legs-only under fightIdleGuard
      //   otherwise — hips+legs under fightIdleUpper
      const fullBody = (window as unknown as { __c32FullBody?: boolean }).__c32FullBody !== false;
      const hipsFromIdle = (window as unknown as { __c32HipsFromIdle?: boolean }).__c32HipsFromIdle === true;
      const rate = c32SidestepTimescale("left", s.speed);
      if (fullBody) {
        playSideStep("combatRunLeftC32", "combatRunLeftC32Sprint", s.sprinting, rate);
      } else if (hipsFromIdle && actions.current.fightIdleGuard && actions.current.combatRunLeftC32Legs) {
        const legs = c32DurationFixEnabled() || !actions.current.combatRunLeftC32LegsRaw
          ? "combatRunLeftC32Legs"
          : "combatRunLeftC32LegsRaw";
        playLayered("fightIdleGuard", 1, 5, legs, rate);
      } else if (actions.current.fightIdleUpper && actions.current.combatRunLeftC32Lower) {
        const lower = c32DurationFixEnabled() || !actions.current.combatRunLeftC32LowerRaw
          ? "combatRunLeftC32Lower"
          : "combatRunLeftC32LowerRaw";
        playLayered("fightIdleUpper", 1, 5, lower, rate);
      }
    } else if (
      process.env.NODE_ENV !== "production"
      && c32CompareUsesCombatRunRight()
      && s.mode === "footwork"
      && s.footwork === "sideRight"
      && (actions.current.combatRunRightC32 || actions.current.combatRunRightC32Lower)
    ) {
      const fullBody = (window as unknown as { __c32FullBody?: boolean }).__c32FullBody !== false;
      const hipsFromIdle = (window as unknown as { __c32HipsFromIdle?: boolean }).__c32HipsFromIdle === true;
      const rate = c32SidestepTimescale("right", s.speed);
      if (fullBody && actions.current.combatRunRightC32) {
        playSideStep("combatRunRightC32", "combatRunRightC32Sprint", s.sprinting, rate);
      } else if (hipsFromIdle && actions.current.fightIdleGuard && actions.current.combatRunRightC32Legs) {
        playLayered("fightIdleGuard", 1, 5, "combatRunRightC32Legs", rate);
      } else if (actions.current.fightIdleUpper && actions.current.combatRunRightC32Lower) {
        playLayered("fightIdleUpper", 1, 5, "combatRunRightC32Lower", rate);
      }
    } else if (
      process.env.NODE_ENV !== "production"
      && strafeCompareUsesContinuousLeft()
      && s.mode === "footwork"
      && s.footwork === "sideLeft"
      && actions.current.fightIdleUpper
      && actions.current.strafeLeftContinuousLower
    ) {
      // Phase 2B A/B: continuous A_fast left strafe under fight-idle guard (KAEL_SIDESTEPS_LIVE stays off).
      playLayered("fightIdleUpper", 1, 4, "strafeLeftContinuousLower", strafeCompareLeftTimescale());
    } else if (
      process.env.NODE_ENV !== "production"
      && c32CompareUsesCombatRunLeft()
      && s.mode === "footwork"
      && (s.footwork === "forward" || s.footwork === "back")
      && actions.current.combatAdvance
    ) {
      // Dev B: the Mixamo forward step, full body. Sprint plays the calmer copy, picked up mid-step.
      const back = s.footwork === "back";
      const sprintClip = actions.current.combatAdvanceSprint;
      const sprinting = s.sprinting && !!sprintClip;
      const next = sprinting ? "combatAdvanceSprint" : "combatAdvance";
      const other = sprinting ? "combatAdvance" : "combatAdvanceSprint";
      const from = current.current === other ? actions.current[other] : null;
      const dur = actions.current[next]!.getClip().duration;
      const startAt = from && sprintClip ? c32ForwardSwitchTime(sprintClip.getClip(), from.time, sprinting) : back ? dur : 0;
      play(next, back ? -c32ForwardTimescale(s.speed) : c32ForwardTimescale(s.speed), startAt, 0.1, back ? 7 : 8);
    } else if (s.mode === "footwork" && s.footwork) {
      // No step clips for this way: the shared walk, reversed when she gives ground.
      // Standing keeps the stance. A fighter without sideSteps still strafes on the walk.
      // Step 1.11: A/B use a shorter fade (~0.10 s); Control/off keep 0.25 s.
      const back = s.footwork === "back";
      const walk = actions.current.walk;
      const feelFade = moveFeelBlendSeconds();
      // (the walk is timed to the pace it really moves at, so the feet keep up with the body)
      const walkK = WALK_FOOTWORK_SCALE * Math.max(0.6, s.pace / STANCE_STEP_SPEED);
      // Squared up, the guard stays up: the fighting stance on the upper body, the walk only in the legs.
      if (actions.current.fightIdleUpper && actions.current.walkLower) playLayered("fightIdleUpper", 1, back ? 11 : 12, "walkLower", back ? -walkK : walkK);
      else play("walk", back ? -walkK : walkK, back ? walk?.getClip().duration ?? 0 : 0, feelFade ?? 0.25, back ? 1 : 2);
    } else if (!s.moving || s.speed < 0.5) {
      play("fightIdle");
    } else {
      play("run", s.sprinting ? SPRINT_TIMESCALE : RUN_TIMESCALE);
    }

    if (hands) resetHands(hands);
    // Hit pause: the pose holds (both fighters, for a moment, when a blow lands; not in a knockout's fall).
    // A bend worked standing holds the whole body too; on the run, the legs go on under it.
    const held = tNow < combat.hitstopUntil || (tNow < combat.bendHeldUntil && !striding);
    const step = held && !combat.down ? 0 : delta;
    if (inertia.current) undoInertia(inertia.current);
    if (twist.current) undoTwist(twist.current);
    m.update(step);
    // (the run's place in its step, whichever of its two clips is playing)
    const running = extra.current && extra.current === actions.current.runLower ? extra.current : current.current === "run" ? actions.current.run : null;
    if (running) runTime.current = running.time;
    // On the run: the hips turn the way the legs go, the torso stays with the strike.
    if (!striding) stride.current.on = false;
    else if (twist.current && ability) {
      const aim = hipsAims.get(ability.id), upper = actions.current[`${ability.id}:upper`];
      if (aim && upper) {
        aim(upper.time, _aim);
        applyTwist(twist.current, stride.current.turn, _aim);
      }
    }
    // Publish striking-limb world pose after the mixer update (shared contact / Step 2B).
    // Bone name comes from ability.limb — never hardcoded to a character's skeleton.
    if (ability?.limb && combat.actionId === ability.id) {
      const bone = bones.get(ability.limb.bone);
      if (bone) {
        bone.getWorldPosition(_world);
        const prev = limbPrev.current;
        const same = prev && prev.bone === ability.limb.bone && prev.seq === combat.actionSeq;
        publishLimbPose(fighterId, {
          abilityId: ability.id,
          actionSeq: combat.actionSeq,
          bone: ability.limb.bone,
          x: _world.x,
          y: _world.y,
          z: _world.z,
          prevX: same ? prev!.x : _world.x,
          prevY: same ? prev!.y : _world.y,
          prevZ: same ? prev!.z : _world.z,
          sampledAt: tNow,
        });
        limbPrev.current = { bone: ability.limb.bone, x: _world.x, y: _world.y, z: _world.z, seq: combat.actionSeq };
      }
    }
    // The change of animation melts in (paused with the hit pause, like the clip).
    // (whoever was struck is caught already folding from the blow: most of that change at once, before the freeze)
    const caught = combat.hitSeq !== flashSeq.current && (held || combat.down);
    if (inertia.current) applyInertia(inertia.current, step, caught ? IMPACT.melted : 0);
    // Hit flash: whoever is hit flashes white for an instant (in real time: slow motion must not hold it).
    if (combat.hitSeq !== flashSeq.current) {
      flashSeq.current = combat.hitSeq;
      flashAt.current = playNow();
    }
    // ...and shudders where they stand while the blow is frozen (a last blow holds the whole fight still instead: moments.ts).
    if (combat.struck && combat.frozenAt !== shaking.current.at) {
      shaking.current = { at: combat.frozenAt, since: playNow(), ms: combat.down ? KO.freezeMs : combat.frozenMs };
    }
    const thrown = shudder(playNow() - shaking.current.since, shaking.current.ms);
    const stand = body.current, off = thrown !== 0 && lessMotion() ? 0 : thrown;
    if (stand?.parent && (off !== 0 || stand.position.x !== 0 || stand.position.z !== 0)) {
      _world.set(combat.knockDirX * off, 0, combat.knockDirZ * off).applyQuaternion(stand.parent.getWorldQuaternion(_turn).invert());
      stand.position.set(_world.x, offsetY + _world.y, _world.z);
    }
    const flash = Math.max(0, 1 - (playNow() - flashAt.current) / HIT_FLASH_MS);
    if (flash > 0 || flashOn.current) {
      for (const mat of flashMats) mat.emissive.setScalar(flash * 0.55);
      flashOn.current = flash > 0;
    }
    if (rim.current) {
      rim.current.uRim.value = easeRim(rim.current.uRim.value, combat.down ? 0 : rimStrength(combat, ability, tNow), delta);
      rim.current.uRimTime.value = tNow / 1000;
    }
    // Hands: a fist for punches and for fire and earth fighters, relaxed and open for palms
    // (unless the clip moves the fingers itself).
    if (hands) applyHands(hands, handClosure(kit, ability), delta, !!current.current && fingerClips.has(current.current));
    if (process.env.NODE_ENV !== "production" && fighter.human) {
      (window as unknown as { __model?: THREE.Object3D }).__model = object;
      // Development only: which clip is playing and how far through it, for test scripts.
      const a = current.current ? actions.current[current.current] : undefined;
      const lower = extra.current;
      const lowerName = lower ? Object.entries(actions.current).find(([, act]) => act === lower)?.[0] ?? null : null;
      (window as unknown as { __anim?: unknown }).__anim = a
        ? {
          name: current.current,
          lower: lowerName,
          t: +a.time.toFixed(3),
          dur: +a.getClip().duration.toFixed(3),
          ts: +a.timeScale.toFixed(2),
          lowerT: lower ? +lower.time.toFixed(3) : null,
          lowerDur: lower ? +lower.getClip().duration.toFixed(3) : null,
          lowerTs: lower ? +lower.timeScale.toFixed(2) : null,
          action: combat.actionId,
          phase: combat.phase,
        }
        : null;
      // Foot slide while Kael sidesteps: how far each foot skates on the ground
      // while it is the planted one (the lower of the two), against capsule travel.
      const win = window as unknown as {
        __slide?: {
          way: string;
          left: number;
          right: number;
          capsule: number;
          samples: number;
        };
        __slideReset?: (way: string) => void;
      };
      if (!win.__slideReset) {
        win.__slideReset = (way: string) => {
          win.__slide = { way, left: 0, right: 0, capsule: 0, samples: 0 };
          (object as unknown as { __slidePrev?: Record<string, THREE.Vector3> }).__slidePrev = undefined;
        };
      }
      const side = s.mode === "footwork" && (s.footwork === "sideLeft" || s.footwork === "sideRight") ? s.footwork : null;
      const slideLower = lowerName?.startsWith("step")
        || lowerName === "combatRunLeftC32Lower"
        || lowerName === "combatRunLeftC32LowerRaw"
        || lowerName === "combatRunRightC32Lower";
      if (side && slideLower) {
        if (!win.__slide || win.__slide.way !== side) win.__slideReset(side);
        const left = object.getObjectByName("mixamorigLeftFoot");
        const right = object.getObjectByName("mixamorigRightFoot");
        const hips = object.getObjectByName("mixamorigHips");
        if (left && right && hips && step > 0) {
          const prev = { __slidePrev: slidePrev.get(object) };
          const nowL = left.getWorldPosition(new THREE.Vector3());
          const nowR = right.getWorldPosition(new THREE.Vector3());
          const nowH = hips.getWorldPosition(new THREE.Vector3());
          if (prev.__slidePrev) {
            const dL = nowL.clone().setY(0).distanceTo(prev.__slidePrev.L.clone().setY(0));
            const dR = nowR.clone().setY(0).distanceTo(prev.__slidePrev.R.clone().setY(0));
            const dH = nowH.clone().setY(0).distanceTo(prev.__slidePrev.H.clone().setY(0));
            // The lower foot is the plant. Its ground travel is the slide.
            if (nowL.y <= nowR.y) win.__slide!.left += dL;
            else win.__slide!.right += dR;
            win.__slide!.capsule += dH;
            win.__slide!.samples += 1;
          }
          slidePrev.set(object, { L: nowL, R: nowR, H: nowH });
        }
      }
    }

    // Wrapped fists: sized to the body each frame (a fist about 7% of the height long, set along the hand).
    for (const f of fistsRef.current ?? []) {
      f.bone.getWorldScale(_hand2);
      const k = 1 / (_hand2.x || 1);
      f.mesh.scale.set(FIST_SIZE.width * k, FIST_SIZE.length * k, FIST_SIZE.depth * k);
      f.mesh.position.set(0, FIST_SIZE.length * 0.42 * k, 0);
    }

    // Stone armour: grown in while worn, the plates crumbling off as it wears, and bursting when it shatters.
    const armour = armourRef.current;
    if (armour) {
      const tNow2 = gameNow();
      const on = combat.guardMode === "armor";
      armourGrow.current += ((on ? 1 : 0) - armourGrow.current) * Math.min(1, (on ? 12 : 20) * delta);
      const burst = combat.armorBrokenAt !== armourBroken.current;
      if (burst) armourBroken.current = combat.armorBrokenAt;
      const n = armour.plates.length;
      armour.plates.forEach((pl, i) => {
        // (plates go one by one as the armour wears, the last at the very end)
        const keep = on && combat.guard > (i / n) * 0.85;
        const was = pl.mesh.visible;
        pl.mesh.visible = armourGrow.current > 0.05 && (keep || (!on && !burst && armourGrow.current > 0.3));
        if ((was && !pl.mesh.visible) || (burst && was)) {
          pl.mesh.getWorldPosition(_world);
          for (let k = 0; k < (burst ? 5 : 3); k++) {
            spawnSpark(tNow2, _world.x, _world.y, _world.z, (Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 6, 0.07, 500);
          }
          if (burst) dust(tNow2, _world.x, _world.y, _world.z, 3, 0.4);
        }
        if (pl.mesh.visible) {
          pl.bone.getWorldScale(_hand2);
          pl.mesh.scale.setScalar((pl.size * armourGrow.current) / (_hand2.x || 1));
        }
      });
    }

    // Flight: swing both arms out to the sides (blended in and out smoothly).
    flightBlend.current += ((combat.flightOn && !s.soaring ? 1 : 0) - flightBlend.current) * Math.min(1, 9 * delta);
    if (flightBlend.current > 0.01) {
      for (const [name, rest] of armRest) {
        bones.get(name)?.quaternion.slerp(rest, ARM_SPREAD * flightBlend.current);
      }
    }

    // Fireballs leave from the limb that is striking (a hand, or a foot for a kick).
    const muzzleLimb = ability?.limb;
    const muzzleBone = bones.get(muzzleLimb ? muzzleLimb.bone : "mixamorigRightHand");
    if (muzzleBone) {
      muzzleBone.getWorldPosition(_world);
      // A two-handed move releases from midway between the hands.
      const other = muzzleLimb?.also ? bones.get(muzzleLimb.also) : undefined;
      if (other) {
        other.getWorldPosition(_hand2);
        _world.add(_hand2).multiplyScalar(0.5);
      }
      combat.muzzleX = _world.x;
      combat.muzzleY = _world.y;
      combat.muzzleZ = _world.z;
    }

    // Each foot, as it comes down (heard: see footfall.ts). In the air there is nothing to come down on.
    const stage = object.parent?.parent;
    if (stage && s.grounded) {
      const ground = stage.getWorldPosition(_hand2).y - CAPSULE_HEIGHT / 2;
      for (const [name, foot] of feet.current) {
        const bone = bones.get(name);
        if (!bone) continue;
        bone.getWorldPosition(_world);
        const hard = followFoot(foot, _world.y - ground, gameNow(), delta);
        if (hard > 0 && !combat.down) emitFootfall({ id: fighterId, x: _world.x, z: _world.z, hard });
      }
    } else for (const [, foot] of feet.current) footInAir(foot, gameNow());

    // Ember Jet: fire streams backward from his hands and feet.
    if (ability?.kind === "dash" && gameNow() < combat.dashUntil) {
      const t = gameNow();
      // Off the ground, a dash kicks up drawn dust behind it and leaves more at its heels.
      const at = s.grounded ? fighter.body.current?.translation() : undefined;
      if (at) {
        const feet = at.y - (PLAYER.halfHeight + PLAYER.radius);
        const kickOff = dashDust.current.seq !== combat.actionSeq;
        if (kickOff || t - dashDust.current.at > SMOKE.dash.trailEveryMs) {
          (kickOff ? dashSmoke : heelSmoke)(t, at.x, feet, at.z, combat.dashDirX, combat.dashDirZ);
          dashDust.current = { seq: combat.actionSeq, at: t };
        }
      }
      for (const [name, size, rate] of [["mixamorigLeftFoot", 0.55, 1], ["mixamorigRightFoot", 0.55, 1], ["mixamorigLeftHand", 0.4, 0.6], ["mixamorigRightHand", 0.4, 0.6]] as const) {
        const bone = bones.get(name);
        if (!bone) continue;
        if (Math.random() > rate) continue;
        bone.getWorldPosition(_world);
        const speed = 7 + Math.random() * 3;
        // (an earth bender's dash is the dust off the ground, above, and chips of stone)
        if (kit.element !== "earth") spawnJet(
          t, _world.x, _world.y, _world.z,
          -combat.dashDirX * speed + (Math.random() - 0.5) * 1.6,
          -combat.dashDirY * speed + (Math.random() - 0.5) * 1.6,
          -combat.dashDirZ * speed + (Math.random() - 0.5) * 1.6,
          size * (0.8 + Math.random() * 0.4), 240 + Math.random() * 140,
        );
        if (Math.random() < 0.4) {
          spawnSpark(t, _world.x, _world.y, _world.z, -combat.dashDirX * 9 + (Math.random() - 0.5) * 3, -combat.dashDirY * 9 + Math.random() * 2, -combat.dashDirZ * 9 + (Math.random() - 0.5) * 3, 0.09, 450);
        }
      }
    }

    // Fire flight: thrusters. Each foot has a big jet, each hand a smaller one, all
    // burning along the body's own axis: straight down when he hovers upright,
    // trailing behind when he leans into a movement. A boost doubles them and
    // points them back along the burst.
    if (combat.flightOn && kit.traits.levitate) {
      // Levitation: no jets. Wind spirals round her body, and streams off her when she flies fast.
      const t = gameNow();
      const hips = bones.get("mixamorigHips");
      if (hips) {
        hips.getWorldPosition(_world);
        // No jets, no trails: only now and then a faint wisp of wind stirring round her legs.
        if (!s.soaring && Math.random() < 0.25) {
          const a = t * 0.004 + Math.random() * Math.PI * 2;
          const r = 0.5 + Math.random() * 0.2;
          spawnJet(t, _world.x + Math.cos(a) * r, _world.y - 0.7 + Math.random() * 0.5, _world.z + Math.sin(a) * r, -Math.sin(a) * 1.6, 0.3, Math.cos(a) * 1.6, 0.18, 260);
        }
      }
    } else if (combat.flightOn || gameNow() < combat.boostUntil) {
      const t = gameNow();
      const boosting = t < combat.boostUntil;
      const pitch = combat.bodyPitch;
      const fx = Math.sin(combat.bodyYaw);
      const fz = Math.cos(combat.bodyYaw);
      // The body's "down" direction, or straight back along a boost.
      const ax = boosting ? -combat.boostDirX : -fx * Math.sin(pitch);
      const ay = boosting ? -combat.boostDirY : -Math.cos(pitch);
      const az = boosting ? -combat.boostDirZ : -fz * Math.sin(pitch);
      const reps = boosting ? 3 : 1;
      for (const [name, size, rate] of [
        ["mixamorigLeftFoot", 0.6, 1], ["mixamorigRightFoot", 0.6, 1],
        ["mixamorigLeftHand", 0.36, 0.7], ["mixamorigRightHand", 0.36, 0.7],
      ] as const) {
        const bone = bones.get(name);
        if (!bone) continue;
        bone.getWorldPosition(_world);
        for (let r = 0; r < reps; r++) {
          if (Math.random() > rate) continue;
          const speed = (boosting ? 15 : 9) + Math.random() * 4;
          const w = boosting ? 1.8 : 1.3; // how fast the cone widens
          spawnJet(
            t, _world.x + ax * 0.05, _world.y + ay * 0.05, _world.z + az * 0.05,
            ax * speed + (Math.random() - 0.5) * w, ay * speed + (Math.random() - 0.5) * w, az * speed + (Math.random() - 0.5) * w,
            size * (0.85 + Math.random() * 0.35) * (boosting ? 1.35 : 1), (boosting ? 320 : 280) + Math.random() * 140,
          );
        }
        if (Math.random() < (boosting ? 0.8 : 0.35)) {
          spawnSpark(t, _world.x, _world.y, _world.z, ax * 7 + (Math.random() - 0.5) * 4, ay * 7 + (Math.random() - 0.5) * 4, az * 7 + (Math.random() - 0.5) * 4, 0.08, 480);
        }
      }
    }

    // Slowing a fall: the element blasts straight down from both hands (fire for
    // a fire bender, wind for an air bender: the look follows the fighter).
    if (s.braking) {
      const t = gameNow();
      const air = kit.element === "air";
      for (const name of ["mixamorigLeftHand", "mixamorigRightHand"]) {
        const b = bones.get(name);
        if (!b) continue;
        b.getWorldPosition(_world);
        // Air: a thick downdraft of wind from each palm, spreading as it goes; fire: a jet of flame.
        for (let r = 0; r < (air ? 4 : 2); r++) {
          spawnJet(t, _world.x, _world.y - 0.05, _world.z,
            (Math.random() - 0.5) * (air ? 2.4 : 1.4), -9 - Math.random() * 4, (Math.random() - 0.5) * (air ? 2.4 : 1.4),
            air ? 0.8 + Math.random() * 0.35 : 0.42, air ? 420 + Math.random() * 200 : 260 + Math.random() * 120);
        }
      }
      // Air: a ring of wind pulses out under her feet as she pushes off the air.
      if (air && t - brakeRing.current > 220) {
        brakeRing.current = t;
        const hips = bones.get("mixamorigHips");
        if (hips) {
          hips.getWorldPosition(_world);
          spawnShockwave(t, _world.x, _world.y - 1.1, _world.z, 1.4, 360);
        }
      }
    }

    // Cartwheel (water): her hands do not reach the ground, so a block of ice
    // rises under each hand as it plants, and she cartwheels off it.
    if (waterLook && ability?.anim && ability.id.includes("cartwheel")) {
      const cw = cartwheel.current;
      if (cw.seq !== combat.actionSeq) { cw.seq = combat.actionSeq; cw.planted.clear(); cw.lastY.clear(); cw.under.clear(); }
      const t = ability.anim.start + ((gameNow() - combat.actionStartedAt) / 1000) * cutTimeScale(ability);
      const root = object.parent?.parent;
      if (root && t > 0.95 && t < 1.85) {
        root.getWorldPosition(_hand2);
        const ground = _hand2.y - CAPSULE_HEIGHT / 2;
        for (const name of ["mixamorigLeftHand", "mixamorigRightHand"]) {
          const b = bones.get(name);
          if (!b) continue;
          b.getWorldPosition(_world);
          // A planted hand keeps its block under it (she is still travelling) until it lifts off.
          const held = cw.under.get(name);
          if (held) {
            if (gameNow() - held.at < 320 && _world.y - ground < held.h + 0.2) {
              held.shell.x = _world.x;
              held.shell.z = _world.z;
            } else {
              cw.under.delete(name);
            }
          }
          if (cw.planted.has(name)) continue;
          const prev = cw.lastY.get(name);
          cw.lastY.set(name, _world.y);
          const h = _world.y - ground;
          // The hand has just passed its lowest point, near the ground: plant it on ice.
          if (prev !== undefined && _world.y > prev && h > 0.05 && h < 1.0) {
            cw.planted.add(name);
            const shell = spawnIceShell(gameNow(), _world.x, ground + h / 2 + 0.15, _world.z, Math.max(0.12, h / 2.5), 900);
            cw.under.set(name, { shell, at: gameNow(), h });
          }
        }
      }
    }

    // Imbued (a bend): the element burns (or runs) on both hands and both feet while it lasts.
    if (gameNow() < combat.imbueUntil) {
      for (const name of ["mixamorigRightHand", "mixamorigLeftHand", "mixamorigRightFoot", "mixamorigLeftFoot"]) {
        const bone = bones.get(name);
        if (!bone) continue;
        bone.getWorldPosition(_world);
        emitLimbFlame(gameNow(), _world.x, _world.y, _world.z, 0.32);
      }
    }

    // An ultimate: ribbons of seafoam (Frozen Tide) or of flame (Ashen Tempest) stream off both
    // hands, and off the foot of a kick, from the first of each wind-up until its blow has landed.
    const ribbon = waterLook ? RIBBON_LOOK.seafoam : kit.element === "fire" ? RIBBON_LOOK.flame : null;
    if (ribbon !== null && combat.specialActive && ability?.kind === "melee" && gameNow() - combat.actionStartedAt < ability.windupMs + ability.activeMs + ULTIMATE_RIBBON.afterMs) {
      for (const name of ULTIMATE_RIBBON.bones) {
        const kicking = name === ability.limb?.bone;
        if (name.endsWith("Foot") && !kicking) continue;
        const bone = bones.get(name);
        if (!bone) continue;
        bone.getWorldPosition(_world);
        pushRibbon(`ultimate:${fighterId}:${name}`, gameNow(), _world.x, _world.y, _world.z, kicking ? ULTIMATE_RIBBON.striking : ULTIMATE_RIBBON.width, ribbon);
      }
    }

    // The element lives on the striking limb: coiled there through the gather,
    // then trailing off it as the strike lands (the burst thrown off along the
    // aim is made where the strike fires: see CombatSystem's fire).
    if (ability?.limb && ability.kind !== "dash") {
      const elapsed = moveElapsed(combat, tNow);
      const gatherUntil = strikeStartsAt(cutTimeScale(ability), ability.windupMs, kit.feel?.weight ?? 1, ownTimingMs(ability));
      const to = ability.windupMs + ability.activeMs + 160;
      const limb = ability.limb;
      strike.current ??= createStrikeSlash();
      followStrike(strike.current, bones, ability, gameNow(), elapsed, gatherUntil, { id: fighterId, seq: combat.actionSeq, aimX: combat.aimDirX, aimZ: combat.aimDirZ });
      if (elapsed >= ability.windupMs * 0.08 && elapsed <= to) {
        const gathering = elapsed < gatherUntil;
        for (const name of limb.also ? [limb.bone, limb.also] : [limb.bone]) {
          const bone = bones.get(name);
          if (!bone) continue;
          bone.getWorldPosition(_world);
          if (gathering) {
            if (Math.random() < 0.65) coilOnLimb(gameNow(), _world.x, _world.y, _world.z, combat.aimDirX, combat.aimDirY, combat.aimDirZ, limb.size);
          } else if (waterLook) {
            // Water: the held stream does the lashing (WaterEffects); the limb only sheds spray.
            emitLimbFlame(gameNow(), _world.x, _world.y, _world.z, limb.size * 0.7);
          } else {
            emitLimbFlame(gameNow(), _world.x, _world.y, _world.z, limb.size);
            emitLimbFlame(gameNow(), _world.x, _world.y, _world.z, limb.size * 0.8);
          }
        }
      }
    }

    // Step 2A (dev): sample left-hand jab vs body-centred hit sphere vs hurtbox.
    // Step 2A probe: Kael jab measurements only. Bone comes from ability.limb config.
    if (process.env.NODE_ENV !== "production" && fighter.human && ability?.id === "fire_jab" && ability.kind === "melee" && ability.limb) {
      const fistBone = bones.get(ability.limb.bone);
      const hipsBone = bones.get("mixamorigHips");
      const body = fighter.body.current?.translation();
      if (fistBone && hipsBone && body) {
        fistBone.getWorldPosition(_world);
        const fist = { x: _world.x, y: _world.y, z: _world.z };
        hipsBone.getWorldPosition(_hand2);
        const hurtId = humanInput.lockTarget;
        const hurtT = hurtId ? getTarget(hurtId) : null;
        const hurt = hurtT?.isAlive()
          ? { id: hurtT.id, center: hurtT.center(), radius: hurtT.radius }
          : null;
        sampleJabContact({
          abilityId: ability.id,
          windupMs: ability.windupMs,
          activeMs: ability.activeMs,
          range: ability.range,
          hitRadius: ability.radius,
          limbBone: ability.limb?.bone ?? null,
          elapsedMs: gameNow() - combat.actionStartedAt,
          fist,
          hips: { x: _hand2.x, y: _hand2.y, z: _hand2.z },
          body: { x: body.x, y: body.y, z: body.z },
          aimX: combat.aimDirX,
          aimZ: combat.aimDirZ,
          muzzle: { x: combat.muzzleX, y: combat.muzzleY, z: combat.muzzleZ },
          hurt,
        });
      }
    }
  });

  return (
    <group ref={body} position={[0, offsetY, 0]} scale={scale}>
      <primitive object={object} />
      <FighterOutlines key={quality} model={object} scale={scale} quality={quality} />
    </group>
  );
}
