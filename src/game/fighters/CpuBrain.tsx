"use client";

// The CPU opponent. It plays through the same input a human uses: it turns
// (the input's yaw) to face its opponent, holds movement keys, and presses the
// attack, heavy, shot, special, evade and ultimate buttons. Its fighter then
// runs exactly the same combat code as the player's, so it has the same moves,
// combos, animations and effects. The difficulty sets how fast it reacts, how
// often it dodges, how long its combos run and how long it rests between them.
//
// It does not always fight up close. Every few seconds it picks a range to
// fight at, leaning toward its element's taste: close (rush in and combo), mid
// (stay a few metres off and throw its strikes: a strike that misses sends
// fire, water or stone flying, and waves, spikes and quakes reach far), or far
// (keep its distance, circle, and fire volleys of shots and its special).

import { useRef } from "react";
import { gameNow } from "../clock";
import { useGameFrame } from "../useGameFrame";
import { isReady } from "../core/cooldowns";
import { projectiles } from "../combat/effectsState";
import { nearestSource } from "../combat/waterSources";
import { DIFFICULTIES } from "../match/difficulty";
import type { CpuProfile, Difficulty } from "../match/difficulty";
import { getFighter, inputsAreLocked, opponentOf } from "./fighter";
import type { Fighter } from "./fighter";
import { cpuPitch } from "./cpuAim";

type Plan = "approach" | "retreat" | "pressure" | "space" | "shoot" | "refill" | "hesitate";
type Range = "close" | "mid" | "far";

/** The distances (metres) each range keeps. Close is "within reach" and set per fighter. */
const BANDS: Record<Exclude<Range, "close">, readonly [number, number]> = { mid: [4.5, 9], far: [9.5, 16] };

/** How much each element likes each range: [close, mid, far]. */
const RANGE_TASTE: Record<string, readonly [number, number, number]> = {
  fire: [0.45, 0.3, 0.25],
  water: [0.25, 0.4, 0.35],
  earth: [0.4, 0.4, 0.2],
  air: [0.3, 0.4, 0.3],
};

type Brain = {
  /** The range it is fighting at now, and until when (then it picks again). */
  range: Range;
  rangeUntil: number;
  /** The strafe direction while it keeps its distance. */
  circleKey: string;
  plan: Plan;
  planUntil: number;
  /** Presses left in the current combo or volley, and when the next one goes. */
  presses: number;
  nextPressAt: number;
  heavy: boolean;
  /** The direction held through a combo: it picks which chain plays. */
  chainKey: string | null;
  /** How it moves while resting between combos. */
  restKeys: string[];
  dodgeAt: number;
  /** When it will press parry (timed to the incoming strike), or 0. */
  parryAt: number;
  /** Blocking until then, with this key (V guard, G element shield). */
  guardUntil: number;
  guardKey: string;
  dodgeKey: string;
  dodgeHoldUntil: number;
  seenFoeSeq: number;
  seenShots: Set<number>;
  yaw: number;
  lastX: number;
  lastZ: number;
  lastMoveCheck: number;
  unstickUntil: number;
  unstickKey: string;
  /** Holding heavy down until then (charging a kime). */
  holdHeavyUntil: number;
  /** Holding X (a bend) until then, and the earliest it bends again. */
  bendUntil: number;
  nextBendAt: number;
};

const rnd = Math.random;
const pick = <T,>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)];

function freshBrain(): Brain {
  return {
    range: "close", rangeUntil: 0, circleKey: "KeyA",
    plan: "approach", planUntil: 0, presses: 0, nextPressAt: 0, heavy: false, chainKey: null, restKeys: [],
    dodgeAt: 0, parryAt: 0, guardUntil: 0, holdHeavyUntil: 0, bendUntil: 0, nextBendAt: 0, guardKey: "KeyV", dodgeKey: "KeyA", dodgeHoldUntil: 0, seenFoeSeq: -1, seenShots: new Set(),
    yaw: 0, lastX: 0, lastZ: 0, lastMoveCheck: 0, unstickUntil: 0, unstickKey: "KeyA",
  };
}

