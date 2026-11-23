"use client";

import { lazy, Suspense, useEffect } from "react";
import * as THREE from "three";
import { loadCharacter } from "./data/kitStore";
import { allFighters } from "./fighters/fighter";
import { attachInput, humanInput } from "./input/input";
import { getMatch, matchActions, useMatch } from "./match/matchStore";
import type { MatchState } from "./match/matchStore";
import type { ArenaId } from "./world/arenas";
import { CharacterSelect } from "@/components/ui/CharacterSelect";
import { OnlineLobby } from "@/components/ui/OnlineLobby";
import { getNet } from "./net/net";
import { iceWalls, particles, projectiles, spawnIceWall, spawnTechnique, techniques } from "./combat/effectsState";
import { CombatHud } from "@/components/ui/CombatHud";
import { MatchHud } from "@/components/ui/MatchHud";
import { PauseOverlay } from "@/components/ui/PauseOverlay";
import { TitleScreen } from "@/components/ui/TitleScreen";
import { AccountScreen } from "@/components/ui/AccountScreen";
import { CharacterCreator } from "@/components/ui/CharacterCreator";
import { ProgressScreen } from "@/components/ui/ProgressScreen";
import { TutorialPanel } from "@/components/ui/TutorialPanel";
import { StoryScreen } from "@/components/ui/StoryScreen";
import { StoryOverlay } from "@/components/ui/StoryOverlay";
import { useGameAudio } from "./audio/useGameAudio";
import { deleteFighter, startFighterSaves } from "./custom/customSaves";
import { FEATURES } from "./features";
import { accountActions, getAccount } from "./account/account";
import { myFighters } from "./custom/customRegistry";
import { loadArenaCode } from "./arenaCode";
import { getProgress, progressActions, startProgressSaves } from "./progress/progressStore";

// The fight's 3D scene and physics engine, loaded apart from the menus (see arenaCode.ts).
const ArenaCanvas = lazy(loadArenaCode);

