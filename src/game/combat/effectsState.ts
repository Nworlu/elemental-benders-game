// Pooled visual effects. Plain mutable data: the combat system fills it,
// Effects.tsx draws it. Nothing is allocated per shot, hit or frame.

import * as THREE from "three";
import { clearHitSparks } from "./hitSpark";
import { clearSlashes, shotPlane } from "./slash";
import { SMOKE, clearSmoke, smokeBurst, spawnPuff } from "./smoke";
import { emitCue } from "./cues";
import { clearTempests, spawnTempest } from "./tempest";
import { clearTides, spawnTide } from "./tide";
import type { Tide } from "./tide";

export type ProjectileFx = {
  alive: boolean;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  bornAt: number;
  radius: number;
  lifetimeMs: number;
  damage: number;
  homing: boolean;
  /** An ice spear: drawn as a shard, and its hit freezes. */
  ice: boolean;
  freezeMs: number;
  /** A water snake: a weaving serpent of water. */
  snake: boolean;
  /** A rock or boulder (earth): drawn as tumbling stone. */
  rock: boolean;
  /** The element it was thrown with (0 fire, 1 water, 2 earth): how it is drawn. */
  elem: number;
  /** Which fighter threw it: only that fighter's combat system moves it, and it never hits its owner. */
  owner: string;
  /** A dragon of fire: a great serpent of flame that weaves as it flies and throws whoever it bites. */
  dragon: boolean;
  /** A blade of wind: a thin crescent of air that cuts and carries whoever it strikes. */
  blade: boolean;
  /** What it does to whoever it hits: driven away (m/s), thrown up (m/s), floored. */
  push: number;
  lift: number;
  floors: boolean;
  /** Straight up out of the plane its crescent lies in: that of the punch or kick that threw it (see slash.ts). */
  plane: THREE.Vector3;
};

export const PROJECTILE_COUNT = 16;
export const projectiles: ProjectileFx[] = Array.from({ length: PROJECTILE_COUNT }, () => ({
  alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, bornAt: 0, radius: 0.35, lifetimeMs: 1500, damage: 0, homing: false, ice: false, freezeMs: 0, snake: false, rock: false, elem: 0, owner: "",
  dragon: false, blade: false, push: 0, lift: 0, floors: false, plane: new THREE.Vector3(0, 1, 0),
}));
const _way = new THREE.Vector3();

export function spawnProjectile(
  now: number, x: number, y: number, z: number, dx: number, dy: number, dz: number,
  speed: number, radius: number, lifetimeMs: number, damage: number, homing = false,
  opts: { ice?: boolean; freezeMs?: number; snake?: boolean; owner?: string; dragon?: boolean; blade?: boolean; push?: number; lift?: number; floors?: boolean } = {},
): void {
  emitCue({ kind: "throw", at: now, x, z, size: radius, element: lookElement(), ice: opts.ice });
  const p = projectiles.find((q) => !q.alive);
  if (!p) return;
  p.alive = true; p.x = x; p.y = y; p.z = z;
  p.vx = dx * speed; p.vy = dy * speed; p.vz = dz * speed;
  p.bornAt = now; p.radius = radius; p.lifetimeMs = lifetimeMs; p.damage = damage; p.homing = homing;
  p.ice = opts.ice ?? false; p.freezeMs = opts.freezeMs ?? 0; p.snake = opts.snake ?? false;
  p.rock = earthLook;
  p.elem = lookElem();
  p.owner = opts.owner ?? fxOwner;
  p.dragon = opts.dragon ?? false; p.blade = opts.blade ?? false;
  p.push = opts.push ?? 0; p.lift = opts.lift ?? 0; p.floors = opts.floors ?? false;
  shotPlane(p.owner, _way.set(dx, dy, dz).normalize(), p.plane);
}

/** Is this shot a flying crescent of its element (SlashEffects)? Stone, ice, a water serpent and a fire dragon have bodies of their own. */
export function isCrescent(p: ProjectileFx): boolean {
  return p.elem !== 2 && !p.ice && !p.snake && !p.dragon;
}

// --- particles ------------------------------------------------------------

/** 0 = tongue of flame, 1 = spark, 2 = jet flame (cooler: tops out at yellow, so overlapping jets never blow out to white), 3 = a flake of ash (fire only). */
export type ParticleKind = 0 | 1 | 2 | 3;

export type Particle = {
  alive: boolean;
  kind: ParticleKind;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** Extra vertical acceleration: flames rise (positive), sparks fall (negative). */
  rise: number;
  bornAt: number;
  lifeMs: number;
  size: number;
  seed: number;
  /** 0 fire, 1 water, 2 earth, 3 air, 4 an ultimate's fire: the look of whoever made it (two fighters can bend different elements). */
  elem: number;
};

export const PARTICLE_COUNT = 900;

export const particles: Particle[] = Array.from({ length: PARTICLE_COUNT }, () => ({
  alive: false, kind: 0 as ParticleKind, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
  rise: 0, bornAt: 0, lifeMs: 500, size: 0.5, seed: Math.random(), elem: 0,
}));

/** True while the fighter being updated is a water bender: effects spawn as water, not flame. */
export let waterLook = false;
/** True while the fighter being updated is an earth bender: effects spawn as stone and dust. */
export let earthLook = false;
/** True while the fighter being updated is an air bender: effects spawn as pale streaks of wind. */
export let airLook = false;

/** 0 fire, 1 water, 2 earth, 3 air: the current look as a number. */
export function lookElem(): number {
  return waterLook ? 1 : earthLook ? 2 : airLook ? 3 : 0;
}

const ELEMENTS = ["fire", "water", "earth", "air"] as const;
/** The current look by its name. */
export function lookElement(): (typeof ELEMENTS)[number] {
  return ELEMENTS[lookElem()];
}

/** Which fighter is making effects right now (projectiles and waves remember it). */
let fxOwner = "";

/**
 * Draw what follows in another element's look (an earth bender's lava burns
 * as fire; a fire bender's lightning throws white sparks). Returns the look
 * it replaced, to hand back to `restoreLook` when done.
 */
export function borrowLook(element: "fire" | "water" | "earth" | "air"): number {
  const was = lookElem();
  waterLook = element === "water"; earthLook = element === "earth"; airLook = element === "air";
  return was;
}
export function restoreLook(was: number): void {
  waterLook = was === 1; earthLook = was === 2; airLook = was === 3;
}

