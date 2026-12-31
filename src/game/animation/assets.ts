// Loading the characters and their clips (FBX files), once each.
//
// Each file is fetched and parsed once and kept, by its address, so a clip two
// fighters share (the run, the jump) is parsed once for both, and a fight can
// load everything it needs while the "Entering the arena" screen shows, before
// a single fighter appears. Components read the loaded files with `useFbx` and
// `useFbxs`, which suspend until they are ready (wrap them in <Suspense>).
//
// Nothing loaded here may be changed in place: it is shared. Clone a model
// before posing or recolouring it, and a clip before cutting it (prepareClip
// and the retargeter already do).

import { use } from "react";
import type * as THREE from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import type { Kit, StyleClips } from "../core/kit";
import { getQuality } from "../graphics";
import { prepareFighter } from "../player/cloth/clothBody";
import { CLIP_FILES } from "./clips";
import type { ClipName } from "./clips";

/** Kael: the model a kit uses unless it names its own. */
export const HERO_MODEL = "/models/kael/kael.fbx";

/** The body clips every fighter has, in a fixed order (the order `kitFiles(kit).clips` lists them). */
export const CLIP_NAMES = Object.keys(CLIP_FILES) as ClipName[];

const loader = new FBXLoader();
const files = new Map<string, Promise<THREE.Group>>();
const lists = new Map<string, Promise<THREE.Group[]>>();

/** One FBX file, loaded and parsed once. */
export function loadFbx(url: string): Promise<THREE.Group> {
  let p = files.get(url);
  if (!p) {
    p = loader.loadAsync(url);
    files.set(url, p);
    p.catch(() => files.delete(url)); // (a failed load is tried again next time)
  }
  return p;
}

/** Several FBX files, in the order given. (The same list asked for again is the same promise, as `use` needs.) */
export function loadFbxs(urls: readonly string[]): Promise<THREE.Group[]> {
  const key = urls.join("\n");
  let p = lists.get(key);
  if (!p) {
    p = Promise.all(urls.map(loadFbx));
    lists.set(key, p);
    p.catch(() => lists.delete(key));
  }
  return p;
}

/** A loaded FBX file, suspending until it is ready. */
export function useFbx(url: string): THREE.Group {
  return use(loadFbx(url));
}

/** Several loaded FBX files, in the order given, suspending until all are ready. */
export function useFbxs(urls: readonly string[]): THREE.Group[] {
  return use(loadFbxs(urls));
}

/** Everything a fighter of this kit loads: its model, its body clips (in CLIP_NAMES order, then any footwork), and its moves' clips. */
export function kitFiles(kit: Kit): { model: string; clips: string[]; moves: string[] } {
  const clipFile = (n: ClipName) =>
    // (a style with its own stance, like Aera's ginga, uses it instead of the shared fighting stance,
    // and a style's own body clips, like Aera's kip-up, replace the shared ones)
    n === "fightIdle" && kit.stance ? kit.stance : (kit.clips?.[n as keyof StyleClips]?.file ?? CLIP_FILES[n]);
  // (a style with footwork, like Aera's ginga, has its three footwork clips after the shared ones;
  // a character with its own left and right steps, like Kael, has those after that)
  const foot = kit.footwork ? [kit.footwork.forward, kit.footwork.back, kit.footwork.side] : [];
  const side = kit.sideSteps ? [kit.sideSteps.left, kit.sideSteps.right] : [];
  const moves = [...new Set([...kit.abilities.values()].filter((a) => a.anim).map((a) => a.anim!.file))];
  return { model: kit.model ?? HERO_MODEL, clips: [...CLIP_NAMES.map(clipFile), ...foot, ...side], moves };
}

/**
 * Load every file these kits need (and any `extra` files, such as a victory pose), before the fight shows them. `onProgress`
 * hears how many files are done of how many. Resolves when all are loaded
 * (or when one fails: the fight then shows the error the usual way).
 */
export async function preloadKits(kits: readonly Kit[], onProgress?: (done: number, total: number) => void, extra: readonly string[] = []): Promise<void> {
  const all = [...new Set([...kits.flatMap((k) => { const f = kitFiles(k); return [f.model, ...f.clips, ...f.moves]; }), ...extra])];
  const models = new Set(kits.map((k) => kitFiles(k).model));
  let done = 0;
  onProgress?.(0, all.length);
  await Promise.all(all.map((u) => loadFbx(u).then((file) => {
    if (models.has(u)) prepareFighter(file, getQuality()); // (here, behind the loading screen, not when the fighter first appears)
    onProgress?.(++done, all.length);
  })));
  // The lists the fighters read, so their first draw finds them ready too.
  await Promise.all(kits.map((k) => { const f = kitFiles(k); return Promise.all([loadFbxs(f.clips), loadFbxs(f.moves)]); }));
}
