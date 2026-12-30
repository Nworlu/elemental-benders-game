"use client";

import { Environment, Lightformer } from "@react-three/drei";
import { Bloom, EffectComposer, HueSaturation, N8AO, ToneMapping, Vignette } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import type { ArenaDef } from "./arenas";
import { useQuality } from "../graphics";

/**
 * Light that bounces around the arena (image-based lighting), made in the scene
 * from the arena's own sky, sun and ground colours, so characters and stone
 * pick up soft fill and reflections the way they would outdoors. No image file
 * to download: it is rendered once from a few glowing panels.
 */
export function ArenaEnvironment({ def }: { def: ArenaDef }) {
  const [sx, sy, sz] = def.sun.position;
  const len = Math.hypot(sx, sy, sz) || 1;
  return (
    <Environment resolution={128} frames={1} environmentIntensity={0.55}>
      {/* the sky overhead */}
      <Lightformer form="rect" intensity={0.8} color={def.sky} position={[0, 12, 0]} rotation-x={Math.PI / 2} scale={[40, 40, 1]} />
      {/* the haze all round */}
      <Lightformer form="ring" intensity={0.6} color={def.fog[0]} position={[0, 2, 0]} rotation-x={Math.PI / 2} scale={18} />
      {/* the sun, small and bright, where it is */}
      <Lightformer form="circle" intensity={3} color={def.sun.color} position={[(sx / len) * 14, (sy / len) * 14, (sz / len) * 14]} scale={3} />
      {/* light bounced up off the ground */}
      <Lightformer form="rect" intensity={0.35} color={def.swatch[1]} position={[0, -8, 0]} rotation-x={-Math.PI / 2} scale={[40, 40, 1]} />
    </Environment>
  );
}

/**
 * The finishing pass on high quality: ambient occlusion (shade where things
 * meet), bloom (fire, ice and lightning glow), a filmic tone curve, smooth
 * edges and a light vignette.
 */
export function PostEffects() {
  const quality = useQuality();
  if (quality === "low") return null;
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      {/* Full resolution. Half resolution upsamples a second copy of the frame, and on a jump or a sprint that copy separates from the real one. */}
      <N8AO halfRes={false} aoRadius={1.4} intensity={2.2} distanceFalloff={1.2} />
      {/* (few levels: a glow close round the fire, not a pale veil over the whole picture) */}
      <Bloom mipmapBlur levels={5} radius={0.7} luminanceThreshold={1.0} luminanceSmoothing={0.2} intensity={0.6} />
      <ToneMapping mode={ToneMappingMode.AGX} />
      {/* (AgX holds bright light gracefully but greys colour a little: give some back) */}
      <HueSaturation saturation={0.16} />
      <Vignette offset={0.32} darkness={0.42} />
    </EffectComposer>
  );
}
