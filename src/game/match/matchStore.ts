// The game outside the fight itself: which screen is up, what the player
// picked (fighters, difficulty, arena), and the match: rounds, the timer,
// knockouts and the result. React reads it with useMatch(); the fight reads
// and advances it from inside the canvas (MatchDirector calls tickMatch).

import { useSyncExternalStore } from "react";
import { gameNow, holdClock } from "../clock";
import { clearEffects } from "../combat/effectsState";
import { setWaterSources } from "../combat/waterSources";
import { resolveCharacter, setKit } from "../data/kitStore";
import { addFighter, allFighters, createFighter, FIGHTER_HEALTH, lockInputs, resetFighter } from "../fighters/fighter";
import type { Fighter } from "../fighters/fighter";
import { clearPresses, humanInput, setEscapeHandler, setInputActive } from "../input/input";
import { arenaById, faceYaw } from "../world/arenas";
import type { ArenaId } from "../world/arenas";
import { getNet, leaveRoom } from "../net/net";
import type { MatchSnapshot } from "../net/net";
import { DIFFICULTIES } from "./difficulty";
import type { Difficulty } from "./difficulty";
import type { CustomCharacter } from "../custom/customCharacter";
import { setTrialFighter } from "../custom/customRegistry";
import { preloadKits } from "../animation/assets";
import { loadArenaCode } from "../arenaCode";
import { finishMatchStats, noteRoundEnd, startMatchStats, startRoundStats } from "../progress/matchStats";
import { getProgress, progressActions } from "../progress/progressStore";
import { poseById } from "../progress/poses";
import { equippedOf } from "../progress/unlocks";
import { isCustomId } from "../custom/customCharacter";
import { resetTutorial } from "../tutorial/tutorial";
import { chapterById, flagsOf, isChoice, visibleBeats } from "../story/chapters";
import type { Beat, StoryFight, Twist } from "../story/chapters";
import { registerSevered } from "../story/severed";
import { EMOTE_FILES } from "../story/emotes";
import type { Kit } from "../core/kit";

export type Screen = "title" | "select" | "online" | "loading" | "versus" | "training" | "creator" | "account" | "progress" | "story";
/** "scene": a story scene acted in the arena (before, during or after a fight). */
export type Phase = "scene" | "intro" | "fight" | "ko" | "over";
export type Side = "p1" | "cpu";

export type Setup = { p1: string; cpu: string; difficulty: Difficulty; arena: ArenaId };

export type Banner = { text: string; sub?: string; tone: "neutral" | "win" | "lose" };

export type MatchState = {
  screen: Screen;
  setup: Setup;
  /** Changes on every (re)start, so the scene is built fresh. */
  matchKey: number;
  fighterIds: readonly string[];
  round: number;
  wins: { p1: number; cpu: number };
  phase: Phase;
  /** Whole seconds left in the round. */
  timeLeft: number;
  banner: Banner | null;
  result: "win" | "lose" | "draw" | null;
  /** The game is being played (not paused). The pointer is usually locked too. */
  locked: boolean;
  /** This arena has been played in since it opened (before that, the fighters stand ready behind the menu). */
  begun: boolean;
  /** What the select screen is choosing for. */
  intent: "versus" | "training";
  /** An online match: which side this player is. The host runs the rounds; "cpu" is the other player. */
  online: { role: "host" | "guest" } | null;
  error: string | null;
  /** The creator: the fighter being edited (its id), or null for a new one; and the screen to go back to. */
  editing: string | null;
  returnTo: "title" | "select" | "online";
  /** The creator's unsaved fighter, kept while it is tried out in training (and for going back to it). */
  creatorDraft: CustomCharacter | null;
  /** Training with that fighter, from the creator. */
  trying: boolean;
  /** While the loading screen shows: how many of the fighters' files are loaded, of how many. */
  loadProgress: { done: number; total: number } | null;
  /** Training is the first-time tutorial (one dummy, the steps on screen; see tutorial/). */
  tutorial: boolean;
  /** This versus match is a story fight: which chapter and which fight of it (see story/). */
  story: { chapter: string; fight: number } | null;
  /** A story scene playing in the arena: its lines, which one is up, and when it plays. */
  scene: Scene | null;
  /** The story's choices: those already made (from the player's progress) and any made in this fight. */
  storyFlags: Readonly<Record<string, number>>;
};

