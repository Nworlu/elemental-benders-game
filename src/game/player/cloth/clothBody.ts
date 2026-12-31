// Loose cloth on a fighter's model.
//
// Each point of the net under the cloth (clothNet.ts) becomes one more bone. The
// skin over it is tied to those bones as the rest of the body is to its own, so
// everything that draws a posed body (the paint, the ink line, the shadow) draws
// the cloth where it has swung to, with nothing new to teach it.
//
// These bones are not in the scene: the skeleton moves them itself, each time it
// is asked for its pose, once the animation has put every other bone in place.

import * as THREE from "three";
import type { Quality } from "../../graphics";
import { bodyAt, numberAlike } from "../fineMesh";
import { findCloth } from "./clothNet";
import type { Body, ClothNet } from "./clothNet";
import { Cloth, emptyPose } from "./clothSim";
import type { ClothPose } from "./clothSim";

/** How tall every fighter is measured as (metres), whatever units its file is in. */
const TALL = 1.75;
/** The limbs cloth is kept out of: from this bone to that one, and whose skin says how thick it is. */
const LIMBS: readonly (readonly [string, string, RegExp])[] = [
  ["Hips", "Spine2", /(Hips|Spine|Spine1)$/],
  ...["Left", "Right"].flatMap((s) => [
    [`${s}UpLeg`, `${s}Leg`, new RegExp(`${s}UpLeg$`)], [`${s}Leg`, `${s}Foot`, new RegExp(`${s}Leg$`)],
    [`${s}Arm`, `${s}ForeArm`, new RegExp(`${s}Arm$`)], [`${s}ForeArm`, `${s}Hand`, new RegExp(`${s}ForeArm$`)],
  ] as const),
];
/** The body is taken as this wide each side of its middle, when asking which way is out of it. */
const HALF_WIDTH = 0.08;

/** What a body needs to wear its cloth: the same body tied to the net too, and what the net was measured on. */
type Dressed = {
  geometry: THREE.BufferGeometry; net: ClothNet;
  /** Each point of the net, and which way is out of the body there, in the file's own units and axes. */
  nodes: Float32Array; out: Float32Array;
  /** Metres of the net to one unit of the file. */
  scale: number;
  /** Limbs as pairs of bones, and how thick each is (metres). */
  limbs: number[]; radii: Float32Array;
  /** Per foot: ankle, toe and hip bones; and how high the first two are over the sole (metres). */
  feet: { ankle: number; toe: number; hip: number; ankleHigh: number; toeHigh: number }[];
};

const known = new WeakMap<THREE.BufferGeometry, Dressed | null>();

/** Find the cloth on a body and tie it to a net (worked out once for each file, and kept). Null for a body with none. */
function dress(mesh: THREE.SkinnedMesh): Dressed | null {
  const had = known.get(mesh.geometry);
  if (had !== undefined) return had;
  const dressed = measure(mesh);
  known.set(mesh.geometry, dressed);
  if (dressed) known.set(dressed.geometry, dressed);
  return dressed;
}