/**
 * Called when a fighter's frame begins: effects spawned from now on take its
 * element's look, belong to it, and its spout and water ring are the current ones.
 */
export function bindFx(owner: string, element: string, fx: FighterFx): void {
  fxOwner = owner;
  waterLook = element === "water";
  earthLook = element === "earth";
  airLook = element === "air";
  vortex = fx.vortex;
  waterRing = fx.waterRing;
}

let next = 0;

function spawn(
  now: number, kind: ParticleKind, x: number, y: number, z: number,
  vx: number, vy: number, vz: number, rise: number, size: number, lifeMs: number,
): void {
  const p = particles[next++ % PARTICLE_COUNT];
  p.alive = true; p.kind = kind;
  p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
  p.rise = rise; p.bornAt = now; p.lifeMs = lifeMs; p.size = size;
  p.seed = Math.random();
  p.elem = lookElem();
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** How big a ball of dust is beside the flame it stands in for. */
const DUST_SHARE = 0.36;

/** One tongue of flame; in the other elements' looks a streak of water, a puff of dust, a wisp of wind. */
export function spawnFlame(
  now: number, x: number, y: number, z: number,
  vx = 0, vy = 0.8, vz = 0, size = 0.5, lifeMs = 420, rise = 1.6,
): void {
  // (an earth bender's is a ball of dust: see smoke.ts)
  if (earthLook) spawnPuff(now, x, y, z, vx, vy, vz, size * DUST_SHARE, lifeMs);
  else spawn(now, 0, x, y, z, vx, vy, vz, rise, size, lifeMs);
}

/** A flame from a jet nozzle (hands and feet). Cooler than a strike flame. */
export function spawnJet(
  now: number, x: number, y: number, z: number,
  vx: number, vy: number, vz: number, size = 0.4, lifeMs = 280,
): void {
  if (earthLook) spawnPuff(now, x, y, z, vx, vy, vz, size * DUST_SHARE, lifeMs);
  else spawn(now, 2, x, y, z, vx, vy, vz, 0, size, lifeMs);
}

export function spawnSpark(now: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, size = 0.1, lifeMs = 500): void {
  spawn(now, 1, x, y, z, vx, vy, vz, -9, size, lifeMs);
}

/** A small puff of fire at a limb tip, so a strike leaves a flame arc behind it. */
export function emitLimbFlame(now: number, x: number, y: number, z: number, size: number): void {
  if (airLook) {
    // Wind off the limb: now and then a thin, short-lived wisp left in the air behind it.
    if (Math.random() < 0.5) spawnFlame(now, x, y, z, rand(-0.4, 0.4), rand(-0.1, 0.3), rand(-0.4, 0.4), size * rand(0.3, 0.45), rand(180, 260), 0);
    return;
  }
  if (waterLook) {
    // Water clings to the hand: a faint mist and the odd droplet shaken off.
    spawnFlame(now, x, y, z, rand(-0.3, 0.3), rand(-0.2, 0.3), rand(-0.3, 0.3), size * rand(0.9, 1.3), rand(320, 460), 0);
    spawnFlame(now, x, y, z, rand(-1.5, 1.5), rand(-0.5, 1.5), rand(-1.5, 1.5), size * rand(0.6, 0.9), rand(260, 380), 0);
    if (Math.random() < 0.7) spawnSpark(now, x, y, z, rand(-2.2, 2.2), rand(0.2, 2.2), rand(-2.2, 2.2), 0.07, rand(320, 560));
    return;
  }
  // (dust is solid: a little of it, or it would hide the fist)
  if (earthLook && Math.random() < 0.7) return;
  const j = 0.06;
  spawnFlame(now, x + rand(-j, j), y + rand(-j, j), z + rand(-j, j), rand(-0.3, 0.3), rand(0.3, 0.9), rand(-0.3, 0.3), size * rand(0.8, 1.2), rand(260, 380), 1.2);
  if (Math.random() < 0.25) spawnSpark(now, x, y, z, rand(-1.5, 1.5), rand(0.5, 2), rand(-1.5, 1.5), 0.07, rand(300, 500));
}

/** The element drawn onto the limb during the coil, before the strike lets it go. */
export function coilOnLimb(now: number, x: number, y: number, z: number, dx: number, dy: number, dz: number, size: number): void {
  const len = Math.hypot(dx, dy, dz) || 1;
  const ax = dx / len, ay = dy / len, az = dz / len;
  const pull = airLook ? 1.1 : earthLook ? 0.6 : 1.6;
  const s = size * (airLook ? 0.42 : earthLook ? 0.5 : 0.7);
  spawnFlame(
    now, x, y, z,
    -ax * pull + rand(-0.8, 0.8), -ay * pull + rand(-0.3, 0.6), -az * pull + rand(-0.8, 0.8),
    s, airLook ? 180 : 260, airLook || waterLook ? 0 : 0.5,
  );
}

/** An earth bender's strike let go: chips of stone thrown off the limb along the aim. (The other elements' cut a slash: slash.ts.) */
export function throwChips(now: number, x: number, y: number, z: number, dx: number, dy: number, dz: number): void {
  const len = Math.hypot(dx, dy, dz) || 1;
  const ax = dx / len, ay = dy / len, az = dz / len;
  for (let i = 0; i < 4; i++) {
    const sp = rand(2, 5);
    // (two small puffs by the fist; a string of them would hide the other fighter)
    if (i < 2) spawnFlame(now, x, y, z, ax * sp + rand(-2, 2), ay * sp + rand(-0.4, 0.8), az * sp + rand(-2, 2), rand(0.22, 0.4), rand(200, 300), 0);
    spawnSpark(now, x, y, z, ax * rand(5, 8), rand(1, 3), az * rand(5, 8), 0.09, rand(360, 480));
  }
}

/** The element thrown outwards by an impact. (The flash of the blow itself is a hit-spark: HitSparks.) */
export function burst(now: number, x: number, y: number, z: number, heavy: boolean): void {
  if (airLook) {
    // A blast of air: wisps flung outward in a ring, and a puff at the centre.
    const n = heavy ? 18 : 10;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.3;
      const sp = rand(4, heavy ? 9 : 6);
      spawnFlame(now, x, y, z, Math.cos(a) * sp, rand(-1, 2), Math.sin(a) * sp, rand(0.3, heavy ? 0.55 : 0.45), rand(200, 340), 0);
    }
    if (heavy) spawnShockwave(now, x, y - 0.3, z, 2.2, 320);
    return;
  }
  if (earthLook) {
    // Stone striking: a puff of dust and chips of rock thrown out.
    const { puffs, spread } = heavy ? SMOKE.blow.heavy : SMOKE.blow.light;
    dust(now, x, y - SMOKE.blow.below, z, puffs, spread);
    return;
  }
  if (waterLook) {
    // A splash: fine droplets thrown out and falling fast, and a few streaks of water.
    const drops = heavy ? 34 : 16;
    for (let i = 0; i < drops; i++) {
      const theta = Math.random() * Math.PI * 2;
      const sp = rand(2, heavy ? 8 : 5.5);
      spawnSpark(now, x, y, z, Math.cos(theta) * sp, rand(1.5, heavy ? 7 : 5), Math.sin(theta) * sp, rand(0.05, 0.1), rand(380, 700));
    }
    const streaks = heavy ? 9 : 5;
    for (let i = 0; i < streaks; i++) {
      const theta = Math.random() * Math.PI * 2;
      const sp = rand(3, heavy ? 6.5 : 4.5);
      spawnFlame(now, x, y, z, Math.cos(theta) * sp, rand(1.5, 4), Math.sin(theta) * sp, rand(0.5, heavy ? 0.9 : 0.7), rand(260, 420), 1.2);
    }
    spawnSplash(now, x, y, z, heavy ? 1.3 : 0.8);
    return;
  }
  const flames = heavy ? 14 : 8;
  for (let i = 0; i < flames; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(rand(-0.3, 1));
    const sp = rand(1.5, heavy ? 5 : 3.4);
    spawnFlame(
      now, x, y, z,
      Math.sin(phi) * Math.cos(theta) * sp, Math.cos(phi) * sp * 0.8 + 0.5, Math.sin(phi) * Math.sin(theta) * sp,
      rand(0.4, heavy ? 0.85 : 0.65), rand(150, heavy ? 300 : 230), 2, // (quick: a tongue left hanging looks like a leaf)
    );
  }
  const sparks = heavy ? 16 : 7;
  for (let i = 0; i < sparks; i++) {
    const theta = Math.random() * Math.PI * 2;
    const sp = rand(2.5, 8);
    spawnSpark(now, x, y, z, Math.cos(theta) * sp, rand(1.5, 6), Math.sin(theta) * sp, rand(0.07, 0.14), rand(380, 750));
  }
}