export function CpuBrain({ fighterId, difficulty }: { fighterId: string; difficulty: Difficulty }) {
  const brain = useRef<Brain>(freshBrain());
  useGameFrame((_, delta) => {
    const me = getFighter(fighterId);
    if (!me) return;
    think(me, DIFFICULTIES[difficulty], brain.current, gameNow(), Math.min(delta, 0.05));
  });
  return null;
}

/** How far its first light strike reaches (it closes to this before attacking). */
function reachOf(f: Fighter): number {
  return (f.kit.slots.light?.[0]?.range ?? 2) + 0.5;
}

/** The distances it wants to keep at its current range. */
function bandOf(b: Brain, reach: number): readonly [number, number] {
  return b.range === "close" ? [0, reach] : BANDS[b.range];
}

/** Every few seconds, shuffle the range it fights at. */
function pickRange(me: Fighter, b: Brain, now: number): void {
  if (now < b.rangeUntil) return;
  const [c, m] = RANGE_TASTE[me.kit.element] ?? RANGE_TASTE.fire;
  const r = rnd();
  b.range = r < c ? "close" : r < c + m ? "mid" : "far";
  b.rangeUntil = now + 3500 + rnd() * 4500;
  b.circleKey = rnd() < 0.5 ? "KeyA" : "KeyD";
}

