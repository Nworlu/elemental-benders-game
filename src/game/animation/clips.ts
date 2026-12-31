import * as THREE from "three";

export type ClipName =
  | "idle" | "walk" | "run" | "jump" | "fall" | "land" | "roll" | "fightIdle" | "hit" | "parry"
  | "koBack" | "koDying" | "knockedDown" | "gettingUp" | "stunned" | "fly" | "airFlip" | "brake";

export const CLIP_FILES: Record<ClipName, string> = {
  idle: "/animations/kael/idle.fbx",
  walk: "/animations/kael/walk.fbx",
  run: "/animations/kael/run.fbx",
  jump: "/animations/kael/jump.fbx",
  fall: "/animations/kael/fall.fbx",
  land: "/animations/kael/land.fbx",
  roll: "/animations/kael/roll.fbx", // falling into a roll and standing back up
  fightIdle: "/animations/kael/fight_idle.fbx", // the stance he takes while fighting
  hit: "/animations/kael/hit.fbx", // a hit reaction
  parry: "/animations/lian/block.fbx", // the guard raised for a parry (same skeleton: every fighter uses it)
  // Knockouts, knockdowns and stuns (Mixamo clips every fighter shares).
  koBack: "/animations/common/ko-falling-back.fbx", // thrown back off the feet, flat on the back in 1 s
  koDying: "/animations/common/ko-dying.fbx", // a slower collapse, down at about 2.3 s
  knockedDown: "/animations/common/knocked-down.fbx", // on the floor at 1.2 s
  gettingUp: "/animations/common/getting-up.fbx", // back on the feet at 1.6 s
  stunned: "/animations/common/stunned.fbx", // reeling (its first half second; it then collapses)
  fly: "/animations/aera/flying.fbx", // flying level, head first (levitation at speed)
  airFlip: "/animations/common/air-flip.fbx", // a front flip: the double jump (take-off 0.5 s, upside down 0.9 s, feet under her 1.45 s)
  brake: "/animations/common/brake-push.fbx", // both hands overhead (1.0 s), then driven down at the ground (1.38 s): slowing a fall
};

/** The double jump's flip: where in the clip it plays from and to, and how fast. */
export const AIR_FLIP = { from: 0.45, to: 1.45, speed: 1.45 } as const;
/** Slowing a fall: the push down plays from the hands overhead, then holds with the palms driven at the ground. */
export const BRAKE_PUSH = { from: 1.0, hold: 1.38, speed: 1.6 } as const;

const HIPS = "mixamorigHips";

// Clips where the physics body owns the height: the clip's own hip rise is
// clamped away so it does not stack on top of the physics jump.
// (the double jump's flip too: it turns over around her hips while the physics carries her up)
const PHYSICS_HEIGHT: ReadonlySet<ClipName> = new Set(["jump", "fall", "land", "airFlip"]);

/**
 * When the jump clip pushes off and reaches its apex (seconds into the
 * clip), measured from its hip heights. Filled in by prepareClip("jump").
 */
export const jumpWindow = { start: 0, apex: 0.4 };

/**
 * The clips come from the same Mixamo skeleton as the character (same bones,
 * same rest pose, same scale), so they play as they are. Small changes, made
 * to the in-memory clip only:
 *   - keep rotations, plus the hips position (other bones keep their rest
 *     positions);
 *   - skip tracks for bones the character lacks;
 *   - pin the hips' horizontal position: the physics body does the moving;
 *   - for jump/fall/land, clamp the hips to the standing height so the
 *     physics jump is the only thing that lifts the body.
 *
 * `standingHipsY` is the hips height of the idle clip's first frame, in the
 * character's units. `scale` converts the clip's hip positions to the
 * character's skeleton (its size over the clip's, see skeletonHeight): a clip
 * made on a rig in other units, or of another size, then stands at the right
 * height instead of sinking into the floor or floating above it.
 */
export function prepareClip(
  character: THREE.Object3D,
  loaded: THREE.Group,
  name: ClipName,
  standingHipsY: number,
  scale = 1,
): THREE.AnimationClip {
  const source = loaded.animations[0];
  if (!source) throw new Error(`${name}: FBX has no animation`);

  const tracks: THREE.KeyframeTrack[] = [];
  for (const track of source.tracks) {
    const bone = track.name.split(".")[0];
    if (!character.getObjectByName(bone)) continue;
    if (track.name.endsWith(".quaternion")) {
      tracks.push(track.clone());
    } else if (track.name === `${HIPS}.position`) {
      const t = track.clone();
      const v = t.values;
      const times = t.times;

      if (name === "jump") {
        // Push-off = lowest hips before the apex; apex = highest hips.
        let apex = 0;
        for (let i = 1; i < times.length; i++) if (v[i * 3 + 1] > v[apex * 3 + 1]) apex = i;
        let low = 0;
        for (let i = 1; i < apex; i++) if (v[i * 3 + 1] < v[low * 3 + 1]) low = i;
        jumpWindow.start = times[low];
        jumpWindow.apex = Math.max(times[apex], times[low] + 0.1);
      }

      const x0 = v[0] * scale, z0 = v[2] * scale;
      for (let i = 0; i < times.length; i++) {
        const y = v[i * 3 + 1] * scale;
        v[i * 3 + 1] = PHYSICS_HEIGHT.has(name) ? Math.min(y, standingHipsY) : y;
        v[i * 3] = x0;
        v[i * 3 + 2] = z0;
      }
      tracks.push(t);
    }
  }
  return new THREE.AnimationClip(name, source.duration, tracks);
}

/** Hips height at the first frame of a clip (the standing pose). */
export function firstFrameHipsY(loaded: THREE.Group): number {
  const track = loaded.animations[0]?.tracks.find((t) => t.name === `${HIPS}.position`);
  return track ? track.values[1] : 0;
}

/**
 * Which knockout a fighter plays (one or the other, so they vary), how fast, from
 * where in its clip (s: already thrown back by the blow, past its slow start),
 * and when it hits the floor (ms).
 */
export function knockoutClip(downAt: number): { name: "koBack" | "koDying"; speed: number; from: number; floorMs: number } {
  return Math.floor(downAt) % 2 === 0 ? { name: "koBack", speed: 1, from: 0.3, floorMs: 650 } : { name: "koDying", speed: 1.8, from: 0.3, floorMs: 1085 };
}