// --- water surfaces ------------------------------------------------------------
// Ribbons: a trail of points drawn as a flowing strip (a hand's trail, a thrown
// stream). Splashes: a crown of water at an impact.

export const RIBBON_COUNT = 40;
export const RIBBON_POINTS = 48;
export const RIBBON_LIFE_MS = 560;
export type RibbonPoint = { x: number; y: number; z: number; t: number };
/** What a ribbon is made of: plain water, or (off the hands and feet in an ultimate) seafoam or flame. */
export const RIBBON_LOOK = { water: 0, seafoam: 1, flame: 2 } as const;
export type RibbonLook = (typeof RIBBON_LOOK)[keyof typeof RIBBON_LOOK];
export type Ribbon = { key: string; alive: boolean; width: number; look: RibbonLook; lastT: number; pts: RibbonPoint[] };
export const ribbons: Ribbon[] = Array.from({ length: RIBBON_COUNT }, () => ({ key: "", alive: false, width: 0.2, look: RIBBON_LOOK.water, lastT: 0, pts: [] }));

/** Add a point to the ribbon named `key` (it is created on first use and fades once points stop coming). */
export function pushRibbon(key: string, now: number, x: number, y: number, z: number, width: number, look: RibbonLook = RIBBON_LOOK.water): void {
  let r = ribbons.find((q) => q.alive && q.key === key);
  if (!r) {
    r = ribbons.find((q) => !q.alive) ?? ribbons.reduce((a, b) => (a.lastT < b.lastT ? a : b));
    r.key = key; r.alive = true; r.pts.length = 0;
  }
  r.width = width; r.look = look; r.lastT = now;
  r.pts.push({ x, y, z, t: now });
  if (r.pts.length > RIBBON_POINTS) r.pts.shift();
}

export const SPLASH_COUNT = 8;
export const SPLASH_LIFE_MS = 520;
export type Splash = { alive: boolean; x: number; y: number; z: number; bornAt: number; size: number };
export const splashes: Splash[] = Array.from({ length: SPLASH_COUNT }, () => ({ alive: false, x: 0, y: 0, z: 0, bornAt: 0, size: 1 }));
let nextSplash = 0;
export function spawnSplash(now: number, x: number, y: number, z: number, size: number): void {
  emitCue({ kind: "splash", at: now, x, z, size, element: lookElement() });
  const s = splashes[nextSplash++ % SPLASH_COUNT];
  s.alive = true; s.x = x; s.y = y; s.z = z; s.bornAt = now; s.size = size;
}

// --- ice ---------------------------------------------------------------------
/** A shell of ice frozen around a target, which shatters when it ends. */
export const ICE_SHELL_COUNT = 24;
export type IceShell = { alive: boolean; x: number; y: number; z: number; r: number; bornAt: number; ms: number };
export const iceShells: IceShell[] = Array.from({ length: ICE_SHELL_COUNT }, () => ({ alive: false, x: 0, y: 0, z: 0, r: 0.6, bornAt: 0, ms: 1000 }));
let nextShell = 0;
export function spawnIceShell(now: number, x: number, y: number, z: number, r: number, ms: number): IceShell {
  emitCue({ kind: "ice", at: now, x, z, size: r, element: lookElement(), ms });
  // Refreezing the same target just restarts its shell.
  const same = iceShells.find((q) => q.alive && Math.hypot(q.x - x, q.z - z) < 0.3);
  const s = same ?? iceShells[nextShell++ % ICE_SHELL_COUNT];
  s.alive = true; s.x = x; s.y = y; s.z = z; s.r = r; s.bornAt = now; s.ms = ms;
  return s;
}

/**
 * Walls of ice that really block: shots stop against them, blows through them
 * are turned aside, nobody walks through (IceWalls gives each a collider).
 * Centre on the ground line (y is the middle of the wall), facing `yaw`.
 */
