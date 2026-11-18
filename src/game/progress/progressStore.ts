// The player's progress, and where it is kept.
//
// Signed in: in their account (Firestore users/<uid>/progress/main). Every
// open tab and device follows the account's copy live (onSnapshot). A match's
// experience is never written as "the whole record as this tab sees it" (two
// tabs would undo each other): each match goes into a queue kept in this
// browser, and is added to the account's copy inside a transaction, once
// (its id is kept in `applied`, so a retry or a second tab cannot count it
// twice). A match played offline waits in the queue and is sent when the
// connection is back.
//
// A guest: progress is shown for this visit only, and nothing is saved. Their
// matches are kept in memory, so signing in during the visit brings them into
// the account. (Progress a guest saved in this browser before this rule is
// brought into the account the first time they sign in.)
//
// Everything read back is checked (parseProgress) before the game uses it.

import { useSyncExternalStore } from "react";
import { deleteField, doc, onSnapshot, runTransaction, setDoc } from "firebase/firestore";
import type { DocumentReference, Unsubscribe } from "firebase/firestore";
import { getAccount, subscribeAccount } from "../account/account";
import { firebase } from "../account/firebase";
import type { MatchStats } from "./challenges";
import { awardMatch, emptyProgress, mergeProgress, parseProgress } from "./progress";
import type { Equipped, MatchReward, Progress } from "./progress";
import { newlyUnlocked } from "./unlocks";

/** A guest's progress saved in this browser by older versions (brought into the account once). */
const LEGACY_KEY = "elemental-benders.progress.v1";
/** The matches waiting to be added to an account, per account. */
const queueKey = (uid: string) => `elemental-benders.progress-queue.${uid}`;

type QueuedMatch = { id: string; stats: MatchStats; at: number };

export type ProgressState = {
  progress: Progress;
  /** The last match's reward, for the results screen (null once it is dismissed or a new match starts). */
  lastReward: (MatchReward & { unlocked: string[] }) | null;
  /** Saved to an account (false: a guest, whose progress lasts this visit only). */
  saved: boolean;
};

let state: ProgressState = { progress: emptyProgress(), lastReward: null, saved: false };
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

// --- storage helpers ----------------------------------------------------------------

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeJson(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or blocked: the queue lasts this visit only
  }
}
const readQueue = (uid: string) => readJson<QueuedMatch[]>(queueKey(uid), []).filter((q) => q && typeof q.id === "string" && q.stats);
const writeQueue = (uid: string, q: QueuedMatch[]) => writeJson(queueKey(uid), q.length ? q : null);
/** What a fighter wears, without unset choices (Firestore takes no undefined values). */
const clean = (e: Equipped): Equipped => ({ ...(e.title ? { title: e.title } : {}), ...(e.pose ? { pose: e.pose } : {}) });
const newMatchId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

// --- the account's copy --------------------------------------------------------------

/** The account being followed: its document, its live listener, and the last copy it sent. */
let account: { uid: string; ref: DocumentReference; unsub: Unsubscribe; server: Progress } | null = null;
/** A guest's matches this visit (brought into the account if they sign in). */
let guestMatches: QueuedMatch[] = [];
let guestEquips: Record<string, Equipped> = {};

/** What to show: the account's copy with the matches still in the queue added on top. */
function shown(server: Progress, queue: readonly QueuedMatch[]): Progress {
  let p = server;
  for (const q of queue) if (!p.applied.includes(q.id)) p = awardMatch(p, q.stats, q.at, q.id).next;
  return p;
}

let flushing = false;
let flushAgain = false;
/** Add every queued match to the account's copy (each in its own transaction, each once). */
async function flush(): Promise<void> {
  const a = account;
  if (!a) return;
  if (flushing) { flushAgain = true; return; }
  flushing = true;
  try {
    const db = firebase()?.db;
    if (!db) return;
    for (const q of readQueue(a.uid)) {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(a.ref);
        const cur = snap.exists() ? parseProgress(snap.data()) : emptyProgress();
        if (cur.applied.includes(q.id)) return; // (already in: another tab, or an earlier try that did get through)
        tx.set(a.ref, awardMatch(cur, q.stats, q.at, q.id).next);
      });
      writeQueue(a.uid, readQueue(a.uid).filter((x) => x.id !== q.id));
    }
  } catch {
    // offline or refused: the queue stays, and goes the next time (see startProgressSaves)
  } finally {
    flushing = false;
    if (flushAgain) { flushAgain = false; void flush(); }
  }
}

