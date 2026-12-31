// Data-driven ability definitions. Values are first guesses: balance them by
// playing, not by thinking (see ARCHITECTURE section 8).

export type Element = "water" | "earth" | "fire" | "air";

/** A strike cut out of a motion-capture clip (seconds into `file`). */
export type AnimCut = {
  file: string;
  start: number;
  peak: number;
  end: number;
  /**
   * What to do with the clip's own hip height: "clamp" never lets it rise above
   * standing (physics owns the height, as for a leap), "pin" holds it at standing
   * height (the pose only; the body is moved by physics).
   */
  hips?: "clamp" | "pin";
};

/** The limb that trails the element's effect during a move. */
/** `also`: a second limb that carries fire too (a two-handed move); the muzzle is midway between them. */
export type Limb = { bone: string; also?: string; size: number };

type Base = {
  id: string;
  name: string;
  element: Element;
  /** The animation this move plays. Moves without one have no body animation of their own. */
  anim?: AnimCut;
  limb?: Limb;
  /** Extra effect when the move lands (a pillar of fire, a big explosion). */
  fx?: "pillar" | "explosion" | "wave" | "vortex" | "ring" | "icewall" | "quake" | "spikes" | "gust" | "tornado" | "shockwave" | "calldown" | "firewall" | "firering" | "entomb" | "stonewall" | "geyser" | "maelstrom"
    /** Lightning: a bolt from the fingertips to whoever is in front, far and instant; it locks them up for a moment. */
    | "lightning"
    /** A whip of the element (fire, water) that cracks out and sweeps across in front, reaching far. */
    | "whip"
    /** Octopus form: tentacles of water burst out all round her and lash, again and again, then freeze. */
    | "tentacles"
    /** The ground under them splits and lava erupts: thrown up, and the pool burns for a while. */
    | "lava"
    /** A sphere of wind swallows them and carries them off, spinning, then bursts. */
    | "sphere"
    /** Spikes of ice race along the ground in a line, freezing whoever they reach. */
    | "icespikes";
  /**
   * The clip is drawn moving one way; when the player moves the other way (this
   * strafe sign: 1 = right, -1 = left), a mirrored copy plays instead.
   */
  mirrorWhen?: 1 | -1;
  /** A real leap when the move starts: physics lifts and carries him (m/s up, m/s forward, for ms). */
  leap?: { up: number; forward: number; ms: number; delayMs?: number };
  /** The effect (a quake) happens when he lands from the move's leap, not at the strike. */
  landFx?: boolean;
  /** Freezes what it hits in a shell of ice for this long (water benders). */
  freezeMs?: number;
  /** Cross-fade into this move's animation, in ms (default is a quick cut; flowing styles use longer). */
  blendMs?: number;
  cooldownMs: number;
  /** Time before the hit lands, then how long the hit is live, then recovery. */
  windupMs: number;
  activeMs: number;
  recoveryMs: number;
};

/**
 * Where a melee hit sphere is placed at evaluation time.
 * Collision knobs here are separate from `limb.size` (elemental VFX scale).
 */
export type MeleeContactConfig = {
  /** body = existing body-forward sphere; limb = sphere at ability.limb world pose. */
  source: "body" | "limb";
  /** Collision radius when source is limb (metres). Defaults to 0.32 if omitted. */
  limbRadius?: number;
  /** Swept limb sphere (prev→current). Off unless explicitly enabled. */
  useSweep?: boolean;
};

