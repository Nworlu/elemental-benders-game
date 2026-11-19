"use client";

// The fight's sound effects: what each fighter does (a strike thrown, a shot,
// a special, an ultimate, a jump, a landing), watched frame by frame, and every
// blow that lands, is blocked or is parried (the hit events). Placed in the world,
// so the other fighter's sounds come from where they are.

import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { onHit } from "../combat/events";
import { allFighters } from "../fighters/fighter";
import { sfxBlock, sfxHit, sfxJump, sfxLand, sfxParry, sfxShot, sfxSpecial, sfxSwing, sfxUltimate } from "./audio";

type Seen = { actionSeq: number; ult: boolean; grounded: boolean; fallSpeed: number };

export function AudioDirector() {
  const seen = useRef(new Map<string, Seen>());

  // Blows: landed, blocked or parried.
  useEffect(
    () =>
      onHit((e) => {
        const at = { x: e.point.x, z: e.point.z };
        if (e.label === "Blocked" || e.label === "Guard break!" || e.label === "Armour" || e.label === "Armour shattered!") sfxBlock(at);
        else if (e.label === "Parry!") sfxParry(at);
        else if (!e.label && e.damage > 0) sfxHit(e.element, e.heavy, at);
      }),
    [],
  );

  useFrame(() => {
    for (const f of allFighters()) {
      const rb = f.body.current;
      if (!rb) continue;
      const p = rb.translation();
      const at = { x: p.x, z: p.z };
      const c = f.combat;
      const s = seen.current.get(f.id) ?? { actionSeq: c.actionSeq, ult: c.specialActive, grounded: f.state.grounded, fallSpeed: 0 };
      const el = f.kit.element;

      // A new move: what kind it is decides its sound.
      if (c.actionSeq !== s.actionSeq && c.actionId) {
        const a = f.kit.abilities.get(c.actionId);
        if (a && !c.specialActive) {
          if (a.id === f.kit.slots.special?.id) sfxSpecial(el, at);
          else if (a.kind === "projectile") sfxShot(el, a.damage >= 12, at);
          else if (a.kind === "melee" && a.launch) sfxShot(el, a.damage >= 15, at);
          else if (a.kind === "dash") sfxSwing(el, true, at);
          else if (a.kind === "melee") sfxSwing(el, a.damage >= 12, at);
        }
      }
      // The ultimate begins.
      if (c.specialActive && !s.ult) sfxUltimate(el, at);

      // Off the ground, and back down on it (harder after a long fall).
      const vy = rb.linvel().y;
      const grounded = f.state.grounded;
      if (s.grounded && !grounded && vy > 2) sfxJump(at);
      if (!grounded) s.fallSpeed = Math.min(s.fallSpeed, vy);
      if (!s.grounded && grounded) {
        sfxLand(s.fallSpeed < -9, at);
        s.fallSpeed = 0;
      }

      seen.current.set(f.id, { actionSeq: c.actionSeq, ult: c.specialActive, grounded, fallSpeed: s.fallSpeed });
    }
  });

  return null;
}
