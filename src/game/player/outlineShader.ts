// The ink line round a fighter: how thick it is, and a correction to drei's
// <Outlines>, which draws it.

import type * as THREE from "three";

/**
 * `thickness` in metres, on the fighter, from `full` metres away and beyond.
 * Nearer than that the line thins as the camera closes in, so it stays about as
 * thick in the picture and does not swamp a face; never below `least` of it.
 * `behind`: it is drawn as if this far (m) behind where it is, so the ink of the
 * back of a sleeve or an apron does not come through the front of it.
 */
export const OUTLINE = { thickness: 0.012, color: "black", full: 4.5, least: 0.12, behind: 0.025 } as const;

const RAW_NORMAL = "vec4 tNormal = vec4(normal, 0.0);";
const PUSH = "tNormal.xyz * thickness;";
const PLACE = "gl_Position = projectionMatrix * modelViewMatrix * vec4(newPosition, 1.0);";

/**
 * drei pushes the line out along the normals of the model at rest, so on a
 * raised arm it goes the wrong way. Push it along the posed ones instead, and
 * less when it is close to the camera, and set it a little behind. (Unchanged if drei has rewritten the shader.)
 */
export function posedOutline(vertexShader: string): string {
  return vertexShader.replace(RAW_NORMAL, `#ifdef USE_SKINNING
       vec4 tNormal = vec4(normalize(objectNormal), 0.0);
     #else
       vec4 tNormal = vec4(normalize(normal), 0.0);
     #endif`).replace(PUSH, `tNormal.xyz * thickness * clamp(-(modelViewMatrix * tPosition).z / ${OUTLINE.full.toFixed(2)}, ${OUTLINE.least.toFixed(2)}, 1.0);`)
    .replace(PLACE, `vec4 seen = modelViewMatrix * vec4(newPosition, 1.0);
       vec4 further = projectionMatrix * (seen - vec4(0.0, 0.0, ${OUTLINE.behind.toFixed(3)}, 0.0));
       gl_Position = projectionMatrix * seen;
       gl_Position.z = further.z / further.w * gl_Position.w;`);
}

/** How many of a mesh's own units make a metre: `scale` is what the whole model is shown at. (Rigs come in centimetres or in metres.) */
export function unitsPerMetre(mesh: THREE.Object3D, model: THREE.Object3D, scale: number): number {
  let size = scale;
  for (let o: THREE.Object3D | null = mesh; o; o = o === model ? null : o.parent) size *= o.scale.x;
  return size > 0 ? 1 / size : 1;
}
