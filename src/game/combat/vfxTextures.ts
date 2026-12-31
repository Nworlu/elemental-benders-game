// Painted masks for the elemental effects. An effect given one is shaped by it
// instead of by noise alone: noise still tears its edges and wears it away.
//
// A mask is a PNG in public/textures, painted in white on nothing (or on black):
// how bright a spot is, times how solid, is how much of the element is there.
// Paint over the ones that are there, or point an effect at another file. Until a
// mask has arrived, and if it is missing, the effect is drawn from noise.

import { useEffect, useState } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";

/** The masks the game's effects use. Leave one empty and its effect is drawn from noise alone. */
export const VFX_TEXTURES: Readonly<Record<"fireSlash" | "tideWave" | "tideFrost", string | undefined>> = {
  /**
   * Left to right: the tail of the streak to its tip. Bottom to top: inside of the arc to its cutting edge.
   * Drawn from noise, by choice; "/textures/fire-slash.png" is a painted one to try instead.
   */
  fireSlash: undefined,
  /** A stretch of the wave, repeated round it: left and right edges must meet, and top and bottom (it climbs). */
  tideWave: "/textures/tide-wave.png",
  /** The ring of frost from above, the caster in the middle. */
  tideFrost: "/textures/tide-frost.png",
};

/** A file under public/, or a texture made some other way. */
export type VfxMask = string | THREE.Texture;

/** For a shader's uniforms: the mask, and whether there is one (0 or 1). All materials given them share the one mask. */
export type MaskUniforms = { uMask: { value: THREE.Texture | null }; uMasked: { value: number } };
export const noMask = (): MaskUniforms => ({ uMask: { value: null }, uMasked: { value: 0 } });

/** How much of the element is at a point of the mask. Fragment shaders only. */
export const MASK = /* glsl */ `
  uniform sampler2D uMask; uniform float uMasked;
  float inkAt(vec2 at) { vec4 m = texture2D(uMask, at); return m.a * max(m.r, max(m.g, m.b)); }
`;

const files = new Map<string, Promise<THREE.Texture>>();
/** Fetch a mask, once however many effects use it. */
function fetchMask(url: string): Promise<THREE.Texture> {
  let file = files.get(url);
  if (!file) {
    file = new THREE.TextureLoader().loadAsync(url).then((t) => {
      // (how much is there, not a colour; it repeats where an effect scrolls it)
      t.colorSpace = THREE.NoColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4;
      return t;
    });
    file.catch(() => files.delete(url)); // (try again next time)
    files.set(url, file);
  }
  return file;
}

function show(uniforms: MaskUniforms, mask: THREE.Texture | null): void {
  uniforms.uMask.value = mask;
  uniforms.uMasked.value = mask ? 1 : 0;
}

/**
 * The uniforms of a mask, filled in once it has arrived. It is handed to the graphics card there
 * and then, as the arena opens: left to its first use, it held up the picture at the first blow.
 */
export function useMask(mask: VfxMask | undefined): MaskUniforms {
  const [uniforms] = useState(noMask);
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    if (typeof mask !== "string") { show(uniforms, mask ?? null); return; }
    let here = true;
    fetchMask(mask).then((t) => { if (here) { gl.initTexture(t); show(uniforms, t); } }, () => { if (here) { show(uniforms, null); console.warn(`No mask at ${mask}: the effect is drawn from noise.`); } });
    return () => { here = false; };
  }, [mask, uniforms, gl]);
  return uniforms;
}
