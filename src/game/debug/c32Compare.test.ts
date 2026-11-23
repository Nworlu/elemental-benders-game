import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import {
  C32_FORWARD_PERIOD_S,
  C32_FORWARD_TRAVEL_M,
  C32_PERIOD_S,
  C32_SIDE_SPEED,
  C32_SPRINT_SIDE_SPEED,
  C32_TRAVEL_M,
  COMBAT_RUN_LEFT_C32,
  COMBAT_RUN_RIGHT_C32,
  c32CompareUsesCombatRunLeft,
  c32ForwardOwnSpeed,
  c32ForwardPace,
  c32ForwardTimescale,
  c32SidePace,
  c32SidestepTimescale,
  c32SprintSwitchTime,
  calmStepHips,
  clipKeyTimeSpan,
  evenPaceTimes,
  getC32CompareMode,
  installC32CompareWindow,
  keepHipsSway,
  mapTime,
  noteForwardStride,
  retimeClip,
  trimC32LoopClip,
} from "./c32Compare";

describe("c32Compare: Kael's Mixamo side steps", () => {
  it("plays the Mixamo steps: one step and close in 25 frames at 30 fps", () => {
    expect(C32_PERIOD_S).toBeCloseTo(25 / 30, 6);
    expect(C32_TRAVEL_M.left).toBeCloseTo(0.369, 3);
    expect(C32_TRAVEL_M.right).toBeCloseTo(0.448, 3);
    expect(COMBAT_RUN_LEFT_C32).toBe("/animations/kael/dev/mixamo-side-step-left.fbx");
    expect(COMBAT_RUN_RIGHT_C32).toBe("/animations/kael/dev/mixamo-side-step-right.fbx");
  });

  it("plays each side at the capsule's real speed, so planted feet stay still", () => {
    for (const side of ["left", "right"] as const) {
      const own = C32_TRAVEL_M[side] / C32_PERIOD_S;
      expect(c32SidestepTimescale(side, own)).toBeCloseTo(1, 6);
      expect(c32SidestepTimescale(side, C32_SIDE_SPEED) * own).toBeCloseTo(C32_SIDE_SPEED, 6);
    }
    // (close to their own speed at 0.5 m/s)
    expect(c32SidestepTimescale("left", C32_SIDE_SPEED)).toBeCloseTo(1.13, 2);
    expect(c32SidestepTimescale("right", C32_SIDE_SPEED)).toBeCloseTo(0.93, 2);
    expect(c32SidestepTimescale("left", 0)).toBe(0.3);
    expect(c32SidestepTimescale("right", 10)).toBe(3);
  });

  it("advances at the raised step's own speed only while B is on", () => {
    noteForwardStride(1);
    expect(C32_FORWARD_PERIOD_S).toBeCloseTo(28 / 30, 6);
    expect(c32ForwardOwnSpeed()).toBeCloseTo(C32_FORWARD_TRAVEL_M / C32_FORWARD_PERIOD_S, 6);
    noteForwardStride(0.5);
    try {
      expect(c32ForwardOwnSpeed()).toBeCloseTo((C32_FORWARD_TRAVEL_M * 0.5) / C32_FORWARD_PERIOD_S, 6);
      expect(c32ForwardTimescale(c32ForwardOwnSpeed())).toBeCloseTo(1, 6);
      expect(c32ForwardTimescale(0)).toBe(0.3);
      const w: { __c32Compare?: string } = {};
      vi.stubGlobal("window", w);
      w.__c32Compare = "B";
      expect(c32ForwardPace()).toBeCloseTo(c32ForwardOwnSpeed(), 6);
      expect(c32ForwardPace(true)).toBeCloseTo(c32ForwardOwnSpeed() * 3, 6);
      expect(c32ForwardTimescale(c32ForwardPace(true)!)).toBe(3);
      w.__c32Compare = "";
      expect(c32ForwardPace()).toBeNull();
      expect(c32ForwardPace(true)).toBeNull();
    } finally {
      noteForwardStride(1);
      vi.unstubAllGlobals();
    }
  });

  it("sidesteps at 0.5 m/s, 1.0 m/s with sprint, only while B is on", () => {
    expect(C32_SPRINT_SIDE_SPEED).toBe(1);
    const w: { __c32Compare?: string } = {};
    vi.stubGlobal("window", w);
    try {
      for (const [mode, pace, sprint] of [["B", 0.5, 1], ["A", null, null], ["", null, null]] as const) {
        w.__c32Compare = mode;
        expect(c32SidePace()).toBe(pace);
        expect(c32SidePace(true)).toBe(sprint);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("re-times a stop-go step to an even pace, within the speed-up and slow-down limits", () => {
    const times = [0, 1, 2, 3];
    // Fast, slower, nearly stopped: 60%, 30%, 10% of the travel.
    const even = evenPaceTimes(times, [0, 0.6, 0.9, 1], 100, 0.01);
    expect(Array.from(even, (t) => +t.toFixed(4))).toEqual([0, 1.8, 2.7, 3]);
    // At most 2x faster: the last stretch takes 0.5 s, the rest share what is left.
    const capped = evenPaceTimes(times, [0, 0.6, 0.9, 1], 2, 0.5);
    expect(Array.from(capped, (t) => +t.toFixed(4))).toEqual([0, 1.6667, 2.5, 3]);
    // Travel the other way (a right step) re-times the same.
    expect(Array.from(evenPaceTimes(times, [0, -0.6, -0.9, -1], 100, 0.01), (t) => +t.toFixed(4))).toEqual([0, 1.8, 2.7, 3]);
  });

  it("can speed a step's settle enough that the body keeps an even pace", () => {
    const times = [0, 1, 2, 3, 4];
    const progress = [0, 0.3, 0.6, 0.9, 0.93];
    const ratio = (paced: Float32Array) => {
      const speeds = [1, 2, 3, 4].map((i) => (progress[i] - progress[i - 1]) / (paced[i] - paced[i - 1]));
      return Math.max(...speeds) / Math.min(...speeds);
    };
    expect(ratio(evenPaceTimes(times, progress, 16, 0.5))).toBeLessThan(ratio(evenPaceTimes(times, progress, 4, 0.5)));
    expect(ratio(evenPaceTimes(times, progress, 16, 0.5))).toBeLessThan(1.5);
  });

  it("moves every key along the time map", () => {
    const from = [0, 1, 2];
    const to = [0, 1.5, 2];
    expect(mapTime(0.5, from, to)).toBeCloseTo(0.75, 6);
    expect(mapTime(1.5, from, to)).toBeCloseTo(1.75, 6);
    expect(mapTime(mapTime(0.3, from, to), to, from)).toBeCloseTo(0.3, 6);
    const track = new THREE.NumberKeyframeTrack("x.morphTargetInfluences", [0, 0.5, 1, 2], [0, 1, 2, 3]);
    const clip = retimeClip(new THREE.AnimationClip("c", 2, [track]), from, to);
    expect(Array.from(clip.tracks[0].times)).toEqual([0, 0.75, 1.5, 2]);
    expect(clip.duration).toBe(2);
    expect(track.times[1]).toBe(0.5);
    expect(c32SprintSwitchTime(clip, 0.4, true)).toBe(0.4);
  });

  it("calms the hips' bob and rock and re-bends the legs so the feet stay put", () => {
    const root = new THREE.Group();
    const bone = (name: string, parent: THREE.Object3D, x: number, y: number) => {
      const b = new THREE.Bone();
      b.name = name;
      b.position.set(x, y, 0);
      parent.add(b);
      return b;
    };
    const hips = bone("mixamorigHips", root, 0, 0.8);
    for (const [side, x] of [["Left", 0.1], ["Right", -0.1]] as const) {
      const up = bone(`mixamorig${side}UpLeg`, hips, x, 0);
      const knee = bone(`mixamorig${side}Leg`, up, 0, -0.45);
      bone(`mixamorig${side}Foot`, knee, 0, -0.45);
    }
    const times = [0, 0.5, 1];
    const hipsY = [0.85, 0.75, 0.85];
    const hipsZ = [0, 0.04, 0];
    const bend = [0.3, 0.5, 0.3];
    const quat = (a: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), a).toArray();
    const tracks: THREE.KeyframeTrack[] = [
      new THREE.VectorKeyframeTrack("mixamorigHips.position", times, times.flatMap((_, i) => [0, hipsY[i], hipsZ[i]])),
    ];
    for (const side of ["Left", "Right"]) {
      tracks.push(new THREE.QuaternionKeyframeTrack(`mixamorig${side}UpLeg.quaternion`, times, bend.flatMap((a) => quat(-a))));
      tracks.push(new THREE.QuaternionKeyframeTrack(`mixamorig${side}Leg.quaternion`, times, bend.flatMap((a) => quat(2 * a))));
      tracks.push(new THREE.QuaternionKeyframeTrack(`mixamorig${side}Foot.quaternion`, times, bend.flatMap((a) => quat(-a))));
    }
    const ankles = (clip: THREE.AnimationClip) =>
      times.map((t) => {
        const mixer = new THREE.AnimationMixer(root);
        mixer.clipAction(clip).play();
        mixer.setTime(t);
        root.updateMatrixWorld(true);
        const at = (n: string) => root.getObjectByName(n)!.getWorldPosition(new THREE.Vector3());
        const q = root.getObjectByName("mixamorigLeftFoot")!.getWorldQuaternion(new THREE.Quaternion());
        const out = { l: at("mixamorigLeftFoot"), r: at("mixamorigRightFoot"), hips: at("mixamorigHips"), q };
        mixer.uncacheRoot(root);
        return out;
      });
    const before = ankles(new THREE.AnimationClip("step", 1, tracks.map((t) => t.clone())));
    const calm = calmStepHips(new THREE.AnimationClip("step", 1, tracks.map((t) => t.clone())), root, 0.5, 0.5);
    const after = ankles(calm);
    for (let i = 0; i < times.length; i++) {
      expect(after[i].l.distanceTo(before[i].l)).toBeLessThan(1e-4);
      expect(after[i].r.distanceTo(before[i].r)).toBeLessThan(1e-4);
      expect(after[i].q.angleTo(before[i].q)).toBeLessThan(1e-4);
    }
    const range = (a: number[]) => Math.max(...a) - Math.min(...a);
    expect(range(after.map((p) => p.hips.y))).toBeCloseTo(range(hipsY) / 2, 4);
    expect(range(after.map((p) => p.hips.z))).toBeCloseTo(range(hipsZ) / 2, 4);
  });

  it("keeps the hips' sway but not their travel, so the capsule carries the step", () => {
    const times = [0, 0.25, 0.5, 0.75, 1];
    const xs = [0, 0.4, 0.6, 0.7, 1];
    const raw = new THREE.VectorKeyframeTrack("mixamorigHips.position", times, xs.flatMap((x) => [x, 40, 0]));
    const pinned = new THREE.VectorKeyframeTrack("mixamorigHips.position", times, xs.flatMap(() => [0, 40, 0]));
    const clip = keepHipsSway(new THREE.AnimationClip("step", 1, [pinned]), new THREE.AnimationClip("raw", 1, [raw]), 2);
    const v = clip.tracks[0].values;
    expect(Array.from({ length: 5 }, (_, i) => +v[i * 3].toFixed(6))).toEqual([0, 0.3, 0.2, -0.1, 0]);
    expect(v[4]).toBe(40);
  });

  it("install clears experimental B and warns when B is set", () => {
    const w: { __c32Compare?: string; __c32CompareApi?: { set: (m: string) => void } } = { __c32Compare: "B" };
    vi.stubGlobal("window", w);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      installC32CompareWindow();
      expect(getC32CompareMode()).toBe("");
      expect(c32CompareUsesCombatRunLeft()).toBe(false);
      w.__c32CompareApi!.set("B");
      expect(getC32CompareMode()).toBe("B");
      expect(c32CompareUsesCombatRunLeft()).toBe(true);
      expect(warn).toHaveBeenCalled();
      expect(String(warn.mock.calls[0]?.[0])).toContain("Mixamo side steps");
    } finally {
      warn.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("trims a clip whose first key is late down to its key span", () => {
    // Simulate FBXLoader: keys at 1/30..26/30, duration = last time.
    const times = Float32Array.from(Array.from({ length: 26 }, (_, i) => (i + 1) / 30));
    const values = new Float32Array(times.length * 4);
    for (let i = 0; i < times.length; i++) values[i * 4 + 3] = 1;
    const track = new THREE.QuaternionKeyframeTrack("mixamorigHips.quaternion", Array.from(times), Array.from(values));
    const raw = new THREE.AnimationClip("c32", 26 / 30, [track]);
    expect(clipKeyTimeSpan(raw).span).toBeCloseTo(C32_PERIOD_S, 4);

    const { clip, timing } = trimC32LoopClip(raw);
    expect(timing.rawDurationS).toBeCloseTo(26 / 30, 4);
    expect(timing.keySpanS).toBeCloseTo(C32_PERIOD_S, 4);
    expect(clip.duration).toBeCloseTo(C32_PERIOD_S, 4);
    expect(clip.tracks[0].times[0]).toBeCloseTo(0, 6);
    expect(clip.tracks[0].times[clip.tracks[0].times.length - 1]).toBeCloseTo(C32_PERIOD_S, 4);
  });
});
