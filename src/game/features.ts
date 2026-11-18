// Features that are still being built: on in development and on every branch's
// deployment (staging, previews), off in production (a build from the main
// branch) until they are ready. A build can also say exactly which it has with
// NEXT_PUBLIC_FEATURES ("custom,accounts", or "none"), e.g. to switch one on in
// production from the Vercel settings.
//
// BUILD_BRANCH is the git branch Vercel builds from (VERCEL_GIT_COMMIT_REF,
// passed in by next.config.ts); it is empty on a local machine.

const branch = process.env.BUILD_BRANCH ?? "";
const explicit = process.env.NEXT_PUBLIC_FEATURES;

/** Features not yet released: on everywhere except production. (Released: custom fighters and accounts.) */
const UNRELEASED: readonly string[] = [];

function on(name: string): boolean {
  if (explicit) return explicit.split(",").map((s) => s.trim()).includes(name);
  return !UNRELEASED.includes(name) || branch !== "main";
}

export const FEATURES = {
  /** Create Fighter: the fighter creator, "Your fighters", custom fighters online. */
  customFighters: on("custom"),
  /** Sign in (Firebase): accounts and fighters saved to them. */
  accounts: on("accounts"),
} as const;
