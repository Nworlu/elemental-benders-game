"use client";

// The sound of the fight. It hears of every blow (events.ts), effect (cues.ts) and
// footstep (footfall.ts), watches what each fighter is doing, and plays what
// fightSounds.ts says goes with it, where it happened. It also keeps the arena's own
// sound going, and its echo.

import { useEffect, useRef } from "react";
import { clockRate, gameNow } from "../clock";
import { onCue } from "../combat/cues";
import { onHit } from "../combat/events";
import { moveElapsed } from "../combat/combatState";
import { WATER_SOURCES } from "../combat/waterSources";
import { allFighters } from "../fighters/fighter";
import type { Fighter } from "../fighters/fighter";
import { onFootfall } from "../player/footfall";
import { useGameFrame } from "../useGameFrame";
import type { ArenaId } from "../world/arenas";
import { clearWorld, dip, play, playBuffer, setPace, setRoom, sustain, tend, whenAudioReady } from "./audio";
import type { Playing, Where } from "./audio";
import { scapeOf } from "./bank";
import type { ScapeSounds } from "./bank";
import { FALL_MS, createHush, heardOfHit, heardOfLanding, heardOfStep, heardOfWork } from "./fightSounds";
import type { Fell, Heard } from "./fightSounds";
import { SWING_PEAK, ofElement } from "./recipes";
import type { SoundName } from "./recipes";
import { SCAPES } from "./scapes";

/** What has been seen of a fighter already. */
type Seen = {
  swung: number; begun: number; ultimate: boolean; full: number;
  grounded: boolean; falling: number;
  floored: number; stunned: number; down: boolean;
};
/** A sound to come, on the fight's own clock (so that it waits with the fight, and slows down with it). */
type Due = { at: number; name: SoundName; o: Playing };

/** The arena's own sounds begin this long after it is entered (ms), and come from this far off (m), so much louder for it. */
const AROUND = { after: 4000, far: 18, gain: 1.6, echo: 0.8 } as const;
/** What has begun longer ago than this was not seen to begin, and is let pass (ms). */
const SEEN_MS = 300;
/** A stunned head rings this long after the blow (ms). */
const RING_MS = 140;
/** Leaving the ground faster than this is a jump, and coming down on it faster than this a landing (m/s). */
const JUMP = { up: 2, down: 2.5 } as const;
/** A landing is felt in the ground more than a step (how much louder). */
const LANDING_STEP = 1.3;
/** The rush that opens an ultimate starts as the fight comes back up to speed: this far into it (ms of the fight). */
const RUSH_AFTER_MS = 60;
/** What a blow did is known within this long of it (ms). */
const JUST_MS = 30;
/** A strike this heavy swings, and cuts the air, as a heavy one. */
const HEAVY_FROM = 12;

function whereIs(f: Fighter): { x: number; z: number } | null {
  const p = f.body.current?.translation();
  return p ? { x: p.x, z: p.z } : null;
}
function inWater(x: number, z: number): boolean {
  return WATER_SOURCES.some((w) => Math.hypot(w.x - x, w.z - z) < w.r);
}

