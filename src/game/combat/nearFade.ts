import * as THREE from "three";

/** How a `glow` shader (see clearOfCamera) is drawn over what is behind it. */
export const GLOW_BLENDING = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;

/**
 * Clear away an effect that comes close to the camera (a wave rolling through
 * it, a tornado, a burst of flame), so it never hides the fight: a fragment
 * shader that thins out from 3.2 m away to nothing at 0.9 m. The fighters
 * themselves stand further off than that, with their own effects around them.
 * (1 / gl_FragCoord.w is how far in front of the camera the fragment is.)
 *
 * `glow`: for fire, drawn with GLOW_BLENDING. Flames on top of each other add up
 * to a bright orange and stop there, instead of burning out to plain white.
 */
export function clearOfCamera(fragmentShader: string, glow = false): string {
  if (!fragmentShader.includes("void main()")) throw new Error("clearOfCamera: a fragment shader with a main()");
  return `${fragmentShader.replace("void main()", "void drawEffect()")}
  void main() {
    drawEffect();
    gl_FragColor.a *= smoothstep(0.9, 3.2, 1.0 / gl_FragCoord.w);
    ${glow ? "gl_FragColor = vec4(gl_FragColor.rgb * gl_FragColor.a, gl_FragColor.a * 0.6);" : ""}
  }`;
}

/**
 * The same for solid stone (pillars bursting up, thrown rocks), which cannot be
 * see-through: it breaks up into finer and finer dots the closer it is.
 */
export function clearStone<M extends THREE.Material>(material: M): M {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <clipping_planes_fragment>", /* glsl */ `
      #include <clipping_planes_fragment>
      float kept = smoothstep(1.4, 4.2, 1.0 / gl_FragCoord.w);
      if (kept < 1.0 && kept <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;`);
  };
  material.customProgramCacheKey = () => "clear-stone";
  return material;
}
