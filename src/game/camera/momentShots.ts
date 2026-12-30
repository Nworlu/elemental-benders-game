// Where the camera stands for a big moment (see moments.ts). Every shot is low
// and close, follows whoever it is about, takes the side with the clearer view,
// and never goes through a wall or the floor.

import * as THREE from "three";
import type { RapierContext } from "@react-three/rapier";
import { getFighter } from "../fighters/fighter";
import type { Fighter } from "../fighters/fighter";
import { CAMERA_QUERY, WORLD_QUERY } from "../physicsGroups";
import { KO, ULTIMATE, shotIn } from "./moments";
import type { Moment } from "./moments";
import { blockers } from "./blockers";

type View = { world: RapierContext["world"]; rapier: RapierContext["rapier"]; scene: THREE.Object3D };

const _look = new THREE.Vector3();
const _stand = new THREE.Vector3();
const _way = new THREE.Vector3();
let key = "";
/**
 * The way the shot faces, settled as it begins: a unit vector on the floor, which side of it the
 * camera takes, and how much further round it goes than it would like to (radians: a wall in the way).
 */
let fx = 0, fz = 1, side = 1, round = 0;
const ROUND = [0, 0.6, 1.2, 1.8];
/** How far a knockout throws the body (metres): there must be room for the camera there too. */
const THROWN = 1.8;

const FLOOR_CLEARANCE = 0.35;
const WALL_CLEARANCE = 0.3;

/** Place the camera for a moment, `t` ms into it. The field of view to use, or null when it shows nothing of its own. */
export function filmMoment(camera: THREE.Camera, m: Moment, t: number, view: View): number | null {
  const shot = shotIn(m, t);
  const f = shot && getFighter((shot === "winner" ? m.winner : m.subject) ?? "");
  const at = f?.body.current?.translation();
  if (!shot || !f || !at) return null;

  const now = `${m.id}:${shot}`;
  const cut = now !== key;
  if (cut) {
    key = now;
    face(shot, f, m);
    // (the place with the most room and the least in the way, as near as can be to the one it wants)
    // (a body thrown at a wall stops there)
    const flight = shot === "fall"
      ? Math.max(0, (view.world.castRay(new view.rapier.Ray({ x: at.x, y: at.y, z: at.z }, { x: fx, y: 0, z: fz }), THROWN + 0.5, true, undefined, WORLD_QUERY)?.timeOfImpact ?? THROWN + 0.5) - 0.5)
      : 0;
    let best = -Infinity;
    for (const r of ROUND) for (const s of [1, -1]) {
      place(shot, at, t, s, r, m);
      let room = wallAt(view);
      const inTheWay = blockers(view.scene, _look, _stand);
      if (flight) {
        place(shot, { x: at.x + fx * flight, y: at.y, z: at.z + fz * flight }, t, s, r, m);
        room = Math.min(room, wallAt(view));
      }
      const score = room * 4 - inTheWay - r * 0.4;
      if (score > best) { best = score; side = s; round = r; }
    }
  }
  const fov = place(shot, at, t, side, round, m);

  // Not through a wall, nor under the floor.
  const reach = wallAt(view);
  if (reach < 1) _stand.lerpVectors(_look, _stand, reach);
  const down = view.world.castRay(new view.rapier.Ray({ x: _stand.x, y: _stand.y + 1, z: _stand.z }, { x: 0, y: -1, z: 0 }), 6, true, undefined, WORLD_QUERY);
  if (down) _stand.y = Math.max(_stand.y, _stand.y + 1 - down.timeOfImpact + FLOOR_CLEARANCE);

  camera.position.copy(_stand);
  camera.lookAt(_look);
  return fov;
}

/** Settle which way the shot faces. */
function face(shot: string, f: Fighter, m: Moment): void {
  const c = f.combat;
  if (shot === "fall") {
    // The way the blow throws them: toward the camera, away from whoever landed it.
    fx = c.knockDirX; fz = c.knockDirZ;
    const from = getFighter(m.winner ?? "")?.body.current?.translation();
    const p = f.body.current?.translation();
    if (from && p && Math.hypot(p.x - from.x, p.z - from.z) > 0.3) { fx = p.x - from.x; fz = p.z - from.z; }
  } else if (shot === "caster") {
    // (the way they are about to turn to let it loose, not the way they still stand)
    fx = c.aimDirX; fz = c.aimDirZ;
  } else {
    fx = Math.sin(c.bodyYaw); fz = Math.cos(c.bodyYaw);
  }
  const n = Math.hypot(fx, fz) || 1;
  fx /= n; fz /= n;
}

/** Where to stand and look (heights are from the middle of the body: the head is about 0.75 above it). */
function place(shot: string, p: { x: number; y: number; z: number }, t: number, s: number, more: number, m: Moment): number {
  /** Stand `d` metres off, `a` radians round from the front. */
  const stand = (d: number, a: number, up: number) => {
    const c = Math.cos(a), n = Math.sin(a) * s;
    _stand.set(p.x + (fx * c - fz * n) * d, p.y + up, p.z + (fz * c + fx * n) * d);
  };
  if (shot === "caster") {
    // Close on their face from the front, moving in. An opponent standing right there would fill the
    // picture: closer still then, and further round to the side, so they are left out of it.
    const foe = rivalOf(m)?.body.current?.translation();
    const near = !!foe && Math.hypot(foe.x - p.x, foe.z - p.z) < 3.6;
    const k = Math.min(1, t / ULTIMATE.ms);
    stand(near ? 2.05 - 0.25 * k : 2.5 - 0.45 * k, (near ? 1 : 0.45) + more, 0.15);
    _look.set(p.x, p.y + 0.42, p.z);
    return near ? 40 : 44;
  }
  if (shot === "fall") {
    // Low on the floor in front of the falling body, with the winner standing over them beyond.
    const k = Math.min(1, t / KO.winnerMs);
    stand(3.64 - 0.58 * k, 0.55 + more, -0.25);
    _look.set(p.x - fx * 0.5, p.y + 0.15 - 0.35 * k, p.z - fz * 0.5);
    return 48 - 6 * k;
  }
  // The winner, from below, the camera drifting round them.
  stand(3.3, 0.35 + Math.min(1.1, (t - KO.winnerMs) / 9000) + more, -0.3);
  _look.set(p.x, p.y + 0.22, p.z);
  return 42;
}

function rivalOf(m: Moment): Fighter | undefined {
  return getFighter(m.subject === "p1" ? "cpu" : "p1") ?? undefined;
}

/** How far of the way out to where the camera would stand is free of walls (0..1). */
function wallAt({ world, rapier }: View): number {
  _way.copy(_stand).sub(_look);
  const far = _way.length();
  _way.divideScalar(far || 1);
  const hit = world.castRay(new rapier.Ray({ x: _look.x, y: _look.y, z: _look.z }, { x: _way.x, y: _way.y, z: _way.z }), far + WALL_CLEARANCE, true, undefined, CAMERA_QUERY);
  return hit ? Math.max(0.25, (hit.timeOfImpact - WALL_CLEARANCE) / far) : 1;
}
