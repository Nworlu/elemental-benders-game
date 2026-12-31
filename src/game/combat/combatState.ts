// Plain mutable combat state, written by CombatSystem each frame and read by
// the player (movement), the model (animation) and the HUD. Kept out of React
// state because it changes every frame.

import { noCooldowns } from "../core/cooldowns";
import type { Cooldowns } from "../core/cooldowns";
import { freshCombo } from "../core/combo";
import type { ComboState } from "../core/combo";
import { CHAIN_IDS } from "../core/kit";
import type { ChainId, Kit } from "../core/kit";
import { getKit } from "../data/kitStore";

const freshChains = (): Record<ChainId, ComboState> =>
  Object.fromEntries(CHAIN_IDS.map((id) => [id, freshCombo])) as Record<ChainId, ComboState>;

export type Phase = "idle" | "windup" | "active" | "recovery";

/** One fighter's combat state. Each fighter has its own (see fighters/fighter.ts). */
export function createCombat(kit: Kit) {
  return {
  /** Ability being performed, or null. */
  actionId: null as string | null,
  /** Increments for every action started, so a repeated ability restarts its clip. */
  actionSeq: 0,
  actionStartedAt: 0, // gameNow() ms
  phase: "idle" as Phase,

  cooldowns: noCooldowns as Cooldowns,
  /** Combo progress per chain of the active kit. */
  chains: freshChains(),
  /** The combo the current move belongs to (for its name in the HUD), and which hit of it; set with the action it started. */
  comboChain: null as ChainId | null,
  comboStep: 0,
  comboActionSeq: -1,
  /** Until when a Jet Strike can follow the Ember Jet. */
  jetStrikeUntil: 0,

  /** Ember Dash. */
  dashUntil: 0,
  dashSpeed: 28, // m/s of the current dash or rush
  dashDamage: 14,
  dashDirX: 0,
  dashDirY: 0, // the jet can climb or dive, following where the camera looks
  dashDirZ: -1,
  invulnerableUntil: 0,

  /** The striking limb's position in the world, updated every frame; fireballs leave from here. */
  muzzleX: 0,
  muzzleY: 1,
  muzzleZ: 0,

  /** Current aim: the direction the character faces while attacking. */
  aimDirX: 0,
  aimDirY: 0, // vertical aim from the camera pitch (positive = up)
  aimDirZ: -1,

  /** Signature special: charge builds as hits land (see the kit's ultimate). */
  special: (kit.slots.ultimate?.startCharge ?? 0) as number,
  specialActive: false,

  /**
   * Caught in a special: once another fighter's special (E) or ultimate (R)
   * lands, this fighter cannot block, parry, dodge, jump or walk away until it
   * is over. Who holds him, since when, and how long after the last hit.
   */
  heldBy: null as string | null,
  heldSince: 0,
  heldUntil: 0,

  /**
   * Combat lock: until this time, movement keys cannot walk him (they still
   * choose which combo plays). It runs while attacking and for the combo
   * window after, so tapping a direction never drags him around mid-fight.
   */
  lockUntil: 0,

  /** Which way he was strafing when the current action began: -1 left, 1 right, 0 none. */
  strafeSign: 0,

  /** A leap (a flying kick): physics carries him forward until this time. */
  leapUntil: 0,
  leapSeq: 0, // the action that already started its leap
  leapDirX: 0,
  leapDirZ: -1,
  leapSpeed: 0,

  /** A hit reaction: he staggers (cannot act or walk) until this time. */
  hitUntil: 0,
  /** Hit pause: the fighter's animation and movement hold still until then (a landed blow, on both fighters). */
  hitstopUntil: 0,
  /** The last hit pause: when it began, how long it holds, and whether this is who took the blow (they shudder: impact.ts). */
  frozenAt: -1e9,
  frozenMs: 0,
  struck: false,
  /** A bend held with X: the arms hold their pose until then, while the legs may still carry the fighter (see Kit.onTheMove). */
  bendHeldUntil: 0,
  hitSeq: 0,

  /** Landing roll after a high fall. */
  rollStartedAt: 0,
  rollUntil: 0,
  rollDirX: 0,
  rollDirZ: -1,

  /** The model's yaw and pitch, so effects can line up with the body. */
  bodyYaw: 0,
  bodyPitch: 0,

  /** Flight boost (double-tap): a burst along this direction until boostUntil. */
  boostUntil: 0,
  boostStartedAt: 0,
  boostReadyAt: 0,
  boostDirX: 0,
  boostDirY: 1,
  boostDirZ: 0,
  boostSpeed: 0,
  lastFlightAt: -1e9, // when flight was last on (so a quick re-press of Space still counts)

  /** Fire flight: tap Space in the air, hold to rise on fuel (0..1, refills on the ground). */
  flightOn: false,
  fuel: 1,
  /** A move whose effect waits for the landing (Falling Mountain), and when it was armed. */
  landFxId: null as string | null,
  landFxArmedAt: 0,
  /** Extra time the current action lasts beyond its data (a held Ice Slide). */
  actionExtraMs: 0,
  /** How long the current move has been held charging (a move with `charge`). */
  chargeMs: 0,
  /** How long the current held bend (X) has been worked (a move with `channel`). */
  channelMs: 0,
  /** Imbued (a bend): until when every strike carries the element, and which (fire burns, water freezes). */
  imbueUntil: 0,
  /** Riding a tidal wave (water's special): the wave's start, way and height, while it rolls. */
  /** Held up in the element (a geyser, a maelstrom): carried to this point until then, helpless. */
  suspend: null as null | { x: number; y: number; z: number; until: number },
  waveRide: null as null | { x: number; y: number; z: number; dx: number; dz: number; bornAt: number; height: number; travelMs: number; speed: number },
  /** A water bender's reserve (0..1): every move draws from it; it refills by a pool or slowly from the flask. */
  water: 1,
  /** Water being pulled to her hands for the current move: from where, when it started, how long it takes. */
  drawX: 0, drawY: 0, drawZ: 0,
  drawStartedAt: -1e9,
  drawMs: 0,
  /** When a move was refused for lack of water (the HUD flashes the reserve). */
  dryAt: -1e9,
  /** A push from a heavy hit: carried along this direction until knockUntil. */
  knockUntil: 0,
  knockDirX: 0,
  knockDirZ: 0,
  knockSpeed: 0,
  /** A throw upward from a hit (a tornado): Player applies it once. */
  launchVy: 0,
  /** Knocked down after a long combo (the fall and getting up), and since when. */
  knockedDownAt: -1e9,
  /** Stunned by a parry or a guard break, since when. */
  stunnedAt: -1e9,
  /** Knocked out: lying on the ground (a fighter at 0 health), and since when. */
  down: false,
  downAt: 0,
  /** Hits taken in the current combo against him (a long combo ends in a knockdown, so nobody is juggled forever). */
  comboTaken: 0,
  comboTakenAt: 0,
  /** Parry: a hit landing before parryUntil is parried; until parryEndsAt the fighter is busy guarding. */
  parryUntil: 0,
  parryEndsAt: 0,
  parryStartedAt: -1e9,
  parrySeq: 0,
  /** When a parry last succeeded (for the flash and the follow-up opening). */
  parriedAt: -1e9,
  /** Guarding: "guard" (hold V, a plain martial guard) or "element" (hold G, a shield of the fighter's element). */
  guardMode: "none" as GuardMode,
  /** The guard meter (0..1): blocked hits wear it down; empty, the guard breaks. */
  guard: 1,
  /** When the stone armour last shattered (for the burst of rock). */
  armorBrokenAt: 0,
  /** When a hit was last blocked (the shield flashes). */
  blockedAt: -1e9,
  /** A ground slam: diving from the air (right click while airborne); the impact goes off on landing. */
  slamming: false,
  slamFromY: 0,
  slamLandedAt: -1e9,
  };
}

