// Who is playing: a guest, or a signed-in player (email and password, or
// Google). React reads it with useAccount(); the fighter saves follow it.

import { useSyncExternalStore } from "react";
import {
  createUserWithEmailAndPassword, deleteUser, GoogleAuthProvider, onAuthStateChanged, sendPasswordResetEmail,
  signInWithEmailAndPassword, signInWithPopup, signOut as fbSignOut, updateProfile,
} from "firebase/auth";
import { collection, deleteDoc, doc, getDocs } from "firebase/firestore";
import { firebase, firebaseConfigured } from "./firebase";

export type Player = { uid: string; name: string; email: string | null };

export type AccountState = {
  /** "off": no Firebase project in this build; "loading": checking for a saved sign-in. */
  status: "off" | "loading" | "guest" | "signed-in";
  player: Player | null;
};

let state: AccountState = { status: firebaseConfigured ? "loading" : "off", player: null };
const listeners = new Set<() => void>();
function set(next: AccountState): void {
  state = next;
  for (const l of listeners) l();
}

let watching = false;
/** Start following the sign-in state (once, in the browser). */
function watch(): void {
  if (watching) return;
  const fb = firebase();
  if (!fb) return;
  watching = true;
  onAuthStateChanged(fb.auth, (u) => {
    set(u
      ? { status: "signed-in", player: { uid: u.uid, name: u.displayName || u.email?.split("@")[0] || "Player", email: u.email } }
      : { status: "guest", player: null });
  });
}

export function getAccount(): AccountState {
  return state;
}

export function subscribeAccount(l: () => void): () => void {
  watch();
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

const serverState: AccountState = { status: firebaseConfigured ? "loading" : "off", player: null };
export function useAccount(): AccountState {
  return useSyncExternalStore(subscribeAccount, getAccount, () => serverState);
}

/** Firebase's error codes, in words a player can act on. */
export function authMessage(e: unknown): string {
  const code = (e as { code?: string })?.code ?? "";
  const words: Record<string, string> = {
    "auth/invalid-email": "That email address does not look right.",
    "auth/missing-password": "Enter a password.",
    "auth/weak-password": "Use a password of at least 6 characters.",
    "auth/email-already-in-use": "There is already an account with that email. Sign in instead.",
    "auth/invalid-credential": "Wrong email or password.",
    "auth/wrong-password": "Wrong email or password.",
    "auth/user-not-found": "No account with that email. Create one instead.",
    "auth/too-many-requests": "Too many tries. Wait a minute and try again.",
    "auth/popup-closed-by-user": "The Google window was closed before signing in.",
    "auth/popup-blocked": "The browser blocked the Google window. Allow pop-ups for this site and try again.",
    "auth/unauthorized-domain": "This web address is not allowed to sign in yet (add it in Firebase: Authentication → Settings → Authorized domains).",
    "auth/network-request-failed": "Could not reach the sign-in service. Check the connection.",
    // Set-up problems (the game's Firebase project), so they can be fixed rather than retried:
    "auth/configuration-not-found": "Sign-in is not switched on yet (Firebase: Authentication → Get started).",
    "auth/operation-not-allowed": "This way of signing in is not switched on yet (Firebase: Authentication → Sign-in method).",
    "auth/api-key-not-valid.-please-pass-a-valid-api-key.": "The game's Firebase key is not valid (check NEXT_PUBLIC_FIREBASE_API_KEY).",
    "auth/invalid-api-key": "The game's Firebase key is not valid (check NEXT_PUBLIC_FIREBASE_API_KEY).",
  };
  return words[code] ?? `Something went wrong signing in (${code || "unknown error"}). Try again.`;
}

function auth() {
  const fb = firebase();
  if (!fb) throw Object.assign(new Error("Sign-in is not set up in this build."), { code: "app/not-configured" });
  return fb.auth;
}

export const accountActions = {
  async signUp(email: string, password: string, name: string): Promise<void> {
    const cred = await createUserWithEmailAndPassword(auth(), email.trim(), password);
    const display = name.trim().slice(0, 24);
    if (display) {
      await updateProfile(cred.user, { displayName: display });
      set({ status: "signed-in", player: { uid: cred.user.uid, name: display, email: cred.user.email } });
    }
  },
  async signIn(email: string, password: string): Promise<void> {
    await signInWithEmailAndPassword(auth(), email.trim(), password);
  },
  async signInWithGoogle(): Promise<void> {
    await signInWithPopup(auth(), new GoogleAuthProvider());
  },
  async resetPassword(email: string): Promise<void> {
    await sendPasswordResetEmail(auth(), email.trim());
  },
  async signOut(): Promise<void> {
    await fbSignOut(auth());
  },
  /** Delete the signed-in account itself (its fighters are deleted first by the caller). */
  /** Delete the account and everything it keeps (its fighters and progress), which only the player can delete. */
  async deleteAccount(): Promise<void> {
    const u = auth().currentUser;
    if (!u) return;
    const fb = firebase();
    if (fb) {
      // (each as far as the rules allow: the account itself goes even if one is refused)
      const fighters = await getDocs(collection(fb.db, "users", u.uid, "fighters")).catch(() => null);
      await Promise.allSettled([...(fighters?.docs ?? []).map((d) => deleteDoc(d.ref)), deleteDoc(doc(fb.db, "users", u.uid, "progress", "main"))]);
    }
    await deleteUser(u);
  },
};