export type MeleeAbility = Base & {
  kind: "melee";
  damage: number;
  /** Reach in metres from the character, in the aim direction. */
  range: number;
  /** Hit sphere radius in metres. */
  radius: number;
  /**
   * Hit-sphere placement. Omit (or source "body") for the classic body-forward
   * resolver. Limb contact requires `limb` on the ability and the feature flag.
   */
  contact?: MeleeContactConfig;
  /** Small step forward while attacking, metres per second (negative = a step back). */
  stepSpeed: number;
  /** Sideways step toward the way the player is moving, metres per second. */
  stepSide?: number;
  /** Keep stepping for the whole move, not just the wind-up (a cartwheel travels all the way). */
  stepAll?: boolean;
  /** Untouchable for this long from the start of the move (a dodge built into a strike). */
  evasionMs?: number;
  /**
   * Instead of a melee hit, release a flame from the strike's muzzle (between
   * both hands for a two-handed move) at the end of the wind-up.
   */
  launch?: { speed: number; radius: number; lifetimeMs: number; homing?: boolean; ice?: boolean; fan?: number };
  /**
   * Hold to charge (Kenzo's kime). While the heavy key stays held, the move
   * stops at this share of its wind-up, coiled, and builds for up to `maxMs`.
   * Let go (or full), it strikes with up to `damageMul` times the damage, and a
   * full charge breaks a guard outright.
   */
  charge?: { holdAt: number; maxMs: number; damageMul: number };
  /** Breaks a guard outright when it is blocked. */
  guardBreak?: boolean;
  /**
   * Cuts its slash a set way, whatever path the limb took: a level sweep to the
   * fighter's right or to their left, or a great crescent on the slant. It is cut
   * through the move's strike window, with a lunge (combat/comboCut.ts).
   */
  cut?: "leftToRight" | "rightToLeft" | "crescent";
  /** Launches whoever it hits straight up (m/s): a juggle starter. */
  lift?: number;
  /** Drives whoever it hits away (m/s): a blow that carries them across the floor. Below zero, it pulls them in. */
  push?: number;
  /** Floors whoever it hits at once (a sweep, a slam), however short the combo before it. */
  floors?: boolean;
  /** Turns blows aside from its start for this long (a parry built into the move: a strike is stopped, a shot sent back). */
  deflectMs?: number;
  /** Sets the ground under whoever it hits burning, for this long. */
  ignite?: number;
  /** When it lands: these moves follow at once, back to back, holding whoever it caught (a clinch, a grab). */
  then?: MeleeAbility[];
  /**
   * Held bending (X): the move stops at this share of its wind-up and the
   * element is worked for as long as X is held (up to `maxMs`): a stream of
   * fire, a wall of stone, a pull of wind or of water. Let go, and it is
   * released: the wall breaks forward, the wind bursts out, the water freezes.
   */
  channel?: { holdAt: number; maxMs: number; power: BendPower };
};

/** What a held bend does (see `channel`). */
export type BendPower =
  | "flameStream" | "stoneWall" | "vacuum" | "undertow"
  /** Fire flung from the fists, one after another, for as long as it is held. */
  | "barrage"
  /** The element gathered into the limbs: for a while after, every strike carries it (fire burns, water freezes). */
  | "imbue"
  /** A spinning guard: everything that comes at them is turned aside while it is held, and it bursts out when let go. */
  | "spinGuard";

export type ProjectileAbility = Base & {
  kind: "projectile";
  damage: number;
  speed: number; // m/s
  radius: number; // hit sphere radius in metres
  lifetimeMs: number;
  /** Steers gently toward the nearest target in front of it. */
  homing?: boolean;
  /** Frozen into a shard of ice in flight (an ice spear). */
  ice?: boolean;
  /** A water snake: a long serpent of water that weaves toward its target. */
  snake?: boolean;
  /** A dragon of fire: a great weaving serpent of flame that throws whoever it bites. */
  dragon?: boolean;
  /** A blade of wind: a thin crescent of air. */
  blade?: boolean;
  /** On whoever it hits: driven away (m/s), thrown up (m/s), floored. */
  push?: number;
  lift?: number;
  floors?: boolean;
};

export type DashAbility = Base & {
  kind: "dash";
  /** Damage dealt once to each target the jet passes through. */
  damage: number;
  /** How long a follow-up move can still be chained after this starts. */
  followupWindowMs?: number;
  distance: number; // metres
  /** Share of the dash (from the start) in which the character cannot be hurt. */
  invulnerableShare: number;
  /** Stays on the ground (a slide), whatever the camera's pitch. */
  ground?: boolean;
};

