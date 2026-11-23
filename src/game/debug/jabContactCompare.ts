// Step 2B — development-only A/B harness for data-driven melee contact.
// The shared resolver stays character-agnostic; this harness scopes which move
// ids are under test (prototype: Kael's jab id only). Production default = A / off.
//
// Collision radius here is independent of ability.limb.size (elemental VFX scale).

import type { LimbCollisionConfig, MeleeContactVariant } from "../combat/meleeLimbContact";

export type JabContactCompareConfig = {
  /** When false, production path only (Variant A semantics, no B branch). */
  enabled: boolean;
  /** A = body-forward sphere; B = limb-based sphere. */
  variant: MeleeContactVariant;
  /** Collision radius around the striking limb for Variant B (not VFX size). */
  limbRadius: number;
  /** Use swept limb sphere (prev→current) in addition to the instant sample. */
  useSweep: boolean;
  /**
   * Move ids allowed to use Variant B while the harness is on.
   * Kept in the debug harness — never baked into the shared resolver.
   */
  abilityIds: ReadonlySet<string>;
};

/** Collision knobs for Variant B (separate from animation / VFX limb config). */
export function jabLimbCollisionConfig(): LimbCollisionConfig {
  return { radius: config.limbRadius, useSweep: config.useSweep };
}

export type JabContactTrialLog = {
  variant: MeleeContactVariant;
  abilityId: string;
  distM: number | null;
  damageRegistered: boolean;
  method: string;
  gap: number;
  horizontal: number;
  inRange: boolean;
  fistToHurtGap: number | null;
  limbInstantHit: boolean;
  limbSweepWouldHit: boolean;
  limbFresh: boolean;
  limbRadius: number;
  useSweep: boolean;
  atMs: number;
};

const config: JabContactCompareConfig = {
  enabled: false,
  variant: "A",
  limbRadius: 0.32,
  useSweep: false,
  abilityIds: new Set(["fire_jab"]),
};

const trials: JabContactTrialLog[] = [];

export function jabContactCompareConfig(): JabContactCompareConfig {
  return config;
}

export function setJabContactVariant(variant: MeleeContactVariant): void {
  config.variant = variant;
}

export function setJabContactEnabled(on: boolean): void {
  config.enabled = on;
}

export function setJabLimbRadius(r: number): void {
  config.limbRadius = Math.max(0.1, Math.min(0.6, r));
}

export function setJabUseSweep(on: boolean): void {
  config.useSweep = on;
}

export function jabContactUsesLimb(abilityId: string): boolean {
  return process.env.NODE_ENV !== "production"
    && config.enabled
    && config.variant === "B"
    && config.abilityIds.has(abilityId);
}

export function logJabContactTrial(entry: JabContactTrialLog): void {
  trials.push(entry);
  if (trials.length > 40) trials.shift();
}

export function jabContactTrials(): readonly JabContactTrialLog[] {
  return trials;
}

export function clearJabContactTrials(): void {
  trials.length = 0;
}

export function installJabContactCompareWindow(): void {
  if (typeof window === "undefined") return;
  const w = window as unknown as {
    __jabContact?: {
      enable: () => void;
      disable: () => void;
      setVariant: (v: MeleeContactVariant) => void;
      setLimbRadius: (r: number) => void;
      setSweep: (on: boolean) => void;
      config: () => JabContactCompareConfig;
      trials: () => readonly JabContactTrialLog[];
      clearTrials: () => void;
    };
  };
  w.__jabContact = {
    enable: () => setJabContactEnabled(true),
    disable: () => setJabContactEnabled(false),
    setVariant: (v) => setJabContactVariant(v),
    setLimbRadius: (r) => setJabLimbRadius(r),
    setSweep: (on) => setJabUseSweep(on),
    config: () => ({ ...config, abilityIds: config.abilityIds }),
    trials: () => [...trials],
    clearTrials: () => clearJabContactTrials(),
  };
}
