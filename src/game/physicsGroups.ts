import { interactionGroups } from "@react-three/rapier";

// Collision groups: fighters are in group 1. A fighter collides with the world and with
// other fighters; while passing (an evade, a dash, an ultimate's rush) it ignores other
// fighters; and a look at the world alone (the ground check, a camera shot) sees neither.
const ALL_BUT_FIGHTERS = [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
export const FIGHTER_SOLID = interactionGroups(1);
export const FIGHTER_PASSING = interactionGroups(1, ALL_BUT_FIGHTERS);
export const WORLD_QUERY = interactionGroups([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], ALL_BUT_FIGHTERS);
