// GLSL shared by the big elemental effects (Frozen Tide, Ashen Tempest): the
// noise that wears them away, and what keeps them clear of the camera.

/** Noise, for vertex and fragment shaders alike. */
export const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  // The same, repeating every "per" across: it closes on itself round a ring.
  float ringNoise(vec2 p, float per) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    float a = mod(i.x, per), b = mod(i.x + 1.0, per);
    return mix(mix(hash(vec2(a, i.y)), hash(vec2(b, i.y)), f.x), mix(hash(vec2(a, i.y + 1.0)), hash(vec2(b, i.y + 1.0)), f.x), f.y);
  }
  float ringFbm(vec2 p, float per) {
    float v = 0.0, a = 0.5;
    for (int k = 0; k < 4; k++) { v += a * ringNoise(p, per); p *= 2.0; per *= 2.0; a *= 0.5; }
    return smoothstep(0.18, 0.78, v); // (spread over the whole of 0..1)
  }
  // How far a point is from the seams between a field of scattered cells: cracks in ice, or in burnt ground.
  float seams(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); float d1 = 8.0, d2 = 8.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = 0.1 + 0.8 * vec2(hash(i + g), hash(i + g + 17.0));
      float d = length(g + o - f);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
    }
    return d2 - d1;
  }
  // (a direction of nothing must never reach normalize: a pixel that is not a
  // number spreads through the bloom into a black square)
  vec3 safeDir(vec3 v, vec3 other) { float l = length(v); return l > 1e-5 ? v / l : other; }
`;

/** An effect right in front of the camera is worn away too, so it never hides the fight. Fragment shaders only. */
export const TOO_NEAR = /* glsl */ `
  float tooNear() { return 1.0 - smoothstep(0.9, 3.4, 1.0 / gl_FragCoord.w); }
`;

/**
 * The colour of a flame by its heat, 0 (dying) to 1 (its heart): deep red,
 * orange, amber, white-gold. From orange up it is brighter than white, which is
 * what the bloom picks out; the steps are quick, so it reads as drawn fire.
 */
export const FLAME = /* glsl */ `
  vec3 flame(float heat) {
    vec3 c = mix(vec3(0.30, 0.012, 0.0), vec3(1.10, 0.075, 0.0), smoothstep(0.06, 0.24, heat));
    c = mix(c, vec3(1.75, 0.27, 0.0), smoothstep(0.38, 0.52, heat));
    c = mix(c, vec3(2.0, 0.70, 0.02), smoothstep(0.66, 0.78, heat));
    return mix(c, vec3(2.3, 1.50, 0.32), smoothstep(0.90, 1.0, heat));
  }
`;
