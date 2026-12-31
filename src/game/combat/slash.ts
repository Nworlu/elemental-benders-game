// Curved slashes: the crescent of fire, water or wind a punch or a kick cuts
// through the air, and the crescents that fly off a strike as its shot.
//
// Each slash lies along the path the fist or foot really took: the limb is
// followed through the strike (followLimb), an arc is laid through where it went
// (fitArc), and the crescent is swept along that arc (slashShape). SlashEffects
// draws them. Standard: CLAUDE.md, "Curved Mesh Slash Ribbons".

import * as THREE from "three";
import { FIRE_SLASH } from "./fireSlash";

/** How the slashes look and how long they last. Lengths in metres, angles in radians, times in ms. */
export const SLASH = {
  /** The sweep reaches the end of the arc this long after the blow lands... */
  followMs: 45,
  /** ...and takes at least, and at most, this long from the first of it. */
  minSweepMs: 70,
  maxSweepMs: 170,
  /** Whole for this long once swept, then worn away over this long (a heavy blow's hangs in the air longer). */
  holdMs: 30,
  burnMs: 210,
  heavyBurnMs: 300,
  /** A swing's arc: how far it runs on past the limb, and the least and most of a circle it covers. */
  runOn: 0.75,
  minArc: 2.1,
  maxArc: 4.0,
  /** Its radius: the limb's own reach times this, or this share of the move's range if that is more. */
  reach: 1.2,
  rangeShare: 0.7,
  heavyScale: 1.14,
  /** How wide the blade is at its middle, and how far its two faces stand apart, as shares of the radius. */
  width: 0.4,
  heavyWidth: 0.52,
  depth: 0.42,
  /** A straight punch has no arc of its own: its crescent opens ahead of the fist, tipped toward the striking side. */
  thrustRadius: 0.76,
  thrustArc: 2.5,
  thrustTilt: 1.0,
  /** A limb that went round by less than this many times what it went out by struck straight. */
  swingRatio: 1.15,
  /** A shot: its crescent's radius as a share of the shot's own, how long it takes to open, and to wear away at the end. */
  shotScale: 2.1,
  shotArc: 2.7,
  shotOpenMs: 90,
  shotBurnMs: 170,
  /** Seen edge on it would be a thin line: it shows the camera at least this much of its face, leaning over by no more than this. */
  shotFace: 0.62,
  shotLean: 0.8,
} as const;

/** The pool. */
export const SLASH_COUNT = 14;
/** The most points kept of a limb's path (a strike is a dozen frames at most; the oldest go first). */
const PATH_POINTS = 24;

/** The path of a striking limb, measured from the joint it swings on, so the body's own step does not bend it. */
export type LimbPath = { seq: number; points: THREE.Vector3[]; used: number };

export function createLimbPath(): LimbPath {
  return { seq: -1, points: Array.from({ length: PATH_POINTS }, () => new THREE.Vector3()), used: 0 };
}

/** Add where the limb is now (from its joint). A new action (`seq`) starts a new path. */
export function followLimb(path: LimbPath, seq: number, x: number, y: number, z: number): void {
  if (path.seq !== seq) { path.seq = seq; path.used = 0; }
  if (path.used === PATH_POINTS) {
    path.points.push(path.points.shift()!);
    path.used--;
  }
  path.points[path.used++].set(x, y, z);
}

/** An arc through the air: a crescent lies on it, its middle at `mid`, running round toward `along`. */
export type Arc = {
  /** True for a swing round the joint, false for a straight blow (the crescent opens ahead of the fist). */
  swing: boolean;
  /** Straight up out of the arc's plane, toward its middle, and the way it is swept there (normal x mid): at right angles to each other. */
  normal: THREE.Vector3;
  mid: THREE.Vector3;
  along: THREE.Vector3;
  /** How much of a circle it covers. */
  sweep: number;
  /** How far the limb reached from its joint. */
  reach: number;
};

