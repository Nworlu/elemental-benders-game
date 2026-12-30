"use client";

// The fight itself: the 3D arena, the fighters in it, the camera, the effects
// and the physics. It is a chunk of its own (GameCanvas loads it lazily), so the
// title and select screens show without waiting for the physics engine and the
// renderer's effects; the loading screen fetches it with the fighters' files.

import { useState } from "react";
import { Canvas } from "@react-three/fiber";
import { Physics } from "@react-three/rapier";
import { PhysicsClock } from "./PhysicsClock";
import { useGameFrame } from "./useGameFrame";
import { LockOnMarker, ThirdPersonCamera } from "./camera/ThirdPersonCamera";
import { FighterRig } from "./fighters/FighterRig";
import { isPaused, tickMatch } from "./match/matchStore";
import type { MatchState } from "./match/matchStore";
import type { ArenaId } from "./world/arenas";
import { arenaById } from "./world/arenas";
import { GRAVITY } from "./player/playerConfig";
import { DamageNumbers } from "./combat/DamageNumbers";
import { Effects } from "./combat/Effects";
import { AshenTempestEffects } from "./combat/AshenTempestEffects";
import { FrozenTideEffects } from "./combat/FrozenTideEffects";
import { WarmEffects } from "./combat/WarmEffects";
import { Ground } from "./world/Ground";
import { Pools } from "./world/Pools";
import { IceWalls } from "./combat/IceWalls";
import { ArenaEnvironment, PostEffects } from "./world/Lighting";
import { useQuality } from "./graphics";
import { Arena } from "./world/Arena";
import { CliffTemple } from "./world/CliffTemple";
import { EmberCaldera } from "./world/EmberCaldera";
import { FrozenLake } from "./world/FrozenLake";
import { BambooGrove } from "./world/BambooGrove";
import { DesertCanyon } from "./world/DesertCanyon";
import { SunkenRuins } from "./world/SunkenRuins";
import { TrainingDummy } from "./world/TrainingDummy";
import { TUTORIAL_DUMMY, TutorialDirector } from "./tutorial/TutorialDirector";
import { NetSync } from "./net/NetSync";
import { AudioDirector } from "./audio/AudioDirector";
import { JabContactViz } from "./debug/JabContactViz";

/**
 * Render resolution. By default the canvas renders at the screen's pixel ratio up
 * to 2x. `?dpr=1` (or 1.5) lowers it, which helps if the picture looks doubled,
 * soft or slow on a particular display.
 */
function initialDpr(): number | [number, number] {
  const v = Number(new URLSearchParams(window.location.search).get("dpr"));
  return v > 0 ? Math.min(v, 3) : [1, 2];
}

const ARENA_SCENES: Record<ArenaId, () => React.JSX.Element> = {
  ring: Arena,
  "frozen-lake": FrozenLake,
  "cliff-temple": CliffTemple,
  "ember-caldera": EmberCaldera,
  "bamboo-grove": BambooGrove,
  "desert-canyon": DesertCanyon,
  "sunken-ruins": SunkenRuins,
};

export default function ArenaCanvas({ match }: { match: MatchState }) {
  const [dpr] = useState(initialDpr);
  const def = arenaById(match.setup.arena);
  const Scene = ARENA_SCENES[def.id];
  // Paused, the picture holds still ("demand" draws a frame only when something in it changes, as when the
  // window is resized). The physics must stop with it: it asks for another frame as long as anyone is awake.
  const paused = isPaused(match);
  const quality = useQuality();
  const versus = match.screen === "versus";
  return (
    <Canvas
      id="game-canvas" shadows={quality === "high" ? "soft" : true} dpr={dpr} frameloop={paused ? "demand" : "always"} camera={{ fov: 60, near: 0.1, far: 600 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      // (a touch under 1: the bounced light and the bloom add brightness of their own)
      onCreated={({ gl }) => { gl.toneMappingExposure = 0.9; }}
    >
      <color attach="background" args={[def.sky]} />
      <fog attach="fog" args={[def.fog[0], def.fog[1], def.fog[2]]} />
      {/* the bounced light of the sky and ground does most of the fill now; the ambient only lifts the shadows */}
      <ambientLight intensity={def.ambient * 0.45} />
      <ArenaEnvironment def={def} />
      <directionalLight
        position={[...def.sun.position]}
        color={def.sun.color}
        intensity={def.sun.intensity}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-30}
        shadow-camera-right={30}
        shadow-camera-top={30}
        shadow-camera-bottom={-30}
        shadow-camera-far={120}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />
      <Physics gravity={[0, GRAVITY, 0]} paused={paused}>
        <Ground visible={def.id === "ring"} />
        <Pools sources={def.water} />
        <IceWalls />
        <Scene />
        {match.fighterIds.map((id) => (
          <FighterRig
            key={id}
            fighterId={id}
            difficulty={versus && !match.online ? match.setup.difficulty : undefined}
            marker={versus ? (id === "p1" ? "#4aa3ff" : "#ff4a3d") : undefined}
          />
        ))}
        {match.screen === "training" && (
          <>
            {match.tutorial ? (
              // The tutorial: one dummy, a few steps in front of the player, which strikes back when a step asks.
              <>
                <TrainingDummy id={TUTORIAL_DUMMY} position={[0, 0, 6]} />
                <TutorialDirector />
              </>
            ) : (
              <>
                <TrainingDummy id="dummy-1" position={[0, 0, 1]} />
                <TrainingDummy id="dummy-2" position={[-4, 0, -1]} />
                <TrainingDummy id="dummy-3" position={[3.5, 0, -2]} />
              </>
            )}
          </>
        )}
        <PhysicsClock />
        <ThirdPersonCamera />
        <LockOnMarker />
        <MatchDirector />
        <AudioDirector />
        {match.online && <NetSync />}
      </Physics>
      <WarmEffects>
        <Effects />
        <FrozenTideEffects terrace={def.terrace} />
        <AshenTempestEffects terrace={def.terrace} />
      </WarmEffects>
      <DamageNumbers />
      {process.env.NODE_ENV !== "production" && <JabContactViz />}
      <PostEffects />
    </Canvas>
  );
}

/** Advances rounds, the timer and knockouts, on the game's clock. */
function MatchDirector() {
  useGameFrame((_, delta) => tickMatch(delta));
  return null;
}