export type CombatState = ReturnType<typeof createCombat>;
/** "armor": an earth bender's stone armour (G): moves and fights, takes a share of every blow, never flinches. */
export type GuardMode = "none" | "guard" | "element" | "armor";

/**
 * Blocking. A plain guard takes a share of the damage from the front and lets
 * the fighter walk slowly; an element shield takes none and holds still, but
 * wears the guard meter down faster. Empty, the guard breaks (a long stun).
 */
export const GUARD = {
  STRIKE_SHARE: 0.2, // damage that gets through a plain guard from a strike
  SHOT_SHARE: 0.5, // ...and from a shot or a big move
  WEAR: 1 / 110, // guard meter lost per point of damage blocked
  ELEMENT_DRAIN: 0.22, // per second while an element shield is up
  REGEN: 0.3, // per second while not guarding
  BREAK_STUN_MS: 1100,
  /** Stone armour (earth, G): the share of a blow that gets through, the meter lost per point of damage, and its slow drain while worn. */
  ARMOR_SHARE: 0.4,
  ARMOR_WEAR: 1 / 150,
  ARMOR_DRAIN: 0.07,
  /** How fast an armoured fighter moves (share of normal), and how long the shattered armour stuns. */
  ARMOR_WALK: 0.8,
  ARMOR_BREAK_STUN_MS: 700,
  WALK: 0.4, // walking speed while guarding (share of normal)
  FRONT: -0.15, // a hit counts as from the front if its travel against the facing is past this
} as const;

