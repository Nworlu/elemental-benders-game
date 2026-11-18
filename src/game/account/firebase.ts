// Firebase: sign-in (email and password, Google) and the database where each
// player's fighters (and later their progress) are kept. It starts only when
// the project's web config is set (NEXT_PUBLIC_FIREBASE_* in .env.local, or in
// Vercel's environment settings); without it the game runs as a guest and
// keeps fighters in this browser.
//
// Each NEXT_PUBLIC_ variable is written out in full: Next.js copies their
// values into the browser bundle at build time, and only for names it can see.

import { getApp, getApps, initializeApp } from "firebase/app";
import type { FirebaseApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import type { Auth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import type { Firestore } from "firebase/firestore";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

/** Whether this build has a Firebase project to talk to. */
export const firebaseConfigured = !!(config.apiKey && config.authDomain && config.projectId && config.appId);

let services: { app: FirebaseApp; auth: Auth; db: Firestore } | null = null;

/** The Firebase services, started on first use (in the browser only), or null when not configured. */
export function firebase(): typeof services {
  if (!firebaseConfigured || typeof window === "undefined") return null;
  if (!services) {
    const app = getApps().length ? getApp() : initializeApp(config);
    services = { app, auth: getAuth(app), db: getFirestore(app) };
  }
  return services;
}