function measure(mesh: THREE.SkinnedMesh): Dressed | null {
  const g = mesh.geometry, position = g.getAttribute("position"), skinIndex = g.getAttribute("skinIndex"), skinWeight = g.getAttribute("skinWeight");
  if (!skinIndex || !skinWeight) return null;
  const names = mesh.skeleton.bones.map((b) => b.name), bone = (end: string) => names.findIndex((n) => n.endsWith(end) && !/HandThumb|HandIndex|HandMiddle|HandRing|HandPinky/.test(n));
  // (where each bone is in the pose the body was tied to them in)
  const joint = (i: number) => new THREE.Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[i].clone().invert());
  if (bone("Hips") < 0 || LIMBS.some(([a, b]) => bone(a) < 0 || bone(b) < 0)) return null;

  // The body with the points that are the same shared, in metres.
  const data = new Float32Array(position.count * 3), p = new THREE.Vector3(), box = new THREE.Box3();
  for (let i = 0; i < position.count; i++) { p.fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix); box.expandByPoint(p); p.toArray(data, i * 3); }
  const { ids, firsts } = numberAlike([{ data, width: 3 }], position.count), scale = TALL / (box.max.y - box.min.y), count = firsts.length;
  const body: Body = {
    hips: joint(bone("Hips")).y * scale, points: new Float32Array(count * 3), bones: new Uint16Array(count * 4), weights: new Float32Array(count * 4), boneNames: names,
    corners: g.index ? Uint32Array.from(g.index.array, (i) => ids[i]) : ids,
  };
  firsts.forEach((i, to) => {
    for (let k = 0; k < 3; k++) body.points[to * 3 + k] = data[i * 3 + k] * scale;
    for (let k = 0; k < 4; k++) { body.bones[to * 4 + k] = skinIndex.getComponent(i, k); body.weights[to * 4 + k] = skinWeight.getComponent(i, k); }
  });
  const net = findCloth(body);
  if (!net) return null;

  // Tie the skin over it to the net: as much as it is loose.
  const bones = new Uint16Array(position.count * 4), weights = new Float32Array(position.count * 4), first = names.length;
  for (let i = 0; i < position.count; i++) {
    const at = ids[i], loose = net.loose[at], sum: [number, number][] = [];
    for (let k = 0; k < 4; k++) { sum.push([skinIndex.getComponent(i, k), skinWeight.getComponent(i, k) * (1 - loose)]); if (loose > 0) sum.push([first + net.ties[at * 4 + k], net.tieWeights[at * 4 + k] * loose]); }
    if (loose > 0) sum.sort((x, y) => y[1] - x[1]);
    const all = sum.slice(0, 4).reduce((s, x) => s + x[1], 0) || 1;
    for (let k = 0; k < 4; k++) { bones[i * 4 + k] = sum[k][1] > 0 ? sum[k][0] : 0; weights[i * 4 + k] = sum[k][1] / all; }
  }
  const geometry = new THREE.BufferGeometry();
  for (const n of Object.keys(g.attributes)) geometry.setAttribute(n, g.getAttribute(n));
  geometry.setAttribute("skinIndex", new THREE.BufferAttribute(bones, 4));
  geometry.setAttribute("skinWeight", new THREE.BufferAttribute(weights, 4));
  geometry.setIndex(g.index);
  for (const x of g.groups) geometry.addGroup(x.start, x.count, x.materialIndex);

  // How thick the limbs are: half of the skin on each is nearer to its bone than this, half further.
  const limbs = LIMBS.flatMap(([a, b]) => [bone(a), bone(b)]), line = new THREE.Line3(), q = new THREE.Vector3();
  const radii = Float32Array.from(LIMBS, ([a, b, skin]) => {
    line.set(joint(bone(a)).multiplyScalar(scale), joint(bone(b)).multiplyScalar(scale));
    const far: number[] = [];
    for (let i = 0; i < count; i++) if (net.loose[i] === 0 && skin.test(names[body.bones[i * 4]] ?? "")) { p.fromArray(body.points, i * 3); far.push(line.closestPointToPoint(p, true, q).distanceTo(p)); }
    return far.length ? far.sort((x, y) => x - y)[far.length >> 1] : 0;
  });

  // Which way is out of the body: from the spine, or below the hips from between the legs.
  const nodes = net.nodes.map((x) => x / scale), out = new Float32Array(nodes.length), low = joint(bone("Hips")).multiplyScalar(scale), high = joint(bone("Head")).multiplyScalar(scale);
  for (let o = 0; o < nodes.length; o += 3) {
    const [x, y, z] = net.nodes.subarray(o, o + 3), t = Math.max(0, Math.min(1, (y - low.y) / (high.y - low.y)));
    const dx = x - low.x, dz = z - (low.z + (high.z - low.z) * t);
    p.set(dx - Math.max(-HALF_WIDTH, Math.min(HALF_WIDTH, dx)), 0, dz).normalize().toArray(out, o);
  }
  const over = (i: number) => (joint(i).y - box.min.y) * scale;
  const feet = ["Left", "Right"].map((s) => { const ankle = bone(`${s}Foot`), toe = bone(`${s}ToeBase`) < 0 ? ankle : bone(`${s}ToeBase`); return { ankle, toe, hip: bone(`${s}UpLeg`), ankleHigh: over(ankle), toeHigh: over(toe) }; });
  return { geometry, net, nodes, out, scale, limbs, radii, feet };
}