/** The game: the title screen, character select, and a fight or training in an arena. */
export default function GameCanvas() {
  const match = useMatch();
  useEffect(() => attachInput(), []);
  // Sound: the music by screen, the rounds' drums, menu clicks (and the fight's own, see AudioDirector).
  useGameAudio();
  // The player's own fighters, from their account (or this browser for a guest).
  useEffect(() => {
    if (FEATURES.customFighters) startFighterSaves();
  }, []);
  // The player's levels, mastery and challenges (from their account, or this browser for a guest).
  useEffect(() => startProgressSaves(), []);

  // The pointer locked to the canvas means playing; released (Esc) means paused.
  useEffect(() => {
    const onChange = () => matchActions.setLocked(document.pointerLockElement !== null);
    document.addEventListener("pointerlockchange", onChange);
    return () => document.removeEventListener("pointerlockchange", onChange);
  }, []);

  // Links for testing: ?character=<id> (?cpu=, ?arena=, ?difficulty=) and ?mode=training|versus start straight away.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const p1 = q.get("character");
    const cpu = q.get("cpu");
    const arena = q.get("arena") as ArenaId | null;
    const difficulty = q.get("difficulty") as MatchState["setup"]["difficulty"] | null;
    matchActions.setSetup({ ...(p1 ? { p1 } : {}), ...(cpu ? { cpu } : {}), ...(arena ? { arena } : {}), ...(difficulty ? { difficulty } : {}) });
    const mode = q.get("mode");
    if (mode === "training") void matchActions.startTraining();
    else if (mode === "versus") void matchActions.startVersus();
    if (process.env.NODE_ENV !== "production") {
      const w = window as unknown as Record<string, unknown>;
      w.__loadCharacter = loadCharacter;
      w.__match = { get: getMatch, actions: matchActions, fighters: allFighters };
      // Step 1.9 playtest helpers (dev only).
      w.__sidestepTrial = {
        queue: () => { humanInput.sidestepTrialQueued = true; },
        lock: (id: string) => { humanInput.lockTarget = id; },
      };
      // Phase 2B continuous strafe A/B/C compare (dev only).
      w.__input = humanInput;
      void import("./debug/strafeCompare").then((m) => {
        m.installStrafeCompareWindow();
        const runHold = async (mode: "A" | "B" | "C", holdMs: number) => {
          m.installStrafeCompareWindow();
          (window as unknown as { __strafeCompare?: string }).__strafeCompare = mode;
          humanInput.lockTarget = "dummy-1";
          humanInput.keys.clear();
          humanInput.keys.add("KeyA");
          const t0 = performance.now();
          await new Promise<void>((resolve) => {
            const tick = () => {
              if (performance.now() - t0 >= holdMs) resolve();
              else requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
          });
          humanInput.keys.delete("KeyA");
          // brief settle for stopMs
          await new Promise((r) => setTimeout(r, 400));
          return (window as unknown as { __strafeMetrics?: unknown }).__strafeMetrics ?? null;
        };
        (window as unknown as { __strafePlaytest?: { runHold: typeof runHold } }).__strafePlaytest = { runHold };
      });
      // Step 1.11 movement-feel Control/A/B (dev only, Kael locked-on).
      void import("./debug/moveFeel").then(async (m) => {
        m.installMoveFeelWindow();
        const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
        const { getTarget } = await import("./combat/targets");
        const placeNearDummy = (distanceM = 3.5) => {
          const p1 = allFighters().find((f) => f.human);
          const body = p1?.body.current;
          const t = getTarget("dummy-1");
          if (!body || !t) return false;
          const c = t.center();
          body.setLinvel({ x: 0, y: 0, z: 0 }, true);
          body.setTranslation({ x: c.x, y: 0.85, z: c.z - distanceM }, true);
          humanInput.lockTarget = "dummy-1";
          humanInput.yaw = Math.PI;
          return true;
        };
        const runFeel = async (mode: "Control" | "A" | "B", holdMs: number) => {
          (window as unknown as { __strafeCompare?: string }).__strafeCompare = "";
          (window as unknown as { __moveFeel?: string }).__moveFeel = mode;
          placeNearDummy(3.5);
          humanInput.keys.clear();
          humanInput.keys.add("KeyA");
          await sleep(Math.min(1000, holdMs));
          const at1s = { ...(window as unknown as { __moveFeelMetrics?: object }).__moveFeelMetrics };
          if (holdMs > 1000) await sleep(holdMs - 1000);
          const during = { ...(window as unknown as { __moveFeelMetrics?: object }).__moveFeelMetrics };
          humanInput.keys.delete("KeyA");
          await sleep(400);
          const after = { ...(window as unknown as { __moveFeelMetrics?: object }).__moveFeelMetrics };
          return { at1s, during, after };
        };
        const runReverse = async (mode: "Control" | "A" | "B") => {
          (window as unknown as { __strafeCompare?: string }).__strafeCompare = "";
          (window as unknown as { __moveFeel?: string }).__moveFeel = mode;
          placeNearDummy(3.5);
          humanInput.keys.clear();
          humanInput.keys.add("KeyA");
          await sleep(600);
          humanInput.keys.delete("KeyA");
          humanInput.keys.add("KeyD");
          await sleep(500);
          const reverse = { ...(window as unknown as { __moveFeelMetrics?: object }).__moveFeelMetrics };
          humanInput.keys.clear();
          return { reverse };
        };
        /**
         * Collision burst test: drive into fixed dummy-1 collider, hold, then back off.
         * (TestCourse obstacles are not mounted in the training arena.)
         * Lock-on camera owns yaw; from south of the dummy, KeyW walks into it.
         */
        const runWall = async (mode: "Control" | "A" | "B") => {
          (window as unknown as { __strafeCompare?: string }).__strafeCompare = "";
          (window as unknown as { __moveFeel?: string }).__moveFeel = mode;
          const p1 = allFighters().find((f) => f.human);
          const body = p1?.body.current;
          if (!body) return { error: "no body" };
          const t = getTarget("dummy-1");
          if (!t) return { error: "no dummy" };
          const c = t.center();
          body.setLinvel({ x: 0, y: 0, z: 0 }, true);
          body.setTranslation({ x: c.x, y: 0.85, z: c.z - 2.2 }, true);
          humanInput.lockTarget = "dummy-1";
          humanInput.keys.clear();
          await sleep(120);
          humanInput.keys.add("KeyW");
          await sleep(900);
          const intoWall = { ...(window as unknown as { __moveFeelMetrics?: object }).__moveFeelMetrics };
          const posBlocked = body.translation();
          humanInput.keys.delete("KeyW");
          humanInput.keys.add("KeyS");
          await sleep(500);
          const afterClear = { ...(window as unknown as { __moveFeelMetrics?: object }).__moveFeelMetrics };
          const posFree = body.translation();
          humanInput.keys.clear();
          await sleep(200);
          return {
            intoWall,
            afterClear,
            posBlocked: { x: +posBlocked.x.toFixed(3), z: +posBlocked.z.toFixed(3) },
            posFree: { x: +posFree.x.toFixed(3), z: +posFree.z.toFixed(3) },
          };
        };
        (window as unknown as {
          __moveFeelPlaytest?: {
            runHold: typeof runFeel;
            runReverse: typeof runReverse;
            runWall: typeof runWall;
            placeNearDummy: typeof placeNearDummy;
          };
        }).__moveFeelPlaytest = { runHold: runFeel, runReverse, runWall, placeNearDummy };
      });
      // Step 1.14 Phase 2C — C32 combat-run left vs walk-as-strafe at moveFeel A (dev only).
      void import("./debug/c32Compare").then(async (m) => {
        m.installC32CompareWindow();
        const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
        const enableFeel = () => {
          (window as unknown as { __strafeCompare?: string }).__strafeCompare = "";
          (window as unknown as { __moveFeel?: string }).__moveFeel = "A";
          (window as unknown as { __recoveryFeel?: string }).__recoveryFeel = "A";
        };
        const place = () => {
          const pt = (window as unknown as {
            __moveFeelPlaytest?: { placeNearDummy?: (d?: number) => boolean };
          }).__moveFeelPlaytest;
          return pt?.placeNearDummy?.(3.5) ?? false;
        };
        const snapFeel = () => {
          const feel = (window as unknown as { __moveFeelMetrics?: object }).__moveFeelMetrics;
          const anim = (window as unknown as { __anim?: object | null }).__anim;
          return {
            feel: feel ? { ...feel } : null,
            anim: anim ? { ...anim } : null,
          };
        };
        const runHold = async (mode: "A" | "B", holdMs = 1500, side: "left" | "right" = "left") => {
          enableFeel();
          (window as unknown as { __c32Compare?: string }).__c32Compare = mode;
          place();
          humanInput.lockTarget = "dummy-1";
          humanInput.keys.clear();
          await sleep(100);
          const key = side === "right" ? "KeyD" : "KeyA";
          humanInput.keys.add(key);
          await sleep(Math.min(400, holdMs));
          const early = snapFeel();
          if (holdMs > 400) await sleep(holdMs - 400);
          const during = snapFeel();
          humanInput.keys.clear();
          await sleep(350);
          const after = snapFeel();
          return { mode, side, early, during, after };
        };
        const runScenario = async (
          mode: "A" | "B",
          scenario: string,
          side: "left" | "right" = "left",
        ) => {
          enableFeel();
          (window as unknown as { __c32Compare?: string }).__c32Compare = mode;
          place();
          humanInput.lockTarget = "dummy-1";
          humanInput.keys.clear();
          humanInput.attackHeld = false;
          humanInput.heavyHeld = false;
          const samples: object[] = [];
          const push = () => samples.push(snapFeel());
          const key = side === "right" ? "KeyD" : "KeyA";
          const tapLight = async () => {
            humanInput.attackQueued = true;
            humanInput.attackHeld = true;
            await sleep(30);
            humanInput.attackHeld = false;
          };
          const waitIdle = async (maxMs = 2000) => {
            const t0 = performance.now();
            while (performance.now() - t0 < maxMs) {
              const mv = (window as unknown as { __move?: { attack?: string | null } }).__move;
              if (mv && !mv.attack) return true;
              await sleep(25);
            }
            return false;
          };
          if (scenario === "sustained") {
            humanInput.keys.add(key);
            await sleep(1200); push();
          } else if (scenario === "start-stop-restart") {
            humanInput.keys.add(key); await sleep(400); push();
            humanInput.keys.clear(); await sleep(250); push();
            humanInput.keys.add(key); await sleep(400); push();
          } else if (scenario === "jab-strafe") {
            await tapLight(); await waitIdle();
            humanInput.keys.add(key); await sleep(500); push();
          } else if (scenario === "jab-cross-strafe") {
            await tapLight(); await sleep(280); await tapLight(); await waitIdle(2500);
            humanInput.keys.add(key); await sleep(500); push();
          } else if (scenario === "strafe-attack") {
            humanInput.keys.add(key); await sleep(350); push();
            await tapLight(); await waitIdle(); push();
          } else if (scenario === "strafe-idle") {
            humanInput.keys.add(key); await sleep(500); push();
            humanInput.keys.clear(); await sleep(400); push();
          } else if (scenario === "left-right-reversal") {
            humanInput.keys.add("KeyA"); await sleep(500); push();
            humanInput.keys.clear(); humanInput.keys.add("KeyD"); await sleep(500); push();
          } else if (scenario === "right-left-reversal") {
            humanInput.keys.add("KeyD"); await sleep(500); push();
            humanInput.keys.clear(); humanInput.keys.add("KeyA"); await sleep(500); push();
          } else {
            humanInput.keys.add(key); await sleep(600); push();
          }
          humanInput.keys.clear();
          humanInput.attackHeld = false;
          return { mode, scenario, side, samples, final: snapFeel() };
        };
        /** Phase 2D: sample loop wraps, slide, and seam continuity for raw vs trimmed C32. */
        const runDurationValidate = async (durationFix: boolean, holdMs = 3200) => {
          enableFeel();
          (window as unknown as { __c32Compare?: string }).__c32Compare = "B";
          (window as unknown as { __c32DurationFix?: boolean }).__c32DurationFix = durationFix;
          place();
          humanInput.lockTarget = "dummy-1";
          humanInput.keys.clear();
          await sleep(120);
          const slideReset = (window as unknown as { __slideReset?: (w: string) => void }).__slideReset;
          slideReset?.("sideLeft");
          humanInput.keys.add("KeyA");
          await sleep(250);
          const wraps: number[] = [];
          const seamPose: { t: number; dL: number; dR: number }[] = [];
          let lastT = -1;
          let wrapT0 = performance.now();
          const feet = () => {
            const model = (window as unknown as { __model?: THREE.Object3D }).__model;
            if (!model) return null;
            const L = model.getObjectByName("mixamorigLeftFoot");
            const R = model.getObjectByName("mixamorigRightFoot");
            if (!L || !R) return null;
            const a = new THREE.Vector3();
            const b = new THREE.Vector3();
            L.getWorldPosition(a);
            R.getWorldPosition(b);
            return { L: a, R: b };
          };
          let prevFeet: { L: THREE.Vector3; R: THREE.Vector3 } | null = null;
          let prevLowerT: number | null = null;
          const tEnd = performance.now() + holdMs;
          while (performance.now() < tEnd) {
            const anim = (window as unknown as {
              __anim?: { lower: string | null; lowerT: number | null; lowerDur: number | null; lowerTs: number | null };
            }).__anim;
            const lt = anim?.lowerT;
            const dur = anim?.lowerDur ?? 0;
            if (lt != null && lastT >= 0 && lt < lastT - 0.05) {
              wraps.push(+(performance.now() - wrapT0).toFixed(1));
              wrapT0 = performance.now();
              const now = feet();
              if (now && prevFeet && prevLowerT != null && dur > 0) {
                seamPose.push({
                  t: +lt.toFixed(4),
                  dL: +now.L.clone().setY(0).distanceTo(prevFeet.L.clone().setY(0)).toFixed(4),
                  dR: +now.R.clone().setY(0).distanceTo(prevFeet.R.clone().setY(0)).toFixed(4),
                });
              }
            }
            const nowF = feet();
            if (nowF) prevFeet = { L: nowF.L.clone(), R: nowF.R.clone() };
            prevLowerT = lt ?? null;
            lastT = lt ?? lastT;
            await sleep(16);
          }
          const during = snapFeel();
          const slide = (window as unknown as { __slide?: object }).__slide
            ? { ...(window as unknown as { __slide: object }).__slide }
            : null;
          humanInput.keys.clear();
          await sleep(300);
          const after = snapFeel();
          const timing = (window as unknown as { __c32ClipTiming?: object }).__c32ClipTiming ?? null;
          const meanWrap = wraps.length
            ? wraps.reduce((a, b) => a + b, 0) / wraps.length
            : null;
          return {
            durationFix,
            timing,
            animDuring: during.anim,
            feelDuring: during.feel,
            after,
            slide,
            wrapsMs: wraps,
            meanWrapMs: meanWrap != null ? +meanWrap.toFixed(1) : null,
            effectiveLoopS: meanWrap != null ? +(meanWrap / 1000).toFixed(4) : null,
            seamSamples: seamPose.slice(0, 12),
            holdMs,
          };
        };
        /** Step 1.16 Phase 1 — sample feet/hips/vel around L↔R clip switches (investigation only). */
        const runReversalInvestigate = async (kind: string) => {
          enableFeel();
          (window as unknown as { __c32Compare?: string }).__c32Compare = "B";
          (window as unknown as { __c32DurationFix?: boolean }).__c32DurationFix = true;
          const nearDummy = kind.startsWith("near-");
          const baseKind = nearDummy ? kind.slice("near-".length) : kind;
          const pt = (window as unknown as {
            __moveFeelPlaytest?: { placeNearDummy?: (d?: number) => boolean };
          }).__moveFeelPlaytest;
          pt?.placeNearDummy?.(nearDummy ? 1.6 : 3.5);
          // Lian: lock onto the CPU fighter if present; else dummy.
          const fighters = allFighters();
          const cpu = fighters.find((f) => !f.human);
          // Targets register as `fighter:${id}` (see Player.tsx registerTarget).
          const lockId = kind.startsWith("lian-") && cpu ? `fighter:${cpu.id}` : "dummy-1";
          humanInput.lockTarget = lockId;
          humanInput.keys.clear();
          humanInput.attackHeld = false;
          humanInput.heavyHeld = false;
          await sleep(120);

          type Sample = {
            t: number;
            keys: string[];
            footwork: string | null;
            cmd: number | null;
            phys: number | null;
            latCmd: number | null;
            latPhys: number | null;
            facing: number | null;
            reverseMs: number | null;
            lower: string | null;
            lowerT: number | null;
            lowerDur: number | null;
            upper: string | null;
            attack: string | null;
            L: number[] | null;
            R: number[] | null;
            H: number[] | null;
            sepLR: number | null;
          };
          const samples: Sample[] = [];
          const keyEvents: { t: number; keys: string[] }[] = [];
          const feet = () => {
            const model = (window as unknown as { __model?: THREE.Object3D }).__model;
            if (!model) return { L: null, R: null, H: null };
            const L = model.getObjectByName("mixamorigLeftFoot");
            const R = model.getObjectByName("mixamorigRightFoot");
            const H = model.getObjectByName("mixamorigHips");
            const a = new THREE.Vector3();
            const b = new THREE.Vector3();
            const c = new THREE.Vector3();
            L?.getWorldPosition(a);
            R?.getWorldPosition(b);
            H?.getWorldPosition(c);
            return {
              L: L ? [+a.x.toFixed(4), +a.y.toFixed(4), +a.z.toFixed(4)] : null,
              R: R ? [+b.x.toFixed(4), +b.y.toFixed(4), +b.z.toFixed(4)] : null,
              H: H ? [+c.x.toFixed(4), +c.y.toFixed(4), +c.z.toFixed(4)] : null,
            };
          };
          const lateral = () => {
            const p1 = allFighters().find((f) => f.human);
            const rb = p1?.body.current;
            if (!rb) return { latCmd: null as number | null, latPhys: null as number | null };
            const yaw = humanInput.yaw;
            // +D / camera-right axis — same basis as Player footwork side step.
            const rx = Math.cos(yaw);
            const rz = -Math.sin(yaw);
            const v = rb.linvel();
            // Between frames linvel ≈ last commanded horiz (Rapier may damp slightly).
            const latPhys = +(v.x * rx + v.z * rz).toFixed(3);
            const feel = (window as unknown as { __moveFeelMetrics?: { commandedSpeed?: number } }).__moveFeelMetrics;
            const k = humanInput.keys;
            const sign = (k.has("KeyD") ? 1 : 0) - (k.has("KeyA") ? 1 : 0);
            // Steady-state signed cmd; mid-reverse prefer latPhys (see reversals analysis).
            const latCmd = feel?.commandedSpeed != null && sign !== 0
              ? +(sign * feel.commandedSpeed).toFixed(3)
              : latPhys;
            return { latCmd, latPhys };
          };
          const push = () => {
            const feel = (window as unknown as {
              __moveFeelMetrics?: {
                commandedSpeed?: number;
                physicsSpeed?: number;
                facingDot?: number;
                reverseMs?: number;
                footwork?: string | null;
              };
            }).__moveFeelMetrics;
            const anim = (window as unknown as {
              __anim?: {
                lower: string | null;
                lowerT: number | null;
                lowerDur: number | null;
                name?: string | null;
              };
            }).__anim;
            const mv = (window as unknown as { __move?: { attack?: string | null } }).__move;
            const f = feet();
            const lat = lateral();
            const sep = f.L && f.R
              ? +Math.hypot(f.L[0] - f.R[0], f.L[2] - f.R[2]).toFixed(4)
              : null;
            samples.push({
              t: +performance.now().toFixed(1),
              keys: [...humanInput.keys],
              footwork: feel?.footwork ?? null,
              cmd: feel?.commandedSpeed ?? null,
              phys: feel?.physicsSpeed ?? null,
              latCmd: lat.latCmd,
              latPhys: lat.latPhys,
              facing: feel?.facingDot ?? null,
              reverseMs: feel?.reverseMs ?? null,
              lower: anim?.lower ?? null,
              lowerT: anim?.lowerT ?? null,
              lowerDur: anim?.lowerDur ?? null,
              upper: anim?.name ?? null,
              attack: mv?.attack ?? null,
              L: f.L,
              R: f.R,
              H: f.H,
              sepLR: sep,
            });
          };
          const setKeys = (codes: string[]) => {
            humanInput.keys.clear();
            for (const c of codes) humanInput.keys.add(c);
            keyEvents.push({ t: +performance.now().toFixed(1), keys: [...codes] });
          };
          const tapLight = async () => {
            humanInput.attackQueued = true;
            humanInput.attackHeld = true;
            await sleep(30);
            humanInput.attackHeld = false;
          };
          const waitIdle = async (maxMs = 2200) => {
            const t0 = performance.now();
            while (performance.now() - t0 < maxMs) {
              const mv = (window as unknown as { __move?: { attack?: string | null } }).__move;
              if (mv && !mv.attack) return true;
              await sleep(25);
            }
            return false;
          };
          const poll = async (ms: number, every = 8) => {
            const tEnd = performance.now() + ms;
            while (performance.now() < tEnd) {
              push();
              await sleep(every);
            }
          };

          const k = baseKind.startsWith("lian-") ? baseKind.slice("lian-".length) : baseKind;
          if (k === "L-R") {
            setKeys(["KeyA"]); await poll(450);
            setKeys(["KeyD"]); await poll(500);
          } else if (k === "R-L") {
            setKeys(["KeyD"]); await poll(450);
            setKeys(["KeyA"]); await poll(500);
          } else if (k === "L-R-L") {
            setKeys(["KeyA"]); await poll(400);
            setKeys(["KeyD"]); await poll(400);
            setKeys(["KeyA"]); await poll(400);
          } else if (k === "rapid-AD") {
            for (let i = 0; i < 6; i++) {
              setKeys([i % 2 === 0 ? "KeyA" : "KeyD"]);
              await poll(120);
            }
          } else if (k === "L-stop-R") {
            setKeys(["KeyA"]); await poll(400);
            setKeys([]); await poll(300);
            setKeys(["KeyD"]); await poll(450);
          } else if (k === "R-stop-L") {
            setKeys(["KeyD"]); await poll(400);
            setKeys([]); await poll(300);
            setKeys(["KeyA"]); await poll(450);
          } else if (k === "L-jab-R") {
            setKeys(["KeyA"]); await poll(300);
            setKeys([]);
            await tapLight(); await waitIdle();
            setKeys(["KeyD"]); await poll(450);
          } else if (k === "R-cross-L") {
            setKeys(["KeyD"]); await poll(300);
            setKeys([]);
            await tapLight(); await sleep(280); await tapLight(); await waitIdle(2500);
            setKeys(["KeyA"]); await poll(450);
          } else {
            setKeys(["KeyA"]); await poll(400);
            setKeys(["KeyD"]); await poll(400);
          }
          setKeys([]);
          await sleep(200);
          push();

          const t0 = samples[0]?.t ?? 0;
          // Clip switches + foot/hip jumps at the sample boundary.
          const switches: object[] = [];
          for (let i = 1; i < samples.length; i++) {
            const a = samples[i - 1];
            const b = samples[i];
            if (a.lower !== b.lower && a.lower && b.lower) {
              const dL = a.L && b.L ? +Math.hypot(a.L[0] - b.L[0], a.L[2] - b.L[2]).toFixed(4) : null;
              const dR = a.R && b.R ? +Math.hypot(a.R[0] - b.R[0], a.R[2] - b.R[2]).toFixed(4) : null;
              const dLy = a.L && b.L ? +(b.L[1] - a.L[1]).toFixed(4) : null;
              const dRy = a.R && b.R ? +(b.R[1] - a.R[1]).toFixed(4) : null;
              const dH = a.H && b.H ? +Math.hypot(a.H[0] - b.H[0], a.H[2] - b.H[2]).toFixed(4) : null;
              const dHy = a.H && b.H ? +(b.H[1] - a.H[1]).toFixed(4) : null;
              // Foot drift over ~inertia window after switch (~204 ms).
              const winEnd = b.t + 210;
              let maxFootL = 0;
              let maxFootR = 0;
              let maxPelvisY = 0;
              let contactDriftL = 0;
              let contactDriftR = 0;
              for (let j = i; j < samples.length && samples[j].t <= winEnd; j++) {
                const s = samples[j];
                if (!s.L || !b.L || !s.R || !b.R || !s.H || !b.H) continue;
                const fl = Math.hypot(s.L[0] - b.L[0], s.L[2] - b.L[2]);
                const fr = Math.hypot(s.R[0] - b.R[0], s.R[2] - b.R[2]);
                maxFootL = Math.max(maxFootL, fl);
                maxFootR = Math.max(maxFootR, fr);
                maxPelvisY = Math.max(maxPelvisY, Math.abs(s.H[1] - b.H[1]));
                // Contact-window: low foot (y < 0.12) should not skate far in world XZ.
                if (s.L[1] < 0.12) contactDriftL = Math.max(contactDriftL, fl);
                if (s.R[1] < 0.12) contactDriftR = Math.max(contactDriftR, fr);
              }
              // Expected capsule travel in dt (sidestep speed * dt) — jumps well above this + gait are teleports.
              const dt = Math.max(0.001, (b.t - a.t) / 1000);
              const expectedTravel = m.C32_SIDE_SPEED * dt;
              const teleportSuspect =
                (dL != null && dL > expectedTravel + 0.08) ||
                (dR != null && dR > expectedTravel + 0.08);
              switches.push({
                atMs: +(b.t - t0).toFixed(1),
                from: a.lower,
                to: b.lower,
                fromPhase: a.lowerT,
                toPhase: b.lowerT,
                fromDur: a.lowerDur,
                toDur: b.lowerDur,
                dtSampleMs: +(b.t - a.t).toFixed(1),
                expectedTravel_m: +expectedTravel.toFixed(4),
                footJumpL_m: dL,
                footJumpR_m: dR,
                footJumpLy_m: dLy,
                footJumpRy_m: dRy,
                hipsJumpXZ_m: dH,
                hipsJumpY_m: dHy,
                inertiaWinMaxFootL_m: +maxFootL.toFixed(4),
                inertiaWinMaxFootR_m: +maxFootR.toFixed(4),
                inertiaWinMaxPelvisY_m: +maxPelvisY.toFixed(4),
                contactDriftL_m: +contactDriftL.toFixed(4),
                contactDriftR_m: +contactDriftR.toFixed(4),
                teleportSuspect,
                cmdBefore: a.cmd,
                cmdAfter: b.cmd,
                physBefore: a.phys,
                physAfter: b.phys,
                latCmdBefore: a.latCmd,
                latCmdAfter: b.latCmd,
                latPhysBefore: a.latPhys,
                latPhysAfter: b.latPhys,
                sepBefore: a.sepLR,
                sepAfter: b.sepLR,
                upperBefore: a.upper,
                upperAfter: b.upper,
                attackAtSwitch: b.attack,
              });
            }
          }

          // Key-flip → commanded / physics lateral reverse timings.
          const reversals: object[] = [];
          for (let e = 1; e < keyEvents.length; e++) {
            const prev = keyEvents[e - 1];
            const cur = keyEvents[e];
            const prevSign = (prev.keys.includes("KeyD") ? 1 : 0) - (prev.keys.includes("KeyA") ? 1 : 0);
            const curSign = (cur.keys.includes("KeyD") ? 1 : 0) - (cur.keys.includes("KeyA") ? 1 : 0);
            if (prevSign === 0 || curSign === 0 || prevSign === curSign) continue;
            const after = samples.filter((s) => s.t >= cur.t);
            let cmdZeroMs: number | null = null;
            let cmd90Ms: number | null = null;
            let physZeroMs: number | null = null;
            let phys90Ms: number | null = null;
            for (const s of after) {
              const dt = s.t - cur.t;
              if (s.latCmd != null) {
                if (cmdZeroMs == null && Math.sign(s.latCmd) !== prevSign) cmdZeroMs = +dt.toFixed(1);
                if (cmd90Ms == null && s.latCmd * curSign >= m.C32_SIDE_SPEED * 0.9) cmd90Ms = +dt.toFixed(1);
              }
              if (s.latPhys != null) {
                if (physZeroMs == null && Math.sign(s.latPhys) !== prevSign && Math.abs(s.latPhys) > 0.05) {
                  physZeroMs = +dt.toFixed(1);
                }
                if (phys90Ms == null && s.latPhys * curSign >= m.C32_SIDE_SPEED * 0.9) phys90Ms = +dt.toFixed(1);
              }
            }
            const feelRev = after.find((s) => s.reverseMs != null && s.reverseMs >= 0)?.reverseMs ?? null;
            reversals.push({
              atMs: +(cur.t - t0).toFixed(1),
              fromKeys: prev.keys,
              toKeys: cur.keys,
              cmdZeroCrossingMs: cmdZeroMs,
              cmdTo90Ms: cmd90Ms,
              physZeroCrossingMs: physZeroMs,
              physTo90Ms: phys90Ms,
              feelReverseMs: feelRev,
            });
          }

          const feel = (window as unknown as { __moveFeelMetrics?: object }).__moveFeelMetrics;
          return {
            kind,
            lockId,
            nearDummy,
            sampleCount: samples.length,
            keyEvents: keyEvents.map((e) => ({ ...e, atMs: +(e.t - t0).toFixed(1) })),
            switches,
            reversals,
            feelFinal: feel ? { ...feel } : null,
            blendNotes: {
              moveFeelBlendS: 0.1,
              layeredInertiaFromAttackFadeS: 0.12,
              layeredInertiaEffectiveS: Math.min(0.3, Math.max(0.1, 0.12 * 1.7)),
              lowerClipSwap: "hard reset/play (no mixer crossFadeTo)",
              note: "MOVE_FEEL_BLEND_S applies to walk play(); C32 L↔R uses playLayered hard swap + inertia melt",
            },
          };
        };
        (window as unknown as {
          __c32Playtest?: {
            enableFeel: typeof enableFeel;
            runHold: typeof runHold;
            runScenario: typeof runScenario;
            runDurationValidate: typeof runDurationValidate;
            runReversalInvestigate: typeof runReversalInvestigate;
          };
        }).__c32Playtest = {
          enableFeel, runHold, runScenario, runDurationValidate, runReversalInvestigate,
        };
      });
      // Step 1.12 recovery-footwork Control/A/B (dev only, Kael; pairs with __moveFeel=A).
      void import("./debug/recoveryFeel").then(async (m) => {
        m.installRecoveryFeelWindow();
        const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
        const snap = () => ({
          move: (window as unknown as { __move?: object }).__move
            ? { ...(window as unknown as { __move: object }).__move }
            : null,
          rec: (window as unknown as { __recoveryFeelMetrics?: object }).__recoveryFeelMetrics
            ? { ...(window as unknown as { __recoveryFeelMetrics: object }).__recoveryFeelMetrics }
            : null,
        });
        const place = () => {
          const pt = (window as unknown as {
            __moveFeelPlaytest?: { placeNearDummy?: (d?: number) => boolean };
          }).__moveFeelPlaytest;
          return pt?.placeNearDummy?.(2.4) ?? false;
        };
        const runAttackReturn = async (
          mode: "Control" | "A" | "B",
          opts: { holdAttack?: boolean; secondAttack?: boolean; moveKey?: "KeyA" | "KeyD"; waitMs?: number } = {},
        ) => {
          (window as unknown as { __strafeCompare?: string }).__strafeCompare = "";
          (window as unknown as { __moveFeel?: string }).__moveFeel = "A"; // preferred 3.2 m/s feel
          (window as unknown as { __recoveryFeel?: string }).__recoveryFeel = mode;
          place();
          humanInput.keys.clear();
          humanInput.attackHeld = false;
          humanInput.heavyHeld = false;
          await sleep(80);
          // Hold strafe before/during/after so time-to-move is measurable immediately when unlock allows.
          humanInput.keys.add(opts.moveKey ?? "KeyA");
          humanInput.attackQueued = true;
          if (opts.holdAttack) humanInput.attackHeld = true;
          await sleep(80);
          if (!opts.holdAttack) humanInput.attackHeld = false;
          // Wait through jab (~550ms) + margin; optional second press for cross.
          await sleep(opts.secondAttack ? 320 : 200);
          if (opts.secondAttack) {
            humanInput.attackQueued = true;
            humanInput.attackHeld = true;
            await sleep(40);
            if (!opts.holdAttack) humanInput.attackHeld = false;
          }
          const samples: object[] = [];
          const until = performance.now() + (opts.waitMs ?? 1200);
          while (performance.now() < until) {
            samples.push(snap());
            await sleep(50);
          }
          if (opts.holdAttack) humanInput.attackHeld = false;
          humanInput.keys.clear();
          await sleep(100);
          const final = snap();
          return { mode, samples, final };
        };
        (window as unknown as {
          __recoveryFeelPlaytest?: { runAttackReturn: typeof runAttackReturn };
        }).__recoveryFeelPlaytest = { runAttackReturn };

        // Step 1.13 — combined Move Feel A + Recovery Feel A flow validation.
        const enableCombined = () => {
          (window as unknown as { __strafeCompare?: string }).__strafeCompare = "";
          (window as unknown as { __moveFeel?: string }).__moveFeel = "A";
          (window as unknown as { __recoveryFeel?: string }).__recoveryFeel = "A";
        };
        const waitIdle = async (maxMs = 2000) => {
          const t0 = performance.now();
          while (performance.now() - t0 < maxMs) {
            const mv = (window as unknown as { __move?: { attack?: string | null } }).__move;
            if (mv && !mv.attack) return true;
            await sleep(25);
          }
          return false;
        };
        const runCombinedFlow = async (scenario: string) => {
          enableCombined();
          place();
          humanInput.lockTarget = "dummy-1";
          humanInput.keys.clear();
          humanInput.attackHeld = false;
          humanInput.heavyHeld = false;
          const samples: object[] = [];
          const push = () => samples.push(snap());

          const tapLight = async () => {
            humanInput.attackQueued = true;
            humanInput.attackHeld = true;
            await sleep(30);
            humanInput.attackHeld = false;
          };

          if (scenario === "jab-strafe") {
            await tapLight();
            await waitIdle();
            humanInput.keys.add("KeyA");
            await sleep(80); push();
            await sleep(400); push();
          } else if (scenario === "jab-cross-reposition") {
            await tapLight();
            await sleep(280);
            await tapLight();
            await waitIdle(2500);
            humanInput.keys.add("KeyD");
            await sleep(80); push();
            await sleep(400); push();
          } else if (scenario === "kick-reposition") {
            await tapLight(); await sleep(260);
            await tapLight(); await sleep(260);
            await tapLight();
            await waitIdle(3000);
            humanInput.keys.add("KeyA");
            await sleep(80); push();
            await sleep(400); push();
          } else if (scenario === "stop-reverse") {
            await tapLight();
            await waitIdle();
            humanInput.keys.add("KeyA");
            await sleep(350); push();
            humanInput.keys.clear();
            await sleep(200); push();
            humanInput.keys.add("KeyD");
            await sleep(350); push();
          } else if (scenario === "late-combo") {
            await tapLight();
            await waitIdle();
            // ~400 ms into the 450 ms combo window
            await sleep(400);
            await tapLight();
            await sleep(200); push();
            await waitIdle(2000); push();
          } else {
            await tapLight();
            await waitIdle();
            humanInput.keys.add("KeyA");
            await sleep(200); push();
          }

          humanInput.keys.clear();
          humanInput.attackHeld = false;
          const feel = (window as unknown as { __moveFeelMetrics?: object }).__moveFeelMetrics;
          return {
            scenario,
            moveFeel: (window as unknown as { __moveFeel?: string }).__moveFeel,
            recoveryFeel: (window as unknown as { __recoveryFeel?: string }).__recoveryFeel,
            samples,
            feel: feel ? { ...feel } : null,
            final: snap(),
          };
        };
        (window as unknown as {
          __combinedFlowPlaytest?: { enable: typeof enableCombined; run: typeof runCombinedFlow };
        }).__combinedFlowPlaytest = { enable: enableCombined, run: runCombinedFlow };
      });
      // Step 2A/2B jab contact probe + A/B harness (dev only).
      void import("./debug/jabContactProbe").then(async (m) => {
        m.installJabProbeWindow();
        const compare = await import("./debug/jabContactCompare");
        compare.installJabContactCompareWindow();
        const { getTarget } = await import("./combat/targets");
        const placeNear = (targetId: string, distanceM: number) => {
          const p1 = allFighters().find((f) => f.human);
          const body = p1?.body.current;
          const t = getTarget(targetId);
          if (!body || !t) return false;
          const c = t.center();
          body.setLinvel({ x: 0, y: 0, z: 0 }, true);
          body.setTranslation({ x: c.x, y: 0.85, z: c.z - distanceM }, true);
          humanInput.lockTarget = targetId;
          humanInput.yaw = Math.PI; // face +Z toward dummy-1's usual placement
          return true;
        };
        const queueJab = () => { humanInput.attackQueued = true; };
        const w2 = window as unknown as {
          __jabProbe?: Record<string, unknown>;
          __jabContact?: Record<string, unknown>;
        };
        if (w2.__jabProbe) {
          w2.__jabProbe.queueJab = queueJab;
          w2.__jabProbe.placeNear = placeNear;
        }
        if (w2.__jabContact) {
          w2.__jabContact.queueJab = queueJab;
          w2.__jabContact.placeNear = placeNear;
        }
      });
      w.__net = { get: getNet };
      w.__projectiles = projectiles;
      w.__particles = particles;
      w.__fx = { spawnIceWall, iceWalls, techniques, spawnTechnique };
      w.__account = { get: getAccount, actions: accountActions, fighters: myFighters, deleteFighter };
      w.__progress = { get: getProgress, actions: progressActions };
      void import("./audio/audio").then((a) => { w.__audio = { get: a.audio, volumes: a.getVolumes }; });
    }
  }, []);

  const inArena = match.screen === "versus" || match.screen === "training";
  return (
    <div className="fixed inset-0 bg-[#0b0d12]">
      {inArena && (
        // (the fight's code is normally loaded by now, with the fighters; if not, the loading screen stays up for it)
        <Suspense fallback={<LoadingScreen progress={null} />}>
          <ArenaCanvas key={match.matchKey} match={match} />
        </Suspense>
      )}
      {match.screen === "title" && <TitleScreen />}
      {match.screen === "select" && <CharacterSelect />}
      {match.screen === "online" && <OnlineLobby />}
      {match.screen === "creator" && FEATURES.customFighters && <CharacterCreator />}
      {match.screen === "account" && FEATURES.accounts && <AccountScreen />}
      {match.screen === "progress" && <ProgressScreen />}
      {match.screen === "story" && <StoryScreen />}
      {match.screen === "loading" && <LoadingScreen progress={match.loadProgress} />}
      {inArena && (match.screen === "versus" && match.phase === "scene" ? (
        // A story scene: the fight's HUD gives way to the scene (letterbox, portraits, lines).
        <StoryOverlay />
      ) : (
        <>
          <CombatHud showName={match.screen === "training" && !match.tutorial} />
          {match.screen === "training" && match.tutorial && <TutorialPanel />}
          {match.screen === "versus" && <MatchHud />}
          <PauseOverlay />
        </>
      ))}
    </div>
  );
}

/** "Entering the arena", and how much of the fighters' models and moves has arrived. */
function LoadingScreen({ progress }: { progress: MatchState["loadProgress"] }) {
  const pct = progress && progress.total ? (100 * progress.done) / progress.total : 0;
  return (
    <div className="absolute inset-0 grid place-items-center">
      <div className="flex w-64 flex-col items-center gap-4">
        <p className="text-sm tracking-[0.3em] text-white/70 uppercase">Entering the arena…</p>
        <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
          <div className="h-full bg-amber-300/80 transition-[width] duration-200" style={{ width: `${pct}%` }} />
        </div>
      </div>
    </div>
  );
}
