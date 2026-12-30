"use client";

import { useEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import * as THREE from "three";
import { aimView } from "../camera/aimView";
import { gameNow } from "../clock";
import { useGameFrame } from "../useGameFrame";
import { COMBO_WINDOW_MS, totalMs } from "../core/abilities";
import type { Ability, MeleeAbility } from "../core/abilities";
import { CHAIN_IDS } from "../core/kit";
import type { ChainId } from "../core/kit";
import { getKit } from "../data/kitStore";
import { freshCombo, nextStep, performStep } from "../core/combo";
import { isReady, startCooldown } from "../core/cooldowns";
import { distance, spheresOverlap, sweepSphereHit } from "../core/hits";
import { jabContactCompareConfig, logJabContactTrial } from "../debug/jabContactCompare";
import { input } from "../input/input";
import { playerBody } from "../player/playerBody";
import { bindFighter, fighterByBody, getFighter, inSpecial, opponentOf } from "../fighters/fighter";
import { playerState } from "../player/playerState";
import { GUARD, SPECIAL_HOLD, combat, gainSpecial, receiveHit, startParry } from "./combatState";
import { addShake, emitHit } from "./events";
import { burning, burningFx, geysers, GEYSER_RISE_MS, ICE_WALL, iceWallColliders, iceWalls, spawnBurning, spawnGeyser, spawnIceWall } from "./effectsState";
import type { Geyser } from "./effectsState";
import { borrowLook, dragonWeave, restoreLook, spawnTechnique, techniques, TENTACLES, TENTACLE_LASH_MS, tentaclePoint, whipAngle, whipExtent, whipPoint } from "./effectsState";
import type { Technique } from "./effectsState";
/** The wave she rides (her Tidal Wave) rolls slower and longer, so there is time to fight from it. */
const RIDE_TRAVEL_MS = 2400;
const RIDE_SPEED = 6;
import type { IceWall } from "./effectsState";
import { airLook, boostFx, burst, releaseForm, dust, earthLook, gustFx, spawnShockwave, spawnTornado, tornadoes, TORNADO_MS, TORNADO_RADIUS, TORNADO_SPEED, explosionFx, spawnStone, STONE_RISE_MS, groundBlast, pillarFx, projectiles, pushRibbon, shatter, spawnFlame, spawnIceShell, spawnIceTile, spawnProjectile, spawnSpark, spawnSplash, spawnVortex, spawnWave, spawnWaterRing, tempestFx, tideFx, vortex, VORTEX_MS, VORTEX_RADIUS, RING_MS, RING_SHOT_MS, waterLook, waterRing, waveDistance, waves, WAVE_FALL_MS, WAVE_RISE_MS } from "./effectsState";
import { meleeUsesLimbContact, resolveMeleeContactMode } from "./meleeContactMode";
import { limbSampleIsFresh, readLimbPose, resolveMeleeContact } from "./meleeLimbContact";
import { WORLD_QUERY } from "../physicsGroups";
import { FLIGHT, PLAYER } from "../player/playerConfig";
import { REFILL_FLASK, REFILL_NEAR_POOL, nearestSource, waterCost } from "./waterSources";
import { allTargets, getTarget } from "./targets";
import { bufferScale } from "../inputBuffer";
import { nextPress } from "../core/presses";
import type { Target } from "./targets";

// (every buffer below is scaled by the player's input buffer setting: Short, Normal or Long, see inputBuffer.ts)
const BUFFER_MS = 280; // a press made slightly early is remembered this long
/**
 * How much of a combo step's recovery plays before the next press can cut in. A
 * press timed to the second half of the strike cuts in as soon as it has landed.
 */
const CANCEL_SHARE = 0.2;
/** The same for a press that starts another string (light into heavy, or another direction): from its first strike, a little later. */
const SWITCH_SHARE = 0.35;
/** A held Ice Slide lasts up to as long as a full tank of flight (FLIGHT.seconds). */
const SLIDE_MAX_MS = FLIGHT.seconds * 1000;
const SLIDE_CRUISE = 13; // m/s once the opening burst is spent
const SLIDE_WATER_PER_S = 0.16;
/**
 * A press counts if it was made just now, or at any time during the move that
 * is playing (up to 1.2 s): mashing through a combo queues each next step
 * instead of losing presses made during a long recovery.
 */
function queued(pressedAt: number, now: number): boolean {
  const k = bufferScale();
  return now - pressedAt < BUFFER_MS * k || (pressedAt >= combat.actionStartedAt && now - pressedAt < 1200 * k);
}
/**
 * The specials (Q shots, E special, R ultimate) pressed during a combo wait for
 * it a little longer: they cut in as soon as the strike playing now has landed
 * (see "special cancel"), however long its recovery.
 */
const SPECIAL_BUFFER_MS = 700;
function specialQueued(pressedAt: number, now: number): boolean {
  const k = bufferScale();
  return now - pressedAt < SPECIAL_BUFFER_MS * k || (pressedAt >= combat.actionStartedAt && now - pressedAt < 1500 * k);
}
const AIM_RANGE = 80; // metres the aim ray looks ahead
const MIN_AIM_DISTANCE = 3; // closer than this and the aim ray hit something behind or beside us

const _origin = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _side2 = new THREE.Vector3();
const _evadeDir = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** Moves whose effect is a technique of its own, not a blow from the hand (see techFx). */
const TECH_FX: ReadonlySet<string> = new Set(["lightning", "whip", "tentacles", "lava", "sphere", "icespikes"]);
/** How fast a sphere of wind carries its catch away (m/s), and how long it takes to form first. */
const SPHERE_SPEED = 6.5;
const SPHERE_FORM_MS = 240;
/** When lava breaks through the cracks, and how often the pool burns whoever stands in it. */
const LAVA_ERUPT_MS = 420;
const LAVA_TICK_MS = 450;

/** One fighter's combat: its presses become moves, and its moves hit things. */
export function CombatSystem({ fighterId }: { fighterId: string }) {
  const getThree = useThree((s) => s.get);
  const { world, rapier } = useRapier();

  // Development only: expose the human fighter's state for smoke tests in the browser.
  useEffect(() => {
    const f = getFighter(fighterId);
    if (process.env.NODE_ENV !== "production" && f?.human) {
      const w = window as unknown as { __combat?: typeof combat; __input?: typeof input; __player?: typeof playerBody; __receiveHit?: () => void };
      w.__combat = f.combat;
      w.__input = f.input;
      w.__player = f.body;
      w.__receiveHit = () => receiveHit(f.combat, gameNow());
      // A frame as a JPEG data URL, for looking at the real render from a test script.
      (w as unknown as { __snap?: () => string }).__snap = () => {
        const { gl, scene, camera: cam } = getThree();
        gl.render(scene, cam);
        return gl.domElement.toDataURL("image/jpeg", 0.6);
      };
    }
  }, [getThree, fighterId]);

  // Per-instance state that does not need to be shared or re-render anything.
  const s = useRef({
    attackPressedAt: -1e9,
    heavyPressedAt: -1e9,
    specialPressedAt: -1e9,
    boltPressedAt: -1e9,
    ultPressedAt: -1e9,
    dashPressedAt: -1e9,
    parryPressedAt: -1e9,
    lastFurrow: 0,
    fired: false,
    /** Step 2B: waiting one or more frames for a fresh post-mixer limb sample (Variant B). */
    pendingLimbFire: false,
    /** Which way the last neutral evade sidestepped (1 right, -1 left). */
    sidestep: 1,
    /** Held bending (X): when it was pressed, whether it is down, and what the bend has made. */
    bendPressedAt: -1e9,
    bendWas: false,
    bendTick: 0,
    bendFx: 0,
    bendBurn: 0,
    bendWall: null as IceWall | null,
    /** Holding a charging move (heavy kept down). */
    charging: false,
    lastBoostFx: 0,
    dashHit: new Set<string>(), // targets the current Ember Jet has already burned
    queue: [] as Ability[], // the rest of a special, played back to back
    /** Soft lock: the target a melee move turns toward while it plays. */
    assist: null as Target | null,
  }).current;

  function startAction(a: Ability, now: number) {
    combat.strafeSign = (input.keys.has("KeyD") ? 1 : 0) - (input.keys.has("KeyA") ? 1 : 0);
    // A dodge built into the strike: untouchable for its first moments.
    if (a.kind === "melee" && a.evasionMs) combat.invulnerableUntil = Math.max(combat.invulnerableUntil, now + a.evasionMs);
    // A deflection built into the move (a cape spin, a trapping hand, a redirect): blows turned aside while it lasts.
    if (a.kind === "melee" && a.deflectMs) combat.parryUntil = Math.max(combat.parryUntil, now + a.deflectMs);
    combat.actionId = a.id;
    combat.actionSeq++;
    combat.actionStartedAt = now;
    combat.actionExtraMs = 0;
    combat.chargeMs = 0;
    s.fired = false;
    s.pendingLimbFire = false;
    if (a.landFx) { combat.landFxId = a.id; combat.landFxArmedAt = now; }
    // Launched by a pillar of rock bursting up under his feet (at the take-off, after the crouch).
    if (earthLook && a.landFx && a.kind === "melee" && a.leap) {
      const rb = playerBody.current;
      if (rb) {
        const p = rb.translation();
        const delay = a.leap.delayMs ?? 0;
        // Slim and short, and gone again as soon as he is thrown up, so it never hides him from the camera.
        spawnStone(now + delay - STONE_RISE_MS, 0, p.x, p.y - (PLAYER.halfHeight + PLAYER.radius), p.z, 1.4, 0.42, 120);
        addShake(0.35);
      }
    }
    combat.phase = "windup";
    combat.cooldowns = startCooldown(combat.cooldowns, a.id, now, a.cooldownMs);
    s.assist = a.kind === "melee" ? assistTarget(a.range + 2.5) : null;
  }

  /**
   * Soft lock for melee: the nearest living target close enough and roughly in
   * front (within about 70 degrees of the aim). The strike turns to face it, so
   * a moving opponent is not missed by a hair. (A CPU already faces its opponent.)
   */
  function assistTarget(range: number): Target | null {
    const rb = playerBody.current;
    if (!rb) return null;
    const p = rb.translation();
    let best: Target | null = null;
    let bestD = range;
    for (const t of allTargets()) {
      if (!t.isAlive()) continue;
      const c = t.center();
      const dx = c.x - p.x, dz = c.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d >= bestD || d < 0.01) continue;
      if ((dx * combat.aimDirX + dz * combat.aimDirZ) / d < 0.34) continue;
      bestD = d;
      best = t;
    }
    return best;
  }

  /** Where the crosshair points: the first thing the camera ray hits, or far ahead. A CPU aims at its opponent. */
  function aimPoint(out: THREE.Vector3, playerPos: THREE.Vector3) {
    const me = getFighter(fighterId);
    if (me && !me.human) {
      const foe = opponentOf(me)?.body.current?.translation();
      if (foe) out.set(foe.x, foe.y + 0.1, foe.z);
      else out.set(playerPos.x + combat.aimDirX * 20, playerPos.y, playerPos.z + combat.aimDirZ * 20);
      return;
    }
    _dir.copy(aimView.dir);
    _origin.copy(aimView.from);
    const rb = playerBody.current;
    const hit = world.castRay(
      new rapier.Ray({ x: _origin.x, y: _origin.y, z: _origin.z }, { x: _dir.x, y: _dir.y, z: _dir.z }),
      AIM_RANGE, true, undefined, undefined, undefined, rb ?? undefined,
    );
    const d = hit ? hit.timeOfImpact : AIM_RANGE;
    out.copy(_origin).addScaledVector(_dir, d);
    // A hit very close to the camera is geometry behind the player; aim far instead.
    if (out.distanceTo(playerPos) < MIN_AIM_DISTANCE) out.copy(_origin).addScaledVector(_dir, AIM_RANGE);
  }

  const _pos = new THREE.Vector3();
  const _aim = new THREE.Vector3();
  const _tmpP = { x: 0, y: 0, z: 0 };

  function fire(a: Ability, now: number) {
    const rb = playerBody.current;
    if (!rb) return;
    const p = rb.translation();
    _pos.set(p.x, p.y, p.z);
    const dir = { x: combat.aimDirX, y: 0, z: combat.aimDirZ };

    // The element leaves the limb toward what is being struck, or else the same point a shot would fly to.
    // (a move with its own effect, a tornado or a wave, draws that instead)
    if (a.limb && a.kind !== "dash" && !a.fx && !(a.kind === "melee" && (a.channel || a.launch))) {
      if (a.kind === "melee" && s.assist?.isAlive()) {
        const c = s.assist.center();
        _aim.set(c.x, c.y, c.z);
      } else aimPoint(_aim, _pos);
      releaseForm(now, combat.muzzleX, combat.muzzleY, combat.muzzleZ, _aim.x - combat.muzzleX, _aim.y - combat.muzzleY, _aim.z - combat.muzzleZ);
    }

    if (a.kind === "melee" && a.channel) {
      releaseBend(a, now, p, dir);
      return;
    }
    // Bending that is more than a blow (lightning, a whip, tentacles, lava, a sphere of wind, a path of ice).
    if (a.kind === "melee" && a.fx && TECH_FX.has(a.fx)) {
      techFx(a, now, p, dir);
      return;
    }
    if (a.kind === "melee" && a.launch) {
      // Two-handed release: a flash where the hands meet, then the great flame flies.
      const { x: mx, y: my, z: mz } = throwOrigin(now, p.x, p.y, p.z);
      aimPoint(_aim, _pos);
      _dir.set(_aim.x - mx, _aim.y - my, _aim.z - mz).normalize();
      spawnFlame(now, mx, my, mz, 0, 0, 0, waterLook ? 0.9 : 2.2, 160, 0);
      // A fan: several at once, spread across the aim (fire daggers, a spray of ice, rock shrapnel).
      const n = Math.max(1, a.launch.fan ?? 1);
      for (let i = 0; i < n; i++) {
        const ang = n === 1 ? 0 : (i / (n - 1) - 0.5) * 0.5;
        const c = Math.cos(ang), sn = Math.sin(ang);
        const vx = _dir.x * c - _dir.z * sn, vz = _dir.x * sn + _dir.z * c;
        spawnProjectile(now, mx, my, mz, vx, _dir.y, vz, a.launch.speed, a.launch.radius, a.launch.lifetimeMs, n === 1 ? a.damage : Math.round(a.damage * 0.6), a.launch.homing ?? false, { ice: a.launch.ice, freezeMs: a.freezeMs });
      }
      addShake(0.4);
      return;
    }
    if (a.kind === "melee") {
      let hitAny = false;
      // A charged move hits harder the longer it was held; a full charge breaks a guard and bursts into flame.
      const share = a.charge ? Math.min(1, combat.chargeMs / a.charge.maxMs) : 0;
      const full = !!a.charge && share >= 0.999;
      // Imbued (a bend): every strike carries the element for a while: fire burns harder, water freezes.
      const imbued = now < combat.imbueUntil;
      const damage = Math.round((a.charge ? a.damage * (1 + (a.charge.damageMul - 1) * share) : a.damage) * (imbued ? 1.2 : 1));
      const freezeMs = a.freezeMs ?? (imbued && a.element === "water" ? 500 : undefined);
      let landed = false;
      // Melee contact: body-forward (default) or limb-based when ability.contact + feature flag say so.
      // Never both. Missing/stale limb sample ⇒ miss (no body-sphere fallback / ghost hits).
      const mode = resolveMeleeContactMode(a);
      const useLimb = mode.variant === "B";
      const compare = process.env.NODE_ENV !== "production" ? jabContactCompareConfig() : null;
      const limbPose = useLimb ? readLimbPose(fighterId) : undefined;
      const limbFresh = useLimb && limbSampleIsFresh(limbPose, a.id, combat.actionSeq, now);
      for (const t of allTargets()) {
        if (!t.isAlive()) continue;
        const tc = t.center();
        const contact = resolveMeleeContact({
          variant: mode.variant,
          body: { x: p.x, y: p.y, z: p.z },
          aimX: dir.x,
          aimZ: dir.z,
          range: a.range,
          bodyHitRadius: a.radius,
          limbHitRadius: mode.limbRadius,
          limb: limbFresh ? limbPose! : null,
          useSweep: mode.useSweep && useLimb,
          targetCenter: tc,
          targetRadius: t.radius,
        });
        // Dev trial log against the locked target (or the closest in-range target).
        if (
          process.env.NODE_ENV !== "production"
          && compare?.enabled
          && compare.abilityIds.has(a.id)
          && (input.lockTarget ? t.id === input.lockTarget : contact.horizontal <= a.range + t.radius)
        ) {
          const fistToHurtGap = limbFresh
            ? +(Math.hypot(limbPose!.x - tc.x, limbPose!.y - tc.y, limbPose!.z - tc.z) - t.radius).toFixed(4)
            : null;
          logJabContactTrial({
            variant: mode.variant,
            abilityId: a.id,
            distM: +contact.horizontal.toFixed(4),
            damageRegistered: contact.hit,
            method: contact.method,
            gap: contact.gap,
            horizontal: contact.horizontal,
            inRange: contact.inRange,
            fistToHurtGap,
            limbInstantHit: contact.limbInstantHit,
            limbSweepWouldHit: contact.limbSweepWouldHit,
            limbFresh: !!limbFresh,
            limbRadius: mode.limbRadius,
            useSweep: mode.useSweep,
            atMs: now,
          });
        }
        if (!contact.hit) continue;
        const center = contact.center;
        const point = { x: (center.x + tc.x) / 2, y: (center.y + tc.y) / 2, z: (center.z + tc.z) / 2 };
        const heavy = damage >= 12;
        hitAny = true;
        // A wall of ice between them takes the blow.
        if (iceWallBetween(p, tc)) {
          shatter(now, point.x, point.y, point.z, false);
          emitHit({ point, damage: 0, element: "water", heavy: false, label: "Ice blocks it" });
          continue;
        }
        if (t.onHit(damage, point, dir, { heavy, freezeMs, melee: true, guardBreak: full || a.guardBreak, lift: a.lift, push: a.push, floors: a.floors }) === false) continue; // dodged or parried
        landed = true;
        gainSpecial(damage);
        emitHit({ point, damage, element: a.element, heavy });
        burst(now, point.x, point.y, point.z, heavy);
        if (full) spawnFlame(now, point.x, point.y, point.z, dir.x * 2, 0.5, dir.z * 2, 2.4, 260, 0);
        // Set alight: the ground under them catches.
        if (a.ignite || (imbued && a.element === "fire")) {
          spawnBurning(now, fighterId, tc.x, p.y - (PLAYER.halfHeight + PLAYER.radius), tc.z, a.ignite ?? 1500);
          for (let k = 0; k < 6; k++) spawnFlame(now, tc.x + (Math.random() - 0.5) * 0.6, tc.y + (Math.random() - 0.3) * 1.2, tc.z + (Math.random() - 0.5) * 0.6, 0, 1.4, 0, 0.5, 520, 1.2);
        }
        addShake(full ? 0.7 : heavy ? 0.45 : 0.22);
        if (a.fx === "pillar" && !earthLook) pillarFx(now, tc.x, tc.y - 1, tc.z);
        if (a.freezeMs && a.fx === "entomb") {
          // Earth Grip: stone closes round them from the ground and holds them.
          const feet = p.y - (PLAYER.halfHeight + PLAYER.radius);
          for (let k = 0; k < 7; k++) {
            const ang = (k / 7) * Math.PI * 2;
            spawnStone(now, 1, tc.x + Math.cos(ang) * 0.75, feet, tc.z + Math.sin(ang) * 0.75, 1.1 + Math.random() * 0.4, 0.3, a.freezeMs, (Math.random() - 0.5) * 0.5);
          }
          dust(now, tc.x, feet + 0.1, tc.z, 12, 1.2);
        } else if (freezeMs) spawnIceShell(now, tc.x, tc.y, tc.z, t.radius, freezeMs);
      }
      // A special that landed: its follow-up moves come at once, back to back (a clinch's knees).
      if (landed && a.then?.length) s.queue.push(...a.then);
      // Nothing close enough to hit: the strike throws a flame wave toward the
      // crosshair instead, so the combos work at range too. Finishers throw a bigger one.
      // A wave move raises a wall of water from the ground in front of her.
      if (a.fx === "wave") {
        const feet = p.y - (PLAYER.halfHeight + PLAYER.radius);
        // Her Tidal Wave (the special): she rides it, up on its crest, fighting from it as it rolls (slower and longer).
        const ride = a.id === getKit().slots.special?.id && a.element === "water";
        spawnWave(now, p.x + dir.x * 1.4, feet, p.z + dir.z * 1.4, dir.x, dir.z, a.radius * 4.2, 2.2 + a.radius * 1.5, a.damage, ride ? RIDE_TRAVEL_MS : undefined, ride ? RIDE_SPEED : undefined);
        addShake(0.5);
        if (ride) {
          combat.waveRide = { x: p.x + dir.x * 1.4, y: feet, z: p.z + dir.z * 1.4, dx: dir.x, dz: dir.z, bornAt: now, height: 2.2 + a.radius * 1.5, travelMs: RIDE_TRAVEL_MS, speed: RIDE_SPEED };
        }
      }
      if (a.fx === "vortex") {
        spawnVortex(now, a.damage, p.x, p.y - (PLAYER.halfHeight + PLAYER.radius), p.z);
        addShake(0.4);
      }
      if (earthLook && !a.landFx && (a.fx === "quake" || a.fx === "spikes" || a.fx === "pillar")) earthFx(a, now, p.x, p.y, p.z, dir);
      if (a.fx === "ring") spawnWaterRing(now, a.damage);
      if (a.fx === "gust" || a.fx === "shockwave" || a.fx === "tornado") windFx(a, now, p.x, p.y, p.z, dir);
      if (a.fx === "icewall") {
        // Ice Wall: three pillars of ice rise in a row in front of her (water first, then frozen).
        const feet = p.y - (PLAYER.halfHeight + PLAYER.radius);
        for (const side of [-1, 0, 1]) {
          const cx = p.x + dir.x * 1.8 - dir.z * side * 1.1, cz = p.z + dir.z * 1.8 + dir.x * side * 1.1;
          spawnIceShell(now, cx, feet + 1.05, cz, 0.75, 2200);
        }
        // ...and it is a real wall: solid for as long as the ice stands.
        spawnIceWall(now, p.x + dir.x * 1.8, feet + ICE_WALL.halfHeight, p.z + dir.z * 1.8, Math.atan2(dir.x, dir.z), 2200);
        addShake(0.3);
      }
      if (a.fx === "calldown") calldown(a, now, p.x, p.z, dir);
      if (a.fx === "geyser" || a.fx === "maelstrom") geyserFx(a, now, p, dir);
      // A wall of stone torn up in front (it stops shots), standing for a while.
      if (a.fx === "stonewall") {
        const feet = p.y - (PLAYER.halfHeight + PLAYER.radius);
        const cx = p.x + dir.x * 1.9, cz = p.z + dir.z * 1.9;
        spawnIceWall(now, cx, feet + ICE_WALL.halfHeight, cz, Math.atan2(dir.x, dir.z), 2400);
        for (const side of [-1, 0, 1]) spawnStone(now, 0, cx - dir.z * side * 1.15, feet, cz + dir.x * side * 1.15, 2.0 + (side === 0 ? 0.25 : 0), 0.6, 2300, (Math.random() - 0.5) * 0.12);
        dust(now, cx, feet + 0.1, cz, 16, 1.6);
        addShake(0.4);
      }
      // Fire built into the ground (a move with a landing does it when it lands instead).
      if ((a.fx === "firewall" || a.fx === "firering") && !a.landFx) fireGroundFx(a.fx, now, p, dir);
      // (moves with an effect of their own, like a wave or a quake, do not also throw a shot)
      const ownFx = a.fx === "calldown" || a.fx === "firewall" || a.fx === "firering" || a.fx === "stonewall" || a.fx === "wave" || a.fx === "geyser" || a.fx === "maelstrom" || a.fx === "vortex" || a.fx === "ring" || a.fx === "icewall" || a.fx === "quake" || a.fx === "spikes" || (earthLook && a.fx === "pillar") ||
        a.fx === "gust" || a.fx === "shockwave" || a.fx === "tornado";
      if (!hitAny && !combat.specialActive && !ownFx) {
        aimPoint(_aim, _pos);
        const { x: mx, y: my, z: mz } = throwOrigin(now, p.x, p.y, p.z);
        _dir.set(_aim.x - mx, _aim.y - my, _aim.z - mz).normalize();
        const big = a.damage >= 12;
        spawnProjectile(now, mx, my, mz, _dir.x, _dir.y, _dir.z, big ? 17 : 22, big ? 0.55 : Math.max(0.26, a.radius * 0.38), big ? 1100 : 850, a.damage * 0.7, big, { freezeMs: a.freezeMs });
      }
      // Ashen Tempest finisher: a fire explosion that hits everything around him.
      if (a.fx === "explosion") {
        // (the ultimate's finisher uses the ultimate's blast; any other move with one, a nova, its own)
        // (and a blast earlier in an ultimate, as in a Detonation, one sized by its own move)
        const flurry = getKit().slots.ultimate?.flurry;
        const ultimatePart = !!flurry?.some((f) => f.id === a.id);
        const finale = ultimatePart && flurry![flurry!.length - 1].id === a.id;
        explosion(now, p.x, p.y, p.z, dir, finale ? undefined : ultimatePart ? { radius: a.radius * 2.6, damage: a.damage } : { radius: 4.5, damage: a.damage });
      }
      // A pillar move throws a column of fire in front of him even on a miss.
      if (a.fx === "pillar" && !earthLook) {
        pillarFx(now, p.x + dir.x * 1.8, p.y - 0.6, p.z + dir.z * 1.8);
        addShake(0.35);
      }
    } else if (a.kind === "projectile") {
      aimPoint(_aim, _pos);
      const { x: mx, y: my, z: mz } = throwOrigin(now, p.x, p.y, p.z, true);
      _dir.set(_aim.x - mx, _aim.y - my, _aim.z - mz).normalize();
      spawnProjectile(now, mx, my, mz, _dir.x, _dir.y, _dir.z, a.speed, a.radius, a.lifetimeMs, a.damage, a.homing ?? false, { ice: a.ice, freezeMs: a.freezeMs, snake: a.snake, dragon: a.dragon, blade: a.blade, push: a.push, lift: a.lift, floors: a.floors });
    }
  }

  /**
   * Air moves. A gust is a cone of wind that throws back everything in front of
   * her; a shockwave bursts out all round her; a tornado tears off along the aim.
   */
  function windFx(a: Ability, now: number, px: number, py: number, pz: number, dir: { x: number; z: number }) {
    const feet = py - (PLAYER.halfHeight + PLAYER.radius);
    const hit = (t: Target, dmg: number, push: number, lift = 0) => {
      const c = t.center();
      if (t.onHit(dmg, c, { x: c.x - px, y: 0.4, z: c.z - pz }, { heavy: true, push, lift }) === false) return;
      gainSpecial(dmg);
      emitHit({ point: c, damage: dmg, element: "air", heavy: true });
      burst(now, c.x, c.y, c.z, true);
    };
    if (a.fx === "gust") {
      const reach = 6.5;
      gustFx(now, px + dir.x * 0.6, py + 0.2, pz + dir.z * 0.6, dir.x, dir.z, reach);
      for (const t of allTargets()) {
        if (!t.isAlive()) continue;
        const c = t.center();
        const dx = c.x - px, dz = c.z - pz, d = Math.hypot(dx, dz);
        if (d > reach + t.radius || d < 0.01 || (dx * dir.x + dz * dir.z) / d < 0.75) continue; // within about 40 degrees
        hit(t, Math.round(a.damage * 0.7), 11);
      }
      addShake(0.35);
    } else if (a.fx === "shockwave") {
      const reach = 4;
      spawnShockwave(now, px, feet + 0.15, pz, reach + 0.6, 420);
      dust(now, px, feet + 0.1, pz, 16, 1.6);
      for (const t of allTargets()) {
        if (!t.isAlive()) continue;
        const c = t.center();
        if (Math.hypot(c.x - px, c.z - pz) <= reach + t.radius) hit(t, Math.round(a.damage * 0.8), 12, 3);
      }
      addShake(0.6);
    } else if (a.fx === "tornado") {
      spawnTornado(now, px + dir.x * 1.6, feet, pz + dir.z * 1.6, dir.x, dir.z, Math.max(4, Math.round(a.damage * 0.3)));
      gustFx(now, px, py, pz, dir.x, dir.z, 3);
      addShake(0.45);
    }
  }

  /**
   * Earth moves. A quake throws a ring of spikes up around him; spikes erupt in
   * a line toward the aim; a pillar bursts up under the nearest target in front.
   * Each hits what it reaches once.
   */
  function earthFx(a: Ability, now: number, px: number, py: number, pz: number, dir: { x: number; z: number }) {
    const feet = py - (PLAYER.halfHeight + PLAYER.radius);
    const hit = (t: Target, dmg: number) => {
      const c = t.center();
      if (t.onHit(dmg, c, { x: c.x - px, y: 0.5, z: c.z - pz }, { heavy: true }) === false) return;
      gainSpecial(dmg);
      emitHit({ point: c, damage: dmg, element: "earth", heavy: true });
      burst(now, c.x, c.y, c.z, true);
    };
    if (a.fx === "quake") {
      const big = a.damage >= 16;
      const n = big ? 12 : 8;
      for (let i = 0; i < n; i++) {
        const ang = (i / n) * Math.PI * 2 + Math.random() * 0.2;
        const r = (big ? 2.4 : 1.8) + (i % 2) * 0.9;
        spawnStone(now, 1, px + Math.cos(ang) * r, feet, pz + Math.sin(ang) * r, (big ? 1.5 : 1.0) + Math.random() * 0.5, big ? 0.4 : 0.3, 700, (Math.random() - 0.5) * 0.4);
      }
      dust(now, px, feet + 0.1, pz, big ? 24 : 14, big ? 2.2 : 1.5);
      const reach = big ? 4.2 : 3.2;
      for (const t of allTargets()) {
        if (!t.isAlive()) continue;
        const c = t.center();
        if (Math.hypot(c.x - px, c.z - pz) <= reach + t.radius) hit(t, Math.round(a.damage * 0.8));
      }
      addShake(big ? 0.9 : 0.55);
    } else if (a.fx === "spikes") {
      const done = new Set<string>();
      for (let i = 0; i < 8; i++) {
        const d = 1.6 + i * 1.05;
        const sx = px + dir.x * d, sz = pz + dir.z * d;
        spawnStone(now + i * 45, 1, sx + (Math.random() - 0.5) * 0.4, feet, sz + (Math.random() - 0.5) * 0.4, 0.9 + i * 0.12, 0.32 + i * 0.03, 600, (Math.random() - 0.5) * 0.3);
        for (const t of allTargets()) {
          if (!t.isAlive() || done.has(t.id)) continue;
          const c = t.center();
          if (Math.hypot(c.x - sx, c.z - sz) <= 0.9 + t.radius) { done.add(t.id); hit(t, a.damage); }
        }
      }
      addShake(0.5);
    } else if (a.fx === "pillar") {
      // Under the nearest target in front, else a few metres ahead.
      let target: Target | null = null;
      let best = 9;
      for (const t of allTargets()) {
        if (!t.isAlive()) continue;
        const c = t.center();
        const dx = c.x - px, dz = c.z - pz;
        const d = Math.hypot(dx, dz);
        if (d < best && (dx * dir.x + dz * dir.z) / (d || 1) > 0.4) { best = d; target = t; }
      }
      const at = target ? target.center() : { x: px + dir.x * 3, y: py, z: pz + dir.z * 3 };
      spawnStone(now, 0, at.x, feet, at.z, 2.2, 0.55, 900);
      if (target) hit(target, a.damage);
      addShake(0.45);
    }
  }

  /**
   * Where a thrown attack leaves from: the striking hand for fire and water, but
   * for earth a rock torn out of the ground in front of him (never from his
   * body). `drawn`: the rock was already raised during the wind-up.
   */
  function throwOrigin(now: number, px: number, py: number, pz: number, drawn = false): { x: number; y: number; z: number } {
    if (!earthLook) return { x: combat.muzzleX, y: combat.muzzleY, z: combat.muzzleZ };
    const feet = py - (PLAYER.halfHeight + PLAYER.radius);
    const x = px + combat.aimDirX * 0.9, z = pz + combat.aimDirZ * 0.9;
    if (!drawn) spawnStone(now, 1, x, feet, z, 0.5, 0.26, 160);
    return { x, y: feet + 0.6, z };
  }

  /** Nearest living target within `range` of (x, z), or null. */
  /**
   * The element called down on the opponent, wherever they stand: a pillar of
   * fire under them, a freezing geyser, a stone spike tearing up, a tornado at
   * their feet. It strikes the target itself (it can still be dodged, parried
   * or blocked like any blow, unless they are caught in the special).
   */
  function calldown(a: Ability, now: number, px: number, pz: number, dir: { x: number; z: number }) {
    const t = nearestTarget(px, pz, 28);
    const c = t ? t.center() : { x: px + dir.x * 6, y: playerBody.current?.translation().y ?? 1, z: pz + dir.z * 6 };
    const feet = c.y - (PLAYER.halfHeight + PLAYER.radius);
    if (airLook) {
      spawnTornado(now, c.x, feet, c.z, dir.x * 0.15, dir.z * 0.15, 0); // (its damage is the strike's, below)
      spawnShockwave(now, c.x, feet + 0.2, c.z, 2.6, 420);
    } else if (earthLook) {
      spawnStone(now, 0, c.x, feet, c.z, 2.6, 0.7, 1500);
      for (let i = 0; i < 5; i++) {
        const k = (i / 5) * Math.PI * 2;
        spawnStone(now, 1, c.x + Math.cos(k) * 1.1, feet, c.z + Math.sin(k) * 1.1, 1.0 + (i % 2) * 0.4, 0.3, 1200, (Math.random() - 0.5) * 0.5);
      }
      dust(now, c.x, feet + 0.1, c.z, 14, 1.6);
    } else if (waterLook) {
      for (let i = 0; i < 3; i++) spawnSplash(now + i * 70, c.x + (Math.random() - 0.5) * 0.6, feet + 0.1 + i * 0.6, c.z + (Math.random() - 0.5) * 0.6, 1.6 - i * 0.3);
      spawnIceShell(now, c.x, feet + 0.4, c.z, 0.9, 700);
    } else {
      pillarFx(now, c.x, feet, c.z);
      explosionFx(now, c.x, feet + 0.6, c.z, dir.x, dir.z);
    }
    addShake(0.55);
    if (!t) return;
    const from = { x: c.x - px, y: 0, z: c.z - pz };
    if (t.onHit(a.damage, c, from, { heavy: true, special: true, freezeMs: waterLook ? 900 : 0, lift: airLook ? 6 : 0 }) === false) return;
    gainSpecial(a.damage);
    emitHit({ point: c, damage: a.damage, element: a.element, heavy: true });
    burst(now, c.x, c.y, c.z, true);
  }

  /** Whether a wall of ice stands between two points (a blow from one to the other is stopped by it). */
  function iceWallBetween(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }): boolean {
    if (!iceWalls.some((w) => w.alive)) return false;
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.01) return false;
    const hit = world.castRay(new rapier.Ray(from, { x: dx / len, y: dy / len, z: dz / len }), len, true, undefined, undefined, undefined, playerBody.current ?? undefined);
    return !!hit && iceWallColliders.has(hit.collider.handle);
  }

  function nearestTarget(x: number, z: number, range: number): Target | null {
    let best: Target | null = null;
    let bestD = range;
    for (const t of allTargets()) {
      if (!t.isAlive()) continue;
      const c = t.center();
      const d = Math.hypot(c.x - x, c.z - z);
      if (d < bestD) { bestD = d; best = t; }
    }
    return best;
  }

  /**
   * A ground slam lands: the fighter's element erupts around the impact, and
   * everything near it is hit. A higher fall hits harder and wider.
   */
  function slamImpact(now: number, x: number, y: number, z: number, fell: number) {
    const k = Math.min(1.7, 1 + fell / 7);
    const air = getKit().slots.air;
    const base = air && air.length ? air[air.length - 1].damage : 14;
    const damage = Math.round(base * 1.15 * k);
    const radius = Math.min(5.5, 3 + fell * 0.18);
    const feet = y - (PLAYER.halfHeight + PLAYER.radius);
    const dir = { x: combat.aimDirX, z: combat.aimDirZ };
    for (const t of allTargets()) {
      if (!t.isAlive()) continue;
      const c = t.center();
      const d = Math.hypot(c.x - x, c.z - z);
      if (d > radius + t.radius || Math.abs(c.y - y) > 2.5) continue;
      const dmg = Math.round(damage * (1 - 0.35 * Math.min(1, d / radius)));
      if (t.onHit(dmg, c, { x: c.x - x, y: 0.6, z: c.z - z }, { heavy: true, freezeMs: waterLook ? 900 : 0, push: airLook ? 13 : 0 }) === false) continue;
      gainSpecial(dmg);
      emitHit({ point: c, damage: dmg, element: waterLook ? "water" : earthLook ? "earth" : "fire", heavy: true });
      burst(now, c.x, c.y, c.z, true);
    }
    if (earthLook) {
      // The ground breaks: rings of stone burst up outward from the impact, one after another.
      for (let ring = 0; ring < 3; ring++) {
        const r = (1.4 + ring * 1.35) * (radius / 4.2);
        const n = 8 + ring * 5;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + ring * 0.3 + Math.random() * 0.15;
          spawnStone(now + ring * 80, 1, x + Math.cos(a) * r, feet, z + Math.sin(a) * r, (1.3 - ring * 0.25) * (0.8 + Math.random() * 0.5), 0.34 - ring * 0.05, 650 - ring * 120, (Math.random() - 0.5) * 0.5 + 0.25);
        }
      }
      dust(now, x, feet + 0.1, z, 30, radius * 0.55);
    } else if (airLook) {
      // Air: the landing blasts out a ring of wind that throws everything back.
      spawnShockwave(now, x, feet + 0.15, z, radius + 1.2, 480);
      spawnShockwave(now + 90, x, feet + 0.6, z, radius * 0.7, 380);
      dust(now, x, feet + 0.1, z, 26, radius * 0.5);
    } else if (waterLook) {
      // Water crashes out of the impact: crowns of spray, a ring of ice, and waves rolling away.
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        spawnSplash(now, x + Math.cos(a) * 1.6, feet + 0.1, z + Math.sin(a) * 1.6, 1.3);
      }
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const r = radius * 0.7;
        spawnIceShell(now + 120, x + Math.cos(a) * r, feet + 0.45, z + Math.sin(a) * r, 0.3, 1400);
      }
      for (const [wx, wz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) spawnWave(now, x + wx * 1.2, feet, z + wz * 1.2, wx, wz, 3.2, 1.4, 0);
      burst(now, x, feet + 0.4, z, true);
    } else {
      // Fire: the impact explodes in a ring of flame with a column at its heart.
      explosionFx(now, x, feet + 0.7, z, dir.x, dir.z);
      groundBlast(now, x, feet, z, 14);
    }
    addShake(Math.min(1, 0.6 * k));
  }

  /** The height of the ground under a point (its own height, if there is none within 20 m). */
  function groundUnder(x: number, y: number, z: number): number {
    const hit = world.castRay(new rapier.Ray({ x, y, z }, { x: 0, y: -1, z: 0 }), 20, true, undefined, WORLD_QUERY);
    return hit ? y - hit.timeOfImpact : y;
  }

  /** A great blast: the ultimate's finish, or (with `own`) a special's nova, at its own size and damage. */
  function explosion(now: number, x: number, y: number, z: number, dir: { x: number; z: number }, own?: { radius: number; damage: number }) {
    const u = getKit().slots.ultimate;
    const radius = own?.radius ?? u?.explosionRadius ?? 6;
    const baseDamage = own?.damage ?? u?.explosionDamage ?? 40;
    for (const t of allTargets()) {
      if (!t.isAlive()) continue;
      const c = t.center();
      const d = Math.hypot(c.x - x, c.z - z);
      if (d > radius + t.radius) continue;
      const falloff = 1 - 0.4 * Math.min(1, d / radius); // a little less at the edge
      const dmg = Math.round(baseDamage * falloff);
      const from = { x: c.x - x, y: 0, z: c.z - z };
      if (t.onHit(dmg, c, from, { heavy: true, freezeMs: waterLook ? 2200 : 0 }) === false) continue;
      emitHit({ point: c, damage: dmg, element: waterLook ? "water" : "fire", heavy: true });
      burst(now, c.x, c.y, c.z, true);
      if (waterLook) spawnIceShell(now, c.x, c.y, c.z, t.radius, 2200); // the tide freezes everything it reaches
    }
    if (airLook) {
      // The storm breaks: a great shockwave, dust flung out, and a tornado at the heart of it.
      const feet = y - (PLAYER.halfHeight + PLAYER.radius);
      spawnShockwave(now, x, feet + 0.2, z, radius + 1, 650);
      spawnShockwave(now + 120, x, feet + 0.8, z, radius * 0.7, 520);
      dust(now, x, feet + 0.1, z, 30, 2.8);
      spawnTornado(now, x, feet, z, dir.x, dir.z, 6);
    } else if (earthLook) {
      // The mountain answers: a ring of stone pillars bursts up around him.
      const feet = y - (PLAYER.halfHeight + PLAYER.radius);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const r = 3 + (i % 2) * 1.3;
        spawnStone(now, i % 2 ? 1 : 0, x + Math.cos(a) * r, feet, z + Math.sin(a) * r, 1.8 + (i % 3) * 0.5, 0.5, 1600);
      }
      dust(now, x, feet + 0.1, z, 30, 2.8);
    } else if (waterLook) {
      // Frozen Tide: the water crashes in around her and freezes into a ring of ice spikes.
      const feet = y - (PLAYER.halfHeight + PLAYER.radius);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const r = 3.0 + (i % 2) * 1.2;
        spawnIceShell(now, x + Math.cos(a) * r, feet + 0.55 + (i % 2) * 0.2, z + Math.sin(a) * r, 0.32 + (i % 2) * 0.1, 2600);
      }
      tideFx(now, x, feet, z, { reach: radius * 0.78, height: 1.25, frost: radius, freezes: true });
    } else {
      // Ashen Tempest: he lets it go at the top of his leap, and it bursts from the ground below him.
      tempestFx(now, x, groundUnder(x, y, z), z, radius);
    }
    addShake(1);
  }

  /** Start the signature special: rush at the nearest target, then the queued flurry. */
  function startSpecial(now: number, px: number, py: number, pz: number) {
    const u = getKit().slots.ultimate;
    if (!u) return;
    const target = nearestTarget(px, pz, 22);
    let dx = combat.aimDirX;
    let dz = combat.aimDirZ;
    let distanceToCover = u.rushMaxDistance * 0.6;
    if (target) {
      const c = target.center();
      const dist = Math.hypot(c.x - px, c.z - pz) || 1;
      dx = (c.x - px) / dist;
      dz = (c.z - pz) / dist;
      distanceToCover = Math.max(0, Math.min(u.rushMaxDistance, dist - u.rushMinDistance - target.radius));
    }
    combat.special = 0;
    combat.specialActive = true;
    s.queue = [...u.flurry];
    s.dashHit.clear();
    combat.dashDirX = dx; combat.dashDirY = 0; combat.dashDirZ = dz;
    combat.dashSpeed = Math.max(0.1, distanceToCover) / (u.rush.activeMs / 1000);
    combat.dashDamage = u.rush.damage;
    startAction(u.rush, now);
    combat.dashUntil = now + u.rush.activeMs;
    // Untouchable for the whole sequence.
    const total = totalMs(u.rush) + u.flurry.reduce((sum, a) => sum + totalMs(a), 0);
    combat.invulnerableUntil = now + total;
    s.fired = true;
  }

  /** Which chain left mouse plays: it depends on how you are moving (and falls back to the light chain). */
  function lightChain(): ChainId {
    const slots = getKit().slots;
    const pick = (want: ChainId): ChainId => (slots[want] ? want : "light");
    if ((vortex.alive || combat.waveRide) && slots.spout) return "spout"; // on the water spout (or riding a wave): rapid palms
    if (!playerState.grounded) return pick("air"); // flying or falling: the air chain, spin kick included
    const k = input.keys;
    const f = (k.has("KeyW") ? 1 : 0) - (k.has("KeyS") ? 1 : 0);
    const r = (k.has("KeyD") ? 1 : 0) - (k.has("KeyA") ? 1 : 0);
    if (f < 0) return pick("back");
    if (f > 0) return pick("forward");
    if (r < 0 && slots.sideLeft) return "sideLeft";
    if (r !== 0) return pick("side");
    return "light";
  }

  /** Which chain right mouse plays: its own string for each direction held (falls back to the plain heavy chain). */
  function heavyChain(): ChainId {
    const slots = getKit().slots;
    const pick = (want: ChainId): ChainId => (slots[want] ? want : "heavy");
    const k = input.keys;
    const f = (k.has("KeyW") ? 1 : 0) - (k.has("KeyS") ? 1 : 0);
    const r = (k.has("KeyD") ? 1 : 0) - (k.has("KeyA") ? 1 : 0);
    if (f < 0) return pick("heavyBack");
    if (f > 0) return pick("heavyForward");
    if (r < 0 && slots.heavySideLeft) return "heavySideLeft";
    if (r !== 0) return pick("heavySide");
    return "heavy";
  }

  /**
   * A water bender needs water for every move: take it from the reserve and
   * pull it to her hands (from a pool if one is near, else from the flask at
   * her hip). Returns false when there is not enough water. Fire needs nothing.
   */
  function drawWater(a: Ability, now: number): boolean {
    if (earthLook) {
      // Earth: the rock for a throw or a big move is torn out of the ground in front of him.
      const rb = playerBody.current;
      if (rb && (a.kind === "projectile" || (a.kind === "melee" && (a.launch || a.fx)))) {
        const p = rb.translation();
        const feet = p.y - (PLAYER.halfHeight + PLAYER.radius);
        spawnStone(now, 1, p.x + combat.aimDirX * 0.9, feet, p.z + combat.aimDirZ * 0.9, 0.55, 0.28, Math.max(120, a.windupMs * 0.8));
      }
      return true;
    }
    if (!waterLook) return true;
    // On a spout, the water is right under her feet: palms from it cost little.
    const cost = waterCost(a.kind === "dash" ? 10 : a.damage) * (vortex.alive || combat.waveRide ? 0.3 : 1);
    if (combat.water < cost) {
      combat.dryAt = now;
      return false;
    }
    combat.water -= cost;
    const rb = playerBody.current;
    if (!rb) return true;
    const p = rb.translation();
    const src = nearestSource(p.x, p.z);
    if (vortex.alive) {
      // Riding a spout: it comes up out of the column under her.
      combat.drawX = p.x; combat.drawY = p.y - 1.6; combat.drawZ = p.z;
    } else if (src) {
      combat.drawX = src.x; combat.drawY = 0.05; combat.drawZ = src.z;
    } else {
      // The flask on her left hip.
      const lx = -Math.cos(combat.bodyYaw), lz = Math.sin(combat.bodyYaw);
      combat.drawX = p.x + lx * 0.22; combat.drawY = p.y - 0.15; combat.drawZ = p.z + lz * 0.22;
    }
    combat.drawStartedAt = now;
    combat.drawMs = a.kind === "dash" ? 260 : Math.max(90, Math.min(380, a.windupMs * 0.85));
    return true;
  }

  /**
   * Where the evade goes: the movement keys (relative to the camera), or where
   * the camera faces when no key is held; tilted up or down by the camera's
   * pitch. On the ground it never dives into the floor, only climbs.
   */
  function evadeDirection(evade: Ability, out: THREE.Vector3) {
    const k = input.keys;
    const f = (k.has("KeyW") ? 1 : 0) - (k.has("KeyS") ? 1 : 0);
    const r = (k.has("KeyD") ? 1 : 0) - (k.has("KeyA") ? 1 : 0);
    let dx = -Math.sin(input.yaw) * f + Math.cos(input.yaw) * r;
    let dz = -Math.cos(input.yaw) * f - Math.sin(input.yaw) * r;
    const len = Math.hypot(dx, dz);
    if (len === 0) {
      dx = -Math.sin(input.yaw); dz = -Math.cos(input.yaw);
      // No direction held, with the opponent close in front: a sidestep round them (alternating
      // sides), not a dash straight into them.
      const rb = playerBody.current;
      const p = rb?.translation();
      const foe = p ? nearestTarget(p.x, p.z, 6) : null;
      const c = foe?.center();
      if (p && c) {
        const fx = c.x - p.x, fz = c.z - p.z;
        const d = Math.hypot(fx, fz) || 1;
        if ((fx * dx + fz * dz) / d > 0.3) {
          s.sidestep = -s.sidestep;
          dx = (-fz / d) * s.sidestep; dz = (fx / d) * s.sidestep;
        }
      }
    } else { dx /= len; dz /= len; }
    let elevation = evade.kind === "dash" && evade.ground ? 0 : Math.asin(Math.max(-1, Math.min(1, -Math.sin(input.pitch))));
    if (playerState.grounded && elevation < 0) elevation = 0;
    const flat = Math.cos(elevation);
    out.set(dx * flat, Math.sin(elevation), dz * flat);
  }

  /** Fire built into the ground: a wall of flame thrown across in front, or a ring of it all around. */
  function fireGroundFx(fx: "firewall" | "firering", now: number, p: { x: number; y: number; z: number }, dir: { x: number; z: number }) {
    const feet = p.y - (PLAYER.halfHeight + PLAYER.radius);
    const spots: [number, number][] = fx === "firewall"
      ? [-2, -1, 0, 1, 2].map((k): [number, number] => [p.x + dir.x * 2.8 - dir.z * k * 0.95, p.z + dir.z * 2.8 + dir.x * k * 0.95])
      : Array.from({ length: 9 }, (_, i): [number, number] => [p.x + Math.cos((i / 9) * Math.PI * 2) * 2.3, p.z + Math.sin((i / 9) * Math.PI * 2) * 2.3]);
    for (const [x, z] of spots) {
      spawnBurning(now, fighterId, x, feet, z, fx === "firewall" ? 4200 : 3600);
      for (let k = 0; k < 3; k++) spawnFlame(now, x + (Math.random() - 0.5) * 0.5, feet + 0.2, z + (Math.random() - 0.5) * 0.5, 0, 3 + Math.random() * 2, 0, 0.8, 600, 2);
    }
    addShake(0.35);
  }

  // --- held bending (X) --------------------------------------------------------

  /** The nearest living target roughly in front (within `cos` of the aim), up to `range` metres. */
  function targetInFront(px: number, pz: number, dir: { x: number; z: number }, range: number, cos: number): { t: Target; d: number } | null {
    let best: { t: Target; d: number } | null = null;
    for (const t of allTargets()) {
      if (!t.isAlive()) continue;
      const c = t.center();
      const dx = c.x - px, dz = c.z - pz, d = Math.hypot(dx, dz);
      if (d > range + t.radius || d < 0.01 || (dx * dir.x + dz * dir.z) / d < cos) continue;
      if (!best || d < best.d) best = { t, d };
    }
    return best;
  }

  /** While X is held: the element worked, every frame (see MeleeAbility.channel). */
  function workBend(a: MeleeAbility, now: number) {
    const rb = playerBody.current;
    if (!rb || !a.channel) return;
    const p = rb.translation();
    const dir = { x: combat.aimDirX, z: combat.aimDirZ };
    const feet = p.y - (PLAYER.halfHeight + PLAYER.radius);
    switch (a.channel.power) {
      case "flameStream": {
        // Fire pours from the hand in a widening stream...
        const mx = combat.muzzleX, my = combat.muzzleY, mz = combat.muzzleZ;
        for (let k = 0; k < 3; k++) {
          const sp = 12 + Math.random() * 6;
          spawnFlame(now, mx, my, mz, dir.x * sp + (Math.random() - 0.5) * 2.4, (Math.random() - 0.6) * 1.8, dir.z * sp + (Math.random() - 0.5) * 2.4, 0.4 + Math.random() * 0.35, 430, 0.3);
        }
        const hit = targetInFront(p.x, p.z, dir, 6.5, 0.93);
        // ...burning what it reaches, a little at a time...
        if (now - s.bendTick > 140 && hit) {
          s.bendTick = now;
          const c = hit.t.center();
          if (hit.t.onHit(2, c, { x: dir.x, y: 0, z: dir.z }, { heavy: false }) !== false) {
            gainSpecial(2);
            emitHit({ point: c, damage: 2, element: a.element, heavy: false });
          }
        }
        // ...and setting the ground alight where it lands.
        if (now - s.bendBurn > 240) {
          s.bendBurn = now;
          const reach = hit ? Math.max(1.5, hit.d) : 5.5;
          spawnBurning(now, fighterId, p.x + dir.x * reach, feet, p.z + dir.z * reach, 3500);
        }
        if (Math.random() < 0.05) addShake(0.08);
        break;
      }
      case "stoneWall": {
        // Torn up out of the ground in front of him once, held up while X is.
        if (!s.bendWall) {
          const cx = p.x + dir.x * 1.9, cz = p.z + dir.z * 1.9;
          s.bendWall = spawnIceWall(now, cx, feet + ICE_WALL.halfHeight, cz, Math.atan2(dir.x, dir.z), a.channel.maxMs + 400);
          for (const side of [-1, 0, 1]) {
            spawnStone(now, 0, cx - dir.z * side * 1.15, feet, cz + dir.x * side * 1.15, 2.1 + (side === 0 ? 0.25 : 0), 0.62, a.channel.maxMs + 300, (Math.random() - 0.5) * 0.12);
          }
          dust(now, cx, feet + 0.1, cz, 18, 1.8);
          addShake(0.45);
        }
        break;
      }
      case "barrage": {
        // Fire flung from the fists, one after another.
        if (now - s.bendTick > 170) {
          s.bendTick = now;
          aimPoint(_aim, _pos.set(p.x, p.y, p.z));
          _dir.set(_aim.x - combat.muzzleX, _aim.y - combat.muzzleY, _aim.z - combat.muzzleZ).normalize();
          spawnFlame(now, combat.muzzleX, combat.muzzleY, combat.muzzleZ, 0, 0, 0, 1.0, 140, 0);
          spawnProjectile(now, combat.muzzleX, combat.muzzleY, combat.muzzleZ, _dir.x + (Math.random() - 0.5) * 0.08, _dir.y, _dir.z + (Math.random() - 0.5) * 0.08, 28, 0.32, 900, 5, false, {});
          addShake(0.06);
        }
        break;
      }
      case "imbue": {
        // The element gathered into the limbs (shown on the hands and feet by PlayerModel while it lasts).
        combat.imbueUntil = Math.max(combat.imbueUntil, now + 2500 + combat.channelMs * 3);
        if (now - s.bendFx > 90) {
          s.bendFx = now;
          if (a.element === "fire") spawnFlame(now, p.x + (Math.random() - 0.5) * 0.8, feet + 0.1, p.z + (Math.random() - 0.5) * 0.8, 0, 2.5, 0, 0.6, 500, 2);
          else spawnSplash(now, p.x + (Math.random() - 0.5) * 0.8, feet + 0.1, p.z + (Math.random() - 0.5) * 0.8, 0.5);
        }
        break;
      }
      case "spinGuard": {
        // Everything that comes at them is turned aside while they spin; whoever is close is caught in it.
        combat.parryUntil = Math.max(combat.parryUntil, now + 120);
        if (now - s.bendFx > 70) {
          s.bendFx = now;
          const ang = (now / 120) % (Math.PI * 2);
          for (const k of [0, Math.PI]) {
            const x = p.x + Math.cos(ang + k) * 1.4, z = p.z + Math.sin(ang + k) * 1.4;
            if (a.element === "fire") spawnFlame(now, x, p.y, z, 0, 1.2, 0, 0.7, 380, 1);
            else spawnSplash(now, x, feet + 0.2, z, 0.5);
          }
        }
        if (now - s.bendTick > 420) {
          s.bendTick = now;
          for (const t of allTargets()) {
            if (!t.isAlive()) continue;
            const c = t.center();
            if (Math.hypot(c.x - p.x, c.z - p.z) > 2.2 + t.radius) continue;
            if (t.onHit(3, c, { x: c.x - p.x, y: 0, z: c.z - p.z }, { heavy: false, push: 4 }) !== false) emitHit({ point: c, damage: 3, element: a.element, heavy: false });
          }
        }
        break;
      }
      case "vacuum":
      case "undertow": {
        // The air (or the water) in front is drawn in, and whoever is in it comes with it.
        const water = a.channel.power === "undertow";
        const hit = targetInFront(p.x, p.z, dir, 11, 0.5);
        if (hit) {
          const c = hit.t.center();
          const tx = p.x - c.x, tz = p.z - c.z, d = Math.hypot(tx, tz) || 1;
          if (water) {
            // A stream of water running from them to her hands.
            const f = (now / 380) % 1;
            pushRibbon(`undertow:${fighterId}`, now, c.x + tx * f, c.y + (combat.muzzleY - c.y) * f, c.z + tz * f, 0.34);
            if (now - s.bendFx > 120) { s.bendFx = now; spawnSplash(now, c.x, feet + 0.1, c.z, 0.7); }
          } else if (now - s.bendFx > 110) {
            s.bendFx = now;
            gustFx(now, c.x, c.y, c.z, tx / d, tz / d, Math.min(4, d));
          }
          if (now - s.bendTick > 220 && d > 1.8) {
            s.bendTick = now;
            hit.t.onHit(1, c, { x: tx, y: 0, z: tz }, { heavy: false, push: 7.5 });
          }
        } else if (!water && now - s.bendFx > 110) {
          s.bendFx = now;
          gustFx(now, p.x + dir.x * 5, p.y, p.z + dir.z * 5, -dir.x, -dir.z, 4);
        }
        break;
      }
    }
  }

  /** X let go (or the bend ran its course): what it does as it is released. */
  function releaseBend(a: MeleeAbility, now: number, p: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }) {
    if (!a.channel) return;
    switch (a.channel.power) {
      case "flameStream":
      case "barrage":
        spawnFlame(now, combat.muzzleX, combat.muzzleY, combat.muzzleZ, dir.x * 5, 0.5, dir.z * 5, 1.5, 320, 0);
        break;
      case "imbue":
        // (the element stays in the limbs: see combat.imbueUntil)
        addShake(0.2);
        break;
      case "spinGuard": {
        // It bursts out: a ring of fire round them, or the still pool erupts under whoever is in front.
        if (a.element === "fire") fireGroundFx("firering", now, p, dir);
        else geyserFx(a, now, p, dir);
        break;
      }
      case "stoneWall":
        // The wall breaks forward: a line of spikes toward the aim.
        if (s.bendWall) s.bendWall.alive = false;
        s.bendWall = null;
        earthFx({ ...a, fx: "spikes" }, now, p.x, p.y, p.z, dir);
        break;
      case "vacuum":
        // The wind held in bursts back out.
        windFx({ ...a, fx: "shockwave" }, now, p.x, p.y, p.z, dir);
        break;
      case "undertow": {
        // The water around whoever it dragged in freezes.
        const feet = p.y - (PLAYER.halfHeight + PLAYER.radius);
        spawnSplash(now, p.x + dir.x * 1.6, feet + 0.1, p.z + dir.z * 1.6, 1.8);
        for (const t of allTargets()) {
          if (!t.isAlive()) continue;
          const c = t.center();
          if (Math.hypot(c.x - p.x, c.z - p.z) > 3.4 + t.radius) continue;
          if (t.onHit(a.damage, c, { x: dir.x, y: 0, z: dir.z }, { heavy: true, freezeMs: 1400 }) === false) continue;
          gainSpecial(a.damage);
          emitHit({ point: c, damage: a.damage, element: "water", heavy: true });
          spawnIceShell(now, c.x, c.y, c.z, t.radius, 1400);
        }
        addShake(0.5);
        break;
      }
    }
  }

  /**
   * A geyser bursts out of the ground under whoever is in front (or a few
   * metres ahead): it throws them up. A maelstrom is a great one that catches
   * them, carries them high, holds them spinning, then drives them into the floor.
   */
  function geyserFx(a: MeleeAbility, now: number, p: { x: number; y: number; z: number }, dir: { x: number; z: number }) {
    const feet = p.y - (PLAYER.halfHeight + PLAYER.radius);
    const big = a.fx === "maelstrom";
    const found = targetInFront(p.x, p.z, dir, big ? 10 : 8, 0.35);
    const at = found ? found.t.center() : { x: p.x + dir.x * 3.2, y: feet, z: p.z + dir.z * 3.2 };
    const c = { x: at.x, z: at.z };
    if (big) {
      // (it tears up a pace beyond him, never round him: it draws its catch to its centre)
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d < 2.4) { c.x = p.x + dir.x * 2.4; c.z = p.z + dir.z * 2.4; }
    }
    if (big) spawnGeyser(now, c.x, feet, c.z, 4, { height: 4.6, width: 1.5, maelstrom: { holdMs: 1700, slamDamage: Math.round(a.damage * 1.5) } });
    else spawnGeyser(now, c.x, feet, c.z, Math.round(a.damage * 0.8), { height: 3.6 });
    spawnSplash(now, c.x, feet + 0.1, c.z, big ? 1.8 : 1.1);
    addShake(big ? 0.5 : 0.3);
  }

  /** The fighter a target is, if it is one (a dummy is not). */
  const fighterOf = (t: Target) => (t.owner ? getFighter(t.owner) : undefined);

  /** This fighter's geysers: each throws whoever is over it; a maelstrom holds its catch up high, then slams it down. */
  function tendGeysers(now: number) {
    const rb = playerBody.current;
    const me = rb ? rb.translation() : { x: 0, y: 0, z: 0 };
    for (const g of geysers) {
      if (!g.alive || g.owner !== fighterId) continue;
      const age = now - g.bornAt;
      if (age > g.ms) { releaseGeyser(g); g.alive = false; continue; }
      if (age < GEYSER_RISE_MS) continue;
      const from = (c: { x: number; z: number }) => ({ x: c.x - me.x, y: 0.4, z: c.z - me.z });
      if (!g.maelstrom) {
        if (g.struck) continue;
        g.struck = true;
        for (const t of allTargets()) {
          if (!t.isAlive()) continue;
          const c = t.center();
          if (Math.hypot(c.x - g.x, c.z - g.z) > g.width + t.radius + 0.3 || c.y - g.y > g.height + 1) continue;
          if (t.onHit(g.damage, c, from(c), { heavy: true, lift: 11 }) === false) continue;
          gainSpecial(g.damage);
          emitHit({ point: c, damage: g.damage, element: "water", heavy: true });
          spawnSplash(now, c.x, c.y, c.z, 0.9);
        }
        continue;
      }
      // A maelstrom: it catches the first one in reach as it rises.
      if (!g.victim && !g.slammed && now < g.slamAt - 400) {
        for (const t of allTargets()) {
          if (!t.isAlive()) continue;
          const c = t.center();
          if (Math.hypot(c.x - g.x, c.z - g.z) > g.width + t.radius + 0.8 || c.y - g.y > g.height + 1) continue;
          if (t.onHit(g.damage, c, from(c), { heavy: true, special: true, lift: fighterOf(t) ? 0 : 12 }) === false) continue;
          g.victim = t.id;
          gainSpecial(g.damage);
          emitHit({ point: c, damage: g.damage, element: "water", heavy: true, label: "Maelstrom!" });
          break;
        }
      }
      const t = g.victim ? getTarget(g.victim) : undefined;
      const f = t ? fighterOf(t) : undefined;
      if (t && !g.slammed && now < g.slamAt) {
        // Held up in it, spinning, helpless; it grinds at them.
        if (f) {
          f.combat.suspend = { x: g.x, y: g.y + g.height * 0.62, z: g.z, until: g.slamAt + 40 };
          f.combat.hitUntil = Math.max(f.combat.hitUntil, g.slamAt + 120);
          f.combat.lockUntil = Math.max(f.combat.lockUntil, g.slamAt + 120);
        }
        if (now - g.lastTick > 320 && g.slamAt - now > 220 && t.isAlive()) {
          g.lastTick = now;
          const c = t.center();
          if (t.onHit(3, c, from(c), { heavy: false, special: true }) !== false) {
            gainSpecial(3);
            emitHit({ point: c, damage: 3, element: "water", heavy: false });
          }
        }
      } else if (!g.slammed && now >= g.slamAt) {
        // ...then it collapses, and drives them down into the floor.
        g.slammed = true;
        if (f) f.combat.suspend = null;
        if (t && t.isAlive()) {
          const c = t.center();
          if (t.onHit(g.slamDamage, c, from(c), { heavy: true, special: true, lift: -30, floors: true }) !== false) {
            gainSpecial(g.slamDamage);
            emitHit({ point: c, damage: g.slamDamage, element: "water", heavy: true, label: "Slammed!" });
          }
        }
        // The water comes down with them: a crash of spray where they land.
        spawnSplash(now, g.x, g.y + 0.1, g.z, 2.4);
        for (let k = 0; k < 10; k++) {
          const ang = (k / 10) * Math.PI * 2;
          spawnIceTile(now, g.x + Math.cos(ang) * 1.6, g.y + 0.03, g.z + Math.sin(ang) * 1.6);
        }
        addShake(0.9);
      }
    }
  }

  /** A geyser ending lets go of whoever it held. */
  function releaseGeyser(g: Geyser) {
    if (!g.victim) return;
    const t = getTarget(g.victim);
    const f = t ? fighterOf(t) : undefined;
    if (f) f.combat.suspend = null;
  }

  // --- techniques: bending that is more than a blow ------------------------------

  /** A hit from a technique: lands it (or not: dodged, parried), and gives the meter and the numbers. */
  function techHit(t: Target, damage: number, from: { x: number; z: number }, info: Parameters<Target["onHit"]>[3], element: "fire" | "water" | "earth" | "air", label?: string): boolean {
    const c = t.center();
    if (t.onHit(damage, c, { x: c.x - from.x, y: 0.4, z: c.z - from.z }, info) === false) return false;
    gainSpecial(damage);
    emitHit({ point: c, damage, element, heavy: !!info?.heavy, label });
    return true;
  }

  /** Locks a fighter up for a while (lightning through them, held in a sphere of wind). */
  function hold(t: Target, until: number) {
    const f = fighterOf(t);
    if (!f) return;
    f.combat.hitUntil = Math.max(f.combat.hitUntil, until);
    f.combat.lockUntil = Math.max(f.combat.lockUntil, until);
  }

  function techFx(a: MeleeAbility, now: number, p: { x: number; y: number; z: number }, dir: { x: number; z: number }) {
    const feet = p.y - (PLAYER.halfHeight + PLAYER.radius);
    if (a.fx === "lightning") {
      lightning(a, now, p, dir);
    } else if (a.fx === "whip") {
      // It cracks out ahead and sweeps across; each lash goes the other way from the last.
      const sweep = combat.actionSeq % 2 === 0 ? 1 : -1;
      spawnTechnique(now, "whip", {
        ms: 520, x: combat.muzzleX, y: combat.muzzleY, z: combat.muzzleZ, dx: dir.x, dz: dir.z,
        reach: Math.max(5.2, a.range * 2.3), damage: a.damage, sweep,
        pull: a.push && a.push < 0 ? -a.push : 0, ignite: a.ignite ?? (a.element === "fire" ? 1800 : 0),
      });
      addShake(0.25);
    } else if (a.fx === "tentacles") {
      spawnTechnique(now, "tentacles", { ms: 1800, x: p.x, y: feet, z: p.z, reach: 5.4, damage: a.damage, sweep: 1 });
      combat.parryUntil = Math.max(combat.parryUntil, now + 1500); // the arms turn blows aside while they lash
      // The water surges up round her and out, and frost runs across the ground under it.
      tideFx(now, p.x, feet, p.z, { reach: 3.3, height: 0.85, frost: 3.8, freezes: false });
      addShake(0.5);
    } else if (a.fx === "lava") {
      // Under the one in front, wherever they stand (a pace ahead if nobody is).
      const found = targetInFront(p.x, p.z, dir, 12, 0.3);
      const c = found ? found.t.center() : { x: p.x + dir.x * 4.5, y: p.y, z: p.z + dir.z * 4.5 };
      spawnTechnique(now, "lava", { ms: 4600, x: c.x, y: feet, z: c.z, reach: 2.4, damage: a.damage });
      // The ground cracks first: a moment to see it coming.
      dust(now, c.x, feet + 0.1, c.z, 18, 1.8);
      for (let k = 0; k < 5; k++) {
        const ang = (k / 5) * Math.PI * 2 + Math.random() * 0.4;
        spawnStone(now, 2, c.x + Math.cos(ang) * 1.9, feet, c.z + Math.sin(ang) * 1.9, 0.35, 0.5, LAVA_ERUPT_MS + 200, (Math.random() - 0.5) * 0.6);
      }
      addShake(0.6);
    } else if (a.fx === "sphere") {
      const found = targetInFront(p.x, p.z, dir, 8, 0.3);
      const c = found ? found.t.center() : { x: p.x + dir.x * 3, y: p.y, z: p.z + dir.z * 3 };
      spawnTechnique(now, "sphere", { ms: 1700, x: c.x, y: feet + 1.9, z: c.z, tx: c.x, ty: feet + 1.9, tz: c.z, dx: dir.x, dz: dir.z, reach: 1.6, damage: a.damage });
      gustFx(now, p.x, p.y, p.z, dir.x, dir.z, 4);
      addShake(0.5);
    } else if (a.fx === "icespikes") {
      // A path of ice spikes racing out along the ground; whoever it reaches is frozen where they stand.
      const done = new Set<string>();
      const freezeMs = a.freezeMs ?? 1100;
      for (let i = 0; i < 9; i++) {
        const d = 1.4 + i * 0.95;
        const sx = p.x + dir.x * d, sz = p.z + dir.z * d;
        for (const side of i % 2 ? [-0.35, 0.35] : [0]) {
          spawnStone(now + i * 40, 1, sx - dir.z * side + (Math.random() - 0.5) * 0.25, feet, sz + dir.x * side + (Math.random() - 0.5) * 0.25, 0.8 + i * 0.1, 0.26 + i * 0.025, 700, (Math.random() - 0.5) * 0.35, "ice");
        }
        for (const t of allTargets()) {
          if (!t.isAlive() || done.has(t.id)) continue;
          const c = t.center();
          if (Math.hypot(c.x - sx, c.z - sz) > 0.9 + t.radius) continue;
          done.add(t.id);
          if (techHit(t, a.damage, p, { heavy: true, freezeMs }, "water")) spawnIceShell(now, c.x, c.y, c.z, t.radius, freezeMs);
        }
      }
      spawnSplash(now, p.x + dir.x * 1.4, feet + 0.1, p.z + dir.z * 1.4, 0.9);
      addShake(0.45);
    }
  }

  /**
   * Lightning: drawn out of the circle of the arms and let go from the
   * fingertips. It reaches far and lands at once: whoever it strikes is locked
   * up for a moment, and only a wall (or a dodge, or a parry) stops it.
   */
  function lightning(a: MeleeAbility, now: number, p: { x: number; y: number; z: number }, dir: { x: number; z: number }) {
    const from = { x: combat.muzzleX, y: combat.muzzleY, z: combat.muzzleZ };
    const found = targetInFront(p.x, p.z, dir, 16, 0.8);
    let to: { x: number; y: number; z: number };
    if (found) {
      const c = found.t.center();
      to = { x: c.x, y: c.y + 0.2, z: c.z };
    } else {
      aimPoint(_aim, _pos);
      const dx = _aim.x - from.x, dy = _aim.y - from.y, dz = _aim.z - from.z;
      const d = Math.hypot(dx, dy, dz) || 1, len = Math.min(16, d);
      to = { x: from.x + (dx / d) * len, y: from.y + (dy / d) * len, z: from.z + (dz / d) * len };
    }
    const walled = !!found && iceWallBetween(from, to);
    spawnTechnique(now, "bolt", { ms: 320, x: from.x, y: from.y, z: from.z, tx: to.x, ty: to.y, tz: to.z, damage: a.damage });
    const was = borrowLook("air"); // (white-blue sparks, not orange)
    for (let k = 0; k < 14; k++) spawnSpark(now, from.x, from.y, from.z, (Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 6, 0.07, 300);
    if (walled) shatter(now, to.x, to.y, to.z, true);
    else if (found && techHit(found.t, a.damage, p, { heavy: true, push: a.push ?? 7 }, "fire", "Lightning!")) {
      hold(found.t, now + 750);
      for (let k = 0; k < 26; k++) spawnSpark(now, to.x, to.y, to.z, (Math.random() - 0.5) * 9, (Math.random() - 0.2) * 7, (Math.random() - 0.5) * 9, 0.08, 520);
    }
    restoreLook(was);
    addShake(0.75);
  }

  /** This fighter's techniques, every frame: what they strike, and the element thrown off them. */
  function tendTechniques(now: number) {
    const rb = playerBody.current;
    const me = rb ? rb.translation() : null;
    for (const t of techniques) {
      if (!t.alive || t.owner !== fighterId) continue;
      const age = now - t.bornAt;
      if (age > t.ms) {
        // (a long frame must not swallow it: a whip still lands what it swept, the arms still strike)
        if (t.kind === "whip") whipHits(t, now, 1);
        endTechnique(t, now);
        t.alive = false;
        continue;
      }
      if (t.kind === "bolt") {
        if (Math.random() < 0.7) {
          const was = borrowLook("air");
          spawnSpark(now, t.tx, t.ty, t.tz, (Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 6, 0.06, 300);
          restoreLook(was);
        }
      } else if (t.kind === "whip") tendWhip(t, now, age);
      else if (t.kind === "tentacles" && me) tendTentacles(t, now, age, me);
      else if (t.kind === "lava") tendLava(t, now, age);
      else if (t.kind === "sphere") tendSphere(t, now, age);
    }
  }

  function tendWhip(t: Technique, now: number, age: number) {
    // It stays in the hand that cracks it.
    t.x = combat.muzzleX; t.y = combat.muzzleY; t.z = combat.muzzleZ;
    const k = age / t.ms;
    // The element thrown off along its length.
    for (let n = 0; n < 5; n++) {
      const sN = Math.random();
      whipPoint(t, sN, now, _tmpP);
      spawnFlame(now, _tmpP.x, _tmpP.y, _tmpP.z, (Math.random() - 0.5) * 0.8, 0.4, (Math.random() - 0.5) * 0.8, 0.28 + 0.2 * (1 - sN), 260, 0.8);
    }
    whipHits(t, now, k);
  }

  /** Whoever the whip has swept across by this point of its lash (k: 0..1), struck once each. */
  function whipHits(t: Technique, now: number, k: number) {
    if (k < 0.12) return;
    // (judged at full stretch once it has cracked out, up to where its sweep ends)
    const kk = Math.min(k, 0.86);
    const ang = whipAngle(t, kk), reach = t.reach * whipExtent(Math.max(0.18, kk));
    for (const target of allTargets()) {
      if (!target.isAlive() || t.struck.includes(target.id)) continue;
      const c = target.center();
      const vx = c.x - t.x, vz = c.z - t.z, d = Math.hypot(vx, vz);
      if (d > reach + target.radius + 0.3 || d < 0.01) continue;
      const phi = Math.atan2(t.dx * vz - t.dz * vx, t.dx * vx + t.dz * vz);
      if (Math.abs(phi) > 1.35 || t.sweep * (ang - phi) < -0.25) continue;
      t.struck.push(target.id);
      const fire = t.elem === 0;
      if (!techHit(target, t.damage, t, { heavy: true, melee: true, push: t.pull ? -t.pull : 4 }, fire ? "fire" : "water")) continue;
      burst(now, c.x, c.y, c.z, true);
      if (fire && t.ignite) spawnBurning(now, fighterId, c.x, t.y - 1.3, c.z, t.ignite);
      if (!fire) spawnSplash(now, c.x, c.y, c.z, 0.8);
      addShake(0.35);
    }
  }

  function tendTentacles(t: Technique, now: number, age: number, me: { x: number; y: number; z: number }) {
    t.x = me.x; t.z = me.z; t.y = me.y - (PLAYER.halfHeight + PLAYER.radius);
    // Spray off the tips as they lash.
    for (let i = 0; i < TENTACLES; i++) {
      if (Math.random() > 0.35) continue;
      tentaclePoint(t, i, 1, now, _tmpP);
      spawnFlame(now, _tmpP.x, _tmpP.y, _tmpP.z, (Math.random() - 0.5) * 2, Math.random(), (Math.random() - 0.5) * 2, 0.35, 320, 0);
    }
    // A lash every beat: everyone in their reach is struck and thrown back a little.
    const beat = Math.floor(age / TENTACLE_LASH_MS);
    if (beat > t.phase && age < t.ms - 320) {
      t.phase = beat;
      for (const target of allTargets()) {
        if (!target.isAlive()) continue;
        const c = target.center();
        const d = Math.hypot(c.x - t.x, c.z - t.z);
        if (d > t.reach + target.radius) continue;
        const dmg = Math.max(2, Math.round(t.damage * 0.22));
        // (the arms wrap round whoever is far out and reel them in; close in, they batter them back a little)
        if (techHit(target, dmg, t, { heavy: false, special: true, push: d > 2.6 ? -6 : 2 }, "water")) spawnSplash(now, c.x, c.y, c.z, 0.6);
      }
      addShake(0.2);
    }
    // ...and to end, every arm strikes at once and freezes where it lands.
    if (t.sweep && age >= t.ms - 320) tentacleFinale(t, now);
  }

  function tentacleFinale(t: Technique, now: number) {
    t.sweep = 0;
    for (const target of allTargets()) {
      if (!target.isAlive()) continue;
      const c = target.center();
      if (Math.hypot(c.x - t.x, c.z - t.z) > t.reach + target.radius + 0.5) continue;
      if (techHit(target, t.damage, t, { heavy: true, special: true, freezeMs: 1500 }, "water", "Octopus Form!")) spawnIceShell(now, c.x, c.y, c.z, target.radius, 1500);
    }
    // Frozen Tide: the wave breaks outward and freezes where it stands, the frost reaching everyone it caught.
    tideFx(now, t.x, t.y, t.z, { reach: t.reach * 0.78, height: 1.25, frost: t.reach + 0.5, freezes: true });
    addShake(0.8);
  }

  function tendLava(t: Technique, now: number, age: number) {
    const was = borrowLook("fire"); // (molten rock burns as fire, whoever bent it)
    if (age < LAVA_ERUPT_MS) {
      // Glowing through the cracks: embers and smoke rising before it breaks.
      if (Math.random() < 0.6) spawnSpark(now, t.x + (Math.random() - 0.5) * 2, t.y + 0.1, t.z + (Math.random() - 0.5) * 2, 0, 2 + Math.random() * 2, 0, 0.07, 500);
    } else if (t.phase === 0) {
      t.phase = 1;
      // It breaks through: a column of lava, molten rock thrown up round it.
      for (let k = 0; k < 22; k++) {
        const ang = Math.random() * Math.PI * 2, r = 0.3 + Math.random() * 1.2;
        spawnFlame(now, t.x + Math.cos(ang) * r, t.y + 0.2, t.z + Math.sin(ang) * r, Math.cos(ang) * 2.5, 5 + Math.random() * 8, Math.sin(ang) * 2.5, 0.45 + Math.random() * 0.4, 650, 0.5);
      }
      // (dark rock flung out with it)
      const rock = borrowLook("earth");
      for (let k = 0; k < 14; k++) spawnSpark(now, t.x, t.y + 0.4, t.z, (Math.random() - 0.5) * 9, 4 + Math.random() * 6, (Math.random() - 0.5) * 9, 0.14, 900);
      restoreLook(rock);
      for (let k = 0; k < 24; k++) spawnSpark(now, t.x, t.y + 0.5, t.z, (Math.random() - 0.5) * 8, 5 + Math.random() * 7, (Math.random() - 0.5) * 8, 0.12, 900);
      for (let k = 0; k < 7; k++) {
        const ang = (k / 7) * Math.PI * 2 + Math.random() * 0.3;
        spawnStone(now, 1, t.x + Math.cos(ang) * 1.5, t.y, t.z + Math.sin(ang) * 1.5, 1.2 + Math.random() * 0.8, 0.38, 900, Math.cos(ang) * 0.35, "molten");
      }
      for (const target of allTargets()) {
        if (!target.isAlive()) continue;
        const c = target.center();
        if (Math.hypot(c.x - t.x, c.z - t.z) > 1.9 + target.radius) continue;
        if (techHit(target, t.damage, t, { heavy: true, special: true, lift: 12 }, "earth", "Molten Core!")) burst(now, c.x, c.y, c.z, true);
      }
      addShake(1);
    } else {
      // The pool: it bubbles, and burns whoever stands in it.
      if (Math.random() < 0.8) {
        const ang = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * t.reach * 0.85;
        spawnFlame(now, t.x + Math.cos(ang) * r, t.y + 0.05, t.z + Math.sin(ang) * r, 0, 1.2, 0, 0.3 + Math.random() * 0.3, 480, 1.2);
      }
      if (now - t.lastTick > LAVA_TICK_MS && t.ms - age > 300) {
        t.lastTick = now;
        for (const target of allTargets()) {
          if (!target.isAlive()) continue;
          const c = target.center();
          if (Math.hypot(c.x - t.x, c.z - t.z) > t.reach + target.radius * 0.5 || c.y - t.y > 2.2) continue;
          techHit(target, 4, t, { heavy: false }, "earth");
        }
      }
    }
    restoreLook(was);
  }

  /** Where the sphere of wind is now: it forms where it caught them, then carries them off along the way she sent it. */
  function spherePos(t: Technique, age: number) {
    const go = (Math.max(0, age - SPHERE_FORM_MS) / 1000) * SPHERE_SPEED;
    t.x = t.tx + t.dx * go;
    t.z = t.tz + t.dz * go;
    t.y = t.ty + Math.min(0.6, go * 0.12);
  }

  function tendSphere(t: Technique, now: number, age: number) {
    spherePos(t, age);
    // Wind tearing round it.
    for (let n = 0; n < 3; n++) {
      const a1 = Math.random() * Math.PI * 2, a2 = (Math.random() - 0.5) * Math.PI;
      const r = t.reach * 1.05;
      const ox = Math.cos(a1) * Math.cos(a2) * r, oy = Math.sin(a2) * r, oz = Math.sin(a1) * Math.cos(a2) * r;
      spawnFlame(now, t.x + ox, t.y + oy, t.z + oz, -oz * 5, 0.5, ox * 5, 0.4, 260, 0);
    }
    if (!t.victim) {
      for (const target of allTargets()) {
        if (!target.isAlive()) continue;
        const c = target.center();
        if (Math.hypot(c.x - t.x, c.z - t.z) > t.reach + target.radius + 0.4) continue;
        if (!techHit(target, Math.round(t.damage * 0.4), t, { heavy: true, special: true }, "air", "Caught!")) continue;
        t.victim = target.id;
        break;
      }
    }
    const v = t.victim ? getTarget(t.victim) : undefined;
    if (!v || !v.isAlive()) return;
    const f = fighterOf(v);
    if (f) f.combat.suspend = { x: t.x, y: t.y, z: t.z, until: t.bornAt + t.ms + 60 };
    hold(v, t.bornAt + t.ms + 150);
    if (now - t.lastTick > 300 && t.ms - age > 250) {
      t.lastTick = now;
      techHit(v, 3, t, { heavy: false, special: true }, "air");
    }
  }

  /** A technique running out: a sphere bursts and throws its catch; anything held is let go. */
  function endTechnique(t: Technique, now: number) {
    const v = t.victim ? getTarget(t.victim) : undefined;
    const f = v ? fighterOf(v) : undefined;
    if (f) f.combat.suspend = null;
    if (t.kind === "tentacles" && t.sweep) tentacleFinale(t, now);
    if (t.kind === "sphere") {
      spawnShockwave(now, t.x, t.y - 1.4, t.z, 4.5, 460);
      gustFx(now, t.x, t.y, t.z, t.dx, t.dz, 4);
      if (v && v.isAlive()) techHit(v, Math.round(t.damage * 1.2), { x: t.x - t.dx, z: t.z - t.dz }, { heavy: true, special: true, push: 15, lift: 7, floors: true }, "air", "Eye of the Storm!");
      addShake(0.9);
    }
    t.victim = null;
  }

  /** The ground this fighter set burning: flames on it, and it hurts whoever stands in it. */
  function tendBurning(now: number) {
    for (const b of burning) {
      if (!b.alive || b.owner !== fighterId) continue;
      if (now > b.until) { b.alive = false; continue; }
      if (now - b.lastFx > 80) {
        b.lastFx = now;
        burningFx(now, b);
      }
      if (now - b.lastHit < 450) continue;
      for (const t of allTargets()) {
        if (!t.isAlive()) continue;
        const c = t.center();
        if (Math.hypot(c.x - b.x, c.z - b.z) > 1.1 + t.radius || c.y - b.y > 2.2) continue;
        b.lastHit = now;
        if (t.onHit(3, c, { x: c.x - b.x, y: 0.2, z: c.z - b.z }, { heavy: false }) === false) continue;
        gainSpecial(3);
        emitHit({ point: c, damage: 3, element: "fire", heavy: false });
      }
    }
  }

  /**
   * The combo button to act on (see core/presses.ts). When both wait, the other is
   * remembered through the strike the first one starts (see spendPress), so light,
   * heavy tapped quickly plays light, then heavy.
   */
  function waiting(now: number): "light" | "heavy" | null {
    return nextPress(
      { pressedAt: s.attackPressedAt, waits: queued(s.attackPressedAt, now), held: input.attackHeld },
      // (a hold that charged a strike belongs to that strike)
      { pressedAt: s.heavyPressedAt, waits: queued(s.heavyPressedAt, now), held: input.heavyHeld && !s.charging },
    );
  }
  /** `used` has just started a strike: its press is spent, and the other one, if it was waiting, still is. */
  function spendPress(used: "light" | "heavy", bothWaited: boolean, now: number): void {
    s.attackPressedAt = used === "heavy" && bothWaited ? now : -1e9;
    s.heavyPressedAt = used === "light" && bothWaited ? now : -1e9;
  }

  /** Start the next step of a combo chain. Returns false while the last step is still recovering. */
  function tryChain(chain: ChainId, now: number): boolean {
    const steps: readonly Ability[] | undefined = getKit().slots[chain];
    if (!steps || steps.length === 0) return false;
    let step = nextStep(combat.chains[chain], now, steps);
    if (step !== null && !isReady(combat.cooldowns, steps[step].id, now)) step = 0;
    if (step === null) return false;
    if (!drawWater(steps[step], now)) return false;
    // Starting one chain drops the others' progress.
    for (const other of CHAIN_IDS) if (other !== chain) combat.chains[other] = freshCombo;
    startAction(steps[step], now);
    combat.chains[chain] = performStep(step, now, steps);
    // (for the HUD: this move is hit `step` of that combo)
    combat.comboChain = chain;
    combat.comboStep = step;
    combat.comboActionSeq = combat.actionSeq;
    return true;
  }

  /** Ember Jet: burn every target the jet passes through, once each. */
  function jetDamage(now: number, px: number, py: number, pz: number) {
    for (const t of allTargets()) {
      if (!t.isAlive() || s.dashHit.has(t.id)) continue;
      const tc = t.center();
      // (the ultimate's rush stops a pace short of them, so its reach covers that pace: it must land to catch them)
      const reach = combat.specialActive ? 0.9 + (getKit().slots.ultimate?.rushMinDistance ?? 0) + 0.3 : 0.9;
      if (!spheresOverlap({ x: px, y: py, z: pz }, reach, tc, t.radius)) continue;
      s.dashHit.add(t.id);
      const point = { x: (px + tc.x) / 2, y: (py + tc.y) / 2, z: (pz + tc.z) / 2 };
      const dir = { x: combat.dashDirX, y: 0, z: combat.dashDirZ };
      if (t.onHit(combat.dashDamage, point, dir, { heavy: true, melee: true }) === false) continue;
      gainSpecial(combat.dashDamage);
      emitHit({ point, damage: combat.dashDamage, element: "fire", heavy: true });
      burst(now, point.x, point.y, point.z, true);
      addShake(0.5);
    }
  }

  /** A homing flame bends toward the nearest living target in front of it (within about 40 degrees). */
  function steerHoming(pr: (typeof projectiles)[number], dt: number) {
    const speed = Math.hypot(pr.vx, pr.vy, pr.vz) || 1;
    const dx = pr.vx / speed, dy = pr.vy / speed, dz = pr.vz / speed;
    let best: { x: number; y: number; z: number } | null = null;
    let bestD = 30;
    for (const t of allTargets()) {
      if (!t.isAlive()) continue;
      const c = t.center();
      const ex = c.x - pr.x, ey = c.y - pr.y, ez = c.z - pr.z;
      const d = Math.hypot(ex, ey, ez);
      if (d < 0.5 || d >= bestD) continue;
      if ((dx * ex + dy * ey + dz * ez) / d < Math.cos(0.7)) continue; // behind or too far off line
      bestD = d;
      best = { x: ex / d, y: ey / d, z: ez / d };
    }
    if (!best) return;
    const k = Math.min(1, 2.6 * dt); // how sharply it can bend this frame
    let nx = dx + (best.x - dx) * k, ny = dy + (best.y - dy) * k, nz = dz + (best.z - dz) * k;
    const n = Math.hypot(nx, ny, nz) || 1;
    nx /= n; ny /= n; nz /= n;
    pr.vx = nx * speed; pr.vy = ny * speed; pr.vz = nz * speed;
  }

  function updateProjectiles(now: number, dt: number) {
    const rb = playerBody.current;
    for (const pr of projectiles) {
      if (!pr.alive || pr.owner !== fighterId) continue; // each fighter moves its own shots
      if (now - pr.bornAt > pr.lifetimeMs) {
        pr.alive = false;
        burst(now, pr.x, pr.y, pr.z, false);
        continue;
      }
      if (pr.homing) steerHoming(pr, dt);
      const a = { x: pr.x, y: pr.y, z: pr.z };
      const b = { x: pr.x + pr.vx * dt, y: pr.y + pr.vy * dt, z: pr.z + pr.vz * dt };

      // Targets first (swept, so a fast bolt cannot skip through one).
      let bestT: number | null = null;
      let bestTarget: Target | null = null;
      for (const t of allTargets()) {
        if (!t.isAlive()) continue;
        const hitT = sweepSphereHit(a, b, pr.radius, t.center(), t.radius);
        if (hitT !== null && (bestT === null || hitT < bestT)) { bestT = hitT; bestTarget = t; }
      }
      const hitPoint = bestT !== null ? { x: a.x + (b.x - a.x) * bestT, y: a.y + (b.y - a.y) * bestT, z: a.z + (b.z - a.z) * bestT } : null;
      if (bestTarget && hitPoint && bestTarget.onHit(pr.damage, hitPoint, { x: pr.vx, y: pr.vy, z: pr.vz }, { heavy: true, freezeMs: pr.freezeMs, shot: pr, push: pr.push || undefined, lift: pr.lift || undefined, floors: pr.floors }) !== false) {
        const point = hitPoint;
        if (pr.dragon) {
          // The dragon bites: a burst of fire that rears up round them.
          for (let k = 0; k < 18; k++) {
            const ang = (k / 18) * Math.PI * 2;
            spawnFlame(now, point.x + Math.cos(ang) * 0.6, point.y - 0.6, point.z + Math.sin(ang) * 0.6, Math.cos(ang) * 2.5, 4 + Math.random() * 3, Math.sin(ang) * 2.5, 1.0, 520, 2);
          }
          emitHit({ point, damage: 0, element: "fire", heavy: true, label: "Fire Dragon!" });
        }
        if (pr.blade) spawnShockwave(now, point.x, point.y - 0.6, point.z, 2.2, 320);
        gainSpecial(pr.damage);
        emitHit({ point, damage: pr.damage, element: waterLook ? "water" : earthLook ? "earth" : "fire", heavy: true });
        burst(now, point.x, point.y, point.z, true);
        if (pr.freezeMs) {
          const tc = bestTarget.center();
          spawnIceShell(now, tc.x, tc.y, tc.z, bestTarget.radius, pr.freezeMs);
        }
        if (pr.ice) shatter(now, point.x, point.y, point.z, false);
        if (pr.radius > 0.6) {
          burst(now, point.x, point.y, point.z, true); // the great flame: a second burst and a column
          pillarFx(now, point.x, point.y - 1, point.z);
          addShake(0.8);
        } else {
          addShake(0.4);
        }
        pr.alive = false;
        continue;
      }

      // Then the world: a short ray along this frame's movement.
      const len = distance(a, b);
      if (len > 0) {
        const hit = world.castRay(
          new rapier.Ray(a, { x: (b.x - a.x) / len, y: (b.y - a.y) / len, z: (b.z - a.z) / len }),
          len + pr.radius, true, undefined, undefined, undefined, rb ?? undefined,
        );
        if (hit) {
          const d = Math.min(hit.timeOfImpact, len);
          const hx = a.x + ((b.x - a.x) / len) * d, hy = a.y + ((b.y - a.y) / len) * d, hz = a.z + ((b.z - a.z) / len) * d;
          // It struck a fighter's body (its legs or head, outside the hit sphere): that is a hit on the fighter.
          const parent = hit.collider.parent();
          const struck = parent ? fighterByBody(parent.handle) : undefined;
          if (struck && struck.id !== fighterId) {
            const t = [...allTargets()].find((q) => q.owner === struck.id);
            if (t && t.isAlive() && t.onHit(pr.damage, { x: hx, y: hy, z: hz }, { x: pr.vx, y: pr.vy, z: pr.vz }, { heavy: true, freezeMs: pr.freezeMs, shot: pr, push: pr.push || undefined, lift: pr.lift || undefined, floors: pr.floors }) !== false) {
              if (pr.dragon) emitHit({ point: { x: hx, y: hy, z: hz }, damage: 0, element: "fire", heavy: true, label: "Fire Dragon!" });
              gainSpecial(pr.damage);
              emitHit({ point: { x: hx, y: hy, z: hz }, damage: pr.damage, element: waterLook ? "water" : earthLook ? "earth" : "fire", heavy: true });
              if (pr.freezeMs) { const tc = t.center(); spawnIceShell(now, tc.x, tc.y, tc.z, t.radius, pr.freezeMs); }
              addShake(0.3);
            } else if (t && t.isAlive()) {
              continue; // dodged: it flies on through
            }
          }
          if (iceWallColliders.has(hit.collider.handle)) shatter(now, hx, hy, hz, pr.radius > 0.6); // stopped by a wall of ice
          else burst(now, hx, hy, hz, false);
          pr.alive = false;
          continue;
        }
      }
      pr.x = b.x; pr.y = b.y; pr.z = b.z;
      // The fireball: a white-hot core and a tail of flames licking up behind it.
      // Everything scales with its size, so the great flame is a real blaze.
      const k = pr.radius / 0.35;
      const j = 0.12 * k;
      if (airLook && pr.blade) {
        // A blade of wind: a thin hiss of air off its two horns (the crescent is drawn by TechniqueEffects).
        const sp = Math.hypot(pr.vx, pr.vz) || 1;
        const sx = -pr.vz / sp, sz = pr.vx / sp;
        for (const side of [-1, 1]) {
          spawnFlame(now, pr.x + sx * side * pr.radius * 1.6, pr.y, pr.z + sz * side * pr.radius * 1.6, -pr.vx * 0.1, 0, -pr.vz * 0.1, 0.3, 200, 0);
        }
        continue;
      }
      if (pr.dragon && !waterLook && !earthLook && !airLook) {
        // A dragon of fire (its body is drawn by TechniqueEffects): flame shed off its weaving body, a white-hot maw, horns of fire.
        const sp = Math.hypot(pr.vx, pr.vz) || 1;
        const sx = -pr.vz / sp, sz = pr.vx / sp;
        const w = dragonWeave(now - pr.bornAt);
        const hx = pr.x + sx * w.side, hy = pr.y + w.up, hz = pr.z + sz * w.side;
        for (let n = 0; n < 2; n++) {
          const back = Math.random() * 0.25;
          spawnFlame(now, hx - pr.vx * back, hy - pr.vy * back + (Math.random() - 0.5) * 0.3, hz - pr.vz * back, (Math.random() - 0.5), 0.8, (Math.random() - 0.5), 0.55, 420, 1.4);
        }
        spawnFlame(now, hx, hy, hz, pr.vx * 0.15, 0, pr.vz * 0.15, 0.85, 110, 0);
        for (const side of [-1, 1]) spawnFlame(now, hx + sx * side * 0.28, hy + 0.3, hz + sz * side * 0.28, -pr.vx * 0.08, 1.6, -pr.vz * 0.08, 0.32, 200, 1);
        if (Math.random() < 0.6) spawnSpark(now, hx, hy, hz, (Math.random() - 0.5) * 4, Math.random() * 3, (Math.random() - 0.5) * 4, 0.08, 500);
        continue;
      }
      if (airLook) {
        // A ball of air: wisps spiralling round it and streaming off behind (the ball is drawn by AirEffects).
        const sp = Math.hypot(pr.vx, pr.vy, pr.vz) || 1;
        _dir.set(pr.vx / sp, pr.vy / sp, pr.vz / sp);
        _origin.crossVectors(_dir, UP).normalize();
        _side2.crossVectors(_origin, _dir);
        const ang = (now - pr.bornAt) * 0.03;
        for (const ph of [0, Math.PI]) {
          const cx = Math.cos(ang + ph) * pr.radius * 1.3, cy = Math.sin(ang + ph) * pr.radius * 1.3;
          spawnFlame(now, pr.x + _origin.x * cx + _side2.x * cy, pr.y + _origin.y * cx + _side2.y * cy, pr.z + _origin.z * cx + _side2.z * cy,
            -pr.vx * 0.15, -pr.vy * 0.15, -pr.vz * 0.15, 0.35 + pr.radius * 0.6, 260, 0);
        }
        continue;
      }
      if (earthLook) {
        // A boulder: a trail of dust behind it (the rock itself is drawn by EarthEffects).
        if (Math.random() < 0.5) spawnFlame(now, pr.x, pr.y, pr.z, -pr.vx * 0.05, 0.3, -pr.vz * 0.05, 0.45 * k, 420, 0.3);
        continue;
      }
      if (waterLook) {
        // A stream of water: a flowing ribbon behind a rippling head, with spray off its edges.
        const id = projectiles.indexOf(pr);
        pushRibbon("proj:" + id, now, pr.x, pr.y, pr.z, 0.12 + 0.26 * k);
        if (pr.snake) {
          // A serpent: the body weaves side to side and up and down behind its head.
          const sp = Math.hypot(pr.vx, pr.vy, pr.vz) || 1;
          _dir.set(pr.vx / sp, pr.vy / sp, pr.vz / sp);
          _origin.crossVectors(_dir, UP).normalize();
          const tt = (now - pr.bornAt) / 1000;
          const sx = Math.sin(tt * 7) * 0.9, sy = Math.sin(tt * 5 + 1) * 0.4;
          pushRibbon("snake:" + id, now, pr.x + _origin.x * sx, pr.y + sy, pr.z + _origin.z * sx, 0.32 * Math.max(1, k));
          if (Math.random() < 0.6) spawnSpark(now, pr.x, pr.y, pr.z, (Math.random() - 0.5) * 2, -0.5 - Math.random(), (Math.random() - 0.5) * 2, 0.07, 450);
          continue;
        }
        // Two tendrils spiral around the stream, so it reads from behind as well as from the side.
        const sp = Math.hypot(pr.vx, pr.vy, pr.vz) || 1;
        _dir.set(pr.vx / sp, pr.vy / sp, pr.vz / sp);
        _origin.crossVectors(_dir, UP).normalize();
        _side2.crossVectors(_origin, _dir);
        const ang = (now - pr.bornAt) * 0.016;
        const r = Math.min(1, (now - pr.bornAt) / 120) * 0.3 * Math.max(0.8, k);
        for (const ph of [0, Math.PI]) {
          const cx = Math.cos(ang + ph) * r, cy = Math.sin(ang + ph) * r;
          pushRibbon(
            "proj:" + id + ":" + ph, now,
            pr.x + _origin.x * cx + _side2.x * cy, pr.y + _origin.y * cx + _side2.y * cy, pr.z + _origin.z * cx + _side2.z * cy,
            0.07 + 0.12 * k,
          );
        }
        spawnFlame(now, pr.x, pr.y, pr.z, pr.vx * 0.7, pr.vy * 0.7, pr.vz * 0.7, 0.7 * k, 170, 0);
        for (let n = 0; n < (k > 1.6 ? 3 : 2); n++) {
          spawnFlame(
            now, pr.x + (Math.random() - 0.5) * j, pr.y + (Math.random() - 0.5) * j, pr.z + (Math.random() - 0.5) * j,
            pr.vx * 0.3 + (Math.random() - 0.5) * 1.2, pr.vy * 0.3 + (Math.random() - 0.5) * 1.2, pr.vz * 0.3 + (Math.random() - 0.5) * 1.2,
            0.8 * k, 300 + Math.random() * 160, 0,
          );
        }
        if (Math.random() < 0.7) spawnSpark(now, pr.x, pr.y, pr.z, (Math.random() - 0.5) * 4 - pr.vx * 0.05, Math.random() * 1.5, (Math.random() - 0.5) * 4 - pr.vz * 0.05, 0.06, 420);
        continue;
      }
      spawnFlame(now, pr.x, pr.y, pr.z, 0, 0, 0, 0.62 * k, 120, 0);
      const tail = k > 1.6 ? 4 : 2;
      for (let n = 0; n < tail; n++) {
        spawnFlame(
          now, pr.x + (Math.random() - 0.5) * j, pr.y + (Math.random() - 0.5) * j, pr.z + (Math.random() - 0.5) * j,
          -pr.vx * 0.05 + (Math.random() - 0.5) * 0.6 * k, 0.4 + Math.random() * 0.8, -pr.vz * 0.05 + (Math.random() - 0.5) * 0.6 * k,
          0.85 * k, 320 + Math.random() * 160, 1.8,
        );
      }
      if (Math.random() < 0.5) spawnSpark(now, pr.x, pr.y, pr.z, (Math.random() - 0.5) * 3 - pr.vx * 0.04, Math.random() * 2, (Math.random() - 0.5) * 3 - pr.vz * 0.04, 0.08, 450);
    }
  }

  useGameFrame((_, rawDelta) => {
    const f = getFighter(fighterId);
    if (!f) return;
    bindFighter(f);
    const rb = playerBody.current;
    if (!rb) return;
    const now = gameNow();
    const dt = Math.min(rawDelta, 0.05);

    // Aim direction follows the camera yaw; the character faces it while attacking.
    combat.aimDirX = -Math.sin(input.yaw);
    combat.aimDirZ = -Math.cos(input.yaw);
    combat.aimDirY = -Math.sin(input.pitch); // camera pitch: negative pitch looks up

    // A melee move keeps facing the target it locked on to.
    if (!combat.actionId) s.assist = null;
    if (s.assist && s.assist.isAlive() && !combat.specialActive) {
      const p0 = rb.translation();
      const c = s.assist.center();
      const d = Math.hypot(c.x - p0.x, c.z - p0.z);
      if (d > 0.05) {
        combat.aimDirX = (c.x - p0.x) / d;
        combat.aimDirZ = (c.z - p0.z) / d;
      }
    }

    if (combat.specialActive) {
      const p1 = rb.translation();
      const t = nearestTarget(p1.x, p1.z, 22);
      if (t) {
        const c = t.center();
        const d = Math.hypot(c.x - p1.x, c.z - p1.z) || 1;
        combat.aimDirX = (c.x - p1.x) / d;
        combat.aimDirZ = (c.z - p1.z) / d;
      }
    }

    // --- input ---------------------------------------------------------
    if (input.attackQueued) { s.attackPressedAt = now; input.attackQueued = false; }
    if (input.heavyQueued) { s.heavyPressedAt = now; input.heavyQueued = false; }
    if (input.specialQueued) { s.specialPressedAt = now; input.specialQueued = false; }
    if (input.boltQueued) { s.boltPressedAt = now; input.boltQueued = false; }

    const kit = getKit();

    // Caught in a special: held (reeling, no guard, no dodge, no escape) for as
    // long as it runs and a moment past its last hit.
    if (combat.heldBy) {
      const by = getFighter(combat.heldBy);
      const holding = !!by && !by.combat.down && !combat.down && (inSpecial(by) || now < combat.heldUntil) && now - combat.heldSince < SPECIAL_HOLD.MAX_MS;
      if (holding) {
        combat.hitUntil = Math.max(combat.hitUntil, now + 60);
        combat.lockUntil = Math.max(combat.lockUntil, now + 60);
        combat.guardMode = "none";
        combat.parryUntil = 0;
        s.dashPressedAt = -1e9;
        s.parryPressedAt = -1e9;
      } else {
        combat.heldBy = null;
      }
    }

    // Combat lock: during a planted strike, and for the combo window after, direction
    // keys only choose the combo; they never walk him. Bending done on the run
    // (see core/pace.ts) lets go of him, and he runs straight on out of it.
    if (combat.actionId && kit.onTheMove.has(combat.actionId)) combat.lockUntil = Math.min(combat.lockUntil, now);
    else if (combat.actionId || input.heavyHeld) combat.lockUntil = now + COMBO_WINDOW_MS;

    const ult = kit.slots.ultimate;
    const evade = kit.slots.evade;
    const followup = kit.slots.followup;

    // The ultimate (R): remembered, like the other specials, and started below as soon as he is free
    // (or as soon as the strike playing now has landed: see "special cancel").
    if (input.ultQueued) {
      input.ultQueued = false;
      if (ult && combat.special >= ult.maxCharge) s.ultPressedAt = now;
    }

    // Parry (V): a short guard; see PARRY in combatState.
    if (input.parryQueued) { s.parryPressedAt = now; input.parryQueued = false; }
    if (now - s.parryPressedAt < 150 && startParry(combat, now)) s.parryPressedAt = -1e9;

    // Blocking: hold V for a plain guard (once a parry's window has passed), hold G for an element shield.
    {
      const free = !combat.actionId && !combat.down && now >= combat.hitUntil && now >= combat.rollUntil && now >= combat.dashUntil;
      const wantShield = input.keys.has("KeyG") && combat.guard > 0.05 && (!waterLook || combat.water > 0.03);
      const wantGuard = input.keys.has("KeyV") && now >= combat.parryUntil;
      // An earth bender's G is stone armour: worn while moving and fighting, so it does not need him free.
      const armour = earthLook && wantShield && !combat.down && (combat.guardMode === "armor" || combat.guard > 0.2);
      combat.guardMode = armour ? "armor" : free && wantShield && !earthLook ? "element" : free && wantGuard ? "guard" : "none";
      if (combat.guardMode === "armor") {
        combat.guard = Math.max(0, combat.guard - GUARD.ARMOR_DRAIN * dt);
      } else if (combat.guardMode === "element") {
        combat.guard = Math.max(0, combat.guard - GUARD.ELEMENT_DRAIN * dt);
        if (waterLook) combat.water = Math.max(0, combat.water - 0.12 * dt); // a shield of water uses water
      } else if (combat.guardMode === "none") {
        combat.guard = Math.min(1, combat.guard + GUARD.REGEN * dt);
      }
      if (combat.guardMode === "guard" || combat.guardMode === "element") {
        combat.lockUntil = Math.max(combat.lockUntil, now + 120);
        combat.parryEndsAt = Math.max(combat.parryEndsAt, now + 60); // holds the guard pose
      }
    }

    // The evade (C). A press is remembered briefly, so pressing it while a move
    // finishes or just before it is ready still works.
    if (input.dashQueued) { s.dashPressedAt = now; input.dashQueued = false; }
    if (now - s.dashPressedAt < 400 && now >= combat.dashUntil && !combat.heldBy) {
      if (evade && isReady(combat.cooldowns, evade.id, now) && drawWater(evade, now)) {
        s.dashPressedAt = -1e9;
        evadeDirection(evade, _evadeDir);
        combat.dashDirX = _evadeDir.x; combat.dashDirY = _evadeDir.y; combat.dashDirZ = _evadeDir.z;
        combat.dashSpeed = evade.distance / (evade.activeMs / 1000);
        combat.dashDamage = evade.damage;
        startAction(evade, now);
        combat.hitstopUntil = Math.min(combat.hitstopUntil, now); // (at once, also out of the pause of a blow just landed)
        combat.dashUntil = now + evade.activeMs;
        combat.invulnerableUntil = now + evade.activeMs * evade.invulnerableShare;
        combat.jetStrikeUntil = followup && evade.followupWindowMs ? now + evade.followupWindowMs : 0;
        // (presses from the combo it cut short must not turn it straight into the follow-up:
        // only a press made during the evade does)
        s.attackPressedAt = -1e9;
        s.heavyPressedAt = -1e9;
        s.dashHit.clear();
        s.fired = true;
      }
    }

    // A light attack during or just after the evade becomes the kit's follow-up move.
    if (
      followup && evade &&
      now < combat.jetStrikeUntil &&
      queued(s.attackPressedAt, now) &&
      (combat.actionId === null || combat.actionId === evade.id)
    ) {
      combat.dashUntil = 0;
      combat.jetStrikeUntil = 0;
      s.attackPressedAt = -1e9;
      for (const id of CHAIN_IDS) combat.chains[id] = freshCombo;
      startAction(followup, now);
    }

    // Held bending (X): pressed when free, it starts the element's bend (held on below).
    {
      const down = input.keys.has("KeyX");
      if (down && !s.bendWas) s.bendPressedAt = now;
      s.bendWas = down;
      const bend = kit.slots.bend;
      if (
        bend && now - s.bendPressedAt < 300 && !combat.actionId && !combat.down && now >= combat.hitUntil && !combat.heldBy &&
        playerState.grounded && isReady(combat.cooldowns, bend.id, now) && drawWater(bend, now)
      ) {
        s.bendPressedAt = -1e9;
        s.bendWall = null;
        combat.channelMs = 0;
        startAction(bend, now);
      }
    }
    tendBurning(now);
    tendGeysers(now);
    tendTechniques(now);
    // The wave ridden rolls out: she comes down off it as it falls.
    if (combat.waveRide && (now - combat.waveRide.bornAt > WAVE_RISE_MS + combat.waveRide.travelMs || combat.down)) combat.waveRide = null;

    // --- phase of the current action ------------------------------------
    const current = combat.actionId ? kit.abilities.get(combat.actionId) : undefined;
    // A held bend: it stops at its hold point and the element is worked for as long as X is held.
    if (current?.kind === "melee" && current.channel && !s.fired) {
      const hold = current.windupMs * current.channel.holdAt;
      const over = now - combat.actionStartedAt - hold;
      if (over > 0 && input.keys.has("KeyX") && combat.channelMs < current.channel.maxMs && now >= combat.hitUntil) {
        const add = Math.min(over, current.channel.maxMs - combat.channelMs);
        combat.actionStartedAt += add;
        combat.channelMs += add;
        combat.bendHeldUntil = now + 30;
        workBend(current, now);
      }
    }
    // Kime: a move that charges stops, coiled, at its hold point for as long as
    // heavy stays held (up to its limit). Its timing waits and its clip holds
    // still (as in a hit pause), then it strikes the moment the key is let go.
    if (current?.kind === "melee" && current.charge && !s.fired) {
      const hold = current.windupMs * current.charge.holdAt;
      const over = now - combat.actionStartedAt - hold;
      if (over > 0 && input.heavyHeld && combat.chargeMs < current.charge.maxMs && now >= combat.hitUntil) {
        const add = Math.min(over, current.charge.maxMs - combat.chargeMs);
        combat.actionStartedAt += add;
        combat.chargeMs += add;
        combat.hitstopUntil = Math.max(combat.hitstopUntil, now + 30);
        s.charging = true;
      }
    }
    // A hold that charged belongs to that strike: kept down past a full charge, it
    // does not run on into the next heavy move. Let go, the next press is free.
    if (s.charging) {
      if (!input.heavyHeld) s.charging = false;
      s.heavyPressedAt = -1e9;
    }
    if (current) {
      const e = now - combat.actionStartedAt;
      // (a dive is not over until it reaches the ground, however high it started)
      if (e >= totalMs(current) + combat.actionExtraMs && !combat.slamming) {
        // A move that ends before it struck (frames far apart, or a very quick move) strikes now:
        // a slow frame rate must never swallow a hit or a shot.
        if (!s.fired && current.kind !== "dash") { s.fired = true; fire(current, now); }
        combat.actionId = null;
        combat.phase = "idle";
        // The ultimate's rush caught nobody (they were out of reach, or got away): it is over, not a
        // flurry thrown at the air. Half the meter comes back.
        const ult = getKit().slots.ultimate;
        if (combat.specialActive && ult && current.id === ult.rush.id && s.dashHit.size === 0) {
          const p0 = rb.translation();
          const t = nearestTarget(p0.x, p0.z, 22);
          const near = t ? Math.hypot(t.center().x - p0.x, t.center().z - p0.z) - t.radius : Infinity;
          if (near > 2.6) {
            s.queue = [];
            combat.special = ult.maxCharge * 0.5;
            combat.invulnerableUntil = now;
            emitHit({ point: { x: p0.x, y: p0.y + 1, z: p0.z }, damage: 0, element: getKit().element, heavy: false, label: "Missed" });
          }
        }
        const nextInSpecial = s.queue.shift();
        if (nextInSpecial) {
          startAction(nextInSpecial, now);
        } else if (combat.specialActive) {
          combat.specialActive = false;
        }
      } else {
        combat.phase = e < current.windupMs ? "windup" : e < current.windupMs + current.activeMs ? "active" : "recovery";
        if (!s.fired && e >= current.windupMs) {
          // Limb contact: wait for a fresh post-mixer sample during the active window.
          if (current.kind === "melee" && meleeUsesLimbContact(current)) {
            const pose = readLimbPose(fighterId);
            const ready = limbSampleIsFresh(pose, current.id, combat.actionSeq, now);
            const activeEnd = current.windupMs + current.activeMs;
            if (!ready && e < activeEnd) {
              s.pendingLimbFire = true;
            } else {
              // Fire even if still missing — limb resolver misses safely (no ghost body hit).
              s.pendingLimbFire = false;
              s.fired = true;
              fire(current, now);
            }
          } else {
            s.fired = true;
            fire(current, now);
          }
        }
      }
    }

    // --- ground slam: right click in the air dives down with the air finisher ---
    const airChain = kit.slots.air;
    const finisher = airChain && airChain.length ? airChain[airChain.length - 1] : undefined;
    /** Height of the feet over the ground below. */
    const heightAboveGround = () => {
      const p = rb.translation();
      const below = world.castRay(new rapier.Ray({ x: p.x, y: p.y, z: p.z }, { x: 0, y: -1, z: 0 }), 60, true, undefined, undefined, undefined, rb);
      return (below ? below.timeOfImpact : 60) - (PLAYER.halfHeight + PLAYER.radius);
    };
    const beginDive = () => {
      s.fired = true; // it strikes when it lands, not in the air
      combat.slamming = true;
      combat.slamFromY = rb.translation().y;
      combat.flightOn = false;
      combat.boostUntil = 0;
      combat.dashUntil = 0;
    };
    if (
      finisher && !playerState.grounded && !combat.slamming && !combat.down &&
      (queued(s.heavyPressedAt, now) || (input.heavyHeld && !s.charging)) && now >= combat.hitUntil && (!combat.actionId || combat.actionId.startsWith("air") || airChain!.some((a) => a.id === combat.actionId))
    ) {
      if (heightAboveGround() > 0.6) {
        s.heavyPressedAt = -1e9;
        startAction(finisher, now);
        beginDive();
      }
    }
    // An air combo that reaches a finisher drawn as a whole-body dive (a flip down
    // into a landing, hips held by the physics) dives the same way.
    if (
      finisher && finisher.anim?.hips === "clamp" && combat.actionId === finisher.id && !combat.slamming && !s.fired &&
      !playerState.grounded && now - combat.actionStartedAt < 50 && heightAboveGround() > 0.6
    ) {
      beginDive();
    }
    if (combat.slamming && playerState.grounded && now - combat.actionStartedAt > 60) {
      const p = rb.translation();
      combat.slamming = false;
      combat.slamLandedAt = now;
      // The blow lands now, however long the fall took: the rest of the move plays out from
      // here. (After a short hop, the wind-up not used goes into getting up again, so a dive
      // from low down leaves a fighter open for as long as ever.)
      const cur = combat.actionId ? kit.abilities.get(combat.actionId) : undefined;
      if (cur) {
        combat.actionExtraMs = Math.max(0, combat.actionStartedAt + cur.windupMs - now);
        combat.actionStartedAt = now - cur.windupMs;
      }
      slamImpact(now, p.x, p.y, p.z, Math.max(0, combat.slamFromY - p.y));
    }

    // --- combo cancel: the next press of a combo cuts this step's recovery short ---
    // (after the first part of it), so a string of strikes flows into each other
    // instead of each one playing out to its last frame before the next begins.
    {
      const cur = combat.actionId ? kit.abilities.get(combat.actionId) : undefined;
      if (cur && cur.kind === "melee" && combat.phase === "recovery" && !combat.specialActive && !combat.slamming) {
        const into = now - combat.actionStartedAt - cur.windupMs - cur.activeMs;
        const press = waiting(now);
        const pressedAt = press === "heavy" ? s.heavyPressedAt : s.attackPressedAt;
        const timed = pressedAt >= combat.actionStartedAt + (cur.windupMs + cur.activeMs) / 2;
        const chain: ChainId | null = press === "heavy" ? heavyChain() : press === "light" ? lightChain() : null;
        const steps = chain ? kit.slots[chain] : undefined;
        const state = chain ? combat.chains[chain] : undefined;
        if (chain && steps && state && state.step >= 0 && steps[state.step]?.id === cur.id) {
          if (timed || into >= cur.recoveryMs * CANCEL_SHARE) {
            combat.actionId = null;
            combat.phase = "idle";
            combat.chains[chain] = { step: state.step, endsAtMs: now }; // the next step is due now
          }
        } else if (chain && combat.comboActionSeq === combat.actionSeq && into >= cur.recoveryMs * SWITCH_SHARE) {
          combat.actionId = null; // (this strike was a combo's too: into the first strike of the other one)
          combat.phase = "idle";
        }
      }
    }

    // --- special cancel: Q, E or R pressed during a combo cuts the strike's recovery ---
    // once it has landed, so the special comes out at once instead of waiting for
    // the whole combo step to play out.
    {
      const cur = combat.actionId ? kit.abilities.get(combat.actionId) : undefined;
      const wantsSpecial =
        (ult && specialQueued(s.ultPressedAt, now) && combat.special >= ult.maxCharge) ||
        (kit.slots.special && specialQueued(s.specialPressedAt, now) && isReady(combat.cooldowns, kit.slots.special.id, now)) ||
        (kit.slots.shot?.length && specialQueued(s.boltPressedAt, now));
      const inCombo = cur && cur.kind === "melee" && !combat.specialActive && !combat.slamming && cur.id !== kit.slots.special?.id;
      if (wantsSpecial && inCombo && (combat.phase === "recovery" || (combat.phase === "active" && s.fired))) {
        combat.actionId = null;
        combat.phase = "idle";
        for (const id of CHAIN_IDS) combat.chains[id] = freshCombo; // a special ends the combo
      }
    }

    // --- start something new ---------------------------------------------
    if (!combat.actionId && now >= combat.rollUntil && now >= combat.hitUntil && now >= combat.parryEndsAt && !combat.slamming) {
      if (ult && !combat.specialActive && !combat.heldBy && specialQueued(s.ultPressedAt, now) && combat.special >= ult.maxCharge) {
        s.ultPressedAt = -1e9;
        const p0 = rb.translation();
        startSpecial(now, p0.x, p0.y, p0.z);
      } else if (kit.slots.special && specialQueued(s.specialPressedAt, now) && isReady(combat.cooldowns, kit.slots.special.id, now)) {
        s.specialPressedAt = -1e9;
        if (drawWater(kit.slots.special, now)) startAction(kit.slots.special, now);
      } else if (specialQueued(s.boltPressedAt, now) && tryChain("shot", now)) {
        s.boltPressedAt = input.keys.has("KeyQ") ? now : -1e9; // hold Q to keep firing
      } else {
        const press = waiting(now);
        const both = queued(s.heavyPressedAt, now) && queued(s.attackPressedAt, now);
        const other = press === "heavy" ? "light" : "heavy";
        if (press && tryChain(press === "heavy" ? heavyChain() : lightChain(), now)) spendPress(press, both, now);
        else if (both && tryChain(other === "heavy" ? heavyChain() : lightChain(), now)) spendPress(other, false, now);
      }
    }

    // --- Ember Jet: burn what it passes through (the fire itself is drawn from the limbs) ---
    if (now < combat.dashUntil) {
      const p = rb.translation();
      jetDamage(now, p.x, p.y, p.z);
      // The Ice Slide can be steered: it turns toward the keys held and where the camera looks.
      if ((waterLook || earthLook) && evade && combat.actionId === evade.id) {
        // Held, it keeps going (like a tank of flight fuel), easing to a cruise and draining water.
        if (input.keys.has("KeyC") && now - combat.actionStartedAt < SLIDE_MAX_MS && (earthLook || combat.water > 0.02)) {
          combat.dashUntil = Math.max(combat.dashUntil, now + 80);
          combat.actionExtraMs = Math.max(0, combat.dashUntil - combat.actionStartedAt - evade.activeMs);
          if (waterLook) combat.water = Math.max(0, combat.water - SLIDE_WATER_PER_S * dt);
          if (now - combat.actionStartedAt > evade.activeMs * 0.6) combat.dashSpeed = Math.max(SLIDE_CRUISE, combat.dashSpeed - dt * 18);
        }
        evadeDirection(evade, _evadeDir);
        const k = Math.min(1, dt * 7);
        combat.dashDirX += (_evadeDir.x - combat.dashDirX) * k;
        combat.dashDirY += (_evadeDir.y - combat.dashDirY) * k;
        combat.dashDirZ += (_evadeDir.z - combat.dashDirZ) * k;
        const n = Math.hypot(combat.dashDirX, combat.dashDirY, combat.dashDirZ) || 1;
        combat.dashDirX /= n; combat.dashDirY /= n; combat.dashDirZ /= n;
      }
      // An earth bender surfs a slab of rock: it tears a furrow of broken stone behind him.
      if (earthLook && now - s.lastFurrow > 70) {
        s.lastFurrow = now;
        const feet = p.y - (PLAYER.halfHeight + PLAYER.radius);
        const bx = p.x - combat.dashDirX * 0.9, bz = p.z - combat.dashDirZ * 0.9;
        spawnStone(now, 2, bx + (Math.random() - 0.5) * 0.4, feet - 0.05, bz + (Math.random() - 0.5) * 0.4, 0.35 + Math.random() * 0.25, 0.28 + Math.random() * 0.12, 260, (Math.random() - 0.5) * 0.8);
      }
      // A water bender slides on ice she freezes under her feet.
      if (waterLook) {
        // On the ground the ice lies on it; in the air it forms under her feet, a ramp or a bridge.
        const feet = p.y - (PLAYER.halfHeight + PLAYER.radius);
        const down = world.castRay(new rapier.Ray({ x: p.x, y: p.y, z: p.z }, { x: 0, y: -1, z: 0 }), 3, true, undefined, undefined, undefined, rb);
        const groundY = down ? p.y - down.timeOfImpact : -1e9;
        const y = feet - groundY < 0.6 ? groundY + 0.03 : feet - 0.04;
        spawnIceTile(now, p.x, y, p.z, combat.dashDirX, combat.dashDirY, combat.dashDirZ);
      }
    }

    // A move that ends in a landing (Falling Mountain): the quake goes off the moment he touches down.
    if (combat.landFxId) {
      const since = now - combat.landFxArmedAt;
      const a = kit.abilities.get(combat.landFxId);
      if (!a || since > 4000) {
        combat.landFxId = null;
      } else if (since > 250 && playerState.grounded) {
        combat.landFxId = null;
        const p = rb.translation();
        if (earthLook) earthFx(a, now, p.x, p.y, p.z, { x: combat.aimDirX, z: combat.aimDirZ });
        else if (a.fx === "firewall" || a.fx === "firering") fireGroundFx(a.fx, now, p, { x: combat.aimDirX, z: combat.aimDirZ });
      }
    }

    // The vortex follows her and grinds everything within reach, a few times a second.
    if (vortex.alive) {
      const p = rb.translation();
      vortex.x = p.x; vortex.z = p.z; // the spout follows her across the ground
      if (now - vortex.bornAt > VORTEX_MS) vortex.alive = false;
      else if (now - vortex.lastTick > 300) {
        vortex.lastTick = now;
        for (const t of allTargets()) {
          if (!t.isAlive()) continue;
          const c = t.center();
          if (Math.hypot(c.x - p.x, c.z - p.z) > VORTEX_RADIUS + t.radius) continue;
          if (c.y > vortex.groundY + 3.5) continue; // the column hits what is near its base
          if (t.onHit(vortex.damage, c, { x: c.x - p.x, y: 0, z: c.z - p.z }, { heavy: false }) === false) continue;
          gainSpecial(vortex.damage);
          emitHit({ point: c, damage: vortex.damage, element: "water", heavy: false });
          burst(now, c.x, c.y, c.z, false);
        }
      }
    }

    // The ring of water at her waist fires small blasts at what is in front of her.
    if (waterRing.alive) {
      if (now - waterRing.bornAt > RING_MS) waterRing.alive = false;
      else if (now - waterRing.lastShot > RING_SHOT_MS && now - waterRing.bornAt > 250) {
        waterRing.lastShot = now;
        const p = rb.translation();
        waterRing.angle += 2.4; // each blast leaves from a different point on the ring
        const ox = p.x + Math.cos(waterRing.angle) * 0.85, oy = p.y + 0.05, oz = p.z + Math.sin(waterRing.angle) * 0.85;
        // At the nearest target in front of her, else where she aims.
        let best: Target | null = null;
        let bestD = 18;
        for (const t of allTargets()) {
          if (!t.isAlive()) continue;
          const c = t.center();
          const dx = c.x - p.x, dz = c.z - p.z;
          const d = Math.hypot(dx, dz);
          if (d < bestD && (dx * combat.aimDirX + dz * combat.aimDirZ) / (d || 1) > 0.3) { bestD = d; best = t; }
        }
        if (best) {
          const c = best.center();
          _dir.set(c.x - ox, c.y - oy, c.z - oz).normalize();
        } else {
          aimPoint(_aim, _pos.set(p.x, p.y, p.z));
          _dir.set(_aim.x - ox, _aim.y - oy, _aim.z - oz).normalize();
        }
        spawnProjectile(now, ox, oy, oz, _dir.x, _dir.y, _dir.z, 24, 0.2, 900, waterRing.damage, true);
      }
    }

    // Tornadoes tear along their path and throw up whatever they catch, a few times a second.
    for (const tw of tornadoes) {
      if (!tw.alive || tw.owner !== fighterId) continue;
      const age = now - tw.bornAt;
      if (age > TORNADO_MS) { tw.alive = false; continue; }
      tw.x += tw.dx * TORNADO_SPEED * dt;
      tw.z += tw.dz * TORNADO_SPEED * dt;
      if (now - tw.lastTick < 280) continue;
      tw.lastTick = now;
      if (tw.damage <= 0) continue; // a show tornado (a calldown's: its strike did the damage)
      for (const t of allTargets()) {
        if (!t.isAlive()) continue;
        const c = t.center();
        if (Math.hypot(c.x - tw.x, c.z - tw.z) > TORNADO_RADIUS + t.radius || c.y > tw.groundY + 4) continue;
        if (t.onHit(tw.damage, c, { x: c.x - tw.x + tw.dx, y: 1, z: c.z - tw.z + tw.dz }, { heavy: false, push: 3, lift: 7, special: true }) === false) continue;
        gainSpecial(tw.damage);
        emitHit({ point: c, damage: tw.damage, element: "air", heavy: false });
        burst(now, c.x, c.y, c.z, false);
      }
    }

    // Waves roll forward and hit everything in their path, once each.
    for (const w of waves) {
      if (!w.alive || w.owner !== fighterId) continue;
      const age = now - w.bornAt;
      if (w.damage <= 0) { if (age > WAVE_RISE_MS + w.travelMs + WAVE_FALL_MS) w.alive = false; continue; } // a show wave
      if (age > WAVE_RISE_MS + w.travelMs + WAVE_FALL_MS) { w.alive = false; continue; }
      if (age > WAVE_RISE_MS + w.travelMs) continue; // falling: no longer hits
      const d = waveDistance(w, now);
      const fx = w.x + w.dx * d, fz = w.z + w.dz * d;
      for (const t of allTargets()) {
        if (!t.isAlive() || w.hit.has(t.id)) continue;
        const c = t.center();
        const along = (c.x - fx) * w.dx + (c.z - fz) * w.dz;
        const lat = (c.x - fx) * -w.dz + (c.z - fz) * w.dx;
        if (Math.abs(along) > 0.9 + t.radius || Math.abs(lat) > w.width / 2 + t.radius) continue;
        w.hit.add(t.id);
        if (t.onHit(w.damage, c, { x: w.dx, y: 0, z: w.dz }, { heavy: true, special: true }) === false) continue;
        gainSpecial(w.damage);
        emitHit({ point: c, damage: w.damage, element: "water", heavy: true });
        burst(now, c.x, c.y, c.z, true);
        addShake(0.4);
      }
    }

    // The water reserve refills: fast beside a pool, slowly from the flask.
    if (waterLook && combat.water < 1) {
      const p = rb.translation();
      const near = nearestSource(p.x, p.z);
      const rate = near && near.d < 3 ? REFILL_NEAR_POOL : near ? REFILL_NEAR_POOL * 0.35 : REFILL_FLASK;
      combat.water = Math.min(1, combat.water + rate * dt);
    }

    // Flight: the jets blast the ground below him, and a boost ignites with a burst.
    // (an air bender levitates: nothing blasts the ground under her)
    if ((combat.flightOn && !kit.traits.levitate) || now < combat.boostUntil) {
      const p = rb.translation();
      const hit = world.castRay(
        new rapier.Ray({ x: p.x, y: p.y, z: p.z }, { x: 0, y: -1, z: 0 }),
        14, true, undefined, undefined, undefined, rb,
      );
      if (hit) {
        const d = hit.timeOfImpact;
        groundBlast(now, p.x, p.y - d, p.z, d < 4 ? 3 : d < 8 ? 2 : 1);
      }
    }
    if (combat.boostStartedAt !== s.lastBoostFx) {
      s.lastBoostFx = combat.boostStartedAt;
      const p = rb.translation();
      boostFx(now, p.x, p.y, p.z, combat.boostDirX, combat.boostDirY, combat.boostDirZ);
      addShake(0.5);
    }

    updateProjectiles(now, dt);
  });

  return null;
}