export type Ability = MeleeAbility | ProjectileAbility | DashAbility;

// --- Kael (fire): aggressive pressure ---------------------------------------

// Timings follow the motion-capture cuts (src/game/animation/combatCuts.ts):
// the clip is played so its strike lands at the end of the wind-up.
export const FIRE_COMBO: readonly MeleeAbility[] = [
  { id: "fire_jab", name: "Jab", element: "fire", kind: "melee", damage: 6, range: 1.7, radius: 0.7, stepSpeed: 1.2, cooldownMs: 0, windupMs: 220, activeMs: 80, recoveryMs: 250 },
  { id: "fire_cross", name: "Cross", element: "fire", kind: "melee", damage: 8, range: 1.8, radius: 0.75, stepSpeed: 1.4, cooldownMs: 0, windupMs: 260, activeMs: 80, recoveryMs: 260 },
  { id: "fire_front_kick", name: "Front Kick", element: "fire", kind: "melee", damage: 10, range: 2.4, radius: 0.8, stepSpeed: 2, cooldownMs: 0, windupMs: 320, activeMs: 80, recoveryMs: 300 },
  { id: "fire_roundhouse", name: "Roundhouse", element: "fire", kind: "melee", damage: 14, range: 2.2, radius: 0.95, stepSpeed: 2, cooldownMs: 600, windupMs: 600, activeMs: 100, recoveryMs: 330 },
];

// Tiger chain (right mouse): quick hooks into heavier blows, ending in a palm.
export const TIGER_COMBO: readonly MeleeAbility[] = [
  { id: "fire_hook", name: "Hook", element: "fire", kind: "melee", damage: 7, range: 1.7, radius: 0.75, stepSpeed: 1.2, cooldownMs: 0, windupMs: 210, activeMs: 80, recoveryMs: 270 },
  { id: "fire_hook2", name: "Hook", element: "fire", kind: "melee", damage: 7, range: 1.7, radius: 0.75, stepSpeed: 1.2, cooldownMs: 0, windupMs: 170, activeMs: 80, recoveryMs: 270 },
  { id: "fire_haymaker", name: "Haymaker", element: "fire", kind: "melee", damage: 11, range: 1.9, radius: 0.85, stepSpeed: 1.6, cooldownMs: 0, windupMs: 230, activeMs: 80, recoveryMs: 300 },
  // The finisher draws a big circle with both arms, gathering the fire's energy
  // apart; when his hands join, it is let go as lightning from his fingertips:
  // far, instant, and it locks whoever it strikes for a moment.
  { id: "fire_palm", name: "Great Circle Lightning", element: "fire", kind: "melee", damage: 20, range: 2.3, radius: 1.0, stepSpeed: 1, cooldownMs: 900, windupMs: 600, activeMs: 100, recoveryMs: 420, fx: "lightning", push: 7 },
];

/** A rising strike that throws a pillar of fire (special). */
export const RISING_PHOENIX: MeleeAbility = {
  id: "fire_rising_phoenix", name: "Rising Phoenix", element: "fire", kind: "melee",
  damage: 20, range: 2.4, radius: 1.3, stepSpeed: 0, cooldownMs: 5000, windupMs: 600, activeMs: 120, recoveryMs: 500,
  leap: { up: 5.5, forward: 0, ms: 0 },
};

/** A lunging thrust that can only follow an Ember Jet. */
export const JET_STRIKE: MeleeAbility = {
  id: "fire_jet_strike", name: "Jet Strike", element: "fire", kind: "melee",
  damage: 16, range: 3.6, radius: 1.0, stepSpeed: 7, cooldownMs: 0, windupMs: 180, activeMs: 100, recoveryMs: 380,
};

/** How long after an Ember Jet starts the Jet Strike can still be chained. */
export const JET_STRIKE_WINDOW_MS = 700;

/**
 * Flame shots (Q): a rapid chain where each press throws a fireball with a
 * different strike, and the last one is the biggest. Tap or hold Q.
 */
