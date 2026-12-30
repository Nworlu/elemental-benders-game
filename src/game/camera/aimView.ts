import * as THREE from "three";

/**
 * Where the player aims from and along: the view of the camera behind them. Kept
 * apart from the camera itself, which cuts away for a big moment (and shakes),
 * so a shot let go just then still flies where the player was aiming.
 */
export const aimView = { from: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, -1) };