function angleTo(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

function think(me: Fighter, p: CpuProfile, b: Brain, now: number, dt: number): void {
  const input = me.input;
  input.keys.clear();
  input.heavyHeld = now < b.holdHeavyUntil;
  // A bend (X): held for a moment now and then, from where it works (a stream or a pull reaches a few metres).
  if (now < b.bendUntil) input.keys.add("KeyX");
  const foe = opponentOf(me);
  const mb = me.body.current;
  const fb = foe?.body.current;
  if (!foe || !mb || !fb || inputsAreLocked() || me.combat.down || foe.combat.down) {
    b.plan = "approach";
    b.planUntil = 0;
    b.presses = 0;
    return;
  }
  const mp = mb.translation();
  const fp = fb.translation();
  const dx = fp.x - mp.x, dz = fp.z - mp.z;
  const d = Math.hypot(dx, dz);
  const reach = reachOf(me);

  // Face the opponent (or a pool while refilling), turning at its own pace.
  let faceX = dx, faceZ = dz;
  const src = me.kit.element === "water" ? nearestSource(mp.x, mp.z) : null;
  if (b.plan === "refill" && src) { faceX = src.x - mp.x; faceZ = src.z - mp.z; }
  const want = Math.atan2(-faceX, -faceZ); // the input's yaw looks along (-sin, -cos)
  b.yaw += angleTo(b.yaw, want) * Math.min(1, p.turnRate * dt);
  input.yaw = b.yaw;
  // Aim the element at them: level when they stand, up when they are in the air.
  input.pitch = cpuPitch(fp.y - mp.y);

  // Up close (and not closing in), it squares up and steps facing them.
  // A style with footwork clips uses those; every other style keeps its stance.
  input.lockTarget = d < 5 && b.plan !== "approach" && b.plan !== "refill" ? `fighter:${foe.id}` : null;

  // --- dodging -------------------------------------------------------------
  const evade = me.kit.slots.evade;
  const canEvade = !!evade && isReady(me.combat.cooldowns, evade.id, now) && b.dodgeAt === 0;
  const fc = foe.combat;
  if (fc.actionSeq !== b.seenFoeSeq) {
    b.seenFoeSeq = fc.actionSeq;
    const a = fc.actionId ? foe.kit.abilities.get(fc.actionId) : undefined;
    const threat = a && a.kind === "melee" ? d < a.range + 3 : false;
    if (a && threat && b.parryAt === 0 && rnd() < p.parry) {
      // Parry: press just before the strike lands, give or take its timing error.
      b.parryAt = fc.actionStartedAt + a.windupMs - 80 + (rnd() * 2 - 1) * p.parryError;
    } else if (threat && canEvade && rnd() < p.evade) {
      b.dodgeAt = now + p.reactMs * (0.75 + rnd() * 0.5);
      b.dodgeKey = pick(["KeyA", "KeyD", "KeyS"]);
    } else if (a && threat && !me.combat.actionId && rnd() < p.evade * 0.7) {
      // Or it blocks: its guard up (or now and then its element shield) until the strike has passed.
      b.guardKey = rnd() < 0.3 ? "KeyG" : "KeyV";
      b.guardUntil = now + p.reactMs * 0.5 + a.windupMs + a.activeMs + 150;
    }
  }
  for (const pr of projectiles) {
    if (!pr.alive || pr.owner !== foe.id || b.seenShots.has(pr.bornAt)) continue;
    const rx = mp.x - pr.x, rz = mp.z - pr.z;
    const dist = Math.hypot(rx, rz);
    const closing = (pr.vx * rx + pr.vz * rz) / (dist || 1);
    if (dist < 16 && closing > 4) {
      b.seenShots.add(pr.bornAt);
      if (canEvade && rnd() < p.evade * 0.8) {
        b.dodgeAt = now + p.reactMs * (0.6 + rnd() * 0.4);
        b.dodgeKey = pick(["KeyA", "KeyD"]);
      } else if (!me.combat.actionId && rnd() < p.evade * 0.6) {
        // Raise the element shield against the shot.
        b.guardKey = "KeyG";
        b.guardUntil = now + Math.min(900, (dist / Math.max(1, closing)) * 1000 + 200);
      }
    }
  }
  if (b.seenShots.size > 40) b.seenShots.clear();
  if (b.parryAt > 0 && now >= b.parryAt) {
    b.parryAt = 0;
    input.parryQueued = true;
  }
  if (b.dodgeAt > 0 && now >= b.dodgeAt) {
    b.dodgeAt = 0;
    input.dashQueued = true;
    // Held for a moment: the evade goes (and a slide steers) the way the key points.
    b.dodgeHoldUntil = now + Math.min(700, evade?.kind === "dash" ? evade.activeMs : 400);
  }
  if (now < b.dodgeHoldUntil) {
    input.keys.add(b.dodgeKey);
    return;
  }
  if (now < b.guardUntil) {
    input.keys.add(b.guardKey);
    return;
  }

  // --- deciding what to do next ----------------------------------------------
  const ult = me.kit.slots.ultimate;
  if (ult && me.combat.special >= ult.maxCharge && d < 14 && !me.combat.actionId && rnd() < p.ultChance * dt * 2) {
    input.ultQueued = true;
  }
  const busy = me.combat.actionId !== null;
  if (now >= b.planUntil && !busy) decide(me, foe, p, b, now, d, reach, !!src);

  // --- doing it --------------------------------------------------------------
  // Now and then, from a few metres off and not mid-move: work the element (X), held a moment.
  const bend = me.kit.slots.bend;
  if (bend && now >= b.nextBendAt && now >= b.bendUntil && !me.combat.actionId && d > 2.5 && d < 8 && rnd() < 0.012) {
    b.bendUntil = now + 700 + rnd() * 1100;
    b.nextBendAt = now + 6500 + rnd() * 4000;
    input.keys.add("KeyX");
  }
  switch (b.plan) {
    case "hesitate":
      break;

    case "refill": {
      if (!src || me.combat.water > 0.75) { b.planUntil = 0; break; }
      if (src.d > 0.6) input.keys.add("KeyW");
      break;
    }

    case "approach": {
      const [, hi] = bandOf(b, reach);
      if (d <= hi) { b.planUntil = 0; break; } // close enough for this range: decide again (attack)
      input.keys.add("KeyW");
      if (d > hi + 6) input.keys.add("ShiftLeft");
      unstick(b, input.keys, now, mp.x, mp.z, true);
      break;
    }

    case "retreat": {
      // Too close for the range it wants: back away, circling off to one side.
      const [lo] = bandOf(b, reach);
      if (d >= lo) { b.planUntil = 0; break; }
      input.keys.add("KeyS");
      input.keys.add(b.circleKey);
      if (lo - d > 3) input.keys.add("ShiftLeft");
      unstick(b, input.keys, now, mp.x, mp.z, true);
      break;
    }

    case "pressure": {
      if (b.range === "close" && d > reach + 1.6 && !busy) { b.plan = "approach"; b.planUntil = now + 1500; break; }
      if (b.chainKey) input.keys.add(b.chainKey);
      if (b.presses > 0 && now >= b.nextPressAt) {
        if (b.heavy) {
          input.heavyQueued = true;
          // A heavy that charges (Kenzo's kime): often held a while before it is let go.
          if (me.kit.slots.heavy?.[0]?.charge && !b.chainKey && !me.combat.actionId && rnd() < 0.6) {
            b.holdHeavyUntil = now + 300 + rnd() * 900;
            input.heavyHeld = true;
          }
        } else input.attackQueued = true;
        b.presses--;
        b.nextPressAt = now + p.pressGapMs * (0.8 + rnd() * 0.4);
      }
      if (b.presses === 0 && !busy && now > b.nextPressAt) {
        // The combo is done: rest, moving about, before the next one.
        b.plan = "space";
        b.planUntil = now + p.restMs[0] + rnd() * (p.restMs[1] - p.restMs[0]);
        b.restKeys = b.range !== "close"
          ? [b.circleKey] // keeping its distance: circle round
          : d < 3.5 ? pick([["KeyS"], ["KeyS", "KeyA"], ["KeyS", "KeyD"], ["KeyA"], ["KeyD"], []]) : pick([["KeyA"], ["KeyD"], []]);
      }
      break;
    }

    case "space":
      for (const k of b.restKeys) input.keys.add(k);
      break;

    case "shoot":
      if (b.range === "far") input.keys.add(b.circleKey); // strafing while it shoots
      if (b.presses > 0 && now >= b.nextPressAt) {
        input.boltQueued = true;
        b.presses--;
        b.nextPressAt = now + 380 + rnd() * 220;
      }
      if (b.presses === 0 && now > b.nextPressAt + 300) b.planUntil = 0;
      break;
  }
}

function decide(me: Fighter, foe: Fighter, p: CpuProfile, b: Brain, now: number, d: number, reach: number, hasPool: boolean): void {
  const input = me.input;
  if (rnd() < p.hesitate) {
    b.plan = "hesitate";
    b.planUntil = now + 300 + rnd() * 700;
    return;
  }
  // A water bender low on water goes to refill at a pool when the opponent is not on top of her.
  if (me.kit.element === "water" && me.combat.water < 0.22 && hasPool && d > 4) {
    b.plan = "refill";
    b.planUntil = now + 4000;
    return;
  }
  const special = me.kit.slots.special;
  const specialReady = !!special && isReady(me.combat.cooldowns, special.id, now);
  pickRange(me, b, now);
  const [lo, hi] = bandOf(b, reach);

  // Get to the range it wants first (a shot on the way now and then).
  if (d > hi + 0.5) {
    if (d > 9 && rnd() < p.shotChance * 0.5) {
      b.plan = "shoot";
      b.presses = 1 + Math.floor(rnd() * 2);
      b.nextPressAt = now;
      b.planUntil = now + 1500;
      return;
    }
    b.plan = "approach";
    b.planUntil = now + 1200 + rnd() * 800;
    return;
  }
  if (d < lo - 0.5) {
    b.plan = "retreat";
    b.planUntil = now + 900 + rnd() * 600;
    return;
  }

  // Off the ground, a kick passes under them. Throw the element instead.
  if (!foe.state.grounded && d > 1.2 && d < 14) {
    const r = rnd();
    if (specialReady && r < p.specialChance + 0.2) {
      input.specialQueued = true;
      b.plan = "space";
      b.restKeys = [b.circleKey];
      b.planUntil = now + 700;
      return;
    }
    if (r < 0.7) {
      b.plan = "shoot";
      b.presses = 2;
      b.nextPressAt = now;
      b.planUntil = now + 1400;
      return;
    }
  }

  if (b.range === "far") {
    // Long range: volleys of shots, the special, or a combo thrown from afar.
    const r = rnd();
    if (specialReady && r < p.specialChance * 0.6) {
      input.specialQueued = true;
      b.plan = "space";
      b.restKeys = [b.circleKey];
      b.planUntil = now + 700;
    } else if (r < 0.65) {
      b.plan = "shoot";
      b.presses = 2 + Math.floor(rnd() * 3);
      b.nextPressAt = now;
      b.planUntil = now + 3000;
    } else {
      startCombo(me, p, b, now);
    }
    return;
  }

  if (b.range === "mid") {
    // Mid range: its strikes fly from here (and waves, spikes and quakes reach), or a shot.
    const r = rnd();
    if (specialReady && r < p.specialChance * 0.7) {
      input.specialQueued = true;
      b.plan = "space";
      b.restKeys = [b.circleKey];
      b.planUntil = now + 600;
    } else if (r < 0.3) {
      b.plan = "shoot";
      b.presses = 1 + Math.floor(rnd() * 2);
      b.nextPressAt = now;
      b.planUntil = now + 1800;
    } else {
      startCombo(me, p, b, now);
    }
    return;
  }

  // Close: a combo, or the special.
  if (specialReady && rnd() < p.specialChance * 0.6) {
    input.specialQueued = true;
    b.plan = "space";
    b.restKeys = [];
    b.planUntil = now + 500;
    return;
  }
  startCombo(me, p, b, now);
}

/** A combo: light or heavy, with a direction held to pick the chain. */
function startCombo(me: Fighter, p: CpuProfile, b: Brain, now: number): void {
  const slots = me.kit.slots;
  const keys: (string | null)[] = [null, null];
  if (slots.forward && b.range === "close") keys.push("KeyW"); // forward chains lunge in: only up close
  if (slots.back) keys.push("KeyS");
  if (slots.side) keys.push("KeyD");
  if (slots.sideLeft || slots.side) keys.push("KeyA");
  b.plan = "pressure";
  b.heavy = rnd() < p.heavyChance;
  if (b.heavy) {
    // A heavy string: plain, or the one for a direction (the breaker only up close).
    const hk: (string | null)[] = [null, null];
    if (slots.heavyForward && b.range === "close") hk.push("KeyW");
    if (slots.heavyBack) hk.push("KeyS");
    if (slots.heavySide) hk.push("KeyD");
    if (slots.heavySideLeft || slots.heavySide) hk.push("KeyA");
    b.chainKey = pick(hk);
  } else {
    b.chainKey = pick(keys);
  }
  b.presses = 1 + Math.floor(rnd() * p.comboMax);
  b.nextPressAt = now;
  b.planUntil = now + 4000;
}

/** Walking into a pillar: sidestep (and hop) for a moment. */
function unstick(b: Brain, keys: Set<string>, now: number, x: number, z: number, wantsToMove: boolean): void {
  if (now < b.unstickUntil) {
    keys.add(b.unstickKey);
    return;
  }
  if (now - b.lastMoveCheck > 800) {
    const moved = Math.hypot(x - b.lastX, z - b.lastZ);
    if (wantsToMove && b.lastMoveCheck > 0 && moved < 0.5) {
      b.unstickUntil = now + 700;
      b.unstickKey = rnd() < 0.5 ? "KeyA" : "KeyD";
    }
    b.lastX = x;
    b.lastZ = z;
    b.lastMoveCheck = now;
  }
}
