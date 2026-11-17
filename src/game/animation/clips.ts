import * as THREE from "three";

export type ClipName = "idle" | "walk" | "run" | "jump" | "fall" | "land";

export const CLIP_FILES: Record<ClipName, string> = {
  idle: "/animations/kael/idle.fbx",
  walk: "/animations/kael/walk.fbx",
  run: "/animations/kael/run.fbx",
  jump: "/animations/kael/jump.fbx",
  fall: "/animations/kael/fall.fbx",
  land: "/animations/kael/land.fbx",
};

const HIPS = "mixamorigHips";

// Clips where the physics body owns the height: the clip's own hip rise is
// clamped away so it does not stack on top of the physics jump.
const PHYSICS_HEIGHT: ReadonlySet<ClipName> = new Set(["jump", "fall", "land"]);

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
 * `standingHipsY` is the hips height of the idle clip's first frame.
 */
export function prepareClip(
  character: THREE.Object3D,
  loaded: THREE.Group,
  name: ClipName,
  standingHipsY: number,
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

      for (let i = 0; i < times.length; i++) {
        const y = v[i * 3 + 1];
        v[i * 3 + 1] = PHYSICS_HEIGHT.has(name) ? Math.min(y, standingHipsY) : y;
        v[i * 3] = v[0];
        v[i * 3 + 2] = v[2];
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