/** A skeleton with a bone for every point of the net. */
class ClothSkeleton extends THREE.Skeleton {
  cloth: Cloth | null = null;
  waiting = 0;
  floor = 0;
  private readonly aim: ClothPose;
  private readonly skin: Float32Array;
  private readonly size = { world: 1 };
  /** The bones the net hangs from, and where each has moved the body to. */
  private readonly used: number[];
  private readonly moved: THREE.Matrix4[] = [];

  constructor(private readonly own: THREE.Skeleton, private readonly worn: Dressed) {
    const count = worn.net.free.length;
    super([...own.bones, ...Array.from({ length: count }, () => new THREE.Bone())], [...own.boneInverses, ...Array.from({ length: count }, () => new THREE.Matrix4())]);
    this.aim = emptyPose(count, worn.radii.length);
    this.skin = new Float32Array(count * 12);
    this.used = [...new Set(worn.net.bones.filter((_, k) => worn.net.weights[k] > 0))];
    for (const b of this.used) this.moved[b] = new THREE.Matrix4();
  }

  /** (three.js asks for this once a frame, when every bone of the body is where the animation wants it) */
  override update(): void {
    // (the constructor of three's Skeleton may ask before this one is made)
    if (this.worn) { this.look(); this.swing(); }
    super.update();
  }

  /** Where the animation has everything. */
  private look(): void {
    const { aim: pose, skin, worn, own } = this, { net, nodes, out } = worn;
    for (const b of this.used) this.moved[b].multiplyMatrices(own.bones[b].matrixWorld, own.boneInverses[b]);
    for (let i = 0; i < net.free.length; i++) {
      const s = i * 12, o = i * 3;
      for (let k = 0; k < 12; k++) skin[s + k] = 0;
      for (let k = 0; k < 4; k++) {
        const w = net.weights[i * 4 + k];
        if (w === 0) continue;
        const e = this.moved[net.bones[i * 4 + k]].elements;
        for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) skin[s + c * 3 + r] += e[c * 4 + r] * w;
      }
      const [x, y, z] = [nodes[o], nodes[o + 1], nodes[o + 2]], up = Math.hypot(skin[s + 3], skin[s + 4], skin[s + 5]) || 1;
      let long = 0;
      for (let r = 0; r < 3; r++) {
        pose.at[o + r] = skin[s + r] * x + skin[s + 3 + r] * y + skin[s + 6 + r] * z + skin[s + 9 + r];
        pose.down[o + r] = -skin[s + 3 + r] / up;
        pose.out[o + r] = skin[s + r] * out[o] + skin[s + 3 + r] * out[o + 1] + skin[s + 6 + r] * out[o + 2];
        long += pose.out[o + r] ** 2;
      }
      long = Math.sqrt(long) || 1;
      for (let r = 0; r < 3; r++) pose.out[o + r] /= long;
      if (i === 0) this.size.world = up / worn.scale;
    }
    worn.limbs.forEach((b, i) => { const m = own.bones[b].matrixWorld.elements; pose.limbs[i * 3] = m[12]; pose.limbs[i * 3 + 1] = m[13]; pose.limbs[i * 3 + 2] = m[14]; });
    pose.floor = this.floor;
    worn.feet.forEach(({ ankle, toe, hip, ankleHigh, toeHigh }, f) => {
      const a = own.bones[ankle].matrixWorld.elements, t = own.bones[toe].matrixWorld.elements, h = own.bones[hip].matrixWorld.elements, size = this.size.world;
      pose.feet[f * 5] = a[12]; pose.feet[f * 5 + 1] = a[14];
      pose.feet[f * 5 + 2] = Math.min(a[13] - ankleHigh * size, t[13] - toeHigh * size) - this.floor;
      pose.feet[f * 5 + 3] = h[12]; pose.feet[f * 5 + 4] = h[14];
    });
  }

  /** Let the cloth move, and put its bones where it is. */
  private swing(): void {
    const { aim: pose, skin, worn, own } = this, { net } = worn, first = own.bones.length, size = this.size.world;
    this.cloth ??= new Cloth(net, worn.radii.map((r) => r * size), size);
    this.cloth.move(pose, this.waiting);
    this.waiting = 0;
    const x = this.cloth.x, at = pose.at;
    for (let i = 0; i < net.free.length; i++) {
      const o = i * 3, s = i * 12, t = net.toward[i] * 3, m = this.bones[first + i].matrixWorld.elements;
      // Turned as the cloth between it and where it is fastened has turned.
      _q.identity();
      if (t !== o) {
        _a.set(at[o] - at[t], at[o + 1] - at[t + 1], at[o + 2] - at[t + 2]); _b.set(x[o] - x[t], x[o + 1] - x[t + 1], x[o + 2] - x[t + 2]);
        if (_a.lengthSq() > 1e-8 && _b.lengthSq() > 1e-8) _q.setFromUnitVectors(_a.normalize(), _b.normalize());
      }
      for (let c = 0; c < 4; c++) {
        _a.fromArray(skin, s + c * 3);
        if (c === 3) { _a.x -= at[o]; _a.y -= at[o + 1]; _a.z -= at[o + 2]; }
        _a.applyQuaternion(_q);
        if (c === 3) { _a.x += x[o]; _a.y += x[o + 1]; _a.z += x[o + 2]; }
        m[c * 4] = _a.x; m[c * 4 + 1] = _a.y; m[c * 4 + 2] = _a.z;
      }
    }
  }
}
const _q = new THREE.Quaternion(), _a = new THREE.Vector3(), _b = new THREE.Vector3();