export type Scene = { kind: "intro" | "twist" | "outro"; beats: readonly Beat[]; at: number; seq: number };

export const ROUND_SECONDS = 99;
export const WINS_NEEDED = 2;
const MAX_ROUNDS = 5;
const INTRO_MS = 1500; // "Round 1" before "Fight!"
const FIGHT_BANNER_MS = 800;
const KO_MS = 3200;

let state: MatchState = {
  screen: "title",
  setup: { p1: "kael", cpu: "lian", difficulty: "medium", arena: "ring" },
  matchKey: 0,
  fighterIds: [],
  round: 1,
  wins: { p1: 0, cpu: 0 },
  phase: "intro",
  timeLeft: ROUND_SECONDS,
  banner: null,
  result: null,
  locked: false,
  begun: false,
  intent: "versus",
  online: null,
  error: null,
  editing: null,
  returnTo: "title",
  creatorDraft: null,
  trying: false,
  loadProgress: null,
  tutorial: false,
  story: null,
  scene: null,
  storyFlags: {},
};

const listeners = new Set<() => void>();
function set(patch: Partial<MatchState>): void {
  const next = { ...state, ...patch };
  next.begun = next.locked || (state.begun && next.matchKey === state.matchKey);
  state = next;
  holdClock(isPaused(state)); // (before anyone is told: nothing in the fight moves on after this)
  for (const l of listeners) l();
}

/**
 * The fight is paused: it is left for the menu (the pointer free) part-way
 * through. Never online (the other player is still playing), in a story scene
 * (it plays with the pointer free), or once the match is over.
 */
