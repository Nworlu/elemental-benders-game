"use client";

import { useEffect, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Physics } from "@react-three/rapier";
import { LockOnMarker, ThirdPersonCamera } from "./camera/ThirdPersonCamera";
import { loadCharacter } from "./data/kitStore";
import { allFighters } from "./fighters/fighter";
import { FighterRig } from "./fighters/FighterRig";
import { attachInput } from "./input/input";
import { getMatch, matchActions, tickMatch, useMatch } from "./match/matchStore";
import type { MatchState } from "./match/matchStore";
import type { ArenaId } from "./world/arenas";
import { arenaById } from "./world/arenas";
import { GRAVITY } from "./player/playerConfig";
import { DamageNumbers } from "./combat/DamageNumbers";
import { Effects } from "./combat/Effects";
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
import { CharacterSelect } from "@/components/ui/CharacterSelect";
import { OnlineLobby } from "@/components/ui/OnlineLobby";
import { NetSync } from "./net/NetSync";
import { getNet } from "./net/net";
import { iceWalls, particles, projectiles, spawnIceWall } from "./combat/effectsState";
import { CombatHud } from "@/components/ui/CombatHud";
import { MatchHud } from "@/components/ui/MatchHud";
import { PauseOverlay } from "@/components/ui/PauseOverlay";
import { TitleScreen } from "@/components/ui/TitleScreen";
import { AccountScreen } from "@/components/ui/AccountScreen";
import { CharacterCreator } from "@/components/ui/CharacterCreator";
import { deleteFighter, startFighterSaves } from "./custom/customSaves";
import { FEATURES } from "./features";
import { accountActions, getAccount } from "./account/account";
import { myFighters } from "./custom/customRegistry";

/**
 * Render resolution. By default the canvas renders at the screen's pixel ratio up
 * to 2x. `?dpr=1` (or 1.5) lowers it, which helps if the picture looks doubled,
 * soft or slow on a particular display.
 */
function initialDpr(): number | [number, number] {
  const v = Number(new URLSearchParams(window.location.search).get("dpr"));
  return v > 0 ? Math.min(v, 3) : [1, 2];
}

/** The game: the title screen, character select, and a fight or training in an arena. */
export default function GameCanvas() {
  const match = useMatch();
  useEffect(() => attachInput(), []);
  // The player's own fighters, from their account (or this browser for a guest).
  useEffect(() => {
    if (FEATURES.customFighters) startFighterSaves();
  }, []);

  // The pointer locked to the canvas means playing; released (Esc) means paused.
  useEffect(() => {
    const onChange = () => matchActions.setLocked(document.pointerLockElement !== null);
    document.addEventListener("pointerlockchange", onChange);
    return () => document.removeEventListener("pointerlockchange", onChange);
  }, []);

  // Links for testing: ?character=<id> (?cpu=, ?arena=, ?difficulty=) and ?mode=training|versus start straight away.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const p1 = q.get("character");
    const cpu = q.get("cpu");
    const arena = q.get("arena") as ArenaId | null;
    const difficulty = q.get("difficulty") as MatchState["setup"]["difficulty"] | null;
    matchActions.setSetup({ ...(p1 ? { p1 } : {}), ...(cpu ? { cpu } : {}), ...(arena ? { arena } : {}), ...(difficulty ? { difficulty } : {}) });
    const mode = q.get("mode");
    if (mode === "training") void matchActions.startTraining();
    else if (mode === "versus") void matchActions.startVersus();
    if (process.env.NODE_ENV !== "production") {
      const w = window as unknown as Record<string, unknown>;
      w.__loadCharacter = loadCharacter;
      w.__match = { get: getMatch, actions: matchActions, fighters: allFighters };
      w.__net = { get: getNet };
      w.__projectiles = projectiles;
      w.__particles = particles;
      w.__fx = { spawnIceWall, iceWalls };
      w.__account = { get: getAccount, actions: accountActions, fighters: myFighters, deleteFighter };
    }
  }, []);

  const inArena = match.screen === "versus" || match.screen === "training";
  return (
    <div className="fixed inset-0 bg-[#0b0d12]">
      {inArena && <ArenaCanvas key={match.matchKey} match={match} />}
      {match.screen === "title" && <TitleScreen />}
      {match.screen === "select" && <CharacterSelect />}
      {match.screen === "online" && <OnlineLobby />}
      {match.screen === "creator" && FEATURES.customFighters && <CharacterCreator />}
      {match.screen === "account" && FEATURES.accounts && <AccountScreen />}
      {match.screen === "loading" && (
        <div className="absolute inset-0 grid place-items-center text-sm tracking-[0.3em] text-white/70 uppercase">Entering the arena…</div>
      )}
      {inArena && (
        <>
          <CombatHud showName={match.screen === "training"} />
          {match.screen === "versus" && <MatchHud />}
          <PauseOverlay />
        </>
      )}
    </div>
  );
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

function ArenaCanvas({ match }: { match: MatchState }) {
  const [dpr] = useState(initialDpr);
  const def = arenaById(match.setup.arena);
  const Scene = ARENA_SCENES[def.id];
  // Paused while the pointer is free (Esc) and the match is not over: the picture holds still
  // ("demand" draws a frame only when the scene changes, such as a model finishing loading).
  // Online never pauses: the other player is still playing.
  const paused = !match.online && !match.locked && !(match.screen === "versus" && match.phase === "over");
  const quality = useQuality();
  const versus = match.screen === "versus";
  return (
    <Canvas
      id="game-canvas" shadows={quality === "high" ? "soft" : true} dpr={dpr} frameloop={paused ? "demand" : "always"} camera={{ fov: 60, near: 0.1, far: 600 }}
      gl={{ antialias: quality === "low", powerPreference: "high-performance" }}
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
      <Physics gravity={[0, GRAVITY, 0]}>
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
            <TrainingDummy id="dummy-1" position={[0, 0, 1]} />
            <TrainingDummy id="dummy-2" position={[-4, 0, -1]} />
            <TrainingDummy id="dummy-3" position={[3.5, 0, -2]} />
          </>
        )}
        <ThirdPersonCamera />
        <LockOnMarker />
        <MatchDirector />
        {match.online && <NetSync />}
      </Physics>
      <Effects />
      <DamageNumbers />
      <PostEffects />
    </Canvas>
  );
}

/** Advances rounds, the timer and knockouts, on the game's clock. */
function MatchDirector() {
  useFrame((_, delta) => tickMatch(delta));
  return null;
}
