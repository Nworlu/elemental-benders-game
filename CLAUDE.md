## Elemental VFX & Shader Standards (AAA Stylized)
- **Never use plain fading opacity** for Fire, Water, Air, or Earth abilities. Always use custom GLSL shaders (`ShaderMaterial` or `onBeforeCompile`) with **UV-scrolling noise** and **smoothstep alpha erosion** so attacks dissolve into sharp, stylized wisps.
- **Fresnel Rim Glow:** All elemental meshes (water waves, fire arcs, air blades) must include a Fresnel edge-glow term in the fragment shader so edges catch bright highlights.
- **3-Layer VFX Rule:** Every special attack (like *Frozen Tide*) must combine:
  1. **Hand/Foot Ribbon Trails** attached to the character's skeletal bones during wind-up.
  2. **Core Eroding Mesh** with scrolling UVs and vertex displacement.
  3. **Secondary Particle Burst + Ground Decal/Ring** at the point of impact or cast origin.
- **Selective Bloom:** Keep emissive highlights above `1.5` intensity on elemental tips/foam so `@react-three/postprocessing` `<Bloom mipmapBlur luminanceThreshold={1.0} />` makes attacks pop without washing out the temple arena.
