// How the fighters' clothes hang and swing (metres, seconds, on a fighter 1.75 m tall).

export const CLOTH = {
  // --- finding it (clothNet.ts) ---
  /** The body is cloth where it is thinner than this. */
  thin: 0.027,
  /** (The ends of a headband and a ponytail are rounder.) */
  thinOnHead: 0.036,
  /** A piece counts as loose when it reaches at least this far from where it is held. Shorter ones (a cuff, a collar) stay as they are. */
  reach: 0.10,
  /** On the head only long things swing (a ponytail, the ends of a headband), not a fringe or an ear. */
  reachOnHead: 0.13,
  /** And only what is held at one end: where it is fastened spans less than this share of its length. */
  narrow: 0.6,
  /** A thick part of thin cloth is still cloth (a knot, a rolled hem) when it is smaller than this, and holds less than this share of the body's points,
   *  and lies further than this from the body itself. */
  speck: 0.36, fewOf: 0.04, fewOnHead: 0.012, byBody: 0.07,
  /** A piece modelled on its own is fastened where it lies this close to the body. */
  touch: 0.022,
  /** And only over this height from the top of where it does. */
  belt: 0.1,
  /** Above the hips it is worn tight where the body is this close under it. */
  snug: 0.035,
  /** Held tight up to here from where it is fastened, and free from there on. */
  heldTo: 0.015, freeFrom: 0.13,
  /** How far apart the points of the net are, and the most there may be. */
  spacing: 0.055, mostNodes: 220,

  // --- moving it (clothSim.ts) ---
  /** Length of one step of the simulation, and the most steps in one frame (after a longer one it catches up no further). */
  step: 1 / 120, mostSteps: 5,
  /** Passes over the threads in each step: more is stiffer. */
  passes: 4,
  gravity: 9.8,
  /** How much of its weight the shape it was modelled in already bears while the fighter is upright (all of it: cloth at rest hangs just as drawn). */
  drawnHanging: 0.9,
  /** How strongly the air holds it back (per second): it trails behind a run, and settles. */
  drag: 2.8,
  /** A light air that is never quite still (m/s). */
  breeze: 0.6,
  /** How much of the body's own travel and turning it is simply carried along with: all of it would be stiff, none would tear at a dash. */
  carried: 0.6,
  /** How fast it swings about the shape the animation gives it (swings per second): higher keeps a tighter outline. */
  swing: 1.25,
  /** How far it may stray from that shape: a share of its distance from where it is fastened, and at most this. */
  stray: 0.8, mostStray: 0.3,
  /** How far towards the body from that shape it may go; where there is more room than that, this share of the room. */
  inward: 0.01, ofGap: 0.8,
  /** How hard a thread pushes back when its ends come together (cloth folds rather than push), and how strongly cloth resists folding (0 a silk scarf, 1 card). */
  push: 0.3, stiffness: 0.3,
  /** Kept clear of the limbs by this. */
  clear: 0.012,
  /** A limb further off than the cloth can stray, and this much more for how far the limb moves in a frame, is not looked at. */
  margin: 0.15,
  /** Never faster than this (m/s). */
  fastest: 9,
  /** Moved further than this in one frame, it was put somewhere else: it starts again there. */
  jump: 1.6,

  // --- each step the fighter takes ---
  /** A foot has come down when it was lifted by `lift`, falls slower than `stops` (m/s), and is within `near` of how it lately stood
   *  (which it takes to be higher at up to `settle` m/s, and never lower than `sunk` under the ground). */
  foot: { lift: 0.035, stops: 0.15, near: 0.09, settle: 0.03, sunk: 0.05 },
  /** The kick it gives the cloth (m/s): out from the leg and up, for a foot coming down at `full` m/s or faster, over `radius` round that leg. */
  kick: { out: 0.8, up: 1.1, full: 1.6, least: 0.3, radius: 0.45 },
} as const;
