// The arenas a fight can take place in: how each one looks from far away
// (sky, fog, light), where the fighters start, and its open water (a water
// bender draws from it). The scenery itself is in each arena's component.

import { RING_POOLS } from "../combat/waterSources";
import type { WaterSource } from "../combat/waterSources";

export type ArenaId = "ring" | "frozen-lake" | "cliff-temple" | "ember-caldera" | "bamboo-grove" | "desert-canyon" | "sunken-ruins";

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
  /** Where the ground ends at an open drop (half its width and depth, m). The other arenas are ringed by scenery. */
  terrace?: { readonly x: number; readonly z: number };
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
    terrace: { x: 20, z: 24 },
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
  {
    id: "bamboo-grove",
    name: "Bamboo Grove",
    blurb: "A misty clearing in tall bamboo at dawn. A stream with three pools runs along one side.",
    sky: "#c9d3c0",
    fog: ["#d6dccd", 18, 95],
    ambient: 0.55,
    sun: { color: "#ffe2b8", intensity: 1.5, position: [28, 14, -20] },
    water: [
      { x: -12.6, z: -8, r: 1.4 },
      { x: -12.4, z: 1, r: 1.6 },
      { x: -12.9, z: 9, r: 1.3 },
    ],
    spawn: { p1: [0, 2, 9], cpu: [0, 2, -9] },
    swatch: ["#4f7a2c", "#a7a565", "#f2c9a4"],
  },
  {
    id: "desert-canyon",
    name: "Desert Canyon",
    blurb: "Wind-rippled sand under a hard sun, walled in by red rock. One oasis pool under the palms.",
    sky: "#d7a575",
    fog: ["#e4c297", 45, 210],
    ambient: 0.5,
    sun: { color: "#fff1d6", intensity: 2.2, position: [15, 34, 12] },
    water: [{ x: 11, z: 6, r: 1.5 }],
    spawn: { p1: [0, 2, 9], cpu: [0, 2, -9] },
    swatch: ["#d7a575", "#9a5636", "#2f6fb5"],
  },
  {
    id: "sunken-ruins",
    name: "Sunken Ruins",
    blurb: "A drowned temple's courtyard in the rain: broken columns, and water standing everywhere.",
    sky: "#8a9a9a",
    fog: ["#9aa8a8", 25, 120],
    ambient: 0.6,
    sun: { color: "#dfe6e8", intensity: 1.1, position: [-18, 30, 14] },
    water: [
      { x: -7, z: 4, r: 1.5 },
      { x: 8, z: -6, r: 1.7 },
      { x: 3, z: 11, r: 1.3 },
      { x: -10, z: -9, r: 1.4 },
    ],
    spawn: { p1: [0, 2, 9], cpu: [0, 2, -9] },
    swatch: ["#8d8f86", "#2f5a5a", "#5c6b78"],
  },
];

export function arenaById(id: ArenaId): ArenaDef {
  return ARENAS.find((a) => a.id === id) ?? ARENAS[0];
}

/** The model yaw that makes a fighter at `from` face `to` (0 faces +Z). */
export function faceYaw(from: Vec3, to: Vec3): number {
  return Math.atan2(to[0] - from[0], to[2] - from[2]);
}
