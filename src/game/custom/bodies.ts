// The bodies a custom fighter is built on (generated for recolouring: a white
// top, grey trousers, near-black belt, shoes and hair) and what the recolouring
// needs to know about each texture: the typical brightness (linear) of its skin,
// its top and its trousers, so a chosen colour comes out true with the folds
// and shading of the fabric kept.

import type { BodyId } from "./customCharacter";

export type BodyDef = {
  id: BodyId;
  name: string;
  /** The rigged model under /public. */
  model: string;
  /** A hero's model it borrows until it is rigged (see RIGGED_BODIES). */
  standIn: string;
  /** The skin as the texture has it (the creator starts from it). */
  skin: string;
  ref: { skin: number; top: number; trousers: number };
};

export const BODIES: Readonly<Record<BodyId, BodyDef>> = {
  "lean-m": { id: "lean-m", name: "Lean", model: "/models/bodies/lean-m.fbx", standIn: "/models/kael/kael.fbx", skin: "#663520", ref: { skin: 0.056, top: 0.916, trousers: 0.139 } },
  "strong-m": { id: "strong-m", name: "Strong", model: "/models/bodies/strong-m.fbx", standIn: "/models/toren/toren.fbx", skin: "#80482e", ref: { skin: 0.094, top: 0.872, trousers: 0.186 } },
  "lean-f": { id: "lean-f", name: "Lean", model: "/models/bodies/lean-f.fbx", standIn: "/models/lian/lian.fbx", skin: "#c28261", ref: { skin: 0.278, top: 0.904, trousers: 0.207 } },
  "strong-f": { id: "strong-f", name: "Strong", model: "/models/bodies/strong-f.fbx", standIn: "/models/aera/aera.fbx", skin: "#6e3b22", ref: { skin: 0.065, top: 0.832, trousers: 0.238 } },
};

/**
 * The bodies whose rigged model is in /public. Until a body is rigged (on
 * Mixamo), fighters built on it borrow a hero's model as a stand-in: gear
 * fits it, but the recolouring is meant for the body's own texture, so it
 * waits for the real one.
 */
export const RIGGED_BODIES: ReadonlySet<BodyId> = new Set<BodyId>(["lean-m", "strong-m", "lean-f", "strong-f"]);

/** The model a body uses today. */
export function bodyModel(id: BodyId): string {
  return RIGGED_BODIES.has(id) ? BODIES[id].model : BODIES[id].standIn;
}

export function bodyRecolours(id: BodyId): boolean {
  return RIGGED_BODIES.has(id);
}

/** Skin tones offered in the creator (any colour is allowed; these are a starting point). */
export const SKIN_TONES = ["#f2d3b8", "#e0b18e", "#c28261", "#a2663f", "#80482e", "#663520", "#4a2616", "#33190e"] as const;
/** Hair and cloth swatches. */
export const HAIR_COLOURS = ["#1d1a18", "#3b2416", "#6b4423", "#a8743f", "#d9c08a", "#8a8a8a", "#efefef", "#7a1f1f", "#24406b"] as const;
export const CLOTH_COLOURS = [
  "#f1ede4", "#2a2522", "#5b6470", "#8b2e24", "#c8452c", "#d98a2b", "#e3b85c", "#3d6b3a",
  "#6f9a46", "#2f6f9a", "#3a8fd6", "#24406b", "#5a3a7a", "#7a4a2b", "#a39a8a", "#c9c2b0",
] as const;