/** @param arena where the fight is: what its ground, its air and its echo sound like. */
export function AudioDirector({ arena }: { arena: ArenaId }) {
  const seen = useRef(new Map<string, Seen>());
  const due = useRef<Due[]>([]);
  const scape = useRef<{ sounds: ScapeSounds; next: number } | null>(null);
  const place = SCAPES[arena];

  // The arena: its echo, what is always heard there, and what is heard now and then.
  useEffect(() => {
    let here = true;
    whenAudioReady(() => void scapeOf(arena).then((sounds) => {
      if (!here) return;
      setRoom(sounds.room, SCAPES[arena].room.much);
      playBuffer(sounds.bed, { via: "scene", loop: true });
      scape.current = { sounds, next: gameNow() + AROUND.after };
    }));
    return () => {
      here = false;
      scape.current = null;
      clearWorld();
    };
  }, [arena]);

  useEffect(() => {
    const later = due.current;
    const hush = createHush();
    const say = (h: Heard, at: Where, startsIn = 0) => {
      const now = gameNow();
      for (const l of h.layers) {
        const wait = startsIn + (l.afterMs ?? 0);
        const o = { at, gain: l.gain, pitch: l.pitch };
        if (wait > 8) later.push({ at: now + wait, name: l.name, o });
        else play(l.name, o);
      }
      if (h.dip) dip(...h.dip);
    };
    const offHit = onHit((e) => {
      const now = gameNow();
      // (the blow that has just thrown somebody down is heard as the one that did)
      let fell: Fell = null;
      for (const f of allFighters()) {
        const p = whereIs(f);
        if (!p || Math.hypot(p.x - e.point.x, p.z - e.point.z) > 2) continue;
        if (f.combat.down && now - f.combat.downAt < JUST_MS) fell = "out";
        else if (now - f.combat.knockedDownAt < JUST_MS) fell ??= "down";
      }
      say(heardOfHit(e, fell), e.point);
      // (a blow throws up its own splash or ring of wind: that much is in its sound)
      hush.hush("splash", now + 60);
      hush.hush("shockwave", now + 60);
    });
    const offCue = onCue((c) => say(hush.hear(c), c, c.at - gameNow()));
    const offStep = onFootfall((s) => {
      const f = allFighters().find((q) => q.id === s.id);
      const step = heardOfStep(s.hard, f?.kit.feel?.weight ?? 1);
      play(inWater(s.x, s.z) ? "step-water" : `step-${place.ground}`, { at: s, ...step });
    });
    return () => { offHit(); offCue(); offStep(); later.length = 0; };
  }, [place]);

  useGameFrame(() => {
    const now = gameNow();
    setPace(clockRate());

    for (const f of allFighters()) {
      const at = whereIs(f);
      const rb = f.body.current;
      if (!at || !rb) continue;
      const c = f.combat, el = f.kit.element;
      let s = seen.current.get(f.id);
      if (!s) seen.current.set(f.id, (s = { swung: c.actionSeq, begun: c.actionSeq, ultimate: c.specialActive, full: -1, grounded: f.state.grounded, falling: 0, floored: c.knockedDownAt, stunned: c.stunnedAt, down: c.down }));

      // An ultimate gathers, close to the ear, while the fight all but stops.
      if (c.specialActive && !s.ultimate) play(ofElement("gather", el), { via: "front", at });
      const a = c.actionId ? f.kit.abilities.get(c.actionId) : undefined;
      if (a?.kind === "dash" && s.begun !== c.actionSeq) {
        const o = { at, gain: 0.95 };
        if (c.specialActive) due.current.push({ at: now + RUSH_AFTER_MS, name: ofElement("dash", el), o });
        else play(ofElement("dash", el), o);
      }
      s.begun = c.actionSeq;
      s.ultimate = c.specialActive;

      // A strike: its swing is at its loudest just as the blow is due, so it starts that much before.
      if (a?.kind === "melee" && s.swung !== c.actionSeq) {
        const heavy = a.damage >= HEAVY_FROM;
        if (moveElapsed(c, now) >= a.windupMs - (heavy ? SWING_PEAK.heavy : SWING_PEAK.light) * 1000) {
          s.swung = c.actionSeq;
          play(heavy ? "swing-heavy" : "swing-light", { at, via: "air" });
          play(ofElement("cut", el), { at, via: "air", gain: heavy ? 1 : 0.5 });
        }
      }

      // The element worked, ridden or worn, for as long as it is.
      const charge = a?.kind === "melee" && a.charge ? Math.min(1, c.chargeMs / a.charge.maxMs) : 0;
      if (charge >= 1 && s.full !== c.actionSeq) {
        s.full = c.actionSeq;
        play("full-charge", { at });
      }
      const work = heardOfWork({
        charge, bend: a?.kind === "melee" && a.channel && c.channelMs > 0 ? 1 : 0,
        shield: c.guardMode === "element", armour: c.guardMode === "armor", flying: c.flightOn, braking: f.state.braking,
        riding: !!c.waveRide, imbued: now < c.imbueUntil, spout: f.fx.vortex.alive,
      });
      sustain(f.id, ofElement("keep", el), at, work.level, work.pitch);

      // Thrown down: the body meets the ground a while after the blow. Stunned: the head rings.
      if (c.knockedDownAt !== s.floored || (c.down && !s.down)) {
        const from = c.down && !s.down ? c.downAt : c.knockedDownAt;
        if (now - from < SEEN_MS) due.current.push({ at: from + (c.frozenAt >= from - 30 ? c.frozenMs : 0) + FALL_MS, name: "fall", o: { at, pitch: Math.pow(f.kit.feel?.weight ?? 1, -0.4) } });
      }
      if (c.stunnedAt !== s.stunned && now - c.stunnedAt < SEEN_MS) due.current.push({ at: now + RING_MS, name: "stun", o: { at } });
      s.floored = c.knockedDownAt;
      s.down = c.down;
      s.stunned = c.stunnedAt;

      // Off the ground, and back down on it.
      const vy = rb.linvel().y, grounded = f.state.grounded;
      if (s.grounded && !grounded && vy > JUMP.up) play("jump", { at });
      if (!grounded) s.falling = Math.min(s.falling, vy);
      if (!s.grounded && grounded) {
        const gain = heardOfLanding(-s.falling);
        if (s.falling < -JUMP.down) {
          play("land", { at, gain });
          play(inWater(at.x, at.z) ? "step-water" : `step-${place.ground}`, { at, gain: gain * LANDING_STEP });
        }
        s.falling = 0;
      }
      s.grounded = grounded;
    }
    tend();

    // What is due by now.
    const list = due.current;
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].at > now) continue;
      play(list[i].name, list[i].o);
      list.splice(i, 1);
    }

    // Now and then, something of the arena's own, from anywhere around.
    const sc = scape.current;
    if (sc && place.now && now >= sc.next) {
      const [from, to] = place.now.every;
      sc.next = now + (from + Math.random() * (to - from)) * 1000;
      const way = Math.random() * Math.PI * 2;
      const pick = sc.sounds.now[Math.floor(Math.random() * sc.sounds.now.length)];
      if (pick) playBuffer(pick, { via: "scene", at: { x: Math.cos(way) * AROUND.far, z: Math.sin(way) * AROUND.far }, gain: AROUND.gain, echo: AROUND.echo });
    }
  });

  return null;
}