export type IceWall = { alive: boolean; x: number; y: number; z: number; yaw: number; bornAt: number; ms: number };
export const ICE_WALL_COUNT = 4;
export const ICE_WALL = { halfWidth: 1.85, halfHeight: 1.1, halfDepth: 0.35 } as const;
export const iceWalls: IceWall[] = Array.from({ length: ICE_WALL_COUNT }, () => ({ alive: false, x: 0, y: 0, z: 0, yaw: 0, bornAt: 0, ms: 0 }));
let nextWall = 0;
export function spawnIceWall(now: number, x: number, y: number, z: number, yaw: number, ms: number): IceWall {
  emitCue({ kind: "icewall", at: now, x, z, size: ICE_WALL.halfWidth, element: lookElement(), ms });
  const w = iceWalls[nextWall++ % ICE_WALL_COUNT];
  w.alive = true; w.x = x; w.y = y; w.z = z; w.yaw = yaw; w.bornAt = now; w.ms = ms;
  return w;
}

/**
 * Burning ground: where a stream of fire lands, the ground keeps burning for a
 * while and hurts whoever stands in it (CombatSystem: its owner's frame).
 */
/** `torn`: lit by an ultimate, so it goes on burning as torn flames once that is over. */
export type BurningPatch = { alive: boolean; owner: string; x: number; y: number; z: number; until: number; lastHit: number; lastFx: number };
export const BURNING_COUNT = 24;
export const burning: BurningPatch[] = Array.from({ length: BURNING_COUNT }, () => ({ alive: false, owner: "", x: 0, y: 0, z: 0, until: 0, lastHit: 0, lastFx: 0 }));
let nextBurning = 0;
export function spawnBurning(now: number, owner: string, x: number, y: number, z: number, ms: number): void {
  // (a patch close to one already burning just keeps that one going)
  for (const b of burning) {
    if (b.alive && b.owner === owner && Math.hypot(b.x - x, b.z - z) < 0.9) { b.until = Math.max(b.until, now + ms); return; }
  }
  const b = burning[nextBurning++ % BURNING_COUNT];
  b.alive = true; b.owner = owner; b.x = x; b.y = y; b.z = z; b.until = now + ms; b.lastHit = 0; b.lastFx = 0;
}
/** The flames on a patch of burning ground. */
export function burningFx(now: number, b: BurningPatch): void {
  for (let k = 0; k < 2; k++) spawnFlame(now, b.x + rand(-0.8, 0.8), b.y + 0.05, b.z + rand(-0.8, 0.8), 0, 1.1, 0, rand(0.3, 0.65), 520, 1.5);
}
/** The colliders of the ice walls (filled in by IceWalls), to tell a wall from the rest of the world. */
export const iceWallColliders = new Set<number>();

/** Ice left on the ground (the Ice Slide's path). */
export const ICE_TILE_COUNT = 110;
export const ICE_TILE_LIFE_MS = 4200;
export type IceTile = { alive: boolean; x: number; y: number; z: number; rot: number; bornAt: number; size: number; dx: number; dy: number; dz: number };
export const iceTiles: IceTile[] = Array.from({ length: ICE_TILE_COUNT }, () => ({ alive: false, x: 0, y: 0, z: 0, rot: 0, bornAt: 0, size: 1, dx: 0, dy: 0, dz: 1 }));
let nextTile = 0;
let lastTileX = 1e9, lastTileY = 1e9, lastTileZ = 1e9;
/** `d*`: the direction of the slide, so a plate tilts with it (a ramp when she slides upward). */
export function spawnIceTile(now: number, x: number, y: number, z: number, dx = 0, dy = 0, dz = 1): void {
  if (Math.hypot(x - lastTileX, y - lastTileY, z - lastTileZ) < 0.45) return; // one plate per step
  lastTileX = x; lastTileY = y; lastTileZ = z;
  const t = iceTiles[nextTile++ % ICE_TILE_COUNT];
  t.alive = true; t.x = x; t.y = y; t.z = z; t.rot = Math.random() * Math.PI; t.bornAt = now; t.size = rand(0.95, 1.3);
  t.dx = dx; t.dy = dy; t.dz = dz;
}

/** A wall of water raised from the ground that rolls forward (Tidal Wave, Great Tide). */
export const WAVE_COUNT = 4;
export const WAVE_RISE_MS = 280;
export const WAVE_TRAVEL_MS = 950;
export const WAVE_FALL_MS = 300;
export const WAVE_SPEED = 9.5; // metres per second while it rolls
export type Wave = {
  alive: boolean; x: number; y: number; z: number; dx: number; dz: number;
  bornAt: number; width: number; height: number; damage: number; hit: Set<string>; owner: string;
  /** How long it rolls and how fast (a wave someone rides rolls slower and longer). */
  travelMs: number; speed: number;
};
export const waves: Wave[] = Array.from({ length: WAVE_COUNT }, () => ({
  alive: false, x: 0, y: 0, z: 0, dx: 0, dz: 1, bornAt: 0, width: 5, height: 2.5, damage: 0, hit: new Set<string>(), owner: "",
  travelMs: WAVE_TRAVEL_MS, speed: WAVE_SPEED,
}));
let nextWave = 0;
export function spawnWave(now: number, x: number, y: number, z: number, dx: number, dz: number, width: number, height: number, damage: number, travelMs = WAVE_TRAVEL_MS, speed = WAVE_SPEED): Wave {
  emitCue({ kind: "wave", at: now, x, z, size: height, element: lookElement() });
  const w = waves[nextWave++ % WAVE_COUNT];
  w.alive = true; w.x = x; w.y = y; w.z = z; w.dx = dx; w.dz = dz; w.bornAt = now;
  w.width = width; w.height = height; w.damage = damage; w.hit.clear(); w.owner = fxOwner;
  w.travelMs = travelMs; w.speed = speed;
  return w;
}
/**
 * A geyser: a column of water that bursts out of the ground under someone and
 * throws them up. A maelstrom is a great spinning one: it carries whoever it
 * caught high up in it, holds them there, then collapses and drives them down
 * into the floor (its bender stays on the ground the whole time).
 */
