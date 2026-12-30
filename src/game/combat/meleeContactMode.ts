// Chooses body-forward vs limb melee contact for a strike.
// Shared resolver stays character-agnostic; ability.contact + FEATURES gate opt-in.

import type { MeleeAbility } from "../core/abilities";
import { FEATURES } from "../features";
import { jabContactCompareConfig } from "../debug/jabContactCompare";
import type { MeleeContactVariant } from "./meleeLimbContact";

export type ResolvedMeleeContact = {
  variant: MeleeContactVariant;
  limbRadius: number;
  useSweep: boolean;
};

const DEFAULT_LIMB_RADIUS = 0.32;

/**
 * Whether this melee should use limb-based contact.
 * Requires the feature flag, ability.contact.source === "limb", and a limb mapping.
 * Dev harness can force A/B for listed move ids when enabled.
 */
export function resolveMeleeContactMode(a: MeleeAbility): ResolvedMeleeContact {
  // Dev A/B harness overrides production config for scoped move ids only.
  if (process.env.NODE_ENV !== "production") {
    const cmp = jabContactCompareConfig();
    if (cmp.enabled && cmp.abilityIds.has(a.id)) {
      return {
        variant: cmp.variant,
        limbRadius: cmp.limbRadius,
        useSweep: cmp.useSweep,
      };
    }
  }

  const wantsLimb =
    FEATURES.limbMeleeContact
    && a.contact?.source === "limb"
    && !!a.limb;

  if (!wantsLimb) {
    return { variant: "A", limbRadius: DEFAULT_LIMB_RADIUS, useSweep: false };
  }

  return {
    variant: "B",
    limbRadius: a.contact?.limbRadius ?? DEFAULT_LIMB_RADIUS,
    useSweep: a.contact?.useSweep === true,
  };
}

export function meleeUsesLimbContact(a: MeleeAbility): boolean {
  return resolveMeleeContactMode(a).variant === "B";
}
