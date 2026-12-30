// Frozen Tide: a ring of water that surges out along the ground from where it
// is cast, curling over at its crest, with frost racing out across the ground
// under it. When it is the freezing kind, the wave turns to ice where it
// stands, holds, and breaks up.
//
// This file is only its timing, as plain numbers (FrozenTideEffects draws it,
// CombatSystem decides what it hits). Nothing here ever fades: water, ice and
// frost all go by eroding, from 0 (whole) to 1 (nothing left).

export type Tide = {
  alive: boolean;
  x: number; y: number; z: number;
  bornAt: number;
  /** How far out the wave rolls, how high it stands, and how far the frost spreads (m). */
  reach: number;
  height: number;
  frost: number;
  /** It turns to ice where it stops. */
  freezes: boolean;
  /** Its own pattern of lumps and tears. */
  seed: number;
  /** The ice has begun to break up (its shards are thrown once). */
  broke: boolean;
};

export const TIDE = {
  /** The wave rolls out over this long, quickest at first (ms). */
  surgeMs: 520,
  /** Where it starts: just clear of the caster's body (m). */
  from: 0.55,
  /** Water: it starts to come apart here, and is gone this long after (ms). */
  tearAt: 330,
  tearMs: 420,
  /** Ice: it freezes from the foot up over this long, starting here (ms)... */
  freezeAt: 230,
  freezeMs: 260,
  /** ...stands until here, then breaks up over this long. */
  breakAt: 1050,
  breakMs: 520,
  /** The frost: it runs out ahead of the wave over this long, lies a while, then melts back. */
  frostMs: 460,
  meltAt: 1500,
  meltMs: 900,
} as const;

/** All of it is over after this long (ms). */
export const TIDE_MS = TIDE.meltAt + TIDE.meltMs;

export const TIDE_COUNT = 4;
export const tides: Tide[] = Array.from({ length: TIDE_COUNT }, () => ({
  alive: false, x: 0, y: 0, z: 0, bornAt: 0, reach: 4, height: 1, frost: 5, freezes: false, seed: 0, broke: false,
}));
let next = 0;

/** A tide at (x, y, z), y being the ground. The oldest gives way if all are in use. */
export function spawnTide(now: number, x: number, y: number, z: number, o: Pick<Tide, "reach" | "height" | "frost" | "freezes">): Tide {
  const t = tides.find((q) => !q.alive) ?? tides[next++ % TIDE_COUNT];
  Object.assign(t, o, { alive: true, x, y, z, bornAt: now, seed: Math.random() * 40, broke: false });
  return t;
}

export function clearTides(): void {
  for (const t of tides) t.alive = false;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** Fast at first, easing to a stop. */
const easeOut = (v: number) => 1 - Math.pow(1 - clamp01(v), 3);
const smooth = (v: number) => { const c = clamp01(v); return c * c * (3 - 2 * c); };

export type TideShape = {
  /** The wave: its radius and height (m), how frozen it is, and how much of it has eroded away. */
  radius: number;
  height: number;
  freeze: number;
  erode: number;
  /** How long its water has been flowing (s): it stops as the wave freezes. */
  flow: number;
  /** The frost: how far out it has reached (m), how much has melted, and how brightly its edge burns. */
  front: number;
  melt: number;
  edge: number;
};

/** The tide `age` ms after it was cast. */
export function tideShape(t: Pick<Tide, "reach" | "height" | "frost" | "freezes">, age: number, out: TideShape): TideShape {
  const k = TIDE;
  const surge = easeOut(age / k.surgeMs);
  out.radius = k.from + (t.reach - k.from) * surge;
  // It rears up as it goes. Water sinks again as it comes apart; ice stays standing.
  const rear = smooth(age / (k.surgeMs * 0.45));
  out.freeze = t.freezes ? smooth((age - k.freezeAt) / k.freezeMs) : 0;
  out.erode = t.freezes ? clamp01((age - k.breakAt) / k.breakMs) : clamp01((age - k.tearAt) / k.tearMs);
  out.height = t.height * rear * (t.freezes ? 1 : 1 - 0.55 * out.erode);
  out.flow = (t.freezes ? Math.min(age, k.freezeAt + k.freezeMs) : age) / 1000;
  const spread = easeOut(age / k.frostMs);
  out.front = t.frost * spread;
  out.melt = clamp01((age - k.meltAt) / k.meltMs);
  out.edge = 1 - smooth((age - k.frostMs * 0.6) / 500);
  return out;
}

export function newTideShape(): TideShape {
  return { radius: 0, height: 0, freeze: 0, erode: 0, flow: 0, front: 0, melt: 0, edge: 0 };
}
