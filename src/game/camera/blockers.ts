import * as THREE from "three";

const _ray = new THREE.Raycaster();
const _dirTo = new THREE.Vector3();

/** How many solid-looking things stand between the point the camera looks at and where it stands (the fighters and effects aside). */
export function blockers(scene: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3): number {
  _dirTo.copy(to).sub(from);
  const far = _dirTo.length();
  _ray.set(from, _dirTo.normalize());
  _ray.far = far;
  let n = 0;
  for (const h of _ray.intersectObjects(scene.children, true)) {
    const o = h.object as THREE.Mesh;
    if (!o.isMesh || (o as unknown as THREE.SkinnedMesh).isSkinnedMesh || !o.visible) continue;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.every((mt) => mt.transparent && mt.opacity < 0.6)) continue; // (water, glow, particles)
    if (h.distance < 0.6) continue; // (the ground right at their feet)
    n++;
  }
  return n;
}
