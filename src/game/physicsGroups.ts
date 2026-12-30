import { interactionGroups } from "@react-three/rapier";

// Collision groups: fighters are in group 1. A fighter collides with the world and with
// other fighters; while passing (an evade, a dash, an ultimate's rush) it ignores other
// fighters; and a look at the world alone (the ground check, a camera shot) sees neither.
const ALL_BUT_FIGHTERS = [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
export const FIGHTER_SOLID = interactionGroups(1);
export const FIGHTER_PASSING = interactionGroups(1, ALL_BUT_FIGHTERS);
const ALL = [1, ...ALL_BUT_FIGHTERS];
export const WORLD_QUERY = interactionGroups(ALL, ALL_BUT_FIGHTERS);
// The edge of an arena with nothing but open air beyond it (group 15): an invisible wall that
// stops everyone in the fight, but not the camera, which can stand out over the drop.
const OPEN_EDGE_GROUP = 15;
export const OPEN_EDGE = interactionGroups(OPEN_EDGE_GROUP);
/** What stops the camera: the solid things you can see (not the fighters, nor an open edge). */
export const CAMERA_QUERY = interactionGroups(ALL, ALL_BUT_FIGHTERS.filter((g) => g !== OPEN_EDGE_GROUP));