export const GEYSER_COUNT = 6;
export const GEYSER_RISE_MS = 170;
export type Geyser = {
  alive: boolean; x: number; y: number; z: number; bornAt: number; ms: number; height: number; width: number;
  owner: string; damage: number; struck: boolean;
  /** A maelstrom: who it holds, when it slams them down, and how hard. */
  maelstrom: boolean; victim: string | null; slamAt: number; slamDamage: number; slammed: boolean; lastTick: number;
};
export const geysers: Geyser[] = Array.from({ length: GEYSER_COUNT }, () => ({
  alive: false, x: 0, y: 0, z: 0, bornAt: 0, ms: 900, height: 3, width: 1, owner: "", damage: 0, struck: false,
  maelstrom: false, victim: null, slamAt: 0, slamDamage: 0, slammed: false, lastTick: 0,
}));
let nextGeyser = 0;
export function spawnGeyser(now: number, x: number, groundY: number, z: number, damage: number, o: { height?: number; width?: number; ms?: number; maelstrom?: { holdMs: number; slamDamage: number } } = {}): Geyser {
  emitCue({ kind: o.maelstrom ? "maelstrom" : "geyser", at: now, x, z, size: o.height ?? 3, element: lookElement() });
  const g = geysers[nextGeyser++ % GEYSER_COUNT];
  g.alive = true; g.x = x; g.y = groundY; g.z = z; g.bornAt = now; g.damage = damage; g.struck = false; g.owner = fxOwner;
  g.height = o.height ?? 3.2; g.width = o.width ?? 1; g.ms = o.ms ?? 900;
  g.maelstrom = !!o.maelstrom; g.victim = null; g.slammed = false; g.lastTick = now;
  g.slamAt = o.maelstrom ? now + o.maelstrom.holdMs : 0; g.slamDamage = o.maelstrom?.slamDamage ?? 0;
  if (o.maelstrom) g.ms = o.maelstrom.holdMs + 500;
  return g;
}

/** How far the wave has rolled from where it rose, in metres. */
export function waveDistance(w: Wave, now: number): number {
  return (Math.max(0, Math.min(now - w.bornAt, WAVE_RISE_MS + w.travelMs) - WAVE_RISE_MS) / 1000) * w.speed;
}

/**
 * A water spout: a spinning column of water raised under her that lifts her
 * high into the air and carries her while she fights from it. It grinds
 * whatever is near its base, then collapses and drops her.
 */
export const VORTEX_GATHER_MS = 520; // a circle of water swirls in before the column rises
export const VORTEX_MS = 4000;
export const VORTEX_RADIUS = 2.6;
export const VORTEX_LIFT = 5; // metres above the ground she rides at
export function createVortex() {
  return { alive: false, bornAt: 0, x: 0, y: 0, z: 0, groundY: 0, damage: 0, lastTick: 0 };
}
export type Vortex = ReturnType<typeof createVortex>;
/** The spout of the fighter being updated (each fighter has its own). */
export let vortex: Vortex = createVortex();
export function spawnVortex(now: number, damage: number, x: number, groundY: number, z: number): void {
  emitCue({ kind: "vortex", at: now, x, z, size: VORTEX_RADIUS, element: lookElement() });
  vortex.alive = true; vortex.bornAt = now; vortex.damage = damage; vortex.lastTick = 0;
  vortex.x = x; vortex.z = z; vortex.groundY = groundY; vortex.y = groundY;
}

/**
 * A ring of water held around her waist (not the spout): for a while it fires
 * small blasts of water out of the ring at whatever is in front of her.
 */
export const RING_MS = 2400;
export const RING_SHOT_MS = 160;
export function createWaterRing() {
  return { alive: false, bornAt: 0, lastShot: 0, damage: 3, angle: 0 };
}
export type WaterRing = ReturnType<typeof createWaterRing>;
/** The water ring of the fighter being updated (each fighter has its own). */
export let waterRing: WaterRing = createWaterRing();

/** A fighter's own effects that follow him around. */
export type FighterFx = { vortex: Vortex; waterRing: WaterRing };
export function createFighterFx(): FighterFx {
  return { vortex: createVortex(), waterRing: createWaterRing() };
}

export function spawnWaterRing(now: number, damage: number): void {
  waterRing.alive = true; waterRing.bornAt = now; waterRing.lastShot = now; waterRing.damage = damage; waterRing.angle = 0;
}

// --- earth -----------------------------------------------------------------------
/**
 * Stone torn out of the ground: a pillar (a hexagonal column), a spike, or a
 * slab. It bursts up out of the ground, holds, then sinks back into it.
 */
export type StoneKind = 0 | 1 | 2; // 0 pillar, 1 spike, 2 slab
export const STONE_COUNT = 40;
export const STONE_RISE_MS = 140;
export const STONE_SINK_MS = 320;
export type Stone = {
  alive: boolean; kind: StoneKind; x: number; y: number; z: number;
  h: number; r: number; tilt: number; yaw: number; bornAt: number; ms: number;
  /** Ice, not stone (a water bender's spikes), or molten rock (lava). */
  ice: boolean; molten: boolean;
};
export const stones: Stone[] = Array.from({ length: STONE_COUNT }, () => ({
  alive: false, kind: 0 as StoneKind, x: 0, y: 0, z: 0, h: 1, r: 0.5, tilt: 0, yaw: 0, bornAt: 0, ms: 1000, ice: false, molten: false,
}));
let nextStone = 0;
/** A stone rising from the ground at (x, groundY, z): `h` tall, `r` wide, held for `ms`. */
export function spawnStone(now: number, kind: StoneKind, x: number, groundY: number, z: number, h: number, r: number, ms: number, tilt = 0, look: "stone" | "ice" | "molten" = "stone"): void {
  emitCue({ kind: "stone", at: now, x, z, size: h, element: lookElement(), ice: look === "ice" });
  const s = stones[nextStone++ % STONE_COUNT];
  s.alive = true; s.kind = kind; s.x = x; s.y = groundY; s.z = z; s.h = h; s.r = r; s.ms = ms;
  s.tilt = tilt; s.yaw = Math.random() * Math.PI * 2; s.bornAt = now;
  s.ice = look === "ice"; s.molten = look === "molten";
  if (look === "stone") dust(now, x, groundY + 0.1, z, 6 + Math.round(r * 6), r + 0.4);
}

/** A cluster of dust thrown out along the ground (smoke.ts), and a few pebbles. */
export function dust(now: number, x: number, y: number, z: number, n: number, spread: number): void {
  smokeBurst(now, x, y, z, n, spread);
  const was = borrowLook("earth"); // (whoever kicked it up, the ground is stone)
  for (let i = 0; i < Math.ceil(n / 2); i++) {
    const a = Math.random() * Math.PI * 2;
    spawnSpark(now, x, y + 0.2, z, Math.cos(a) * rand(2, 5), rand(2, 5), Math.sin(a) * rand(2, 5), rand(0.07, 0.12), rand(450, 750));
  }
  restoreLook(was);
}

