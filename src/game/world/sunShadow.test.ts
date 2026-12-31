import * as THREE from "three";
import { SunLight } from "three/addons/lights/SunLight.js";
import { describe, expect, it } from "vitest";
import { ARENAS } from "./arenas";
import { FightSunShadow, SUN_SHADOW, arenaSpan, readOneMap, sliceInBall } from "./sunShadow";

/** A picture's half-diagonal one metre away. */
const spreadOf = (fov: number, aspect: number) => Math.tan(THREE.MathUtils.degToRad(fov) / 2) * Math.hypot(1, aspect);

describe("what the fine map covers", () => {
  it("holds the whole of its slice of the view, wide or zoomed in", () => {
    for (const [fov, aspect] of [[60, 16 / 9], [54, 16 / 9], [38, 16 / 9], [54, 21 / 9], [54, 9 / 16]]) {
      const spread = spreadOf(fov, aspect), { depth, middle } = sliceInBall(SUN_SHADOW.near, spread);
      expect(middle).toBeLessThanOrEqual(SUN_SHADOW.near + 1e-9); // (the camera itself)
      expect(Math.hypot(depth - middle, depth * spread)).toBeLessThanOrEqual(SUN_SHADOW.near + 1e-9); // (the far corners)
    }
  });

  it("reaches past the fight at the camera's usual distance", () => {
    expect(sliceInBall(SUN_SHADOW.near, spreadOf(54, 16 / 9)).depth).toBeGreaterThan(9);
  });
});

/** The sun of an arena, with its maps laid for a camera. */
function lay(position: readonly [number, number, number], camera: THREE.PerspectiveCamera) {
  const sun = new SunLight();
  sun.position.set(...position);
  sun.updateMatrixWorld();
  camera.updateMatrixWorld();
  const shadow = new FightSunShadow(SUN_SHADOW.mapSize.high);
  shadow.updateMatrices(sun, camera);
  return shadow;
}
function cameraAt(x: number): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(54, 16 / 9, 0.1, 600);
  camera.position.set(x, 2.5, 6);
  camera.lookAt(x, 1, 0);
  return camera;
}
/** Where a point lies on one of the maps: 0 to 1 across the pair, side by side. */
const on = (shadow: FightSunShadow, map: number, p: THREE.Vector3) => p.clone().applyMatrix4(shadow.getMatrix(map));

describe("the two maps, in every arena", () => {
  it.each(ARENAS.map((a) => [a.id, a.sun.position] as const))("%s", (_, position) => {
    const shadow = lay(position, cameraAt(0));
    // The fight is on the fine one,
    for (const p of [[0, 0, 0], [0, 2, 0], [2, 0, 1], [-2, 1, -1]] as const) {
      const at = on(shadow, 0, new THREE.Vector3(...p));
      expect(at.x).toBeGreaterThan(0); expect(at.x).toBeLessThan(0.5);
      expect(at.y).toBeGreaterThan(0); expect(at.y).toBeLessThan(1);
      expect(at.z).toBeGreaterThan(0); expect(at.z).toBeLessThan(1);
    }
    // and all the ground of the arena on the other.
    for (let a = 0; a < Math.PI * 2; a += 0.3) {
      const at = on(shadow, 1, new THREE.Vector3(Math.sin(a) * 27, 0, Math.cos(a) * 27));
      expect(at.x).toBeGreaterThan(0.5); expect(at.x).toBeLessThan(1);
      expect(at.y).toBeGreaterThan(0); expect(at.y).toBeLessThan(1);
      expect(at.z).toBeGreaterThan(0); expect(at.z).toBeLessThan(1);
    }
  });

  it("moves the fine one a whole dot at a time, so still shadows do not shimmer", () => {
    const { position } = ARENAS[0].sun, p = new THREE.Vector3(0, 0, 0), before = on(lay(position, cameraAt(0)), 0, p);
    for (const x of [0.013, 0.2, 1.37]) {
      const after = on(lay(position, cameraAt(x)), 0, p), dots = SUN_SHADOW.mapSize.high;
      for (const moved of [(after.x - before.x) * 2 * dots, (after.y - before.y) * dots]) expect(Math.abs(moved - Math.round(moved))).toBeLessThan(0.01);
    }
  });

  it("wastes less on the ground the lower the sun is", () => {
    const low = arenaSpan(0.3), high = arenaSpan(1);
    expect(low.top - low.bottom).toBeLessThan(high.top - high.bottom);
    expect(high).toEqual({ top: SUN_SHADOW.arena, bottom: -SUN_SHADOW.arena });
  });
});

describe("reading the maps", () => {
  it("reads one of them for each dot of the picture, in every material", () => {
    const chunk = THREE.ShaderChunk.shadowmap_pars_fragment, from = chunk.indexOf("float getSunShadow("), body = chunk.slice(from, chunk.indexOf("float getPointShadow(", from));
    expect(from).toBeGreaterThan(0);
    // If an update of three.js words its loop differently, this is where it shows: the shadows still work, but cost more.
    expect(body).not.toContain("for (");
    expect(body.match(/getShadow\(/g)).toHaveLength(1);
    expect(readOneMap(chunk)).toBe(chunk); // (nothing left to replace)
  });
});
