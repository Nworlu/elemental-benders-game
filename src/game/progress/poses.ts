// Victory poses: what a fighter does when it wins a round or the match. The
// fighting stance is always there; the others are unlocked by the player's
// level. Each is a cut of a clip the game already has, played once and held on
// its last frame (every one of them ends standing).

import type { AnimCut } from "../core/abilities";
import type { UnlockAt } from "./unlocks";

export type VictoryPose = {
  id: string;
  name: string;
  /** Undefined for the stance (nothing to play). */
  anim?: AnimCut;
  /** Undefined: always there. */
  at?: UnlockAt;
};

const cut = (file: string, start: number, end: number): AnimCut => ({ file: `/animations/${file}.fbx`, start, peak: (start + end) / 2, end });

export const VICTORY_POSES: readonly VictoryPose[] = [
  { id: "stance", name: "Fighting Stance" },
  { id: "backflip", name: "Backflip", anim: cut("lian/backflip", 0, 2.17), at: { level: 3 } },
  { id: "calling", name: "Call the Element", anim: cut("lian/cast-2h", 0, 2.17), at: { level: 6 } },
  { id: "stomp", name: "Stomp", anim: cut("toren/stomp", 0, 1.87), at: { level: 9 } },
  { id: "stylish-flip", name: "Stylish Flip", anim: cut("aera/stylish-flip", 0, 2.13), at: { level: 12 } },
  { id: "butterfly", name: "Butterfly Twirl", anim: cut("aera/butterfly-twirl", 0, 3.07), at: { level: 15 } },
  { id: "flourish", name: "Elemental Flourish", anim: cut("lian/magic-2h-03", 0, 4.3), at: { level: 18 } },
];

export const poseById = (id: string | undefined) => VICTORY_POSES.find((v) => v.id === id) ?? VICTORY_POSES[0];
