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

/**
 * Limb-based melee contact (Step 2D). When true, moves with
 * `contact.source === "limb"` resolve hits at the configured ability.limb pose.
 * Having `ability.limb` alone does not opt in — contact config is required.
 * Set NEXT_PUBLIC_LIMB_MELEE_CONTACT=0 (or false) to revert opted-in moves to
 * the body-forward resolver without removing ability config.
 */
function limbMeleeContactOn(): boolean {
  const v = process.env.NEXT_PUBLIC_LIMB_MELEE_CONTACT;
  if (v === "0" || v === "false") return false;
  if (v === "1" || v === "true") return true;
  if (explicit) return on("limbMelee");
  return true; // Step 2D: Kael fire_jab promoted via ability.contact
}

export const FEATURES = {
  /** Create Fighter: the fighter creator, "Your fighters", custom fighters online. */
  customFighters: on("custom"),
  /** Sign in (Firebase): accounts and fighters saved to them. */
  accounts: on("accounts"),
  /** Limb-sourced melee hit spheres for opted-in abilities (Kael jab first). */
  limbMeleeContact: limbMeleeContactOn(),
} as const;