export function isPaused(m: Pick<MatchState, "screen" | "online" | "locked" | "begun" | "phase">): boolean {
  if (m.locked || !m.begun || m.online) return false;
  if (m.screen === "training") return true;
  return m.screen === "versus" && m.phase !== "over" && m.phase !== "scene";
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
export function getMatch(): MatchState {
  return state;
}
export function useMatch(): MatchState {
  return useSyncExternalStore(subscribe, getMatch, getMatch);
}

// Timing inside a match counts the frames played, so a pause stops it.
let phaseMs = 0;
let fightMs = 0;
let unlockAll: (() => void)[] = [];
/** Story: how long this fight's round is, twists already played, a twist to apply when its scene ends, and the flags chosen in this fight. */
let roundSeconds = ROUND_SECONDS;
let twistsFired = new Set<Twist>();
let pendingTwist: Twist | null = null;
let sceneSeq = 0;

/** The story fight being played, if this match is one. */
function storyFight(): StoryFight | undefined {
  return state.story ? chapterById(state.story.chapter)?.fights[state.story.fight] : undefined;
}
/** Rounds to win: a story fight is a single round (the scenes carry it). */
const winsNeeded = () => (state.story ? 1 : WINS_NEEDED);

/** The next beat of a scene from `from` on that applies with these flags (a line only for another answer is passed over), or -1. */
function nextBeat(beats: readonly Beat[], from: number, flags: Readonly<Record<string, number>>): number {
  for (let i = from; i < beats.length; i++) if (visibleBeats([beats[i]], flags).length) return i;
  return -1;
}

/** How far apart the two stand for a scene before or after a fight (metres). */
const SCENE_GAP = 4.5;

/**
 * Before or after a fight: both on their feet (a knocked-out opponent too, for its
 * last lines), facing each other a few steps apart on the line between their
 * starting places, so the camera can frame them.
 */
function stageScene(): void {
  const { p1, cpu } = fightersBySide();
  if (!p1 || !cpu) return;
  const wasDown = [p1, cpu].filter((f) => f.combat.down);
  resetFighter(p1);
  resetFighter(cpu);
  // (whoever was knocked out gets up off the floor for the scene: the knockdown's get-up)
  for (const f of wasDown) f.combat.knockedDownAt = gameNow() - 1100;
  const a = p1.spawn, b = cpu.spawn;
  const dx = b[0] - a[0], dz = b[2] - a[2];
  const d = Math.hypot(dx, dz) || 1;
  const mx = (a[0] + b[0]) / 2, mz = (a[2] + b[2]) / 2;
  const ux = dx / d, uz = dz / d;
  p1.body.current?.setTranslation({ x: mx - ux * (SCENE_GAP / 2), y: a[1], z: mz - uz * (SCENE_GAP / 2) }, true);
  cpu.body.current?.setTranslation({ x: mx + ux * (SCENE_GAP / 2), y: b[1], z: mz + uz * (SCENE_GAP / 2) }, true);
}

/** Start a scene in the arena: the fight holds still (nobody can move) while it plays. */
function beginScene(kind: Scene["kind"], beats: readonly Beat[]): boolean {
  const at = nextBeat(beats, 0, state.storyFlags);
  if (at < 0) return false;
  if (kind !== "twist") stageScene();
  lockInputs(true);
  clearPresses(humanInput);
  sceneSeq++;
  set({ phase: "scene", banner: null, scene: { kind, beats, at, seq: sceneSeq } });
  return true;
}

/** A scene is over: on with the fight (or the match's end). */
function endScene(): void {
  const sc = state.scene;
  if (!sc) return;
  phaseMs = 0;
  if (sc.kind === "intro") {
    set({ scene: null, phase: "intro", banner: { text: storyFight()?.title ?? `Round ${state.round}`, tone: "neutral" } });
  } else if (sc.kind === "twist") {
    const { cpu } = fightersBySide();
    const t = pendingTwist;
    pendingTwist = null;
    clearPresses(humanInput);
    lockInputs(false);
    if (t?.kind === "rage" && cpu) {
      cpu.damageMul *= t.damage;
      cpu.health = { ...cpu.health, current: Math.min(cpu.health.max, Math.round(cpu.health.current + cpu.health.max * t.heal)) };
      set({ scene: null, phase: "fight", banner: { text: "Enraged", sub: `${cpu.kit.characterId === "c-veshunbound" ? "Vesh" : "They"} rise again`, tone: "lose" } });
    } else {
      set({ scene: null, phase: "fight", banner: null });
    }
  } else {
    set({ scene: null });
    endMatch("win");
  }
}

/** The match is decided: the player's record, and the result screen. */
function endMatch(result: "win" | "lose" | "draw"): void {
  lastWinner = result === "win" ? "p1" : result === "lose" ? "cpu" : null;
  if (document.pointerLockElement) document.exitPointerLock();
  setInputActive(false);
  finishMatch(result);
  set({
    locked: false,
    phase: "over",
    result,
    banner: { text: result === "win" ? "Victory" : result === "lose" ? "Defeat" : "Draw", tone: result === "win" ? "win" : result === "lose" ? "lose" : "neutral" },
  });
}
/** Who took the round or match just decided (for telling the other player). */
let lastWinner: Side | null = null;
/** The player's pick before trying a fighter from the creator (put back when leaving the creator unsaved). */
let pickBeforeTrying: string | null = null;
/** Online: the other player has loaded the arena and both fighters (they said "ready"). */
let remoteReady = false;

/** The other player is loaded (NetSync, on their "ready"). */
export function setRemoteReady(): void {
  remoteReady = true;
}

function clearFighters(): void {
  for (const u of unlockAll) u();
  unlockAll = [];
}

function fightersBySide(): { p1?: Fighter; cpu?: Fighter } {
  const list = allFighters();
  return { p1: list.find((f) => f.human), cpu: list.find((f) => !f.human) };
}

/** The player's share of the fighter's health left (0 to 1), for the round record. */
function myHealth(): number {
  const me = fightersBySide().p1;
  return me ? me.health.current / me.health.max : 0;
}

/** The match is over: the player's experience and challenges (see progress/). */
function finishMatch(result: "win" | "lose" | "draw"): void {
  const me = fightersBySide().p1;
  const story = state.story;
  const chapter = story ? chapterById(story.chapter) : undefined;
  const stats = me && finishMatchStats({
    fighterId: state.setup.p1, element: me.kit.element, custom: isCustomId(state.setup.p1), arena: state.setup.arena,
    difficulty: state.online ? undefined : state.setup.difficulty, online: !!state.online, result,
  });
  if (stats && story && chapter) stats.story = { ...story, last: story.fight === chapter.fights.length - 1, flags: { ...state.storyFlags } };
  if (stats) progressActions.award(stats);
}

/**
 * Load the fighters' models and clips while the loading screen shows, so the
 * fight opens with both of them there (not popping in after the round has
 * begun). False, and back to `back` with the reason, if a file will not load.
 */
async function loadFighters(kits: Kit[], back: Screen): Promise<boolean> {
  try {
    // The victory poses too: the player's own (kits[0]), and online the other player's.
    const poses = [
      poseById(equippedOf(getProgress().progress, kits[0].characterId, kits[0].element).pose),
      ...(back === "online" ? [poseById(getNet().remoteWear.pose)] : []),
    ].flatMap((p) => (p.anim ? [p.anim.file] : [])).concat(state.story ? EMOTE_FILES : []);
    // (the fight's own code too, if the select screen has not fetched it already)
    await Promise.all([preloadKits(kits, (done, total) => set({ loadProgress: { done, total } }), poses), loadArenaCode()]);
    set({ loadProgress: null });
    return true;
  } catch (e) {
    set({ screen: back, loadProgress: null, error: `Could not load the fighters (${e instanceof Error ? e.message : String(e)}). Check the connection and try again.` });
    return false;
  }
}

function startRound(round: number): void {
  // (a match's first round starts the player's record of it, for progression; training has no rounds)
  if (round === 1) {
    startMatchStats(state.screen === "versus");
    progressActions.clearReward();
  }
  startRoundStats();
  for (const f of allFighters()) resetFighter(f);
  clearEffects();
  clearPresses(humanInput);
  lockInputs(true);
  phaseMs = 0;
  fightMs = 0;
  const final = state.wins.p1 === winsNeeded() - 1 && state.wins.cpu === winsNeeded() - 1;
  const fight = storyFight();
  const limit = fight?.twists?.find((t) => t.kind === "timeLimit");
  roundSeconds = limit?.kind === "timeLimit" ? limit.seconds : ROUND_SECONDS;
  twistsFired = new Set();
  pendingTwist = null;
  if (state.scene) set({ scene: null });
  set({ round, phase: "intro", timeLeft: roundSeconds, banner: { text: fight ? fight.title : final ? "Final Round" : `Round ${round}`, tone: "neutral" } });
}

export const matchActions = {
  goTitle(): void {
    if (state.online || state.screen === "online") leaveRoom();
    clearFighters();
    setInputActive(false);
    setEscapeHandler(null);
    lockInputs(false);
    if (document.pointerLockElement) document.exitPointerLock();
    set({ tutorial: false, story: null, screen: "title", locked: false, online: null, fighterIds: [], banner: null, result: null, error: null });
  },

  /** Story mode: the chapter page (and, after a story fight, back to it). */
  goStory(): void {
    if (state.online) leaveRoom();
    clearFighters();
    setInputActive(false);
    lockInputs(false);
    if (document.pointerLockElement) document.exitPointerLock();
    set({ screen: "story", story: null, tutorial: false, locked: false, online: null, fighterIds: [], banner: null, result: null, error: null });
  },

  /**
   * A story fight: the chapter's hero against the fight's opponent, in its arena,
   * at its difficulty; its opening scene plays in the arena before the round.
   */
  async startStory(chapterId: string, fightIndex: number): Promise<void> {
    const chapter = chapterById(chapterId);
    const fight = chapter?.fights[fightIndex];
    if (!chapter || !fight) return;
    registerSevered();
    set({
      setup: { ...state.setup, p1: chapter.hero, cpu: fight.opponent, arena: fight.arena, difficulty: fight.difficulty },
      story: { chapter: chapterId, fight: fightIndex },
      storyFlags: flagsOf(getProgress().progress.story),
      scene: null,
    });
    await matchActions.startVersus();
    if (state.screen !== "versus") {
      set({ story: null });
      return;
    }
    beginScene("intro", fight.intro);
  },

  /** The next line of the scene (`option`: the answer picked, on a choice). */
  sceneNext(option?: number): void {
    const sc = state.scene;
    if (!sc || state.phase !== "scene") return;
    const beat = sc.beats[sc.at];
    let beats = sc.beats;
    let flags = state.storyFlags;
    if (beat && isChoice(beat)) {
      if (option === undefined || !beat.options[option]) return;
      flags = { ...flags, [beat.flag]: option + 1 };
      // The answer's reply plays next.
      beats = [...beats.slice(0, sc.at + 1), ...(beat.options[option].reply ?? []), ...beats.slice(sc.at + 1)];
    }
    const at = nextBeat(beats, sc.at + 1, flags);
    if (at < 0) {
      set({ storyFlags: flags });
      endScene();
      return;
    }
    set({ storyFlags: flags, scene: { ...sc, beats, at } });
  },

  /** Skip the rest of the scene (a choice not made takes its first answer). */
  sceneSkip(): void {
    const sc = state.scene;
    if (!sc || state.phase !== "scene") return;
    const flags = { ...state.storyFlags };
    for (const b of sc.beats.slice(sc.at)) if (isChoice(b) && flags[b.flag] === undefined) flags[b.flag] = 1;
    set({ storyFlags: flags });
    endScene();
  },

  /** The progress screen: levels, mastery, challenges, and what each fighter wears. */
  goProgress(): void {
    set({ screen: "progress", error: null });
  },

  goSelect(intent?: "versus" | "training"): void {
    if (state.online) leaveRoom();
    clearFighters();
    setInputActive(false);
    setEscapeHandler(null);
    lockInputs(false);
    if (document.pointerLockElement) document.exitPointerLock();
    set({ tutorial: false, story: null, screen: "select", locked: false, online: null, fighterIds: [], banner: null, result: null, ...(intent ? { intent } : {}) });
  },

  /** The online lobby: host or join a room. */
  goOnline(error: string | null = null): void {
    if (state.online) leaveRoom(); // leaving a match closes the connection (the other player is told)
    clearFighters();
    setInputActive(false);
    setEscapeHandler(null);
    lockInputs(false);
    if (document.pointerLockElement) document.exitPointerLock();
    set({ tutorial: false, story: null, screen: "online", locked: false, online: null, fighterIds: [], banner: null, result: null, error });
  },

  /**
   * Start an online match. Both players call this with the same arena and
   * characters; the host starts on the near side, the guest on the far side.
   * Here "p1" is always this player and "cpu" the other one.
   */
  async startOnline(role: "host" | "guest", arenaId: ArenaId, mine: string, theirs: string): Promise<void> {
    set({ screen: "loading", error: null, loadProgress: null });
    const [a, b] = await Promise.all([resolveCharacter(mine), resolveCharacter(theirs)]);
    if (!a.ok || !b.ok) {
      set({ tutorial: false, story: null, screen: "online", error: [...(a.ok ? [] : a.errors), ...(b.ok ? [] : b.errors)].join("; ") });
      return;
    }
    if (!(await loadFighters([a.kit, b.kit], "online"))) return;
    clearFighters();
    const arena = arenaById(arenaId);
    setWaterSources(arena.water);
    const near = arena.spawn.p1, far = arena.spawn.cpu;
    const myPos = role === "host" ? near : far, theirPos = role === "host" ? far : near;
    const me = createFighter({ id: "p1", human: true, kit: a.kit, spawn: myPos, spawnYaw: faceYaw(myPos, theirPos), health: FIGHTER_HEALTH, startMeter: 0 });
    const them = createFighter({ id: "cpu", human: false, remote: true, kit: b.kit, spawn: theirPos, spawnYaw: faceYaw(theirPos, myPos), health: FIGHTER_HEALTH, startMeter: 0 });
    unlockAll = [addFighter(me), addFighter(them)];
    setKit(a.kit);
    remoteReady = false;
    set({
      tutorial: false, screen: "versus", online: { role }, matchKey: state.matchKey + 1, fighterIds: [me.id, them.id],
      setup: { ...state.setup, p1: mine, cpu: theirs, arena: arenaId }, wins: { p1: 0, cpu: 0 }, result: null,
    });
    startRound(1);
  },

  /** The fighter creator: a new fighter, or one of the player's to change. */
  goCreator(editing: string | null = null): void {
    const returnTo = state.screen === "select" ? "select" : "title";
    set({ screen: "creator", editing, returnTo, error: null, creatorDraft: null, trying: false });
  },

  /** Try the creator's fighter (saved or not) in training, to see its moves and specials for real. */
  tryFighter(draft: CustomCharacter): void {
    if (!state.trying) pickBeforeTrying = state.setup.p1;
    setTrialFighter(draft);
    set({ creatorDraft: draft, trying: true, setup: { ...state.setup, p1: draft.id } });
    void matchActions.startTraining();
  },

  /** From trying a fighter, back to the creator with it as it was. */
  backToCreator(): void {
    clearFighters();
    setInputActive(false);
    setEscapeHandler(null);
    lockInputs(false);
    if (document.pointerLockElement) document.exitPointerLock();
    set({ screen: "creator", trying: false, locked: false, fighterIds: [], banner: null });
  },

  /** Back from the creator; a fighter just saved becomes the player's pick. */
  leaveCreator(saved?: string): void {
    setTrialFighter(null);
    const p1 = saved ?? pickBeforeTrying ?? state.setup.p1;
    pickBeforeTrying = null;
    set({ screen: state.returnTo, editing: null, creatorDraft: null, trying: false, setup: { ...state.setup, p1 } });
  },

  /** Signing in, creating an account, or the signed-in player's details. */
  goAccount(): void {
    set({ screen: "account", returnTo: state.screen === "select" || state.screen === "online" ? state.screen : "title" });
  },

  leaveAccount(): void {
    set({ screen: state.returnTo });
  },

  /** The other player left mid-match. */
  opponentLeft(): void {
    if (state.screen === "versus" && state.online) matchActions.goOnline("The other player left the match.");
  },

  setSetup(patch: Partial<Setup>): void {
    set({ setup: { ...state.setup, ...patch } });
  },

  /** The pointer lock changed: losing it (Esc) pauses; gaining it plays. */
  setLocked(locked: boolean): void {
    if (locked) matchActions.play();
    else if (state.locked) matchActions.pause();
  },

  /**
   * Play (start or resume). Asks the browser to lock the pointer to the game,
   * but does not depend on it: if the lock is refused (Chrome refuses one
   * asked for right after Esc, for instance), the game plays with the cursor
   * showing, and Esc still pauses.
   */
  play(): void {
    setInputActive(true);
    setEscapeHandler(() => matchActions.pause());
    if (!state.locked) set({ locked: true });
    if (!document.pointerLockElement) {
      const target = document.querySelector("#game-canvas canvas") ?? document.getElementById("game-canvas");
      try {
        const r = (target as HTMLElement | null)?.requestPointerLock() as unknown as Promise<void> | undefined;
        r?.catch?.(() => {}); // refused: play on without it
      } catch {
        // refused: play on without it
      }
    }
  },

  /** Pause: the fight holds still and the pause menu shows. */
  pause(): void {
    setInputActive(false);
    if (state.locked) set({ locked: false });
    if (document.pointerLockElement) document.exitPointerLock();
  },

  /**
   * Start loading a fighter's model and clips in the background (the select
   * screens call this for each pick), so the fight opens sooner. Errors are
   * left for the fight's own load to report.
   */
  warmFighter(id: string): void {
    void loadArenaCode().catch(() => undefined);
    void resolveCharacter(id)
      .then((r) => (r.ok ? preloadKits([r.kit]) : undefined))
      .catch(() => undefined);
  },

  /** Player 1 against the CPU, best of three rounds. */
  async startVersus(): Promise<void> {
    const { setup } = state;
    set({ screen: "loading", error: null, loadProgress: null });
    const [a, b] = await Promise.all([resolveCharacter(setup.p1), resolveCharacter(setup.cpu)]);
    if (!a.ok || !b.ok) {
      set({ tutorial: false, story: null, screen: "select", error: [...(a.ok ? [] : a.errors), ...(b.ok ? [] : b.errors)].join("; ") });
      return;
    }
    if (!(await loadFighters([a.kit, b.kit], "select"))) return;
    clearFighters();
    const arena = arenaById(setup.arena);
    setWaterSources(arena.water);
    const profile = DIFFICULTIES[setup.difficulty];
    const p1 = createFighter({ id: "p1", human: true, kit: a.kit, spawn: arena.spawn.p1, spawnYaw: faceYaw(arena.spawn.p1, arena.spawn.cpu), health: FIGHTER_HEALTH, startMeter: 0 });
    const cpu = createFighter({ id: "cpu", human: false, kit: b.kit, spawn: arena.spawn.cpu, spawnYaw: faceYaw(arena.spawn.cpu, arena.spawn.p1), damageMul: profile.damageMul, health: profile.health, startMeter: 0 });
    unlockAll = [addFighter(p1), addFighter(cpu)];
    setKit(a.kit);
    set({ tutorial: false, screen: "versus", matchKey: state.matchKey + 1, fighterIds: [p1.id, cpu.id], wins: { p1: 0, cpu: 0 }, result: null });
    startRound(1);
  },

  /** Free practice against straw dummies in the chosen arena. */
  /** The first-time tutorial: training with one dummy and the steps on screen. */
  async startTutorial(): Promise<void> {
    resetTutorial();
    await matchActions.startTraining(true);
  },

  async startTraining(tutorial = false): Promise<void> {
    const { setup } = state;
    set({ screen: "loading", error: null, loadProgress: null });
    const a = await resolveCharacter(setup.p1);
    if (!a.ok) {
      set({ tutorial: false, story: null, screen: "select", error: a.errors.join("; ") });
      return;
    }
    if (!(await loadFighters([a.kit], "select"))) return;
    clearFighters();
    const arena = arenaById(setup.arena);
    setWaterSources(arena.water);
    const p1 = createFighter({ id: "p1", human: true, kit: a.kit, spawn: arena.spawn.p1, spawnYaw: faceYaw(arena.spawn.p1, [0, 0, 0]) });
    unlockAll = [addFighter(p1)];
    setKit(a.kit);
    clearEffects();
    lockInputs(false);
    resetFighter(p1);
    set({ screen: "training", matchKey: state.matchKey + 1, fighterIds: [p1.id], banner: null, result: null, tutorial });
  },

  /** Same fighters, same arena, from round one. */
  rematch(): void {
    if (state.screen !== "versus" || state.online?.role === "guest") return; // online, the host starts rematches
    set({ wins: { p1: 0, cpu: 0 }, result: null });
    startRound(1);
  },
};

/** Advance the match (called every frame from inside the canvas). */
export function tickMatch(dtSec: number): void {
  if (state.screen !== "versus") return;
  // Online, while the connection is being brought back, the match holds still (the clock too).
  if (state.online && getNet().status === "reconnecting") return;
  // Online, the host runs the rounds and the guest follows (applyHostSnapshot).
  if (state.online?.role === "guest") return;
  // Paused (or not started yet): the round does not move on, even if a frame is drawn. (Online never pauses.)
  if (!state.online && !state.locked && state.phase !== "over") return;
  const { p1, cpu } = fightersBySide();
  if (!p1 || !cpu || !p1.body.current || !cpu.body.current) return; // still loading
  // Online, the first round waits for the other player to load too, so both start together.
  if (state.online && !remoteReady) {
    if (state.banner && !state.banner.sub) set({ banner: { ...state.banner, sub: "Waiting for the other player to load…" } });
    return;
  }
  if (state.online && state.phase === "intro" && state.banner?.sub) set({ banner: { ...state.banner, sub: undefined } });
  const dt = Math.min(dtSec, 0.1) * 1000;
  phaseMs += dt;

  switch (state.phase) {
    case "intro":
      if (phaseMs >= INTRO_MS) {
        clearPresses(humanInput);
        lockInputs(false);
        phaseMs = 0;
        // A story fight begun hurt: the hero starts with only part of their health.
        const hurt = storyFight()?.twists?.find((t) => t.kind === "hurt");
        if (hurt?.kind === "hurt") p1.health = { ...p1.health, current: Math.round(p1.health.max * hurt.share) };
        set({ phase: "fight", banner: { text: "Fight!", tone: "neutral" } });
      }
      break;

    case "fight": {
      fightMs += dt;
      if (state.banner && phaseMs > FIGHT_BANNER_MS) set({ banner: null });
      // A story twist: at its share of the opponent's health, a scene, then (for a rage) they rise again.
      const fightTwists = storyFight()?.twists ?? [];
      for (const t of fightTwists) {
        if ((t.kind !== "rage" && t.kind !== "interrupt") || twistsFired.has(t) || cpu.combat.down) continue;
        if (cpu.health.current / cpu.health.max <= t.at) {
          twistsFired.add(t);
          pendingTwist = t;
          if (beginScene("twist", t.beats)) return;
          endScene();
        }
      }
      const left = Math.max(0, Math.ceil(roundSeconds - fightMs / 1000));
      if (left !== state.timeLeft) set({ timeLeft: left });
      const p1Down = p1.combat.down;
      const cpuDown = cpu.combat.down;
      if (p1Down || cpuDown || left === 0) {
        let winner: Side | null;
        if (p1Down || cpuDown) winner = p1Down && cpuDown ? null : p1Down ? "cpu" : "p1";
        else {
          const a = p1.health.current / p1.health.max;
          const b = cpu.health.current / cpu.health.max;
          winner = Math.abs(a - b) < 0.001 ? null : a > b ? "p1" : "cpu";
        }
        const wins = { ...state.wins };
        if (winner) wins[winner]++;
        lastWinner = winner;
        noteRoundEnd(winner, state.round, myHealth());
        lockInputs(true);
        phaseMs = 0;
        const text = left === 0 && !p1Down && !cpuDown ? "Time" : p1Down && cpuDown ? "Double K.O." : "K.O.";
        const sub = winner === "p1" ? "Round to you" : winner === "cpu" ? (state.online ? "Round to your opponent" : "Round to the CPU") : "No winner";
        set({ phase: "ko", wins, banner: { text, sub, tone: winner === "p1" ? "win" : winner === "cpu" ? "lose" : "neutral" } });
      }
      break;
    }

    case "ko":
      if (phaseMs >= KO_MS) {
        const { wins, round } = state;
        if (wins.p1 >= winsNeeded() || wins.cpu >= winsNeeded() || round >= MAX_ROUNDS) {
          const result = wins.p1 > wins.cpu ? "win" : wins.cpu > wins.p1 ? "lose" : "draw";
          // A story fight won: its closing scene first (the pointer freed, for any choice in it).
          const outro = result === "win" ? storyFight()?.outro : undefined;
          if (outro?.length) {
            if (document.pointerLockElement) document.exitPointerLock();
            if (beginScene("outro", outro)) return;
          }
          endMatch(result);
        } else {
          startRound(round + 1);
        }
      }
      break;

    case "over":
      break;
  }
}

/** The host's view of the match, to send to the guest (wins as host/guest). */
export function hostSnapshot(): MatchSnapshot {
  const side = (w: Side | null) => (w === "p1" ? "host" : w === "cpu" ? "guest" : "none");
  return {
    phase: state.phase === "scene" ? "intro" : state.phase, // (online has no scenes)
    round: state.round,
    wins: { host: state.wins.p1, guest: state.wins.cpu },
    timeLeft: state.timeLeft,
    winner: state.phase === "ko" || state.phase === "over" ? side(lastWinner) : null,
    text: state.banner?.text ?? null,
  };
}

/** The guest follows the host's match: rounds, the clock, knockouts and the result. */
export function applyHostSnapshot(m: MatchSnapshot): void {
  if (state.screen !== "versus" || state.online?.role !== "guest") return;
  const wins = { p1: m.wins.guest, cpu: m.wins.host };
  const mine = m.winner === "guest", theirs = m.winner === "host";
  if (m.phase === "intro" && (state.phase !== "intro" || m.round !== state.round)) {
    // A new round (or a rematch): back to the start positions.
    set({ wins, result: null });
    startRound(m.round);
    return;
  }
  if (m.phase === "fight" && state.phase === "intro") {
    clearPresses(humanInput);
    lockInputs(false);
    set({ phase: "fight", banner: { text: "Fight!", tone: "neutral" }, timeLeft: m.timeLeft });
    setTimeout(() => { if (getMatch().phase === "fight") set({ banner: null }); }, FIGHT_BANNER_MS);
    return;
  }
  if (m.phase === "fight") {
    if (m.timeLeft !== state.timeLeft) set({ timeLeft: m.timeLeft });
    return;
  }
  if (m.phase === "ko" && state.phase !== "ko") {
    lockInputs(true);
    noteRoundEnd(mine ? "p1" : theirs ? "cpu" : null, state.round, myHealth());
    set({
      phase: "ko", wins,
      banner: { text: m.text ?? "K.O.", sub: mine ? "Round to you" : theirs ? "Round to your opponent" : "No winner", tone: mine ? "win" : theirs ? "lose" : "neutral" },
    });
    return;
  }
  if (m.phase === "over" && state.phase !== "over") {
    const result = mine ? "win" : theirs ? "lose" : "draw";
    if (document.pointerLockElement) document.exitPointerLock();
    setInputActive(false);
    finishMatch(result);
    set({ locked: false, phase: "over", wins, result, banner: { text: result === "win" ? "Victory" : result === "lose" ? "Defeat" : "Draw", tone: result === "win" ? "win" : result === "lose" ? "lose" : "neutral" } });
  }
}

export { subscribe as subscribeMatch };
