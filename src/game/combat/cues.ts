// What the effects tell whoever wants to hear about them: a wave rose here, stone
// broke there. Each effect says so as it is made (effectsState.ts), so what is heard
// always goes with what is seen. (Blows have their own: events.ts.)

import type { Element } from "../core/abilities";

export type CueKind =
  | "throw" | "explosion" | "pillar" | "boost" | "gust" | "shockwave" | "shatter" | "splash" | "stone" | "ice" | "icewall"
  | "flames" | "ring" | "quake" | "release" | "tide" | "tempest" | "wave" | "geyser" | "maelstrom" | "vortex" | "tornado" | "bolt" | "whip" | "tentacles" | "lava" | "sphere";
export type Cue = {
  kind: CueKind;
  /** When it happens (gameNow() ms): some are set off a moment ahead. */
  at: number;
  x: number; z: number;
  /** How big it is, in its own measure (m). */
  size: number;
  element: Element;
  /** How long it lasts (ms), or whether it ends in ice, where that is heard. */
  ms?: number;
  ice?: boolean;
};

const listeners = new Set<(c: Cue) => void>();
export function onCue(l: (c: Cue) => void): () => void {
  listeners.add(l);
  return () => { listeners.delete(l); };
}
export function emitCue(c: Cue): void {
  for (const l of listeners) l(c);
}