/** Ice breaking: white shards thrown out. */
export function shatter(now: number, x: number, y: number, z: number, big: boolean): void {
  emitCue({ kind: "shatter", at: now, x, z, size: big ? 1 : 0.5, element: lookElement() });
  const n = big ? 26 : 14;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rand(2, big ? 7 : 5);
    spawnSpark(now, x, y + rand(-0.4, 0.4), z, Math.cos(a) * sp, rand(1, 5), Math.sin(a) * sp, rand(0.07, 0.13), rand(400, 700));
  }
}

/**
 * Frozen Tide let go at (x, y, z) on the ground: the wave and the ring of frost
 * under it (tide.ts, drawn by FrozenTideEffects), with spray flung out ahead of
 * them.
 */
export function tideFx(now: number, x: number, y: number, z: number, o: Pick<Tide, "reach" | "height" | "frost" | "freezes">): void {
  emitCue({ kind: "tide", at: now, x, z, size: o.reach, element: lookElement(), ice: o.freezes });
  spawnTide(now, x, y, z, o);
  const was = borrowLook("water");
  const n = o.freezes ? 34 : 20;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand(-0.1, 0.1);
    const dx = Math.cos(a), dz = Math.sin(a), out = o.reach * rand(1.1, 2);
    spawnSpark(now, x + dx * 0.7, y + 0.3, z + dz * 0.7, dx * out, rand(2, 5.5), dz * out, rand(0.08, 0.15), rand(450, 800));
    // (and a sheet of water streaking out low along the ground)
    if (i % 2 === 0) spawnFlame(now, x + dx * 0.6, y + 0.25, z + dz * 0.6, dx * out * 1.2, rand(0.6, 1.8), dz * out * 1.2, rand(0.5, 0.85), rand(320, 480), 0.6);
  }
  restoreLook(was);
}

/**
 * Ashen Tempest let go at (x, y, z) on the ground: the wall of flame, the whirl
 * and the scorched ground (tempest.ts, drawn by AshenTempestEffects), with
 * flames, sparks and flakes of ash flung out ahead of them. `radius`: how far
 * the blast hurts.
 */
export function tempestFx(now: number, x: number, y: number, z: number, radius: number): void {
  emitCue({ kind: "tempest", at: now, x, z, size: radius, element: lookElement() });
  spawnTempest(now, x, y, z, radius);
  const was = borrowLook("fire");
  const n = Math.round(radius * 6);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand(-0.1, 0.1);
    const dx = Math.cos(a), dz = Math.sin(a), out = radius * rand(1.2, 2.2);
    spawnSpark(now, x + dx * 0.6, y + 0.4, z + dz * 0.6, dx * out, rand(3, 9), dz * out, rand(0.07, 0.15), rand(600, 1100));
    // (tongues of fire streaking out low along the ground)
    if (i % 2 === 0) spawnFlame(now, x + dx * 0.6, y + 0.35, z + dz * 0.6, dx * out * 1.1, rand(0.4, 1.6), dz * out * 1.1, rand(0.7, 1.2), rand(320, 520), 0.8);
    // (ash, thrown up on the heat to drift down after it)
    if (i % 2 === 1) spawnAsh(now, x + dx * rand(0.4, 1.4), y + rand(0.4, 1.6), z + dz * rand(0.4, 1.4), dx * rand(0.5, 2.2), rand(2.2, 4.6), dz * rand(0.5, 2.2));
  }
  restoreLook(was);
}

/** An ember or a flake of ash lifting off ground that is still hot, somewhere within `reach` of (x, y, z). */
export function embersOff(now: number, x: number, y: number, z: number, reach: number): void {
  const a = Math.random() * Math.PI * 2, r = reach * Math.sqrt(rand(0.12, 0.95));
  const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
  const was = borrowLook("fire");
  if (Math.random() < 0.35) spawnAsh(now, px, y + 0.1, pz, rand(-0.4, 0.4), rand(1, 2), rand(-0.4, 0.4));
  else spawn(now, 1, px, y + 0.05, pz, rand(-0.6, 0.6), rand(0.8, 2.4), rand(-0.6, 0.6), 0.2, rand(0.05, 0.1), rand(600, 1100));
  restoreLook(was);
}

/** One flake of ash: carried up, then falling slowly. (Only in fire's look.) */
function spawnAsh(now: number, x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
  spawn(now, 3, x, y, z, vx, vy, vz, -2.2, rand(0.1, 0.22), rand(1300, 2300));
}

/** A column of flame rising from the ground. */
export function pillarFx(now: number, x: number, y: number, z: number): void {
  emitCue({ kind: "pillar", at: now, x, z, size: 1, element: lookElement() });
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * 0.55;
    spawnFlame(
      now, x + Math.cos(a) * r, y + Math.random() * 0.4, z + Math.sin(a) * r,
      rand(-0.4, 0.4), rand(4, 9), rand(-0.4, 0.4), rand(0.9, 1.5), rand(550, 900), 3,
    );
  }
  for (let i = 0; i < 10; i++) {
    spawnSpark(now, x, y + 0.5, z, rand(-2.5, 2.5), rand(3, 9), rand(-2.5, 2.5), 0.1, 700);
  }
}

/** The finale of a big special: a ring of fire thrown outward, pillars, and sparks. */
export function explosionFx(now: number, x: number, y: number, z: number, dirX: number, dirZ: number): void {
  emitCue({ kind: "explosion", at: now, x, z, size: 1, element: lookElement() });
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * Math.PI * 2 + Math.random() * 0.2;
    const sp = rand(9, 14);
    spawnFlame(now, x, y - 0.5, z, Math.cos(a) * sp, rand(0.6, 2), Math.sin(a) * sp, rand(0.8, 1.3), rand(450, 700), 1.5);
  }
  pillarFx(now, x + dirX * 1.5, y - 0.6, z + dirZ * 1.5);
  pillarFx(now, x, y - 0.6, z);
  for (let i = 0; i < 24; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rand(4, 14);
    spawnSpark(now, x, y, z, Math.cos(a) * sp, rand(2, 10), Math.sin(a) * sp, 0.1, 800);
  }
}

