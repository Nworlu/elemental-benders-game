// What a fighter in the arena wears from its player's progress: the human's
// own choice, the other player's online (sent in their hello), and nothing for
// the CPU.

import type { Kit } from "../core/kit";
import { getFighter } from "../fighters/fighter";
import { getNet } from "../net/net";
import { poseById } from "./poses";
import type { VictoryPose } from "./poses";
import { getProgress } from "./progressStore";
import { equippedOf } from "./unlocks";

/** The victory pose this fighter plays. */
export function victoryPoseOf(fighterId: string, kit: Kit): VictoryPose {
  const f = getFighter(fighterId);
  if (!f) return poseById("stance");
  if (f.human) return poseById(equippedOf(getProgress().progress, kit.characterId, kit.element).pose);
  if (f.remote) return poseById(getNet().remoteWear.pose);
  return poseById("stance");
}
