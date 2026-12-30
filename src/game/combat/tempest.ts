// Ashen Tempest: the blast that ends Kael's ultimate. A wall of flame bursts out
// along the ground while a whirl of fire climbs from its heart; both burn out into
// ash. Under them the ground is scorched, its cracks glowing until they cool and
// the ash blows away.
//
// This file is only its timing, as plain numbers (AshenTempestEffects draws it,
// CombatSystem decides what it hits). Nothing here ever fades: fire and ash all go
// by eroding, from 0 (whole) to 1 (nothing left).

export type Tempest = {
  alive: boolean;
  x: number; y: number; z: number;
  bornAt: number;
  /** How far the blast hurts (m): everything else is a share of it (see TEMPEST). */
  radius: number;
  /** Its own pattern of tongues and cracks. */
  seed: number;
  /** When it last let embers go. */
  emberAt: number;
};

export const TEMPEST = {
  /** The wall of flame: how far out it runs and how high it stands, as shares of the blast. */
  wallReach: 0.8,
  wallHeight: 0.34,
  /** It bursts out over this long, quickest at first (ms), from just clear of his body (m). */
  surgeMs: 460,
  from: 0.6,
  /** It starts to burn out here, and is gone this long after (ms). */
  wallBurnAt: 300,
  wallBurnMs: 620,
  /** The whirl at its heart: how high and how wide it stands, as shares of the blast. */
  whirlHeight: 0.95,
  whirlWidth: 0.25,
  /** It climbs over this long, then burns out (ms). */
  whirlRiseMs: 260,
  whirlBurnAt: 340,
  whirlBurnMs: 640,
  /** The scorched ground: it spreads over this long, its cracks go cold by here, and it blows away (ms). */
  scorchMs: 420,
  coldAt: 2300,
  blowAt: 2000,
  blowMs: 1300,
  /** Embers drift up off it this often, until here (ms). */
  emberEveryMs: 45,
  embersUntil: 1700,
} as const;

/** All of it is over after this long (ms). */
export const TEMPEST_MS = TEMPEST.blowAt + TEMPEST.blowMs;

export const TEMPEST_COUNT = 4;
export const tempests: Tempest[] = Array.from({ length: TEMPEST_COUNT }, () => ({
  alive: false, x: 0, y: 0, z: 0, bornAt: 0, radius: 6, seed: 0, emberAt: 0,
}));

/** A tempest at (x, y, z), y being the ground. The oldest gives way if all are in use. */
export function spawnTempest(now: number, x: number, y: number, z: number, radius: number): Tempest {
  const t = tempests.find((q) => !q.alive) ?? tempests.reduce((a, b) => (a.bornAt <= b.bornAt ? a : b));
  return Object.assign(t, { alive: true, x, y, z, bornAt: now, radius, seed: Math.random() * 40, emberAt: now });
}

/** Put out every one of them (a new round). */
export function clearTempests(): void {
  for (const t of tempests) t.alive = false;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** Fast at first, easing to a stop. */
const easeOut = (v: number) => 1 - Math.pow(1 - clamp01(v), 3);
const smooth = (v: number) => { const c = clamp01(v); return c * c * (3 - 2 * c); };

export type TempestShape = {
  /** The wall of flame: its radius and height (m), and how much of it has burnt out. */
  wallRadius: number;
  wallHeight: number;
  wallBurn: number;
  /** The whirl: its height and its width at the top (m), and how much of it has burnt out. */
  whirlHeight: number;
  whirlWidth: number;
  whirlBurn: number;
  /** The scorched ground: how far out it has reached (m), how hot it is, how bright its edge burns, how much has blown away. */
  front: number;
  heat: number;
  edge: number;
  gone: number;
  /** How much light it throws on what stands round it (0 to 1). */
  light: number;
};

/** The tempest `age` ms after the blast. */
export function tempestShape(t: Pick<Tempest, "radius">, age: number, out: TempestShape): TempestShape {
  const k = TEMPEST;
  out.wallRadius = k.from + (t.radius * k.wallReach - k.from) * easeOut(age / k.surgeMs);
  out.wallBurn = clamp01((age - k.wallBurnAt) / k.wallBurnMs);
  out.wallHeight = t.radius * k.wallHeight * smooth(age / (k.surgeMs * 0.35)) * (1 - 0.35 * out.wallBurn);
  out.whirlBurn = clamp01((age - k.whirlBurnAt) / k.whirlBurnMs);
  // (it goes on climbing as it burns out: the last of it is carried off upward)
  out.whirlHeight = t.radius * k.whirlHeight * easeOut(age / k.whirlRiseMs) * (1 + 0.25 * out.whirlBurn);
  out.whirlWidth = t.radius * k.whirlWidth * (0.55 + 0.45 * easeOut(age / (k.whirlRiseMs * 1.6)) + 0.35 * out.whirlBurn);
  out.front = t.radius * easeOut(age / k.scorchMs);
  const cool = 1 - clamp01(age / k.coldAt);
  out.heat = cool * cool;
  out.edge = 1 - smooth((age - k.scorchMs * 0.6) / 500);
  out.gone = clamp01((age - k.blowAt) / k.blowMs);
  out.light = smooth(age / 60) * (1 - smooth((age - 200) / 900));
  return out;
}

export function newTempestShape(): TempestShape {
  return { wallRadius: 0, wallHeight: 0, wallBurn: 0, whirlHeight: 0, whirlWidth: 0, whirlBurn: 0, front: 0, heat: 0, edge: 0, gone: 0, light: 0 };
}