/** Follow this account's copy (and bring in what this browser has for it: a guest's visit, older saves). */
async function follow(uid: string): Promise<void> {
  const db = firebase()?.db;
  if (!db) return;
  const ref = doc(db, "users", uid, "progress", "main");
  // A guest's matches this visit join the queue; so does their choice of what to wear.
  if (guestMatches.length) writeQueue(uid, [...readQueue(uid), ...guestMatches]);
  const equips = guestEquips;
  guestMatches = [];
  guestEquips = {};
  // Follow the account's copy live (every tab and device sees each match as it lands).
  const unsub = onSnapshot(ref, (snap) => {
    if (!account || account.uid !== uid) return;
    account.server = snap.exists() ? parseProgress(snap.data()) : emptyProgress();
    set({ progress: shown(account.server, readQueue(uid)), saved: true });
  }, () => undefined);
  account = { uid, ref, unsub, server: emptyProgress() };
  set({ progress: shown(emptyProgress(), readQueue(uid)), saved: true });
  // Make sure the copy exists, with progress an older version saved in this browser for a guest merged in
  // (once, then removed) and a guest's choice of what to wear this visit.
  const legacy = parseProgress(readJson<unknown>(LEGACY_KEY, null));
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const cur = snap.exists() ? parseProgress(snap.data()) : emptyProgress();
      let next = legacy.updatedAt > 0 ? mergeProgress(cur, legacy) : cur;
      if (Object.keys(equips).length) next = { ...next, equipped: { ...next.equipped, ...equips }, updatedAt: Date.now() };
      if (!snap.exists() || next !== cur) tx.set(ref, next);
    });
    writeJson(LEGACY_KEY, null);
  } catch {
    // offline: tried again at the next sign-in; the queue still goes when the connection is back
  }
  void flush();
}

function unfollow(): void {
  account?.unsub();
  account = null;
}

// --- what the game calls ----------------------------------------------------------------

export const progressActions = {
  /** A finished match: its experience and challenges. Shown on the results screen until dismissed. */
  award(stats: MatchStats): void {
    const before = state.progress;
    const q: QueuedMatch = { id: newMatchId(), stats, at: Date.now() };
    const { next, reward } = awardMatch(before, stats, q.at, q.id);
    set({ progress: next, lastReward: { ...reward, unlocked: newlyUnlocked(before, next, stats.fighterId, stats.element) } });
    if (account) {
      writeQueue(account.uid, [...readQueue(account.uid), q]);
      void flush();
    } else {
      guestMatches.push(q); // (this visit only, unless they sign in)
    }
  },
  /** Clear the results (a new match is starting). */
  clearReward(): void {
    if (state.lastReward) set({ lastReward: null });
  },
  /** Put on a title or a victory pose (only from what the fighter has unlocked; the screens offer only those). */
  equip(fighterId: string, e: Equipped): void {
    const worn = clean({ ...state.progress.equipped[fighterId], ...e });
    set({ progress: { ...state.progress, equipped: { ...state.progress.equipped, [fighterId]: worn } } });
    if (!account) { guestEquips[fighterId] = worn; return; }
    // Only this fighter's choice changes in the account (a merge), so it never undoes another tab's matches.
    const field = { title: worn.title ?? deleteField(), pose: worn.pose ?? deleteField() };
    void setDoc(account.ref, { equipped: { [fighterId]: field }, updatedAt: Date.now() }, { merge: true }).catch(() => undefined);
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
    unfollow();
    if (uid) {
      void follow(uid).catch(() => set({ saved: false }));
    } else {
      // Signed out (or a guest): a fresh, unsaved record for this visit.
      guestMatches = [];
      guestEquips = {};
      set({ progress: emptyProgress(), saved: false });
    }
  };
  subscribeAccount(sync);
  sync();
  // Anything left in the queue goes when the connection is back, or on the next try.
  window.addEventListener("online", () => void flush());
  setInterval(() => void flush(), 30000);
}