/** The loose cloth a fighter wears. */
export type Clothes = {
  /** Let `dt` seconds pass for it, with the ground at the height `floor` (it moves when the fighter is next drawn). */
  advance: (dt: number, floor: number) => void;
  /** How many of the fighter's steps it has felt. */
  footfalls: () => number;
};

const bodies = (model: THREE.Object3D): THREE.SkinnedMesh[] => {
  const all: THREE.SkinnedMesh[] = [];
  model.traverse((o) => { if (o instanceof THREE.SkinnedMesh && !(o.material instanceof THREE.ShaderMaterial)) all.push(o); });
  return all;
};

/** Set the loose cloth of a fighter's model free. Null when it wears none. (Before the body is drawn finer, fineMesh.ts, and before the ink line is put round it.) */
export function wearCloth(model: THREE.Object3D): Clothes | null {
  const worn: ClothSkeleton[] = [];
  for (const mesh of bodies(model)) {
    const dressed = dress(mesh);
    if (!dressed || mesh.skeleton instanceof ClothSkeleton) continue;
    const skeleton = new ClothSkeleton(mesh.skeleton, dressed);
    mesh.geometry = dressed.geometry;
    mesh.skeleton = skeleton;
    worn.push(skeleton);
  }
  if (worn.length === 0) return null;
  return {
    advance: (dt, floor) => { for (const s of worn) { s.waiting += dt; s.floor = floor; } },
    footfalls: () => worn[0].cloth?.footfalls ?? 0,
  };
}

/** Work out ahead of time a loaded model's cloth, and how its bodies are drawn at a graphics setting (the model itself is left as it is). */
export function prepareFighter(model: THREE.Object3D, quality: Quality): void {
  for (const mesh of bodies(model)) bodyAt(dress(mesh)?.geometry ?? mesh.geometry, quality);
}
