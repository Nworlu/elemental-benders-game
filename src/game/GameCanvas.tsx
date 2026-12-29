"use client";

import { lazy, Suspense, useEffect } from "react";
import { loadCharacter } from "./data/kitStore";
import { allFighters } from "./fighters/fighter";
import { attachInput } from "./input/input";
import { attachGamepad } from "./input/gamepad";
import { getMatch, matchActions, useMatch } from "./match/matchStore";
import type { MatchState } from "./match/matchStore";
import type { ArenaId } from "./world/arenas";
import { CharacterSelect } from "@/components/ui/CharacterSelect";
import { OnlineLobby } from "@/components/ui/OnlineLobby";
import { getNet } from "./net/net";
import { iceWalls, particles, projectiles, spawnIceWall, spawnTechnique, techniques } from "./combat/effectsState";
import { CombatHud } from "@/components/ui/CombatHud";
import { MatchHud } from "@/components/ui/MatchHud";
import { PauseOverlay } from "@/components/ui/PauseOverlay";
import { TitleScreen } from "@/components/ui/TitleScreen";
import { AccountScreen } from "@/components/ui/AccountScreen";
import { CharacterCreator } from "@/components/ui/CharacterCreator";
import { ProgressScreen } from "@/components/ui/ProgressScreen";
import { TutorialPanel } from "@/components/ui/TutorialPanel";
import { StoryScreen } from "@/components/ui/StoryScreen";
import { StoryOverlay } from "@/components/ui/StoryOverlay";
import { PadChrome } from "@/components/ui/PadChrome";
import { useGameAudio } from "./audio/useGameAudio";
import { deleteFighter, startFighterSaves } from "./custom/customSaves";
import { FEATURES } from "./features";
import { accountActions, getAccount } from "./account/account";
import { myFighters } from "./custom/customRegistry";
import { loadArenaCode } from "./arenaCode";
import { getProgress, progressActions, startProgressSaves } from "./progress/progressStore";

// The fight's 3D scene and physics engine, loaded apart from the menus (see arenaCode.ts).
const ArenaCanvas = lazy(loadArenaCode);

/** The game: the title screen, character select, and a fight or training in an arena. */
export default function GameCanvas() {
  const match = useMatch();
  useEffect(() => attachInput(), []);
  useEffect(() => attachGamepad(), []);
  // Sound: the music by screen, the rounds' drums, menu clicks (and the fight's own, see AudioDirector).
  useGameAudio();
  // The player's own fighters, from their account (or this browser for a guest).
  useEffect(() => {
    if (FEATURES.customFighters) startFighterSaves();
  }, []);
  // The player's levels, mastery and challenges (from their account, or this browser for a guest).
  useEffect(() => startProgressSaves(), []);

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
      w.__fx = { spawnIceWall, iceWalls, techniques, spawnTechnique };
      w.__account = { get: getAccount, actions: accountActions, fighters: myFighters, deleteFighter };
      w.__progress = { get: getProgress, actions: progressActions };
      void import("./audio/audio").then((a) => { w.__audio = { get: a.audio, volumes: a.getVolumes }; });
    }
  }, []);

  const inArena = match.screen === "versus" || match.screen === "training";
  return (
    <div className="fixed inset-0 bg-[#0b0d12]">
      {inArena && (
        // (the fight's code is normally loaded by now, with the fighters; if not, the loading screen stays up for it)
        <Suspense fallback={<LoadingScreen progress={null} />}>
          <ArenaCanvas key={match.matchKey} match={match} />
        </Suspense>
      )}
      {match.screen === "title" && <TitleScreen />}
      {match.screen === "select" && <CharacterSelect />}
      {match.screen === "online" && <OnlineLobby />}
      {match.screen === "creator" && FEATURES.customFighters && <CharacterCreator />}
      {match.screen === "account" && FEATURES.accounts && <AccountScreen />}
      {match.screen === "progress" && <ProgressScreen />}
      {match.screen === "story" && <StoryScreen />}
      {match.screen === "loading" && <LoadingScreen progress={match.loadProgress} />}
      {inArena && (match.screen === "versus" && match.phase === "scene" ? (
        // A story scene: the fight's HUD gives way to the scene (letterbox, portraits, lines).
        <StoryOverlay />
      ) : (
        <>
          <CombatHud showName={match.screen === "training" && !match.tutorial} />
          {match.screen === "training" && match.tutorial && <TutorialPanel />}
          {match.screen === "versus" && <MatchHud />}
          <PauseOverlay />
        </>
      ))}
      <PadChrome />
    </div>
  );
}

/** "Entering the arena", and how much of the fighters' models and moves has arrived. */
function LoadingScreen({ progress }: { progress: MatchState["loadProgress"] }) {
  const pct = progress && progress.total ? (100 * progress.done) / progress.total : 0;
  return (
    <div className="absolute inset-0 grid place-items-center">
      <div className="flex w-64 flex-col items-center gap-4">
        <p className="text-sm tracking-[0.3em] text-white/70 uppercase">Entering the arena…</p>
        <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
          <div className="h-full bg-amber-300/80 transition-[width] duration-200" style={{ width: `${pct}%` }} />
        </div>
      </div>
    </div>
  );
}