/** The flight boost: a blast of jets behind him and a ring of fire around him. */
export function boostFx(now: number, x: number, y: number, z: number, dx: number, dy: number, dz: number): void {
  emitCue({ kind: "boost", at: now, x, z, size: 1, element: lookElement() });
  for (let i = 0; i < 34; i++) {
    const sp = rand(9, 18);
    spawnJet(
      now, x + rand(-0.2, 0.2), y + rand(-0.4, 0.2), z + rand(-0.2, 0.2),
      -dx * sp + rand(-1.8, 1.8), -dy * sp + rand(-1.8, 1.8), -dz * sp + rand(-1.8, 1.8),
      rand(0.7, 1.1), rand(320, 520),
    );
  }
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    spawnFlame(now, x, y, z, Math.cos(a) * 7, rand(-1, 1), Math.sin(a) * 7, rand(0.5, 0.8), rand(260, 420), 0.5);
  }
  spawnFlame(now, x, y, z, 0, 0, 0, 2.4, 170, 0); // a flash as it ignites
  for (let i = 0; i < 22; i++) {
    spawnSpark(now, x, y, z, -dx * rand(4, 12) + rand(-4, 4), -dy * rand(4, 12) + rand(-2, 5), -dz * rand(4, 12) + rand(-4, 4), rand(0.07, 0.13), rand(400, 750));
  }
}

/** The jets hit the ground below him: fire splashes outward along the floor. */
export function groundBlast(now: number, x: number, y: number, z: number, count: number): void {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rand(3, 7);
    spawnFlame(now, x, y + 0.1, z, Math.cos(a) * sp, rand(0.4, 1.6), Math.sin(a) * sp, rand(0.45, 0.8), rand(260, 430), 1.2);
  }
  if (Math.random() < 0.6) {
    const a = Math.random() * Math.PI * 2;
    const sp = rand(3, 9);
    spawnSpark(now, x, y + 0.1, z, Math.cos(a) * sp, rand(1, 4), Math.sin(a) * sp, rand(0.06, 0.11), rand(350, 650));
  }
}

/** Clear every effect in flight (a new round, a new match). */
export function clearEffects(): void {
  for (const p of projectiles) p.alive = false;
  for (const p of particles) p.alive = false;
  for (const r of ribbons) { r.alive = false; r.pts.length = 0; }
  for (const x of splashes) x.alive = false;
  for (const x of iceShells) x.alive = false;
  for (const x of iceTiles) x.alive = false;
  for (const x of waves) x.alive = false;
  for (const x of geysers) x.alive = false;
  for (const x of stones) x.alive = false;
  for (const x of shockwaves) x.alive = false;
  for (const x of tornadoes) x.alive = false;
  for (const x of iceWalls) x.alive = false;
  for (const x of burning) x.alive = false;
  for (const x of techniques) { x.alive = false; x.victim = null; }
  clearTides();
  clearTempests();
  clearSlashes();
  clearSmoke();
  clearHitSparks();
}

/** A parry: a flash of white and gold sparks where the blow was turned aside. */
export function parryFx(now: number, x: number, y: number, z: number): void {
  for (let i = 0; i < 22; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rand(4, 9);
    spawnSpark(now, x, y, z, Math.cos(a) * sp, rand(-1, 4), Math.sin(a) * sp, rand(0.06, 0.11), rand(220, 420));
  }
}

// --- air ---------------------------------------------------------------------------

/** A ring of wind expanding outward (a gust landing, a slam, a double jump). */
export const SHOCKWAVE_COUNT = 10;
export type Shockwave = { alive: boolean; x: number; y: number; z: number; bornAt: number; radius: number; ms: number };
export const shockwaves: Shockwave[] = Array.from({ length: SHOCKWAVE_COUNT }, () => ({ alive: false, x: 0, y: 0, z: 0, bornAt: 0, radius: 2, ms: 400 }));
let nextShock = 0;
export function spawnShockwave(now: number, x: number, y: number, z: number, radius: number, ms: number): void {
  emitCue({ kind: "shockwave", at: now, x, z, size: radius, element: lookElement() });
  const w = shockwaves[nextShock++ % SHOCKWAVE_COUNT];
  w.alive = true; w.x = x; w.y = y; w.z = z; w.bornAt = now; w.radius = radius; w.ms = ms;
}

/**
 * A tornado: it tears across the ground along its path, catching whatever it
 * passes and throwing it up, a few times a second, until it blows itself out.
 */
export const TORNADO_COUNT = 4;
export const TORNADO_MS = 2800;
export const TORNADO_SPEED = 7; // m/s along its path
export const TORNADO_RADIUS = 1.7;
export type Tornado = {
  alive: boolean; x: number; z: number; groundY: number; dx: number; dz: number;
  bornAt: number; damage: number; owner: string; lastTick: number;
};
export const tornadoes: Tornado[] = Array.from({ length: TORNADO_COUNT }, () => ({
  alive: false, x: 0, z: 0, groundY: 0, dx: 0, dz: 1, bornAt: 0, damage: 0, owner: "", lastTick: 0,
}));
let nextTornado = 0;
export function spawnTornado(now: number, x: number, groundY: number, z: number, dx: number, dz: number, damage: number): void {
  emitCue({ kind: "tornado", at: now, x, z, size: TORNADO_RADIUS, element: lookElement() });
  const t = tornadoes[nextTornado++ % TORNADO_COUNT];
  t.alive = true; t.x = x; t.z = z; t.groundY = groundY; t.dx = dx; t.dz = dz;
  t.bornAt = now; t.damage = damage; t.owner = fxOwner; t.lastTick = 0;
}

/** A gust: a cone of wind streaming forward from (x, y, z) along (dx, dz). */
export function gustFx(now: number, x: number, y: number, z: number, dx: number, dz: number, reach: number): void {
  emitCue({ kind: "gust", at: now, x, z, size: reach, element: lookElement() });
  for (let i = 0; i < 34; i++) {
    const spread = (Math.random() - 0.5) * 0.7;
    const c = Math.cos(spread), s = Math.sin(spread);
    const vx = dx * c - dz * s, vz = dx * s + dz * c;
    const sp = rand(reach * 1.6, reach * 2.6);
    spawnFlame(now, x + vx * 0.3, y + rand(-0.4, 0.4), z + vz * 0.3, vx * sp, rand(-0.6, 0.8), vz * sp, rand(0.3, 0.55), rand(220, 360), 0);
  }
}