export const SHOT_CHAIN: readonly ProjectileAbility[] = [
  { id: "flame_jab", name: "Flame Jab", element: "fire", kind: "projectile", damage: 6, speed: 28, radius: 0.28, lifetimeMs: 1200, cooldownMs: 0, windupMs: 140, activeMs: 0, recoveryMs: 130 },
  { id: "flame_cross", name: "Flame Cross", element: "fire", kind: "projectile", damage: 8, speed: 28, radius: 0.34, lifetimeMs: 1200, cooldownMs: 0, windupMs: 150, activeMs: 0, recoveryMs: 140 },
  { id: "flame_round", name: "Great Flame", element: "fire", kind: "projectile", damage: 24, speed: 19, radius: 0.85, lifetimeMs: 1600, homing: true, cooldownMs: 1100, windupMs: 420, activeMs: 0, recoveryMs: 380 },
];

/** Ember Jet: Kael launches himself on jets of fire, burning whatever he passes through. */
export const EMBER_DASH: DashAbility = {
  id: "ember_dash", name: "Ember Jet", element: "fire", kind: "dash",
  damage: 14, distance: 8, invulnerableShare: 0.6, followupWindowMs: JET_STRIKE_WINDOW_MS,
  cooldownMs: 3500, windupMs: 0, activeMs: 280, recoveryMs: 160,
};

// Air chain (left mouse while airborne): Kael hangs in the air for a short flurry.
export const AIR_COMBO: readonly MeleeAbility[] = [
  { id: "air_strike1", name: "Air Strike", element: "fire", kind: "melee", damage: 6, range: 1.8, radius: 0.8, stepSpeed: 1.5, cooldownMs: 0, windupMs: 190, activeMs: 80, recoveryMs: 230 },
  { id: "air_strike2", name: "Air Strike", element: "fire", kind: "melee", damage: 8, range: 1.9, radius: 0.85, stepSpeed: 1.5, cooldownMs: 0, windupMs: 170, activeMs: 80, recoveryMs: 240 },
  { id: "air_flame_palm", name: "Air Flame Palm", element: "fire", kind: "melee", damage: 15, range: 2.3, radius: 1.0, stepSpeed: 1.5, cooldownMs: 800, windupMs: 420, activeMs: 100, recoveryMs: 340 },
];

// --- Directional combos (left mouse): the chain depends on which way you move ---
//   neutral -> Shaolin chain; forward -> advancing lunges; back -> retreating
//   strikes; sideways -> a sidestepping flow; airborne -> the air chain.

const dm = (
  id: string, name: string, damage: number, range: number, radius: number, windupMs: number, recoveryMs: number,
  move: { stepSpeed: number; stepSide?: number; cooldownMs?: number; evasionMs?: number },
): MeleeAbility => ({
  id, name, element: "fire", kind: "melee", damage, range, radius, stepSpeed: move.stepSpeed, stepSide: move.stepSide, evasionMs: move.evasionMs,
  cooldownMs: move.cooldownMs ?? 0, windupMs, activeMs: 80, recoveryMs,
});

/** Moving forward: lunging strikes that close the distance. */
export const FORWARD_COMBO: readonly MeleeAbility[] = [
  dm("fwd_kick", "Lunge Kick", 9, 2.8, 0.85, 300, 280, { stepSpeed: 2.2 }),
  dm("fwd_haymaker", "Charging Blow", 12, 2.6, 0.9, 230, 280, { stepSpeed: 2.6 }),
  { ...dm("fwd_flykick", "Flying Kick", 20, 3.2, 1.1, 380, 440, { stepSpeed: 0, cooldownMs: 900 }), leap: { up: 7.2, forward: 8.5, ms: 520 } },
];

/** Moving back: strikes that give ground while keeping the opponent honest. */
export const BACK_COMBO: readonly MeleeAbility[] = [
  dm("back_jab", "Retreating Jab", 5, 1.8, 0.7, 190, 230, { stepSpeed: -2.2, evasionMs: 220 }),
  dm("back_hook", "Retreating Hook", 7, 1.8, 0.75, 170, 250, { stepSpeed: -2, evasionMs: 200 }),
  dm("back_spin", "Retreating Spin", 14, 2.3, 1.0, 520, 340, { stepSpeed: -1.5, cooldownMs: 800, evasionMs: 350 }),
];

