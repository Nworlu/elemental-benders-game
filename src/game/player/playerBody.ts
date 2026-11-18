import type { RapierRigidBody } from "@react-three/rapier";

/**
 * The physics body of the fighter being updated right now (each fighter has
 * its own; see fighters/fighter.ts bindFighter).
 */
export let playerBody: { current: RapierRigidBody | null } = { current: null };
export function bindPlayerBody(b: { current: RapierRigidBody | null }): void {
  playerBody = b;
}