/**
 * The combat state of the fighter being updated right now. Every fighter's
 * frame binds its own state first (see fighters/fighter.ts bindFighter), so the
 * combat code reads and writes "combat" as if there were only one fighter.
 */
export let combat: CombatState = createCombat(getKit());
export function bindCombat(c: CombatState): void {
  combat = c;
}

export function isInvulnerable(c: CombatState, now: number): boolean {
  return now < c.invulnerableUntil;
}

/** Called whenever a hit lands (for the fighter being updated). The special's own hits do not refill the meter. */
export function gainSpecial(damage: number): void {
  gainSpecialFor(combat, getKit(), damage);
}

/** Charge a given fighter's meter (a fighter taking damage charges a little too). */
export function gainSpecialFor(c: CombatState, kit: Kit, damage: number): void {
  if (c.specialActive) return;
  const u = kit.slots.ultimate;
  if (u) c.special = Math.min(u.maxCharge, c.special + damage * u.chargePerDamage);
}

/** A new kit was activated: forget the old character's combo progress and cooldowns. */
export function resetCombatForKit(c: CombatState, kit: Kit): void {
  Object.assign(c, createCombat(kit));
}

/**
 * A fighter took a hit: stagger, cancel what he was doing. A light hit
 * staggers briefly (so combos connect), a heavy one longer with a push back;
 * a long combo ends in a knockdown and a moment of safety, so nobody is
 * juggled forever. Returns false when the hit was dodged (invulnerable).
 */
export function receiveHit(c: CombatState, now: number, heavy = true, dirX = 0, dirZ = 0, freezeMs = 0, push = 0, lift = 0, special = false, floors = false): boolean {
  if (now < c.invulnerableUntil) return false; // dodging, rolling or mid-special: untouched
  c.actionId = null;
  c.phase = "idle";
  c.specialActive = false;
  c.flightOn = false;
  c.dashUntil = 0;
  c.leapUntil = 0;
  c.landFxId = null;
  c.slamming = false;
  c.hitSeq++;
  if (now - c.comboTakenAt > COMBO_RESET_MS) c.comboTaken = 0;
  // (a special's hits do not count toward a knockdown: it plays out in full, its finisher does the throwing)
  if (!special) c.comboTaken++;
  c.comboTakenAt = now;
  const knockdown = floors || c.comboTaken >= KNOCKDOWN_HITS;
  const stagger = Math.max(knockdown ? KNOCKDOWN_MS : heavy ? HEAVY_STAGGER_MS : LIGHT_STAGGER_MS, freezeMs);
  if (knockdown) c.knockedDownAt = now;
  if (lift !== 0) c.launchVy = lift; // (below zero: driven down into the floor)
  c.hitUntil = now + stagger;
  c.lockUntil = now + stagger;
  // Brief safety after a knockdown (or any hit, for the dummies' old rules), none in the middle of a combo.
  c.invulnerableUntil = knockdown ? now + stagger + 600 : now + Math.min(120, stagger * 0.3);
  if (knockdown) c.comboTaken = 0;
  // Every blow moves its victim: a little for a light one (not so far that a combo stops reaching),
  // more for a heavy one, and a knockdown throws them.
  // (a push below zero is a pull: a water whip, a vacuum, yanking them in toward the one who struck)
  const len = Math.hypot(dirX, dirZ);
  if (len > 0) {
    const pull = push < 0;
    c.knockDirX = (pull ? -dirX : dirX) / len;
    c.knockDirZ = (pull ? -dirZ : dirZ) / len;
    c.knockSpeed = pull ? -push : Math.max(push, knockdown ? 9 : heavy ? 5.5 : KNOCK.lightSpeed);
    c.knockUntil = now + (knockdown && !pull ? 260 : push !== 0 ? 240 : heavy ? 170 : KNOCK.lightMs);
  }
  return true;
}

/** The push of a light hit. */
export const KNOCK = { lightSpeed: 2.2, lightMs: 90 } as const;

/**
 * Hit pause: how long both fighters hold still when a blow lands, by how hard
 * it was (ms). The pause is added to the timings of both, so nothing is cut short.
 * (Not a parry's: it is over before the one who parried is free to answer.)
 */
export const HITSTOP = { blocked: 40, light: 40, heavy: 95, knockdown: 140, special: 40, parry: 90 } as const;

/**
 * Freeze this fighter for `ms`, leaving its timings as they are. `struck`: it is
 * the one who took the blow. Returns how much longer it now holds than it did (ms).
 */
