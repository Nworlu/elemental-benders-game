import * as THREE from "three";

/**
 * Models from FBX files come with the old "Phong" materials (plastic-looking,
 * and blind to the arena's bounced light). Swap them for physically based ones
 * with the same textures, so skin, cloth and leather respond to light as they
 * should. Each mesh gets its own copy.
 */
export function toRealisticMaterials(object: THREE.Object3D): void {
  object.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const swap = (m: THREE.Material): THREE.Material => {
      if (!(m instanceof THREE.MeshPhongMaterial || m instanceof THREE.MeshLambertMaterial)) return m;
      const std = new THREE.MeshStandardMaterial({
        name: m.name, color: m.color, map: m.map, normalMap: (m as THREE.MeshPhongMaterial).normalMap ?? null,
        transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest, side: m.side,
        roughness: 0.72, metalness: 0.0, envMapIntensity: 0.9,
      });
      if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
      return std;
    };
    o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
  });
}
