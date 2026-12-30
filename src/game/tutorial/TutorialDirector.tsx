"use client";

// Runs the tutorial inside the arena: watches what the player does for the
// step being taught (see tutorial.ts), keeps their health up, and for the
// guard and parry steps makes the dummy strike at them.

import { useEffect, useRef } from "react";
import { gameNow } from "../clock";
import { useGameFrame } from "../useGameFrame";
import { burst, spawnSpark } from "../combat/effectsState";
import { onHit } from "../combat/events";
import { getTarget } from "../combat/targets";
import { hitFighter, humanFighter } from "../fighters/fighter";
import { currentStep, getTutorial, progress, setStrikeAt } from "./tutorial";

/** The dummy the tutorial uses (ArenaCanvas puts one there in a tutorial). */
export const TUTORIAL_DUMMY = "dummy-1";
/** Time between the dummy's strikes, and how long it winds up (flashes) before each. */
const STRIKE_EVERY_MS = 2800;
const WIND_UP_MS = 750;

export function TutorialDirector() {
  const t = useRef({
    lastX: NaN, lastZ: NaN, walked: 0,
    /** The combo the player last started, and when; and when they last used their special. */
    chain: null as string | null, chainAt: 0, specialAt: -1e9,
    ultimateOn: false, ultimateArmedFor: -1, flashed: false,
  });

  // Hits land as events: the player's on the dummy (for the combo, heavy, special and shots
  // steps), and the dummy's on the player, blocked or parried (for the guard and parry steps).
  useEffect(
    () =>
      onHit((e) => {
        const now = gameNow();
        const r = t.current;
        if (e.label === "Blocked" || e.label === "Guard break!") { progress("guard"); return; }
        if (e.label === "Parry!") { progress("parry"); return; }
        if (e.label || e.damage <= 0) return;
        if (now - r.specialAt < 2500) progress("special");
        if (now - r.chainAt < 2000) {
          if (r.chain === "heavy") progress("heavy");
          else if (r.chain === "shot") progress("shots");
          else if (r.chain) progress("combo");
        }
      }),
    [],
  );

  useGameFrame(() => {
    const me = humanFighter();
    const rb = me?.body.current;
    const step = currentStep();
    if (!me || !rb || !step) return;
    const now = gameNow();
    const r = t.current;
    const c = me.combat;
    const p = rb.translation();

    // Never knocked out in a tutorial.
    if (me.health.current < me.health.max * 0.5) me.health = { ...me.health, current: me.health.max };

    // What the player is doing now (read by the hit events above).
    if (c.comboActionSeq === c.actionSeq && c.comboChain) { r.chain = c.comboChain; r.chainAt = now; }
    if (c.actionId && c.actionId === me.kit.slots.special?.id) r.specialAt = now;

    if (step.id === "move") {
      if (Number.isFinite(r.lastX)) r.walked += Math.hypot(p.x - r.lastX, p.z - r.lastZ);
      r.lastX = p.x; r.lastZ = p.z;
      if (r.walked > 6) progress("move");
    }
    if (step.id === "jump" && !me.state.grounded) progress("jump");

    if (step.id === "ultimate") {
      // The meter is filled for this step; done once the ultimate has played out.
      const u = me.kit.slots.ultimate;
      if (u && r.ultimateArmedFor !== getTutorial().step) { c.special = u.maxCharge; r.ultimateArmedFor = getTutorial().step; }
      if (c.specialActive) r.ultimateOn = true;
      else if (r.ultimateOn) { r.ultimateOn = false; progress("ultimate"); }
    }

    // The guard and parry steps: the dummy winds up, then strikes.
    if (step.id === "guard" || step.id === "parry") {
      const dummy = getTarget(TUTORIAL_DUMMY)?.center();
      const at = getTutorial().strikeAt;
      if (!dummy) return;
      if (!at) { setStrikeAt(now + STRIKE_EVERY_MS); r.flashed = false; return; }
      if (!r.flashed && now >= at - WIND_UP_MS) {
        r.flashed = true;
        // The wind-up: sparks gather on the dummy.
        for (let i = 0; i < 14; i++) spawnSpark(now, dummy.x, dummy.y + 0.3, dummy.z, (Math.random() - 0.5) * 3, Math.random() * 3, (Math.random() - 0.5) * 3, 0.12, 600);
      }
      if (now >= at) {
        const from = { x: p.x - dummy.x, y: 0, z: p.z - dummy.z };
        const len = Math.hypot(from.x, from.z) || 1;
        // (only within reach: from far away the blow cannot land, and the countdown starts again)
        if (len < 6) {
          burst(now, p.x, p.y + 0.4, p.z, true);
          hitFighter(me, 6, { x: from.x / len, y: 0, z: from.z / len }, { melee: true });
        }
        setStrikeAt(now + STRIKE_EVERY_MS);
        r.flashed = false;
      }
    }
  });

  return null;
}
