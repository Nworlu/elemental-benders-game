// The slash of a fighter's strike: follows the striking fist or foot through the
// blow and cuts the crescent along its path (combat/slash.ts lays the arc).

import * as THREE from "three";
import { COMBO_CUT, layCut, strikeWindow } from "../combat/comboCut";
import { createArc, createLimbPath, cutSetSlash, cutSlash, fitArc, followLimb, noteStrikePlane } from "../combat/slash";
import type { Arc, LimbPath } from "../combat/slash";
import type { Ability, MeleeAbility } from "../core/abilities";

/** A blow this hard cuts a heavy slash (the same line the hit itself is judged heavy by). */
const HEAVY_DAMAGE = 12;
/** How much of the wind-up before the strike itself still counts as its path (a share). */
const RUN_UP = 0.12;

/** The joint a striking bone swings on: the shoulder for a hand or a forearm, the hip for a foot or a shin. */
export function jointOf(bone: string): string {
  const side = /Left/.test(bone) ? "Left" : /Right/.test(bone) ? "Right" : "";
  if (!side) return "mixamorigHips";
  return `mixamorig${side}${/Hand|Arm/.test(bone) ? "Arm" : "UpLeg"}`;
}

/** Which side it strikes from: 1 right, -1 left, 0 neither (both hands, the head). */
export function sideOf(limb: { bone: string; also?: string }): -1 | 0 | 1 {
  if (limb.also) return 0;
  return /Right/.test(limb.bone) ? 1 : /Left/.test(limb.bone) ? -1 : 0;
}

/** Does this move cut a slash of its own? Not a held bend, nor what is thrown rather than struck. */
export function cutsSlash(a: Ability): boolean {
  return a.kind === "melee" && !a.channel && !a.launch && a.element !== "earth";
}

const ELEM = { fire: 0, water: 1, earth: 2, air: 3 } as const;

export type StrikeSlash = { path: LimbPath; arc: Arc };
export function createStrikeSlash(): StrikeSlash {
  return { path: createLimbPath(), arc: createArc() };
}

const _joint = new THREE.Vector3();
const _limb = new THREE.Vector3();
const _way = new THREE.Vector3();

/**
 * Every frame of a move, after its pose is made. `elapsed` is how long it has
 * run, `strikesFrom` when the blow itself begins (ms), `aim` the way he faces.
 */
export function followStrike(
  st: StrikeSlash, bones: ReadonlyMap<string, THREE.Object3D>, ability: Ability, now: number, elapsed: number, strikesFrom: number,
  who: { id: string; seq: number; aimX: number; aimZ: number },
): void {
  const limb = ability.limb;
  if (ability.kind === "melee" && ability.cut) { followCut(st, bones, ability, now, elapsed, who); return; }
  if (!limb || ability.kind === "dash" || elapsed < strikesFrom - ability.windupMs * RUN_UP || elapsed > ability.windupMs + 24) return;
  const end = bones.get(limb.bone), joint = bones.get(jointOf(limb.bone));
  if (!end || !joint) return;
  end.getWorldPosition(_limb);
  joint.getWorldPosition(_joint);
  followLimb(st.path, who.seq, _limb.x - _joint.x, _limb.y - _joint.y, _limb.z - _joint.z);
  // The way the blow goes: where he faces, bent toward the way the limb is really moving (an uppercut goes up).
  const first = st.path.points[0], last = st.path.points[st.path.used - 1];
  _way.copy(last).sub(first).normalize();
  _way.x += who.aimX; _way.z += who.aimZ;
  if (_way.lengthSq() < 0.01) _way.set(who.aimX, 0, who.aimZ);
  _way.normalize();
  if (!fitArc(st.path, _way, sideOf(limb), st.arc)) return;
  noteStrikePlane(who.id, st.arc.normal);
  if (!cutsSlash(ability) || ability.kind !== "melee") return;
  cutSlash(now, st.arc, {
    owner: who.id, seq: who.seq, elem: ELEM[ability.element], heavy: ability.damage >= HEAVY_DAMAGE, range: ability.range,
    landsInMs: ability.windupMs - elapsed, joint: _joint, limb: _limb,
  });
}

/** A strike with a cut of its own: laid through its strike window, and carried along with the fighter until the window shuts. */
function followCut(
  st: StrikeSlash, bones: ReadonlyMap<string, THREE.Object3D>, a: MeleeAbility, now: number, elapsed: number,
  who: { id: string; seq: number; aimX: number; aimZ: number },
): void {
  const w = strikeWindow(a), hips = bones.get("mixamorigHips");
  if (!a.cut || !hips || elapsed < w.from || elapsed > w.to) return;
  const shape = COMBO_CUT.shape[a.cut];
  layCut(a.cut, who.aimX, who.aimZ, a.limb ? sideOf(a.limb) : 0, st.arc);
  noteStrikePlane(who.id, st.arc.normal);
  hips.getWorldPosition(_joint);
  _joint.y += shape.up;
  cutSetSlash(st.arc, {
    owner: who.id, seq: who.seq, elem: ELEM[a.element], at: _joint, radius: shape.radius, width: shape.width,
    bornAt: now - (elapsed - w.from), sweepMs: w.to - w.from, burnMs: COMBO_CUT.burnMs[a.cut],
  });
}