export function createArc(): Arc {
  return { swing: false, normal: new THREE.Vector3(0, 1, 0), mid: new THREE.Vector3(0, 0, 1), along: new THREE.Vector3(1, 0, 0), sweep: SLASH.thrustArc, reach: 0.6 };
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

/** Tip a flat crescent flying along `forward` toward the side that threw it: 1 the right hand, -1 the left, 0 both. */
export function tiltedNormal(forward: THREE.Vector3, side: number, out: THREE.Vector3): THREE.Vector3 {
  out.set(0, 1, 0).addScaledVector(forward, -forward.y);
  // (thrown straight up or down, any side will do)
  if (out.lengthSq() < 1e-4) out.set(1, 0, 0).addScaledVector(forward, -forward.x);
  return out.normalize().applyAxisAngle(forward, SLASH.thrustTilt * side);
}

/**
 * The arc of a strike, from the path its limb has taken so far. `forward` is the
 * way the blow goes; `side` the striking side (1 right, -1 left, 0 both). False
 * while the limb has hardly moved.
 */
export function fitArc(path: LimbPath, forward: THREE.Vector3, side: number, out: Arc): boolean {
  if (path.used < 2) return false;
  const last = path.points[path.used - 1];
  let reach = 0;
  for (let i = 0; i < path.used; i++) reach = Math.max(reach, path.points[i].length());
  if (reach < 1e-3) return false;
  // The plane it swings in: the sum of the slivers it sweeps out (a limb held in close hardly counts).
  out.normal.set(0, 0, 0);
  let round = 0, travelled = 0;
  for (let i = 1; i < path.used; i++) {
    const p = path.points[i - 1], q = path.points[i];
    out.normal.add(_a.crossVectors(p, q));
    travelled += p.distanceTo(q);
    round += p.angleTo(q) * Math.min(p.length(), q.length());
  }
  if (travelled < 0.12) return false;
  const outward = Math.abs(last.length() - path.points[0].length());
  out.reach = reach;
  out.swing = round > outward * SLASH.swingRatio && out.normal.lengthSq() > 1e-6;
  if (!out.swing) {
    out.mid.copy(forward);
    tiltedNormal(forward, side, out.normal);
    if (side < 0) out.normal.negate(); // (a right hand comes across from the right, a left from the left)
    out.along.crossVectors(out.normal, out.mid);
    out.sweep = SLASH.thrustArc;
    return true;
  }
  out.normal.normalize();
  const tip = _b.copy(last).addScaledVector(out.normal, -last.dot(out.normal)).normalize();
  // How far round it has come, up to here.
  let turned = 0;
  for (let i = path.used - 2; i >= 0; i--) {
    const p = _a.copy(path.points[i]).addScaledVector(out.normal, -path.points[i].dot(out.normal));
    if (p.length() < reach * 0.35) break; // (still drawn in: the swing had not begun)
    turned = Math.max(turned, p.normalize().angleTo(tip));
  }
  out.sweep = Math.min(SLASH.maxArc, Math.max(SLASH.minArc, turned + SLASH.runOn));
  // The arc ends `runOn` past the limb, so its middle is half the arc back from there.
  out.mid.copy(tip).applyAxisAngle(out.normal, SLASH.runOn - out.sweep / 2);
  out.along.crossVectors(out.normal, out.mid);
  return true;
}

export type Slash = {
  alive: boolean;
  /** Whose it is, and which of their actions cut it: the same action goes on shaping its own slash. */
  owner: string;
  seq: number;
  /** 0 fire, 1 water, 3 air (as ProjectileFx.elem). */
  elem: number;
  x: number; y: number; z: number;
  normal: THREE.Vector3; mid: THREE.Vector3; along: THREE.Vector3;
  arc: number; radius: number; width: number;
  bornAt: number; sweepMs: number; burnMs: number;
  /** It hangs still until then: whoever cut it is frozen in a hit pause (see slashAge). */
  heldUntil: number;
  /** Its own pattern of streaks. */
  seed: number;
};

export const slashes: Slash[] = Array.from({ length: SLASH_COUNT }, () => ({
  alive: false, owner: "", seq: -1, elem: 0, x: 0, y: 0, z: 0,
  normal: new THREE.Vector3(0, 1, 0), mid: new THREE.Vector3(0, 0, 1), along: new THREE.Vector3(1, 0, 0),
  arc: SLASH.minArc, radius: 1, width: SLASH.width, bornAt: 0, sweepMs: 100, burnMs: SLASH.burnMs, heldUntil: 0, seed: 0,
}));

function take(): Slash {
  const s = slashes.find((q) => !q.alive) ?? slashes.reduce((a, b) => (a.bornAt <= b.bornAt ? a : b));
  s.heldUntil = 0;
  return s;
}

/** Freeze a fighter's slashes with them: they hang where they are for `ms` (`added` of it new), then burn on. */
export function holdSlashes(owner: string, now: number, ms: number, added: number): void {
  if (added <= 0) return;
  for (const s of slashes) {
    if (!s.alive || s.owner !== owner) continue;
    s.bornAt += added;
    s.heldUntil = now + ms;
  }
}

/** How old a slash is (ms), without the time it hung still. */
export function slashAge(s: Pick<Slash, "bornAt" | "heldUntil">, now: number): number {
  return Math.max(now, s.heldUntil) - s.bornAt;
}

export type Strike = {
  owner: string; seq: number; elem: number; heavy: boolean;
  /** The move's range (m), and how long until its blow lands (ms). */
  range: number; landsInMs: number;
  /** Where the joint and the limb's end are now. */
  joint: { x: number; y: number; z: number }; limb: { x: number; y: number; z: number };
};

/** The slash of a strike under way: cut on the first call, then kept along the limb's path until the blow lands. */
export function cutSlash(now: number, arc: Arc, k: Strike): Slash {
  let s = slashes.find((q) => q.alive && q.owner === k.owner && q.seq === k.seq);
  if (!s) {
    s = take();
    s.alive = true; s.owner = k.owner; s.seq = k.seq; s.elem = k.elem; s.bornAt = now; s.seed = Math.random() * 40;
    if (k.elem === 0) {
      // Fire has its own, quicker time: it whips as the blow lands, not all the way there (see fireSlash.ts).
      s.sweepMs = FIRE_SLASH.durationMs * FIRE_SLASH.whipShare;
      s.burnMs = FIRE_SLASH.durationMs - s.sweepMs - SLASH.holdMs;
      s.bornAt = now + Math.max(0, k.landsInMs + FIRE_SLASH.followMs - s.sweepMs);
    } else {
      s.sweepMs = Math.min(SLASH.maxSweepMs, Math.max(SLASH.minSweepMs, k.landsInMs + SLASH.followMs));
      s.burnMs = k.heavy ? SLASH.heavyBurnMs : SLASH.burnMs;
    }
  }
  s.normal.copy(arc.normal); s.mid.copy(arc.mid); s.along.copy(arc.along);
  s.arc = arc.sweep;
  s.width = k.heavy ? SLASH.heavyWidth : SLASH.width;
  const scale = k.heavy ? SLASH.heavyScale : 1;
  if (arc.swing) {
    s.radius = Math.max(arc.reach * SLASH.reach, k.range * SLASH.rangeShare) * scale;
    s.x = k.joint.x; s.y = k.joint.y; s.z = k.joint.z;
  } else {
    // Ahead of the fist: the crescent's middle is just past the knuckles.
    s.radius = SLASH.thrustRadius * scale;
    const back = s.radius * 0.82;
    s.x = k.limb.x - arc.mid.x * back; s.y = k.limb.y - arc.mid.y * back; s.z = k.limb.z - arc.mid.z * back;
  }
  return s;
}

/** A slash laid a set way, in its own time (comboCut.ts): cut on the first call, then carried along with whoever cut it. */
export function cutSetSlash(arc: Arc, k: { owner: string; seq: number; elem: number; bornAt: number; sweepMs: number; burnMs: number; radius: number; width: number; at: { x: number; y: number; z: number } }): Slash {
  let s = slashes.find((q) => q.alive && q.owner === k.owner && q.seq === k.seq);
  if (!s) {
    s = take();
    s.alive = true; s.owner = k.owner; s.seq = k.seq; s.elem = k.elem; s.seed = Math.random() * 40;
    s.bornAt = k.bornAt; s.sweepMs = k.sweepMs; s.burnMs = k.burnMs;
  }
  s.normal.copy(arc.normal); s.mid.copy(arc.mid); s.along.copy(arc.along);
  s.arc = arc.sweep; s.radius = k.radius; s.width = k.width;
  s.x = k.at.x; s.y = k.at.y; s.z = k.at.z;
  return s;
}

/** What is left where a shot's crescent struck or ran out: whole, and wearing away from now on. */
export function leaveSlash(now: number, from: Pick<Slash, "elem" | "x" | "y" | "z" | "normal" | "mid" | "along" | "arc" | "radius" | "width" | "seed">): void {
  const s = take();
  s.alive = true; s.owner = ""; s.seq = -1; s.elem = from.elem; s.x = from.x; s.y = from.y; s.z = from.z;
  s.normal.copy(from.normal); s.mid.copy(from.mid); s.along.copy(from.along);
  s.arc = from.arc; s.radius = from.radius; s.width = from.width; s.seed = from.seed;
  s.sweepMs = 0; s.bornAt = now - SLASH.holdMs; s.burnMs = SLASH.shotBurnMs;
}

/** How far a crescent has been swept (0 nothing yet .. 1 all of it), and how far worn away (0 whole .. 1 nothing left). */
export type SlashShape = { swipe: number; burn: number };

/** A slash `age` ms after it was cut. False once nothing is left of it. */
export function slashShape(s: Pick<Slash, "sweepMs" | "burnMs">, age: number, out: SlashShape): boolean {
  const k = s.sweepMs > 0 ? Math.min(1, Math.max(0, age / s.sweepMs)) : 1;
  out.swipe = 1 - (1 - k) * (1 - k); // (quick off the mark, like the blow)
  out.burn = Math.min(1, Math.max(0, (age - s.sweepMs - SLASH.holdMs) / s.burnMs));
  return out.burn < 1;
}

/** A shot's crescent `age` ms into a flight of `lifeMs`: it opens as it leaves the hand, and wears away at the end. */
export function shotShape(age: number, lifeMs: number, out: SlashShape): void {
  const k = Math.min(1, Math.max(0, age / SLASH.shotOpenMs));
  out.swipe = 1 - (1 - k) * (1 - k);
  out.burn = 0.5 * Math.min(1, Math.max(0, (age - (lifeMs - SLASH.shotBurnMs)) / SLASH.shotBurnMs)); // (the rest once it lands: leaveSlash)
}

/** The plane each fighter's last strike swung in: the shot it throws flies off in the same one. */
const planes = new Map<string, THREE.Vector3>();
export function noteStrikePlane(owner: string, normal: THREE.Vector3): void {
  let p = planes.get(owner);
  if (!p) planes.set(owner, (p = new THREE.Vector3()));
  p.copy(normal);
}

/** The plane of a shot leaving along `forward`: its thrower's last strike's, squared up to the way it flies. */
export function shotPlane(owner: string, forward: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  return squareUp(out.copy(planes.get(owner) ?? forward), forward);
}

/** Keep a crescent's plane along the way it flies, as a homing shot turns. */
export function squareUp(plane: THREE.Vector3, forward: THREE.Vector3): THREE.Vector3 {
  plane.addScaledVector(forward, -plane.dot(forward));
  // (a blow that swung straight across the way it flies says nothing about how the crescent should lie)
  return plane.lengthSq() > 0.12 ? plane.normalize() : tiltedNormal(forward, 0, plane);
}

/** Which way a shot has to lean to show its face to a camera that lies `toCamera` from it: 1 its leading edge down, -1 up. */
export function leanSide(normal: THREE.Vector3, mid: THREE.Vector3, toCamera: THREE.Vector3): 1 | -1 {
  return toCamera.dot(normal) * toCamera.dot(mid) >= 0 ? 1 : -1;
}

/**
 * Lean a shot's crescent over (about the line across the way it flies) until the
 * camera, `toCamera` (length 1) from it, sees enough of its face. It still flies
 * belly first; one that already shows its face is left as it is.
 */
export function leanToCamera(normal: THREE.Vector3, mid: THREE.Vector3, toCamera: THREE.Vector3, side: 1 | -1): void {
  const n = Math.abs(toCamera.dot(normal)), m = Math.abs(toCamera.dot(mid)), most = Math.hypot(n, m);
  if (most < 1e-4) return;
  const lean = Math.min(SLASH.shotLean, Math.max(0, Math.asin(Math.min(1, SLASH.shotFace / most)) - Math.atan2(n, m)));
  const c = Math.cos(lean), s = Math.sin(lean) * side;
  _lean.copy(normal);
  normal.multiplyScalar(c).addScaledVector(mid, s);
  mid.multiplyScalar(c).addScaledVector(_lean, -s);
}
const _lean = new THREE.Vector3();

/** Clear them all (a new round, a new match). */
export function clearSlashes(): void {
  for (const s of slashes) s.alive = false;
  planes.clear();
}
