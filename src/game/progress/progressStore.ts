// The player's progress, and where it is kept: in their account (Firestore,
// users/<uid>/progress/main) when signed in, in this browser for a guest. A
// guest who signs in brings their progress along (merged with the account's).
// Everything read back is checked (parseProgress) before the game uses it.

import { useSyncExternalStore } from "react";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { getAccount, subscribeAccount } from "../account/account";
import { firebase } from "../account/firebase";
import type { MatchStats } from "./challenges";
import { awardMatch, emptyProgress, mergeProgress, parseProgress } from "./progress";
import type { Equipped, MatchReward, Progress } from "./progress";
import { newlyUnlocked } from "./unlocks";

const LOCAL_KEY = "elemental-benders.progress.v1";

export type ProgressState = {
  progress: Progress;
  /** The last match's reward, for the results screen (null once it is dismissed or a new match starts). */
  lastReward: (MatchReward & { unlocked: string[] }) | null;
};

let state: ProgressState = { progress: emptyProgress(), lastReward: null };
const listeners = new Set<() => void>();
const set = (s: Partial<ProgressState>) => {
  state = { ...state, ...s };
  listeners.forEach((l) => l());
};

export const getProgress = () => state;
export function subscribeProgress(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
export function useProgress(): ProgressState {
  return useSyncExternalStore(subscribeProgress, getProgress, getProgress);
}

function readLocal(): Progress {
  try {
    return parseProgress(JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "null"));
  } catch {
    return emptyProgress();
  }
}
function writeLocal(p: Progress | null): void {
  try {
    if (p) localStorage.setItem(LOCAL_KEY, JSON.stringify(p));
    else localStorage.removeItem(LOCAL_KEY);
  } catch {
    // storage full or blocked: the progress stays for this session only
  }
}

function cloudDoc() {
  const fb = firebase();
  const p = getAccount().player;
  return fb && p ? doc(fb.db, "users", p.uid, "progress", "main") : null;
}

// The account's copy has been read this session. Until it has (signed out, or the read
// failed), progress is kept in this browser, and merged into the account when it can be:
// an empty copy never overwrites the account's.
let cloudLoaded = false;

/** Keep it wherever it lives now. */
async function save(p: Progress): Promise<void> {
  const d = cloudDoc();
  if (!d || !cloudLoaded) return writeLocal(p);
  try {
    await setDoc(d, p);
  } catch {
    writeLocal(p); // offline or refused: kept here, and merged into the account next time
  }
}

/** Load the player's progress from wherever it is kept now. */
async function load(): Promise<void> {
  cloudLoaded = false;
  const d = cloudDoc();
  if (!d) {
    set({ progress: readLocal() });
    return;
  }
  const snap = await getDoc(d);
  const account = snap.exists() ? parseProgress(snap.data()) : emptyProgress();
  // Signing in brings a guest's progress into the account (once: it leaves this browser after).
  const guest = readLocal();
  const merged = guest.updatedAt > 0 ? mergeProgress(account, guest) : account;
  set({ progress: merged });
  cloudLoaded = true;
  if (guest.updatedAt > 0) {
    await setDoc(d, merged);
    writeLocal(null);
  }
}

export const progressActions = {
  /** A finished match: its experience and challenges. Shown on the results screen until dismissed. */
  award(stats: MatchStats): void {
    const before = state.progress;
    const { next, reward } = awardMatch(before, stats);
    set({ progress: next, lastReward: { ...reward, unlocked: newlyUnlocked(before, next, stats.fighterId, stats.element) } });
    void save(next);
  },
  /** Clear the results (a new match is starting). */
  clearReward(): void {
    if (state.lastReward) set({ lastReward: null });
  },
  /** Put on a title or a victory pose (only from what the fighter has unlocked; the screens offer only those). */
  equip(fighterId: string, e: Equipped): void {
    const progress: Progress = {
      ...state.progress,
      equipped: { ...state.progress.equipped, [fighterId]: { ...state.progress.equipped[fighterId], ...e } },
      updatedAt: Date.now(),
    };
    set({ progress });
    void save(progress);
  },
};

let started = false;
/** Keep the progress in step with who is signed in (call once, in the browser). */
export function startProgressSaves(): void {
  if (started) return;
  started = true;
  let lastUid: string | null | undefined;
  const sync = () => {
    const a = getAccount();
    if (a.status === "loading") return;
    const uid = a.player?.uid ?? null;
    if (uid === lastUid) return;
    lastUid = uid;
    void load().catch(() => set({ progress: readLocal() }));
  };
  subscribeAccount(sync);
  sync();
}

