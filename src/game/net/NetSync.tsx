"use client";

// Keeps an online match in step. Each player's game runs both fighters:
//   - its own fighter, from the keyboard and mouse, as usual;
//   - the other player's fighter, from what they send: their held keys, where
//     they look, and every press (so its moves, animations and effects play
//     here just as they do there), with its position pulled toward where it
//     really is.
// Each game is the judge of the hits its own player takes, so its health is
// sent along. The host's game runs the rounds, and sends them to the guest.

import { useEffect, useRef } from "react";
import { gameNow } from "../clock";
import { useGameFrame } from "../useGameFrame";
import { allFighters, humanFighter } from "../fighters/fighter";
import type { Fighter } from "../fighters/fighter";
import { humanInput, setPressListener } from "../input/input";
import { applyHostSnapshot, getMatch, hostSnapshot, matchActions, setRemoteReady, subscribeMatch } from "../match/matchStore";
import { getNet, onNetMessage, send } from "./net";
import type { MatchSnapshot, PressKind, RemoteState } from "./net";
import type { ArenaId } from "../world/arenas";

/** How often this player's fighter is sent: 30 times a second straight to the other player, 20 through a relay. */
const SEND_EVERY_MS = { direct: 33, relay: 50 } as const;
/** Saying "ready" again now and then until the round starts, in case it was missed. */
const READY_EVERY_MS = 1000;
/** Further off than this and the other fighter is put straight where it is. */
const SNAP_DISTANCE = 3;

function remoteFighter(): Fighter | undefined {
  return allFighters().find((f) => f.remote);
}

/** A press from the other player, applied to their fighter here. */
function applyPress(f: Fighter, k: PressKind): void {
  const i = f.input;
  if (k === "attack") i.attackQueued = true;
  else if (k === "heavy") i.heavyQueued = true;
  else if (k === "bolt") i.boltQueued = true;
  else if (k === "special") i.specialQueued = true;
  else if (k === "ult") i.ultQueued = true;
  else if (k === "dash") i.dashQueued = true;
  else if (k === "jump") i.jumpQueued = true;
  else if (k === "parry") i.parryQueued = true;
  else if (k.startsWith("tap:")) i.doubleTap = k.slice(4);
}

export function NetSync() {
  const latest = useRef<{ s: RemoteState; at: number } | null>(null);
  const lastSent = useRef(0);
  const lastReady = useRef(-1e9);

  // Messages from the other player.
  useEffect(() => {
    const off = onNetMessage((m) => {
      if (m.t === "state") latest.current = { s: m.s, at: gameNow() };
      else if (m.t === "press") {
        const f = remoteFighter();
        if (f) applyPress(f, m.k);
      } else if (m.t === "match") applyHostSnapshot(m.m);
      else if (m.t === "ready") setRemoteReady();
      else if (m.t === "start") {
        if (getMatch().online?.role === "guest") void matchActions.startOnline("guest", m.arena as ArenaId, m.guestCharacter, m.hostCharacter);
      } else if (m.t === "bye") matchActions.opponentLeft();
    });
    // Every press made here goes to the other player at once.
    setPressListener((k) => send({ t: "press", k: k as PressKind }));
    return () => {
      off();
      setPressListener(null);
    };
  }, []);

  // The host tells the guest about every change in the match.
  useEffect(() => {
    if (getMatch().online?.role !== "host") return;
    let last = "";
    const push = () => {
      const snap: MatchSnapshot = hostSnapshot();
      const key = JSON.stringify(snap);
      if (key !== last) {
        last = key;
        send({ t: "match", m: snap });
      }
    };
    push();
    const off = subscribeMatch(push);
    const timer = setInterval(push, 1000); // and again now and then, in case a message was missed
    return () => {
      off();
      clearInterval(timer);
    };
  }, []);

  useGameFrame((_, delta) => {
    const now = gameNow();
    const me = humanFighter();
    const them = remoteFighter();

    // Loaded (both fighters are in the scene): say so until the first round is under way.
    if (me?.body.current && them?.body.current && getMatch().round === 1 && getMatch().phase === "intro" && now - lastReady.current > READY_EVERY_MS) {
      lastReady.current = now;
      send({ t: "ready" });
    }

    // Send this player's fighter.
    const rb = me?.body.current;
    const net = getNet();
    if (me && rb && now - lastSent.current >= SEND_EVERY_MS[net.link ?? "relay"]) {
      lastSent.current = now;
      const p = rb.translation(), v = rb.linvel();
      send({
        t: "state",
        s: {
          p: [p.x, p.y, p.z], v: [v.x, v.y, v.z],
          keys: [...humanInput.keys].filter((k) => /^(Key[WASDCQVGX]|Space|Shift(Left|Right))$/.test(k)),
          yaw: humanInput.yaw, pitch: humanInput.pitch,
          attackHeld: humanInput.attackHeld, heavyHeld: humanInput.heavyHeld,
          hp: me.health.current, hpMax: me.health.max, down: me.combat.down, special: me.combat.special,
        },
      });
    }

    // Steer the other player's fighter to match what they sent.
    const got = latest.current;
    const trb = them?.body.current;
    if (!them || !trb || !got) return;
    const { s } = got;
    const i = them.input;
    i.keys.clear();
    for (const k of s.keys) i.keys.add(k);
    i.yaw = s.yaw;
    i.pitch = s.pitch;
    i.attackHeld = s.attackHeld;
    i.heavyHeld = s.heavyHeld;
    them.health = { current: s.hp, max: s.hpMax };
    them.combat.special = s.special;
    // (only mid-fight: a message from before a new round must not knock them down again)
    if (s.down && !them.combat.down && getMatch().phase === "fight") {
      them.combat.down = true;
      them.combat.downAt = now;
      them.combat.hitUntil = now + 1e9;
      them.combat.invulnerableUntil = now + 1e9;
    }
    // Where it really is now: where it was when sent (half the round trip ago, plus the time since it
    // arrived), carried on by its speed; at most a third of a second ahead, so a stop does not overshoot.
    const age = Math.min(0.33, (now - got.at) / 1000 + (net.ping ?? 0) / 2000);
    const tx = s.p[0] + s.v[0] * age, ty = s.p[1] + s.v[1] * age, tz = s.p[2] + s.v[2] * age;
    const c = trb.translation();
    const dx = tx - c.x, dy = ty - c.y, dz = tz - c.z;
    if (Math.hypot(dx, dy, dz) > SNAP_DISTANCE) {
      trb.setTranslation({ x: tx, y: ty, z: tz }, true);
    } else {
      const k = Math.min(1, delta * 8);
      trb.setTranslation({ x: c.x + dx * k, y: c.y + dy * k, z: c.z + dz * k }, true);
    }
  });

  return null;
}
