"use client";

import { useEffect, useRef } from "react";
import { CapsuleCollider, RigidBody, useRapier } from "@react-three/rapier";
import type { RapierCollider, RapierRigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { gameNow } from "../clock";
import { FIGHTER_PASSING, FIGHTER_SOLID, WORLD_QUERY } from "../physicsGroups";
import { useGameFrame } from "../useGameFrame";
import { STRIDE, strideVelocity } from "../core/stride";
import { getKit } from "../data/kitStore";
import { combat } from "../combat/combatState";
import { VORTEX_GATHER_MS, VORTEX_LIFT, vortex, WAVE_RISE_MS } from "../combat/effectsState";
import { getTarget, registerTarget } from "../combat/targets";
import { input } from "../input/input";
import { allFighters, bindFighter, getFighter, hitFighter } from "../fighters/fighter";
import { PlayerModel } from "./PlayerModel";
import { playerBody } from "./playerBody";
import { playerState } from "./playerState";
import { addShake } from "../combat/events";
import { BOOST, FLIGHT, GRAVITY, JUMP_SPEED, MAX_HEIGHT, PLAYER, ROLL } from "./playerConfig";
import { knockoutClip } from "../animation/clips";
import { GUARD } from "../combat/combatState";
import { boostFx, dust, gustFx, spawnShockwave, spawnSplash } from "../combat/effectsState";

const TURN_RATE = 14; // how quickly the model turns toward its movement
// An upward Ember Jet must not carry its full climb speed out of the dash,
// or one jet would launch him far above the arena.
const POST_JET_MAX_RISE = 9; // m/s
const _dir = new THREE.Vector3();
/**
 * The lunge of a strike: a push forward (m/s) as it snaps out, dying away over
 * `ms`. It starts a little before the hit lands, so the body arrives with it.
 */
const LUNGE = { speed: 3.4, ms: 150, before: 70 };
/** A strike thrown standing, out of a run: this share of the run carries on into it, dying away over `ms`. */
const CARRY = { share: 0.5, ms: 220 };
/** How close fighters come: an attack step stops at `reach` (centre to centre, m); closer than `overlap` they ease apart. */
const SPACING = { reach: 1.1, overlap: 0.85, easeSpeed: 4 };

/** How far away the nearest opponent he is facing stands (m). */
function opponentAhead(id: string, rb: RapierRigidBody, aimX: number, aimZ: number): number | null {
  const p = rb.translation();
  let best: number | null = null;
  for (const o of allFighters()) {
    const q = o.id === id || o.combat.down ? undefined : o.body.current?.translation();
    if (!q) continue;
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    if ((q.x - p.x) * aimX + (q.z - p.z) * aimZ > d * 0.6 && (best === null || d < best)) best = d;
  }
  return best;
}

/** A fighter: its physics capsule, its movement, and its animated model. */
/** Below this height a fighter has gone through the floor (the arenas' floors are at 0). */
const FALLEN_Y = -3;

export function Player({ fighterId }: { fighterId: string }) {
  const body = useRef<RapierRigidBody>(null);
  const collider = useRef<RapierCollider>(null);
  const model = useRef<THREE.Group>(null);
  const { world, rapier } = useRapier();
  const fighter = getFighter(fighterId);
  // Movement memory of this fighter (landings, rolls, the end of a jet).
  const mem = useRef({ passing: false, wasLevitating: false, levVy: 0, wasFlying: false, flightStartAt: 0, wasDashing: false, wasGrounded: true, wasRolling: false, deepestFall: 0, resetSeq: -1, downFaced: false, thrown: false, downImpact: false, airJumped: false, airJumpAt: 0, lastGlideFx: 0, strikeSeq: -1, carryX: 0, carryZ: 0 });

  // Yaw is applied last, so the model can pitch forward in its own frame.
  useEffect(() => {
    if (model.current) model.current.rotation.order = "YXZ";
  }, []);

  // The fighter is something the other fighter's attacks can hit.
  useEffect(() => {
    const f = getFighter(fighterId);
    if (!f) return;
    return registerTarget({
      id: `fighter:${f.id}`,
      owner: f.id,
      center: () => {
        const p = f.body.current?.translation();
        return p ? { x: p.x, y: p.y + 0.1, z: p.z } : { x: 0, y: -100, z: 0 };
      },
      radius: 0.6,
      isAlive: () => !f.combat.down && f.body.current !== null,
      onHit: (damage, _point, from, info) => hitFighter(f, damage, from, info),
    });
  }, [fighterId]);

  useGameFrame((_, delta) => {
    const rb = body.current;
    const f = getFighter(fighterId);
    if (!rb || !f) return;
    bindFighter(f);
    playerBody.current = rb;
    const m = mem.current;

    const kit = getKit();
    const k = input.keys;
    const forward = (k.has("KeyW") ? 1 : 0) - (k.has("KeyS") ? 1 : 0);
    const strafe = (k.has("KeyD") ? 1 : 0) - (k.has("KeyA") ? 1 : 0);
    const sprint = k.has("ShiftLeft") || k.has("ShiftRight");

    // Camera-relative direction on the ground plane.
    const sin = Math.sin(input.yaw);
    const cos = Math.cos(input.yaw);
    _dir.set(
      strafe * cos - forward * sin,
      0,
      -strafe * sin - forward * cos,
    );
    const moving = _dir.lengthSq() > 0;
    if (moving) _dir.normalize();
    // (how fast this style moves: a heavy one slower, a light one quicker)
    const speed = (sprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed) * (kit.feel?.move ?? 1);

    // A safety net: a fighter that has somehow ended up under the floor (it should never happen) is put
    // back on it, over its spawn's side of the arena, at once, instead of falling out of the world.
    const below = rb.translation();
    if (below.y < FALLEN_Y || !Number.isFinite(below.y)) {
      rb.setTranslation({ x: f.spawn[0], y: f.spawn[1] + 0.5, z: f.spawn[2] }, true);
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
    }

    // Ground check: a short ray from the capsule centre straight down.
    const pos = rb.translation();
    const reach = PLAYER.halfHeight + PLAYER.radius + PLAYER.groundSkin;
    // (another fighter is never ground: nobody stands on someone's head)
    const hit = world.castRay(
      new rapier.Ray({ x: pos.x, y: pos.y, z: pos.z }, { x: 0, y: -1, z: 0 }),
      reach,
      true,
      undefined,
      WORLD_QUERY,
      undefined,
      rb,
    );
    const grounded = hit !== null;

    // An evade, a dash or an ultimate's rush passes through the other fighter
    // instead of stopping dead against them (it hits them on the way).
    const passing = gameNow() < combat.dashUntil || combat.specialActive;
    if (passing !== m.passing) {
      m.passing = passing;
      collider.current?.setCollisionGroups(passing ? FIGHTER_PASSING : FIGHTER_SOLID);
    }

    const vel = rb.linvel();
    let vy = vel.y;
    // Caught in a special: no jumping, flying or slowing a fall out of it.
    if (combat.heldBy) input.jumpQueued = false;
    // Jumping out of a strike: a combo move (not a special, the ultimate, or a move with its own
    // leap) is cut off and he jumps cleanly; anything else holds the jump until it ends.
    if (input.jumpQueued && grounded && combat.actionId) {
      const a = kit.abilities.get(combat.actionId);
      const cancellable = !!a && a.kind !== "dash" && !combat.specialActive && a.id !== kit.slots.special?.id && !(a.kind === "melee" && a.leap);
      if (cancellable) {
        combat.actionId = null;
        combat.phase = "idle";
      } else {
        input.jumpQueued = false;
      }
    }
    if (input.jumpQueued && grounded && vy < 0.5) {
      vy = JUMP_SPEED * (kit.feel?.jump ?? 1);
    } else if (input.jumpQueued && !grounded && kit.traits.flight && combat.fuel > FLIGHT.minFuelToStart && m.airJumped) {
      combat.flightOn = true; // a press after the flip lights the jets (or lifts an air bender into flight)
    } else if (input.jumpQueued && !grounded && !m.airJumped && !combat.down) {
      // Double-tapping Space: every fighter flips again off a burst of their element under the feet.
      m.airJumped = true;
      m.airJumpAt = gameNow();
      playerState.airJumpAt = m.airJumpAt;
      vy = JUMP_SPEED * (kit.traits.doubleJump ? 1.15 : 1.0); // (an air bender goes higher)
      const now = gameNow();
      const p0 = rb.translation();
      const feet = p0.y - (PLAYER.halfHeight + PLAYER.radius);
      if (kit.element === "air") {
        spawnShockwave(now, p0.x, feet, p0.z, 1.6, 300);
        gustFx(now, p0.x, feet, p0.z, 0, 0, 0.5);
      } else if (kit.element === "fire") {
        boostFx(now, p0.x, feet + 0.2, p0.z, 0, 1, 0);
      } else if (kit.element === "water") {
        spawnSplash(now, p0.x, feet, p0.z, 1.2);
      } else {
        dust(now, p0.x, feet, p0.z, 10, 1.1);
      }
    }
    if (grounded) {
      m.airJumped = false;
      playerState.airJumpAt = -1e9; // (landing ends the flip)
    }
    // Holding Space on from the flip carries a flier straight into flight: an air bender
    // rises on the wind, a fire bender lights the jets and rockets off.
    if (!grounded && kit.traits.flight && m.airJumped && !combat.flightOn && k.has("Space") && !combat.heldBy &&
        gameNow() - m.airJumpAt > 260 && combat.fuel > FLIGHT.minFuelToStart && !combat.down) {
      combat.flightOn = true;
    }
    // Slowing a fall: holding Space while falling (and not flying), an air bender
    // blows air down from her hands and a fire bender blasts fire down from his,
    // and they drift down slowly instead of dropping. (The hands' blast is drawn
    // by PlayerModel.)
    const brakes = kit.traits.glide || kit.element === "fire";
    let braking = false;
    // (once braking, it holds while Space does: the slowed fall itself must not switch it off)
    if (!grounded && brakes && k.has("Space") && (vy < -2 || (playerState.braking && vy < 0)) && !combat.flightOn && !combat.slamming && !combat.down && !combat.actionId && !combat.heldBy) {
      vy = kit.element === "air" ? -2 : -3;
      braking = true;
    }
    // Thrown upward by a hit (a tornado, a launcher), or driven down by one (a slam).
    if (combat.launchVy !== 0) {
      vy = combat.launchVy;
      combat.launchVy = 0;
    }
    input.jumpQueued = false;
    if (kit.traits.levitate) {
      // Levitation stays up without holding Space; it ends when the wind runs out or she sets down.
      if (combat.flightOn && !m.wasFlying) m.flightStartAt = gameNow();
      if (combat.fuel <= 0 || (grounded && gameNow() - m.flightStartAt > 500)) combat.flightOn = false;
      m.wasFlying = combat.flightOn;
    } else if (grounded || !k.has("Space") || combat.fuel <= 0) combat.flightOn = false;
    const tapNow = gameNow();
    if (combat.flightOn) combat.lastFlightAt = tapNow;

    // Double-tap in flight: a super boost. A direction key bursts that way; Space bursts straight up.
    if (input.doubleTap) {
      const code = input.doubleTap;
      input.doubleTap = null;
      const flying = combat.flightOn || tapNow - combat.lastFlightAt < BOOST.flightGraceMs;
      if (kit.traits.levitate && code === "Space" && combat.flightOn) {
        // Double-tap Space while levitating: let go of the wind and glide down.
        combat.flightOn = false;
        m.wasFlying = false;
      } else if (!grounded && flying && kit.traits.flight && !kit.traits.levitate && tapNow >= combat.boostReadyAt && combat.fuel >= BOOST.cost) {
        let dx = 0, dy = 0, dz = 0, speedUp: number = BOOST.speed;
        if (code === "Space") {
          dy = 1;
          speedUp = BOOST.verticalSpeed;
        } else {
          const f = code === "KeyW" ? 1 : code === "KeyS" ? -1 : 0;
          const r = code === "KeyD" ? 1 : code === "KeyA" ? -1 : 0;
          const hx = -Math.sin(input.yaw) * f + Math.cos(input.yaw) * r;
          const hz = -Math.cos(input.yaw) * f - Math.sin(input.yaw) * r;
          // The camera's pitch tilts the burst up or down, as for the Ember Jet.
          const e = Math.max(-0.6, Math.min(0.9, Math.asin(Math.max(-1, Math.min(1, -Math.sin(input.pitch))))));
          dx = hx * Math.cos(e); dy = Math.sin(e); dz = hz * Math.cos(e);
        }
        combat.boostDirX = dx; combat.boostDirY = dy; combat.boostDirZ = dz;
        combat.boostSpeed = speedUp;
        combat.boostStartedAt = tapNow;
        combat.boostUntil = tapNow + BOOST.ms;
        combat.boostReadyAt = tapNow + BOOST.cooldownMs;
        combat.fuel = Math.max(0, combat.fuel - BOOST.cost);
        combat.invulnerableUntil = Math.max(combat.invulnerableUntil, tapNow + BOOST.ms);
        combat.flightOn = true;
      }
    }

    // A move with a leap (a flying kick, a rising kick): physics lifts him and carries him forward.
    const startedAction = combat.actionId ? kit.abilities.get(combat.actionId) : undefined;
    // (a leap can wait for the clip's take-off, so a crouch does not float)
    if (startedAction?.leap && combat.leapSeq !== combat.actionSeq && gameNow() >= combat.actionStartedAt + (startedAction.leap.delayMs ?? 0)) {
      combat.leapSeq = combat.actionSeq;
      vy = startedAction.leap.up;
      if (startedAction.leap.ms > 0) {
        combat.leapUntil = gameNow() + startedAction.leap.ms;
        combat.leapSpeed = startedAction.leap.forward;
        combat.leapDirX = combat.aimDirX;
        combat.leapDirZ = combat.aimDirZ;
      }
    }

    let vx = _dir.x * speed;
    let vz = _dir.z * speed;
    let strideX = 0, strideZ = 0;
    /** Bending on the run, this frame. */
    let onTheMove = false;
    const nowMs = gameNow();
    const dashing = nowMs < combat.dashUntil;
    const ability = combat.actionId ? kit.abilities.get(combat.actionId) : undefined;
    const locked = nowMs < combat.lockUntil && grounded && !combat.flightOn;
    const dt = Math.min(delta, 0.05);
    if (combat.suspend && nowMs < combat.suspend.until) {
      // Caught up in the element (a geyser, a maelstrom): carried up to where it holds them, and held there.
      const h = combat.suspend;
      const p0 = rb.translation();
      vx = (h.x - p0.x) * 6;
      vz = (h.z - p0.z) * 6;
      vy = Math.max(-8, Math.min(16, (h.y - p0.y) * 7));
    } else if (combat.waveRide) {
      // Riding her tidal wave: up on its crest, carried along as it rolls (the keys lean her a little across it).
      const w = combat.waveRide;
      const rolled = (Math.max(0, Math.min(nowMs - w.bornAt, WAVE_RISE_MS + w.travelMs) - WAVE_RISE_MS) / 1000) * w.speed;
      const rising = Math.min(1, (nowMs - w.bornAt) / WAVE_RISE_MS);
      const p0 = rb.translation();
      const tx = w.x + w.dx * (rolled - 0.6), tz = w.z + w.dz * (rolled - 0.6);
      const ty = w.y + w.height * 0.8 * rising + PLAYER.halfHeight + PLAYER.radius;
      vx = (tx - p0.x) * 10 + _dir.x * 1.5;
      vz = (tz - p0.z) * 10 + _dir.z * 1.5;
      vy = Math.max(-6, Math.min(12, (ty - p0.y) * 10));
    } else if (vortex.alive && nowMs - vortex.bornAt < VORTEX_GATHER_MS) {
      // The water gathers around her in a circle before the spout rises: she holds still.
      vx = 0;
      vz = 0;
    } else if (vortex.alive) {
      // Riding a water spout: the column carries her up and holds her there;
      // the keys steer it slowly across the ground.
      const target = vortex.groundY + VORTEX_LIFT + PLAYER.halfHeight + PLAYER.radius;
      vy = Math.max(-4, Math.min(9, (target - rb.translation().y) * 5));
      vx = _dir.x * 3.2;
      vz = _dir.z * 3.2;
    } else if (combat.slamming) {
      // Ground slam: straight down, hard, drifting a little the way he aims.
      vy = -26;
      vx = combat.aimDirX * 2.5;
      vz = combat.aimDirZ * 2.5;
    } else if (dashing) {
      // Ember Jet: a fixed burst along the dash direction, which can climb or dive.
      vx = combat.dashDirX * combat.dashSpeed;
      vy = combat.dashDirY * combat.dashSpeed;
      vz = combat.dashDirZ * combat.dashSpeed;
      combat.flightOn = false;
    } else if (nowMs < combat.boostUntil) {
      // Flight boost: a super burst along the chosen direction.
      vx = combat.boostDirX * combat.boostSpeed;
      vy = combat.boostDirY * combat.boostSpeed;
      vz = combat.boostDirZ * combat.boostSpeed;
    } else if (nowMs < combat.leapUntil) {
      // Mid-leap (a flying kick): carried forward along the aim.
      vx = combat.leapDirX * combat.leapSpeed;
      vz = combat.leapDirZ * combat.leapSpeed;
    } else if (nowMs < combat.hitUntil) {
      // Staggering from a hit: no walking.
      vx = 0;
      vz = 0;
    } else if (locked && !ability) {
      // The combo window after an attack: a direction key chooses the next combo, it does not walk him.
      vx = 0;
      vz = 0;
    } else if (combat.flightOn && kit.traits.levitate) {
      // Levitation: she hangs in the air on the wind. The keys fly her where the
      // camera looks (looking up climbs, looking down dives); Space rises; with
      // nothing held she hovers, bobbing gently.
      const fly = sprint ? 13 : 7.5;
      const e = Math.max(-0.8, Math.min(0.8, Math.asin(Math.max(-1, Math.min(1, -Math.sin(input.pitch))))));
      const climb = forward > 0 ? Math.sin(e) * fly : 0;
      const along = forward > 0 ? Math.cos(e) : 1;
      vx = _dir.x * fly * along;
      vz = _dir.z * fly * along;
      const hover = Math.sin(gameNow() * 0.002) * 0.3;
      const wantVy = (k.has("Space") ? 5 : 0) + climb + (moving || k.has("Space") ? 0 : hover);
      // (her own vertical speed, eased toward what she wants; gravity's pull over this frame is cancelled, so she truly hangs)
      if (!m.wasLevitating) m.levVy = vy;
      m.levVy += (wantVy - m.levVy) * Math.min(1, 6 * dt);
      vy = m.levVy - GRAVITY * dt;
      combat.fuel = Math.max(0, combat.fuel - (dt / (kit.traits.flightSeconds ?? FLIGHT.seconds)) * (moving || k.has("Space") ? 1 : 0.5));
    } else if (combat.flightOn) {
      // Fire flight: rise on jets, burning fuel; steer with the movement keys.
      vy += (FLIGHT.riseSpeed - vy) * Math.min(1, FLIGHT.accel * dt);
      vx *= FLIGHT.horizontalFactor;
      vz *= FLIGHT.horizontalFactor;
      combat.fuel = Math.max(0, combat.fuel - dt / (kit.traits.flightSeconds ?? FLIGHT.seconds));
    } else if (ability) {
      // Attacking. Bending with the hands is done on the run: the keys go on moving
      // him, slower the heavier it is, and his legs run under it (see PlayerModel).
      // For anything else on the ground his feet are planted: the keys only choose
      // which combo plays, they never walk him (that looked like being dragged).
      // In the air he can still drift while he hangs there.
      const airborne = !grounded;
      const share = grounded && moving && !combat.specialActive ? (kit.onTheMove.get(ability.id) ?? 0) : 0;
      onTheMove = share > 0;
      const level = Math.hypot(combat.aimDirX, combat.aimDirZ) || 1;
      const aimX = combat.aimDirX / level, aimZ = combat.aimDirZ / level;
      const along = _dir.x * aimX + _dir.z * aimZ; // 1: toward what he strikes at, -1: away from it
      const keep = airborne ? 0.5 : 0;
      vx *= keep;
      vz *= keep;
      if (onTheMove) {
        const go = strideVelocity({
          dirX: _dir.x, dirZ: _dir.z, speed: speed * share, aimX, aimZ, distance: opponentAhead(fighterId, rb, aimX, aimZ),
          // (what is thrown, or worked from afar, keeps its distance)
          from: ability.kind === "melee" && !ability.fx && !ability.channel ? Math.max(SPACING.reach + 0.2, ability.range * 0.75) : null,
        });
        strideX = vx = go.vx;
        strideZ = vz = go.vz;
      }
      if (m.strikeSeq !== combat.actionSeq) {
        // Out of a run into a planted strike: the run is not cut dead, it carries into the blow.
        m.strikeSeq = combat.actionSeq;
        const into = vel.x * combat.aimDirX + vel.z * combat.aimDirZ > 2 && !ability.leap;
        m.carryX = into ? vel.x * CARRY.share : 0;
        m.carryZ = into ? vel.z * CARRY.share : 0;
      }
      const since = nowMs - combat.actionStartedAt;
      if (grounded && !onTheMove && since < CARRY.ms) {
        vx += m.carryX * (1 - since / CARRY.ms);
        vz += m.carryZ * (1 - since / CARRY.ms);
      }
      // The lunge: a short push into the strike as it snaps out, on the ground or in the
      // air, in a combo or an ultimate. (Not for a move with its own leap or dive, one
      // that backs away, or one that calls something up from where he stands.)
      const snapped = since - (ability.windupMs - LUNGE.before);
      const lunges = ability.kind === "melee" && !ability.leap && !ability.channel && ability.anim?.hips !== "clamp" && (ability.fx ? ability.stepSpeed > 0 : ability.stepSpeed >= 0);
      if (lunges && (!onTheMove || along > STRIDE.away) && snapped >= 0 && snapped < LUNGE.ms) {
        const push = LUNGE.speed * (1 - snapped / LUNGE.ms);
        vx += combat.aimDirX * push;
        vz += combat.aimDirZ * push;
      }
      // A scripted step (a lunge, a retreat, a slip) happens only in the wind-up,
      // when the legs are stepping too (see PlayerModel).
      if (ability.kind === "melee" && !onTheMove && (combat.phase === "windup" || ability.stepAll)) {
        vx += combat.aimDirX * ability.stepSpeed;
        vz += combat.aimDirZ * ability.stepSpeed;
        if (ability.stepSide) {
          // Slide toward the side he was moving to (the camera's right is (cos, -sin) of the yaw).
          vx += Math.cos(input.yaw) * ability.stepSide * combat.strafeSign;
          vz += -Math.sin(input.yaw) * ability.stepSide * combat.strafeSign;
        }
      }
      // Air strikes: hang in the air for the flurry instead of dropping.
      if ((ability.id.startsWith("air_") || combat.specialActive) && !grounded) vy = Math.max(vy, -1.2);
    }

    // Footwork: locked on to an opponent and not sprinting, a style with footwork
    // (the ginga) faces them and steps at its own pace instead of running.
    const footTarget = kit.footwork && input.lockTarget && grounded && !sprint && !ability && !dashing && !locked && !combat.down
      ? getTarget(input.lockTarget)?.center() : undefined;
    let footwork: "forward" | "back" | "side" | null = null;
    if (footTarget && kit.footwork && nowMs >= combat.hitUntil) {
      vx = _dir.x * kit.footwork.speed;
      vz = _dir.z * kit.footwork.speed;
      if (moving) footwork = forward > 0 ? "forward" : forward < 0 ? "back" : "side";
    }

    // Never inside each other: an attack step stops at arm's length from another
    // fighter, and two who end up overlapping ease apart (no standing in, or on, them).
    if (!(combat.suspend && nowMs < combat.suspend.until) && !combat.waveRide) {
      const me = rb.translation();
      for (const o of allFighters()) {
        const ob = o.body.current;
        if (!ob || ob === rb || o.combat.down) continue;
        const op = ob.translation();
        if (Math.abs(op.y - me.y) > 1.6) continue; // (one above the other, mid-air: let them pass)
        const dx = op.x - me.x, dz = op.z - me.z, d = Math.hypot(dx, dz);
        if (d > SPACING.reach || d < 1e-4) continue;
        const nx = dx / d, nz = dz / d;
        const toward = vx * nx + vz * nz;
        if (ability && toward > 0) { vx -= nx * toward; vz -= nz * toward; }
        if (d < SPACING.overlap) {
          const out = SPACING.easeSpeed * (1 - d / SPACING.overlap);
          vx -= nx * out; vz -= nz * out;
        }
      }
    }

    // Guarding: a slow walk behind a plain guard, still behind an element shield.
    if (combat.guardMode !== "none" && !combat.down) {
      // (stone armour only weighs him down; a guard is a slow walk; an element shield holds him still)
      const k = combat.guardMode === "armor" ? GUARD.ARMOR_WALK : combat.guardMode === "guard" ? GUARD.WALK : 0;
      vx = _dir.x * PLAYER.walkSpeed * k;
      vz = _dir.z * PLAYER.walkSpeed * k;
    }
    // Knocked back by a heavy hit; a knockout throws the body back and up off its feet.
    if (combat.down && !m.thrown) {
      m.thrown = true;
      vy = 4.5;
    }
    if (!combat.down) m.thrown = false;
    if ((nowMs < combat.hitstopUntil || (nowMs < combat.bendHeldUntil && !onTheMove)) && !combat.down) {
      // Hit pause: held still (the knockback comes after it). So is a bend worked standing.
      vx = 0;
      vz = 0;
    } else if (nowMs < combat.knockUntil && !(combat.suspend && nowMs < combat.suspend.until)) {
      const left = (combat.knockUntil - nowMs) / 260;
      vx = combat.knockDirX * combat.knockSpeed * Math.min(1, 0.4 + left);
      vz = combat.knockDirZ * combat.knockSpeed * Math.min(1, 0.4 + left);
    } else if (combat.down) {
      vx = 0;
      vz = 0;
    }

    // A hard landing turns into a forward roll along the ground.
    if (!grounded) m.deepestFall = Math.min(m.deepestFall, vel.y);
    if (grounded && !m.wasGrounded) {
      // (a ground slam lands on its feet, into its impact: no roll)
      if (m.deepestFall < -ROLL.minImpactSpeed && model.current && !combat.slamming && nowMs - combat.slamLandedAt > 300) {
        const yaw = model.current.rotation.y;
        combat.rollStartedAt = nowMs;
        combat.rollUntil = nowMs + ROLL.durationMs;
        combat.rollDirX = Math.sin(yaw);
        combat.rollDirZ = Math.cos(yaw);
        combat.invulnerableUntil = Math.max(combat.invulnerableUntil, nowMs + ROLL.invulnerableMs);
        combat.actionId = null; // a roll cancels whatever was in progress
        combat.phase = "idle";
        combat.flightOn = false;
        addShake(0.45);
      }
      m.deepestFall = 0;
    }
    m.wasGrounded = grounded;
    const rolling = nowMs < combat.rollUntil;
    if (rolling) {
      // Keep rolling the way he was facing, easing off toward the end.
      const left = (combat.rollUntil - nowMs) / ROLL.durationMs;
      const sp = ROLL.speed * (0.35 + 0.65 * Math.min(1, left * 1.6));
      vx = combat.rollDirX * sp;
      vz = combat.rollDirZ * sp;
    }

    if (m.wasDashing && !dashing && vy > POST_JET_MAX_RISE) vy = POST_JET_MAX_RISE;
    m.wasDashing = dashing;
    if (grounded) combat.fuel = Math.min(1, combat.fuel + dt / FLIGHT.rechargeSeconds);

    // A ceiling: flying, boosting or leaping, nobody rises past MAX_HEIGHT (so nobody leaves over the walls).
    if (pos.y > MAX_HEIGHT && vy > 0) vy = 0;
    // Landed on top of another fighter: slide off them, outward. (Riding a wave or a water spout
    // over someone is the point of it: not then.)
    const me = rb.translation();
    for (const other of combat.waveRide || vortex.alive ? [] : allFighters()) {
      const ob = other.body.current;
      if (!ob || ob === rb) continue;
      const q = ob.translation();
      const dx = me.x - q.x, dz = me.z - q.z;
      const flat = Math.hypot(dx, dz);
      if (me.y - q.y > PLAYER.halfHeight && flat < PLAYER.radius * 2 + 0.15) {
        const ux = flat > 0.01 ? dx / flat : 1, uz = flat > 0.01 ? dz / flat : 0;
        vx = ux * 5; vz = uz * 5;
        if (vy > 0) vy = 0;
      }
    }
    rb.setLinvel({ x: vx, y: vy, z: vz }, true);

    playerState.moving = moving && !(locked || ability);
    playerState.sprinting = sprint;
    playerState.grounded = grounded;
    playerState.speed = Math.hypot(vel.x, vel.z);
    playerState.vy = vy;
    playerState.footwork = footwork;
    playerState.strideX = strideX;
    playerState.strideZ = strideZ;
    playerState.braking = braking;
    playerState.soaring = combat.flightOn && !!kit.traits.levitate && Math.hypot(vx, vz) > 4.5;
    m.wasLevitating = combat.flightOn && !!kit.traits.levitate;

    // Turn the visible model: toward the aim while attacking, along the dash
    // while dashing, otherwise toward where we are going.
    if (model.current && m.resetSeq !== f.resetSeq) {
      // A new round: face the way the fighter starts, standing.
      m.resetSeq = f.resetSeq;
      model.current.rotation.set(0, f.spawnYaw, 0);
      model.current.position.y = 0;
    }
    if (model.current) {
      // No turning toward a direction key while locked (a tap must not spin him around).
      let tx = locked && !dashing ? 0 : _dir.x;
      let tz = locked && !dashing ? 0 : _dir.z;
      let rate = TURN_RATE;
      const boosting = nowMs < combat.boostUntil;
      if (footTarget) {
        // Footwork: always facing the opponent.
        const p0 = rb.translation();
        tx = footTarget.x - p0.x;
        tz = footTarget.z - p0.z;
        rate = 10;
      }
      if (dashing) { tx = combat.dashDirX; tz = combat.dashDirZ; rate = 40; }
      else if (boosting && (combat.boostDirX !== 0 || combat.boostDirZ !== 0)) { tx = combat.boostDirX; tz = combat.boostDirZ; rate = 30; }
      else if (ability) { tx = combat.aimDirX; tz = combat.aimDirZ; rate = 30; }
      if ((tx !== 0 || tz !== 0) && nowMs >= combat.rollUntil) {
        const target = Math.atan2(tx, tz);
        let diff = target - model.current.rotation.y;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        model.current.rotation.y += diff * Math.min(1, rate * delta);
      }
      // Ember Jet: dive forward like a rocket; Jet Strike keeps a lean.
      // Pitch so the body points along the jet: horizontal = dive, straight up = upright.
      const elevation = Math.asin(Math.max(-1, Math.min(1, combat.dashDirY)));
      const pitch = dashing
        ? ability?.anim
          ? -elevation // the dive clip is already horizontal: tilt only for a climb or a dive
          : Math.max(-0.2, (Math.PI / 2 - elevation) * 0.8)
        : boosting
          ? Math.max(0, (Math.PI / 2 - Math.asin(Math.max(-1, Math.min(1, combat.boostDirY)))) * 0.85) // body along the burst
        : combat.flightOn && kit.traits.levitate
          ? playerState.soaring
            ? -Math.atan2(vy, Math.hypot(vx, vz)) * 0.8 // flying level (the clip is level): tilt up into a climb, down into a dive
            : 0.06 + Math.min(0.25, Math.hypot(vx, vz) * 0.05) // hovering upright, a slight lean as she drifts
        : combat.flightOn
          ? 0.12 + Math.min(0.85, Math.hypot(vx, vz) / PLAYER.walkSpeed * 0.85) // lean into the movement
          : ability?.id === "fire_jet_strike" ? 0.4 : 0;
      if (rolling) {
        // The roll clip does the tumbling; the body just faces the way it rolls.
        model.current.rotation.x = 0;
        model.current.rotation.y = Math.atan2(combat.rollDirX, combat.rollDirZ);
      } else if (m.wasRolling) {
        model.current.rotation.x = 0;
      } else {
        model.current.rotation.x += (pitch - model.current.rotation.x) * Math.min(1, 16 * delta);
      }
      m.wasRolling = rolling;
      // Knocked out: turned to face the blow, so the fall carries the body back
      // away from it (the knockout clip does the falling), and it hits the
      // ground with a thud of dust.
      if (combat.down) {
        if (!m.downFaced) {
          m.downFaced = true;
          model.current.rotation.y = Math.atan2(-combat.knockDirX, -combat.knockDirZ);
        }
        if (!m.downImpact && nowMs - combat.downAt > knockoutClip(combat.downAt).floorMs) {
          m.downImpact = true;
          const p0 = rb.translation();
          dust(nowMs, p0.x - combat.knockDirX * 0.6, p0.y - (PLAYER.halfHeight + PLAYER.radius) + 0.1, p0.z - combat.knockDirZ * 0.6, 14, 1.2);
          addShake(0.5);
        }
      } else {
        m.downFaced = false;
        m.downImpact = false;
      }
      combat.bodyYaw = model.current.rotation.y;
      combat.bodyPitch = model.current.rotation.x;
    }
  });

  return (
    <RigidBody
      ref={body}
      position={fighter ? [...fighter.spawn] : [...PLAYER.spawn]}
      colliders={false}
      lockRotations
      canSleep={false}
      // Continuous collision: a fast dash, dive or boost never passes through the floor or a wall.
      ccd
    >
      {/* Zero friction so the capsule never sticks to walls it slides along. */}
      <CapsuleCollider
        ref={collider}
        args={[PLAYER.halfHeight, PLAYER.radius]}
        friction={0}
        collisionGroups={FIGHTER_SOLID}
      />
      {/* The model faces +Z; start turned to -Z, away from the camera. */}
      <group ref={model} rotation={[0, fighter ? fighter.spawnYaw : Math.PI, 0]}>
        {fighter && <PlayerModel fighterId={fighter.id} kit={fighter.kit} />}
      </group>
    </RigidBody>
  );
}