export function freeze(c: CombatState, now: number, ms: number, struck: boolean): number {
  const until = now + ms;
  if (until <= c.hitstopUntil) return 0;
  const added = until - Math.max(now, c.hitstopUntil);
  c.hitstopUntil = until;
  c.frozenAt = now;
  c.frozenMs = ms;
  c.struck = struck;
  return added;
}

/**
 * How long the current move has run (ms). In a hit pause it stands still: its
 * start has been moved on by the whole pause at once (holdForHitstop), so
 * counting from the start alone would put the move back in time until the pause ends.
 */
export function moveElapsed(c: Pick<CombatState, "actionStartedAt" | "hitstopUntil" | "frozenAt" | "frozenMs">, now: number): number {
  return Math.max(now, Math.min(c.hitstopUntil, c.frozenAt + c.frozenMs)) - c.actionStartedAt;
}

/** Hold this fighter still for `ms` (its stagger, knockback and current move wait the same time). Returns how much of that is new (ms). */
export function holdForHitstop(c: CombatState, now: number, ms: number, victim: boolean): number {
  const added = freeze(c, now, ms, victim);
  if (added === 0) return 0;
  if (victim) {
    // (only a stagger already running waits: a blocker holds still without flinching as if hit)
    if (c.hitUntil > now) {
      c.hitUntil += added;
      c.lockUntil = Math.max(c.lockUntil, c.hitUntil);
    }
    if (c.knockUntil > now) c.knockUntil += added;
  } else if (c.actionId) {
    c.actionStartedAt += added; // (the move resumes where it was, not later in its timing)
    if (c.leapUntil > now) c.leapUntil += added;
  }
  return added;
}

export const HIT_STAGGER_MS = 650;

/**
 * Caught in a special: held for as long as the special runs, and AFTER_HIT_MS
 * past its last hit (so a tornado that keeps striking keeps holding); never more
 * than MAX_MS in all.
 */
export const SPECIAL_HOLD = { AFTER_HIT_MS: 650, MAX_MS: 6000 } as const;

/** Hold a fighter caught by `by`'s special (see heldBy). */
export function holdInSpecial(c: CombatState, by: string, now: number): void {
  if (c.heldBy !== by) c.heldSince = now;
  c.heldBy = by;
  c.heldUntil = now + SPECIAL_HOLD.AFTER_HIT_MS;
  c.guardMode = "none";
  c.parryUntil = 0;
  c.flightOn = false;
  c.dashUntil = 0;
  c.hitUntil = Math.max(c.hitUntil, c.heldUntil);
  c.lockUntil = Math.max(c.lockUntil, c.heldUntil);
}

/**
 * Parry. The guard is good for WINDOW_MS after the press; a hit then does
 * nothing, and a strike's attacker is stunned for STUN_MS. Miss it and the
 * fighter is stuck guarding until RECOVER_MS (a whiff can be punished), and
 * cannot parry again until COOLDOWN_MS.
 */
export const PARRY = { WINDOW_MS: 230, RECOVER_MS: 520, COOLDOWN_MS: 700, STUN_MS: 950, METER: 18 } as const;

/** Start a parry (if this fighter is free to). Returns true if it started. */
export function startParry(c: CombatState, now: number): boolean {
  if (c.actionId || c.down || now < c.hitUntil || now < c.rollUntil || now < c.parryStartedAt + PARRY.COOLDOWN_MS) return false;
  c.parryStartedAt = now;
  c.parryUntil = now + PARRY.WINDOW_MS;
  c.parryEndsAt = now + PARRY.RECOVER_MS;
  c.parrySeq++;
  c.lockUntil = Math.max(c.lockUntil, c.parryEndsAt);
  c.dashUntil = 0;
  c.flightOn = false;
  return true;
}

/** Parried: the attacker reels, open to a counter. */
export function stunFromParry(c: CombatState, now: number): void {
  c.slamming = false;
  c.stunnedAt = now;
  c.actionId = null;
  c.phase = "idle";
  c.specialActive = false;
  c.dashUntil = 0;
  c.leapUntil = 0;
  c.landFxId = null;
  c.hitSeq++;
  c.hitUntil = now + PARRY.STUN_MS;
  c.lockUntil = now + PARRY.STUN_MS;
}
const LIGHT_STAGGER_MS = 330;
const HEAVY_STAGGER_MS = 520;
const COMBO_RESET_MS = 1400;
const KNOCKDOWN_HITS = 7;
/** A knockdown: down on the ground and back up (the Knocked Down and Getting Up clips). */
export const KNOCKDOWN_MS = 2300;
