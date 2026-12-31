// Makes sounds in the background, so the picture never waits for one (see bank.ts).

import { cook } from "./kitchen";
import type { Job } from "./kitchen";

type Desk = { onmessage: ((e: MessageEvent<{ id: number; job: Job }>) => void) | null; postMessage(m: { id: number; samples: Float32Array }, give: Transferable[]): void };
const desk = self as unknown as Desk;
desk.onmessage = ({ data: { id, job } }) => {
  const samples = cook(job);
  desk.postMessage({ id, samples }, [samples.buffer]);
};
