// The mesh every slash is drawn on: a crescent blade with two faces, wedge-shaped
// like a ribbon folded along its cutting edge, so it has a face to show whichever
// side it is seen from.

import * as THREE from "three";

/** Steps along the crescent, and across each of its faces. */
const ALONG = 44, ACROSS = 5;

/**
 * The blade, flat out: x is how far along it (0 its tail .. 1 its tip), y how far
 * across (0 its inner edge .. 1 its cutting edge), z which face (1, -1). The
 * shaders bend it into its arc, so one mesh does for every strike. `layers` are
 * the blades that make it up, drawn in that order; `aLayer` says which is which.
 */
export function bladeGeometry(layers: readonly number[]): THREE.BufferGeometry {
  const position: number[] = [], layer: number[] = [], index: number[] = [];
  for (const l of layers) for (const face of [-1, 1]) {
    const first = position.length / 3;
    for (let i = 0; i <= ALONG; i++) for (let j = 0; j <= ACROSS; j++) { position.push(i / ALONG, j / ACROSS, face); layer.push(l); }
    for (let i = 0; i < ALONG; i++) for (let j = 0; j < ACROSS; j++) {
      const a = first + i * (ACROSS + 1) + j, b = a + ACROSS + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("aLayer", new THREE.Float32BufferAttribute(layer, 1));
  g.setIndex(index);
  return g;
}
