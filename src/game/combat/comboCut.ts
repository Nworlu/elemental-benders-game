// The slashes of a firebending string: a level sweep to the right on the first
// punch, one back to the left on the second, and a great crescent on the slant
// on the kick that ends it. Each is cut through its move's strike window, with a
// short lunge into it. (What the other strikes cut follows the limb: slash.ts.)
//
// Standard: CLAUDE.md, "Curved Mesh Slash Ribbons" and "Character Elemental Rim Glow".

import type { Ability, MeleeAbility } from "../core/abilities";
import type { Arc } from "./slash";

export type Cut = NonNullable<MeleeAbility["cut"]>;

/** Lengths in metres, angles in radians, times in ms. */
export const COMBO_CUT = {
  /** The strike window, as shares of the whole move (wind-up, blow and recovery): the streak whips along its arc through all of it. */
  window: { from: 0.25, to: 0.5 },
  /** Then it burns off, tail first, over this long. */
  burnMs: { leftToRight: 135, rightToLeft: 135, crescent: 210 },
  /**
   * The arc: how much of a circle, how far out, how wide (a share of that), how
   * far it is rolled up from level at its middle, how far its front is lifted
   * (so a camera behind the fighter sees its face, not its edge), and where its
   * centre is, up from the hips.
   */
  shape: {
    leftToRight: { arc: 2.9, radius: 1.25, width: 0.42, roll: 0.14, lift: 0.3, up: 0.12 },
    rightToLeft: { arc: 2.9, radius: 1.25, width: 0.42, roll: 0.14, lift: 0.3, up: 0.12 },
    crescent: { arc: 3.7, radius: 1.75, width: 0.54, roll: Math.PI / 4, lift: 0.12, up: 0.25 },
  },
  /** The lunge: how far it carries the fighter, over how much of the window. */
  lunge: { metres: { leftToRight: 0.22, rightToLeft: 0.26, crescent: 0.4 }, over: 0.8 },
} as const;

/** The strike window of a move, in ms from its start. */
export function strikeWindow(a: Pick<Ability, "windupMs" | "activeMs" | "recoveryMs">): { from: number; to: number } {
  const whole = a.windupMs + a.activeMs + a.recoveryMs;
  return { from: whole * COMBO_CUT.window.from, to: whole * COMBO_CUT.window.to };
}

/**
 * Lay the arc of a cut in front of a fighter facing (`aimX`, `aimZ`). `side` is
 * the side the blow comes from (1 right, -1 left, 0 both): a crescent rises away
 * from it. Left and right are the fighter's own.
 */
export function layCut(cut: Cut, aimX: number, aimZ: number, side: number, out: Arc): Arc {
  const shape = COMBO_CUT.shape[cut], level = Math.hypot(aimX, aimZ) || 1;
  const fx = aimX / level, fz = aimZ / level;
  const way = cut === "leftToRight" ? 1 : cut === "rightToLeft" ? -1 : side > 0 ? -1 : 1;
  // Across him the way it is swept, rolled up from level; then its front lifted, about that line.
  out.along.set(-fz * way * Math.cos(shape.roll), Math.sin(shape.roll), fx * way * Math.cos(shape.roll));
  out.mid.set(fx, 0, fz);
  out.normal.crossVectors(out.mid, out.along);
  out.mid.applyAxisAngle(out.along, out.normal.y > 0 ? -shape.lift : shape.lift);
  out.normal.crossVectors(out.mid, out.along).normalize();
  out.swing = true;
  out.sweep = shape.arc;
  out.reach = shape.radius;
  return out;
}

/**
 * The speed of the lunge `elapsed` ms into a move (m/s, the way he strikes): all
 * at once as the window opens, then dying away. 0 for a move without a cut.
 */
export function lungeSpeed(a: Ability, elapsed: number): number {
  if (a.kind !== "melee" || !a.cut) return 0;
  const w = strikeWindow(a), over = (w.to - w.from) * COMBO_CUT.lunge.over, t = (elapsed - w.from) / over;
  if (t < 0 || t >= 1) return 0;
  return ((2 * COMBO_CUT.lunge.metres[a.cut]) / (over / 1000)) * (1 - t);
}