// --- techniques -----------------------------------------------------------
//
// The bending that is more than a blow: a bolt of lightning, a whip of fire or
// water, the tentacles of an octopus form, ground split into lava, a sphere of
// wind. Each is owned by the fighter who made it; that fighter's combat system
// decides what it hits (CombatSystem), and TechniqueEffects draws it.

export type TechKind = "bolt" | "whip" | "tentacles" | "lava" | "sphere";
export const TECH_COUNT = 10;
export type Technique = {
  alive: boolean; kind: TechKind; owner: string; bornAt: number; ms: number;
  /** 0 fire, 1 water, 2 earth, 3 air: how it is drawn. */
  elem: number;
  /** Where it starts (a hand, a spot on the ground) and where it goes (the far end of a bolt; the way a whip or sphere travels). */
  x: number; y: number; z: number;
  tx: number; ty: number; tz: number;
  dx: number; dz: number;
  /** Reach (whip length, tentacle reach, pool or sphere radius). */
  reach: number;
  damage: number;
  /** Whoever it holds (a sphere's catch), the ids it has already struck, and when it last struck. */
  victim: string | null; struck: string[]; lastTick: number; phase: number;
  /** For the whip: which way it sweeps (1 left to right, -1 right to left); pull (m/s), ignite (ms). */
  sweep: number; pull: number; ignite: number;
  seed: number;
};
export const techniques: Technique[] = Array.from({ length: TECH_COUNT }, () => ({
  alive: false, kind: "bolt" as TechKind, owner: "", bornAt: 0, ms: 0, elem: 0,
  x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, dx: 0, dz: 1, reach: 1, damage: 0,
  victim: null, struck: [], lastTick: 0, phase: 0, sweep: 1, pull: 0, ignite: 0, seed: 0,
}));
let nextTech = 0;
export function spawnTechnique(now: number, kind: TechKind, o: Partial<Omit<Technique, "alive" | "kind" | "owner" | "bornAt" | "struck">> & { ms: number }): Technique {
  // (never reuse one still running if a free one is left)
  let t = techniques.find((q) => !q.alive);
  if (!t) t = techniques[nextTech++ % TECH_COUNT];
  Object.assign(t, {
    x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, dx: 0, dz: 1, reach: 1, damage: 0, phase: 0, sweep: 1, pull: 0, ignite: 0, victim: null,
    elem: lookElem(), seed: Math.random(), lastTick: now,
  }, o);
  t.alive = true; t.kind = kind; t.owner = fxOwner; t.bornAt = now; t.struck = [];
  emitCue({ kind, at: now, x: t.x, z: t.z, size: t.reach, element: ELEMENTS[t.elem] ?? "fire", ms: t.ms });
  return t;
}

/** Where a whip's tip is, as a share of its reach and the angle off its aim, at this point of its lash (0..1). */
export function whipAngle(t: Technique, k: number): number {
  // It cracks out ahead first, then sweeps across: from 70 degrees one side to 70 the other.
  const s = Math.min(1, Math.max(0, (k - 0.18) / 0.62));
  const e = s * s * (3 - 2 * s);
  return t.sweep * (-1.22 + 2.44 * e);
}
/** How far out the whip reaches at this point of its lash (it snaps out, then holds, then drops). */
export function whipExtent(k: number): number {
  return k < 0.18 ? Math.pow(k / 0.18, 0.6) : k > 0.86 ? Math.max(0, 1 - (k - 0.86) / 0.14) : 1;
}

/** A tentacle of an octopus form: its reach out from her at this moment (it lashes out, then coils back). */
export const TENTACLES = 8;
export const TENTACLE_LASH_MS = 300;
export function tentacleReach(t: Technique, i: number, now: number): number {
  const age = now - t.bornAt;
  const grow = Math.min(1, age / 260);
  const fade = Math.min(1, Math.max(0, (t.ms - age) / 260));
  // Every lash, half of them strike out and the other half coil: they take turns.
  const ph = ((age / TENTACLE_LASH_MS) + (i % 2) * 0.5) % 1;
  const lash = Math.sin(ph * Math.PI);
  return grow * fade * (0.45 + 0.55 * lash * lash);
}

type P3 = { x: number; y: number; z: number };

/**
 * A point along a whip (s: 0 at the hand, 1 at the tip). The handle leads and
 * the length trails behind it, so the whip curves as it sweeps; a ripple runs
 * down it, and it droops toward the tip.
 */
export function whipPoint(t: Technique, s: number, now: number, out: P3): P3 {
  const age = now - t.bornAt;
  const k = Math.min(1, age / t.ms);
  const ang = whipAngle(t, k + 0.12 * (1 - s)) + Math.sin(s * Math.PI * 3 - age * 0.03) * 0.12 * s;
  const r = s * t.reach * whipExtent(k);
  const c = Math.cos(ang), sn = Math.sin(ang);
  const dx = t.dx * c - t.dz * sn, dz = t.dx * sn + t.dz * c;
  out.x = t.x + dx * r;
  out.z = t.z + dz * r;
  out.y = t.y - 0.45 * s + Math.sin(s * Math.PI) * 0.35;
  return out;
}

/** A point along one tentacle of an octopus form (s: 0 at her back, 1 at the tip): it rises, arcs over and curls. */
export function tentaclePoint(t: Technique, i: number, s: number, now: number, out: P3): P3 {
  const age = now - t.bornAt;
  const base = (i / TENTACLES) * Math.PI * 2 + age * 0.0007;
  const reach = tentacleReach(t, i, now) * t.reach;
  const ang = base + Math.sin(s * 3.2 - age * 0.009 + i * 1.3) * 0.55 * s;
  const r = 0.3 + s * reach;
  out.x = t.x + Math.cos(ang) * r;
  out.z = t.z + Math.sin(ang) * r;
  out.y = t.y + 1.05 + Math.sin(s * Math.PI * 0.9) * (0.7 + 0.45 * (i % 3)) - s * s * 0.7 + Math.sin(age * 0.006 + i) * 0.2 * s;
  return out;
}

/** How a dragon of fire weaves as it flies (ms since it was let go): across its path (m), and up and down. */
export function dragonWeave(ageMs: number): { side: number; up: number } {
  const grow = Math.min(1, ageMs / 250);
  return { side: Math.sin(ageMs * 0.011) * 0.6 * grow, up: Math.sin(ageMs * 0.0075 + 1) * 0.28 * grow };
}