/** Moving sideways: strikes that slide around the opponent. */
export const SIDE_COMBO: readonly MeleeAbility[] = [
  dm("side_hook", "Slipping Hook", 7, 1.8, 0.75, 210, 260, { stepSpeed: 0, stepSide: 2.6, evasionMs: 250 }),
  dm("side_cross", "Slipping Cross", 8, 1.9, 0.8, 260, 270, { stepSpeed: 0, stepSide: 2.6, evasionMs: 250 }),
  dm("side_kick", "Leg Sweep", 12, 2.6, 1.1, 420, 380, { stepSpeed: 0, stepSide: 1.5, cooldownMs: 500, evasionMs: 350 }),
];

export const CHAINS = {
  shaolin: FIRE_COMBO, tiger: TIGER_COMBO, air: AIR_COMBO, shot: SHOT_CHAIN,
  forward: FORWARD_COMBO, back: BACK_COMBO, side: SIDE_COMBO,
} as const;
export type ChainId = keyof typeof CHAINS;

// --- Signature special: Ashen Tempest -----------------------------------------
// A meter fills as Kael lands hits. At full, R unleashes a scripted sequence:
// a jet rush at the nearest target, a fast flurry, and a spinning finisher that
// ends in a fire explosion. He cannot be hurt during it.

export const SPECIAL = {
  id: "ashen_tempest",
  name: "Ashen Tempest",
  maxCharge: 100,
  /** The meter starts full while the game is being tuned. Set to 0 for real play. */
  startCharge: 100,
  chargePerDamage: 1.6,
  rushMaxDistance: 9,
  rushMinDistance: 1.4, // stop this far short of the target
  explosionRadius: 6,
  explosionDamage: 45,
} as const;

const strike = (id: string, name: string, windupMs: number, damage = 10): MeleeAbility => ({
  id, name, element: "fire", kind: "melee", damage, range: 2.7, radius: 1.25, stepSpeed: 1.5,
  cooldownMs: 0, windupMs, activeMs: 70, recoveryMs: 90,
});

export const SPECIAL_RUSH: DashAbility = {
  id: "special_rush", name: "Tempest Rush", element: "fire", kind: "dash",
  damage: 18, distance: 9, invulnerableShare: 1,
  cooldownMs: 0, windupMs: 0, activeMs: 260, recoveryMs: 40,
};

/** The flurry that follows the rush, played back to back with no input. */
export const SPECIAL_FLURRY: readonly MeleeAbility[] = [
  strike("special_jab", "Tempest", 140),
  strike("special_cross", "Tempest", 150),
  strike("special_hook", "Tempest", 140),
  strike("special_haymaker", "Tempest", 160, 12),
  strike("special_kick", "Tempest", 230, 12),
  // The finisher flips him into the air (a real leap) and kicks at the top of the flip.
  { ...strike("special_finisher", "Ashen Tempest", 450, 14), stepSpeed: 0, range: 3, radius: 1.4, activeMs: 130, recoveryMs: 420, leap: { up: 6.5, forward: 2, ms: 0 } },
];

/** How long after a combo step ends the next press still continues the combo. */
export const COMBO_WINDOW_MS = 450;

export const ALL_ABILITIES: readonly Ability[] = [
  ...FIRE_COMBO, ...TIGER_COMBO, ...AIR_COMBO, ...FORWARD_COMBO, ...BACK_COMBO, ...SIDE_COMBO, RISING_PHOENIX, JET_STRIKE, ...SHOT_CHAIN, EMBER_DASH,
  SPECIAL_RUSH, ...SPECIAL_FLURRY,
];

export function getAbility(id: string): Ability | undefined {
  return ALL_ABILITIES.find((a) => a.id === id);
}

export function totalMs(a: Ability): number {
  return a.windupMs + a.activeMs + a.recoveryMs;
}
