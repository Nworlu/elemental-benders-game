# Accounts and saves (Firebase)

Players sign in with **email and password** or **Google**. Their custom fighters
(and, later, story progress) live in Firestore at `users/<uid>/fighters/<id>`.
Without a Firebase config the game still runs: everyone is a guest and fighters
are kept in the browser (`localStorage`). A guest who signs in brings their
fighters into the account.

Code: `src/game/account/` (Firebase start-up and sign-in), `src/game/custom/customSaves.ts`
(where fighters are saved), `src/components/ui/AccountScreen.tsx` (the screen).

## Setting up a Firebase project

1. https://console.firebase.google.com → **Create a project**.
2. **Build → Authentication → Get started → Sign-in method**: enable **Email/Password** and **Google**.
3. **Build → Firestore Database → Create database** (production mode), then **Rules**: paste
   [`firestore.rules`](../firestore.rules) and **Publish**.
4. **Project settings → Your apps → Web (`</>`)**: register an app; copy its `firebaseConfig`.
5. **Authentication → Settings → Authorized domains**: `localhost` is there; add the Vercel
   domains (production and the staging preview) when deploying.

## The config

Put the six values in `.env.local` (never committed; `.env*` is in `.gitignore`), and in
Vercel → Project → Settings → Environment Variables for each deployment:

```
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=
```

These are the web app's public identifiers (they end up in the browser bundle by design);
what protects the data is the sign-in and the Firestore rules. Restart `next dev` after
changing them: Next.js reads `NEXT_PUBLIC_` values when it builds.

## What is checked

Every fighter read from Firestore, from `localStorage`, or from an online opponent goes
through `parseCustom` (`src/game/custom/customCharacter.ts`) before the game uses it: known
fields only, colours as `#rrggbb`, names limited in length and characters, moves that the
fighter's style really has, stat points within the shared budget. The Firestore rules repeat
the basics (owner only, fighter-shaped documents) on the server.
