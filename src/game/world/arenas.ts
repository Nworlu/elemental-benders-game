// The arenas a fight can take place in: how each one looks from far away
// (sky, fog, light), where the fighters start, and its open water (a water
// bender draws from it). The scenery itself is in each arena's component.

import { RING_POOLS } from "../combat/waterSources";
import type { WaterSource } from "../combat/waterSources";

export type ArenaId = "ring" | "frozen-lake" | "cliff-temple" | "ember-caldera";

type Vec3 = readonly [number, number, number];

export type ArenaDef = {
  id: ArenaId;
  name: string;
  blurb: string;
  /** Background colour (behind the sky dome) and fog: colour, near, far. */
  sky: string;
  fog: readonly [string, number, number];
  ambient: number;
  sun: { color: string; intensity: number; position: Vec3 };
  water: readonly WaterSource[];
  /** Where each side starts. Training puts the player at p1. */
  spawn: { p1: Vec3; cpu: Vec3 };
  /** Colours for its card on the select screen. */
  swatch: readonly [string, string, string];
};

export const ARENAS: readonly ArenaDef[] = [
  {
    id: "ring",
    name: "Convergence Ring",
    blurb: "A stone fighting ring where the four nations meet. Two pools, high ground on the platforms.",
    sky: "#bfe3f5",
    fog: ["#bfe3f5", 45, 140],
    ambient: 0.6,
    sun: { color: "#ffffff", intensity: 1.8, position: [20, 30, 10] },
    water: RING_POOLS,
    spawn: { p1: [0, 2, 10], cpu: [0, 2, -10] },
    swatch: ["#8fb5c9", "#a39a8a", "#c8452c"],
  },
  {
    id: "frozen-lake",
    name: "Frozen Lake",
    blurb: "Thick ice under falling snow, ringed by pines. Three holes in the ice hold open water.",
    sky: "#cfe2ee",
    fog: ["#d6e6f0", 40, 170],
    ambient: 0.75,
    sun: { color: "#f4f8ff", intensity: 1.6, position: [-25, 30, 15] },
    water: [
      { x: -9, z: 3, r: 1.8 },
      { x: 9, z: -5, r: 1.6 },
      { x: 10, z: 8, r: 1.3 },
    ],
    spawn: { p1: [0, 2, 10], cpu: [0, 2, -10] },
    swatch: ["#e8f1f7", "#8cc4e4", "#2f6f9a"],
  },
  {
    id: "cliff-temple",
    name: "Cliffside Temple",
    blurb: "A mountaintop terrace above a sea of clouds at sunset. One fountain; nowhere to hide.",
    sky: "#f0cfae",
    fog: ["#f0cfae", 60, 240],
    ambient: 0.55,
    sun: { color: "#ffd2a0", intensity: 1.9, position: [30, 18, -20] },
    water: [{ x: -11, z: 6, r: 1.5 }],
    spawn: { p1: [0, 2, 9], cpu: [0, 2, -9] },
    swatch: ["#f2c79a", "#9e2b25", "#e3b85c"],
  },
  {
    id: "ember-caldera",
    name: "Ember Caldera",
    blurb: "Cracked basalt inside a living volcano, ringed by lava. A single hot spring.",
    sky: "#2a1410",
    fog: ["#3b1a12", 30, 150],
    ambient: 0.4,
    sun: { color: "#ff9a66", intensity: 1.1, position: [-15, 25, 10] },
    water: [{ x: 10, z: 6, r: 1.3 }],
    spawn: { p1: [0, 2, 9], cpu: [0, 2, -9] },
    swatch: ["#2a1410", "#ff6a1a", "#15121a"],
  },
];

export function arenaById(id: ArenaId): ArenaDef {
  return ARENAS.find((a) => a.id === id) ?? ARENAS[0];
}

/** The model yaw that makes a fighter at `from` face `to` (0 faces +Z). */
export function faceYaw(from: Vec3, to: Vec3): number {
  return Math.atan2(to[0] - from[0], to[2] - from[2]);
}
