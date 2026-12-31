"use client";

import { Environment, Lightformer } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { Bloom, EffectComposer, N8AO, SMAA, ToneMapping, Vignette } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { useEffect, useMemo } from "react";
import type { ArenaDef } from "./arenas";
import { shake } from "../combat/events";
import { useMotionBlur, useQuality } from "../graphics";
import { MotionBlurPass } from "./motionBlur";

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
 * meet), motion blur (streaks on what moves fast), bloom (fire, ice and lightning glow), a light vignette, a filmic tone
 * curve (deep darks and strong colour, as in animation) and smooth edges, which
 * the ink lines round the fighters need.
 */
export function PostEffects() {
  const quality = useQuality();
  const blur = useMotionBlur();
  if (quality === "low") return null;
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      {/* Full resolution. Half resolution upsamples a second copy of the frame, and on a jump or a sprint that copy separates from the real one. */}
      <N8AO halfRes={false} aoRadius={1.4} intensity={1.5} distanceFalloff={1.2} />
      {/* (before the glow, so that a streak of fire glows along its length) */}
      {blur ? <MotionBlur /> : <></>}
      {/* (few levels: a glow close round the fire, not a pale veil over the whole picture) */}
      <Bloom mipmapBlur levels={5} radius={0.7} luminanceThreshold={1.0} luminanceSmoothing={0.2} intensity={0.8} />
      <Vignette offset={0.32} darkness={0.42} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <SMAA />
    </EffectComposer>
  );
}

function MotionBlur() {
  const camera = useThree((s) => s.camera);
  const pass = useMemo(() => new MotionBlurPass(camera, () => shake.trauma), [camera]);
  useEffect(() => () => pass.dispose(), [pass]);
  return <primitive object={pass} dispose={null} />;
}
