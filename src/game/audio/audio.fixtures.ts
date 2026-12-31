// What the sound's tests are made of.

import type { Cue } from "../combat/cues";
import type { HitEvent } from "../combat/events";

export const ELEMENT_IDS = ["fire", "water", "earth", "air"] as const;
/** A light blow of fire, or as asked. */
export const blow = (o: Partial<Omit<HitEvent, "point">>): Omit<HitEvent, "point"> => ({ damage: 8, element: "fire", heavy: false, ...o });
/** Something thrown up by a move. */
export const cue = (o: Partial<Cue>): Cue => ({ kind: "stone", at: 0, x: 0, z: 0, size: 1, element: "earth", ...o });
