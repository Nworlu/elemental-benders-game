import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { MIRROR, SHINE, anyInView, mirrorSize, mirrorsIn, noMirror, placeMirror } from "./planarReflection";

const H = MIRROR.height;
function cameraAt(from: [number, number, number], to: [number, number, number], fov = 54): THREE.PerspectiveCamera {
  const c = new THREE.PerspectiveCamera(fov, 16 / 9, 0.1, 600);
  c.position.set(...from);
  c.lookAt(...to);
  c.updateMatrixWorld();
  return c;
}
/** The usual view, one from low down, one nearly straight down, and one rolled over by a shake. */
const VIEWS = () => {
  const rolled = cameraAt([3, 1.2, -2], [-1, 0.4, 5]);
  rolled.rotateZ(0.2);
  rolled.updateMatrixWorld();
  return [cameraAt([0, 2.4, -5], [0, 1, 4]), cameraAt([4, 0.3, 2], [-2, 1.6, -3]), cameraAt([1, 9, 1], [1.5, 0, 1.2]), rolled];
};
const seenBy = (c: THREE.Camera, p: THREE.Vector3) => p.clone().project(c);
function mirrorOfView(view: THREE.PerspectiveCamera): THREE.PerspectiveCamera {
  const m = new THREE.PerspectiveCamera();
  placeMirror(m, view, H);
  return m;
}

describe("the camera in the mirror", () => {
  it("stands as far under the floor as the camera is above it", () => {
    const m = mirrorOfView(cameraAt([1, 2.4, -5], [0, 1, 4]));
    expect(m.position.toArray()).toEqual([1, expect.closeTo(2 * H - 2.4, 6), -5]);
  });

  it("sees a thing where the camera would see its reflection, turned left to right", () => {
    for (const view of VIEWS()) {
      const m = mirrorOfView(view);
      for (const [x, y, z] of [[0, 1.7, 1], [-1.4, 0.2, 3], [2, 4, 2.5]]) {
        const inMirror = seenBy(m, new THREE.Vector3(x, y, z)), upsideDown = seenBy(view, new THREE.Vector3(x, 2 * H - y, z));
        expect(inMirror.x).toBeCloseTo(-upsideDown.x, 4);
        expect(inMirror.y).toBeCloseTo(upsideDown.y, 4);
      }
    }
  });

  it("keeps its shape when it is copied from the camera again and again", () => {
    const view = cameraAt([0, 2.4, -5], [0, 1, 4]), m = new THREE.PerspectiveCamera();
    placeMirror(m, view, H);
    const once = m.projectionMatrix.toArray();
    placeMirror(m, view, H);
    expect(m.projectionMatrix.toArray()).toEqual(once);
  });

  it("cuts away what is under the floor, and nothing above it", () => {
    for (const view of VIEWS()) {
      const m = mirrorOfView(view);
      const ahead = view.getWorldDirection(new THREE.Vector3()).setY(0).normalize().multiplyScalar(3).add(view.position);
      for (const y of [H + 0.01, 0.5, 3]) expect(seenBy(m, ahead.clone().setY(y)).z).toBeGreaterThan(-1);
      for (const y of [H - 0.01, -0.5]) expect(seenBy(m, ahead.clone().setY(y)).z).toBeLessThan(-1);
    }
  });

  it("still sees as far as the sky", () => {
    for (const view of VIEWS()) {
      const m = mirrorOfView(view), out = m.getWorldDirection(new THREE.Vector3());
      if (out.y <= 0) continue; // (looking up past the horizon, there is nothing of the floor to see)
      const sky = seenBy(m, m.position.clone().addScaledVector(out, 285));
      expect(sky.z).toBeGreaterThan(-1);
      expect(sky.z).toBeLessThan(1);
    }
  });

  it("can tell from its picture where a thing stands", () => {
    for (const view of VIEWS()) {
      const m = mirrorOfView(view), p = new THREE.Vector3(0.4, 1.3, 2);
      const back = seenBy(m, p).applyMatrix4(m.projectionMatrixInverse).applyMatrix4(m.matrixWorld);
      expect(back.distanceTo(p)).toBeLessThan(1e-3);
    }
  });
});

describe("the size of the mirror's picture", () => {
  it("is a share of the real one, and no bigger than it need be on a dense screen", () => {
    expect(mirrorSize(1920, 1080)).toEqual({ width: 1920 * MIRROR.size, height: 1080 * MIRROR.size });
    expect(mirrorSize(3840, 2160)).toEqual({ width: 1280, height: MIRROR.tallest });
  });

  it("is never nothing, however small the window", () => {
    expect(mirrorSize(1, 1)).toEqual({ width: 1, height: 1 });
  });
});

describe("the surfaces that mirror", () => {
  const surface = (x: number, z: number, shiny = true) => {
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(1.5, 12), new THREE.MeshBasicMaterial());
    if (shiny) mesh.material.userData.mirror = noMirror(SHINE.water);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0, z);
    mesh.updateMatrixWorld();
    return mesh;
  };

  it("are found among the rest of the arena", () => {
    const arena = new THREE.Group(), pool = surface(0, 0), inner = new THREE.Group();
    inner.add(pool);
    arena.add(surface(3, 3, false), inner);
    expect(mirrorsIn(arena)).toEqual([pool]);
  });

  it("are left alone while the camera looks elsewhere", () => {
    const view = cameraAt([0, 2.4, 0], [0, 1, 8]);
    expect(anyInView(view, [surface(0, 7)])).toBe(true);
    expect(anyInView(view, [surface(0, -7)])).toBe(false);
    expect(anyInView(view, [surface(0, -7), surface(1, 6)])).toBe(true);
    expect(anyInView(view, [])).toBe(false);
  });

  it("mirror more from low down than from above", () => {
    for (const s of Object.values(SHINE)) expect(s.edge).toBeGreaterThan(s.face);
  });
});
