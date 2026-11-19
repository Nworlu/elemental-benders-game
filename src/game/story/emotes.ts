// What a fighter can do on a line of a story scene: a bow, calling its element,
// a stomp, a backflip, or its own victory pose. Each is a cut of a clip the game
// already has, played once and held on its last frame; every fighter can play
// them (clips are fitted to each skeleton as they load). Loaded only for story
// fights.

import type { AnimCut } from "../core/abilities";
import type { Emote } from "./chapters";

const cut = (file: string, start: number, end: number): AnimCut => ({ file: `/animations/${file}.fbx`, start, peak: (start + end) / 2, end });

/** The clip for each emote ("victory" is the fighter's own pose; this is used when it has none). */
export const EMOTES: Readonly<Record<Emote, AnimCut>> = {
  bow: cut("kenzo/taunt-bow", 0.4, 3.6),
  call: cut("lian/cast-2h", 0, 2.17),
  stomp: cut("toren/stomp", 0, 1.87),
  flip: cut("lian/backflip", 0, 2.17),
  victory: cut("lian/magic-2h-03", 0, 3.2),
};

/** The files a story fight loads for its scenes. */
export const EMOTE_FILES: readonly string[] = [...new Set(Object.values(EMOTES).map((c) => c.file))];
