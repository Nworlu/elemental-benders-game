// The jobs of making sound: what can be asked for, and who makes it (kitchen.worker.ts in
// the background; the page itself if it has no background to give).

import type { ArenaId } from "../world/arenas";
import type { SoundName } from "./recipes";
import { renderTake } from "./recipes";
import { SCAPES, renderBed, renderNow, renderRoom } from "./scapes";

export type Job =
  | { what: "take"; name: SoundName; take: number }
  | { what: "bed"; arena: ArenaId; side: 0 | 1 }
  | { what: "room"; arena: ArenaId; side: 0 | 1 }
  | { what: "now"; arena: ArenaId; take: number };

/** Do one job: the samples asked for. */
export function cook(job: Job): Float32Array {
  if (job.what === "take") return renderTake(job.name, job.take);
  if (job.what === "bed") return renderBed(job.arena, job.side);
  if (job.what === "room") return renderRoom(SCAPES[job.arena].room, job.side);
  return renderNow(job.arena, job.take) ?? new Float32Array(1);
}
