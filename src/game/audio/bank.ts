// The finished sounds. All of a fight's sounds are made once per visit (about two
// seconds of work, in the background), and an arena's own when it is first chosen.

import type { ArenaId } from "../world/arenas";
import { RATE } from "./dsp";
import { cook } from "./kitchen";
import type { Job } from "./kitchen";
import { RECIPES, SOUND_NAMES } from "./recipes";
import type { SoundName } from "./recipes";
import { SCAPES } from "./scapes";

const waiting = new Map<number, { job: Job; done: (x: Float32Array<ArrayBuffer>) => void }>();
let worker: Worker | null | undefined;
let nextId = 0;

/** Without a background to work in: one job at a time, with room between them for the picture. */
let handing = false;
function byHand(): void {
  const first = waiting.entries().next().value;
  handing = !!first;
  if (!first) return;
  waiting.delete(first[0]);
  first[1].done(cook(first[1].job) as Float32Array<ArrayBuffer>);
  setTimeout(byHand, 30);
}

function make(job: Job): Promise<Float32Array<ArrayBuffer>> {
  if (worker === undefined) {
    try {
      worker = new Worker(new URL("./kitchen.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (e: MessageEvent<{ id: number; samples: Float32Array<ArrayBuffer> }>) => {
        waiting.get(e.data.id)?.done(e.data.samples);
        waiting.delete(e.data.id);
      };
      worker.onerror = () => { worker?.terminate(); worker = null; if (!handing) byHand(); };
    } catch {
      worker = null;
    }
  }
  return new Promise((done) => {
    const id = nextId++;
    waiting.set(id, { job, done });
    if (worker) worker.postMessage({ id, job });
    else if (!handing) { handing = true; setTimeout(byHand, 0); }
  });
}

function buffer(...sides: Float32Array<ArrayBuffer>[]): AudioBuffer {
  const b = new AudioBuffer({ length: sides[0].length, numberOfChannels: sides.length, sampleRate: RATE });
  sides.forEach((x, i) => b.copyToChannel(x, i));
  return b;
}

const bank = new Map<SoundName, AudioBuffer[]>();
const lastTake = new Map<SoundName, number>();
let begun = false;

/** Start making the fight's sounds (once: asking again does nothing). */
export function makeSounds(): void {
  if (begun || typeof AudioBuffer === "undefined") return;
  begun = true;
  // (one version of each first, so nothing is ever missing for long)
  const most = Math.max(...SOUND_NAMES.map((n) => RECIPES[n].takes));
  for (let take = 0; take < most; take++) {
    for (const name of SOUND_NAMES) {
      if (take < RECIPES[name].takes) void make({ what: "take", name, take }).then((x) => { bank.set(name, [...(bank.get(name) ?? []), buffer(x)]); });
    }
  }
}

/** Which of `n` versions to play: any but the last one played. */
export function pick(n: number, last: number | undefined, chance: number): number {
  if (n < 2 || last === undefined || last >= n) return Math.min(n - 1, Math.floor(chance * n));
  const i = Math.floor(chance * (n - 1));
  return i >= last ? i + 1 : i;
}

/** A version of a sound, not the one played last (null: none is made yet). */
export function takeOf(name: SoundName): AudioBuffer | null {
  const all = bank.get(name);
  if (!all?.length) return null;
  const i = pick(all.length, lastTake.get(name), Math.random());
  lastTake.set(name, i);
  return all[i];
}

/** How many sounds are ready, of how many (for tests and the curious). */
export function soundsReady(): [number, number] {
  return [[...bank.values()].reduce((n, l) => n + l.length, 0), SOUND_NAMES.reduce((n, s) => n + RECIPES[s].takes, 0)];
}

/** Which sound this is a version of (for tests and the curious). */
export function nameOf(sound: AudioBuffer): SoundName | null {
  for (const [name, all] of bank) if (all.includes(sound)) return name;
  return null;
}

export type ScapeSounds = { bed: AudioBuffer; now: AudioBuffer[]; room: AudioBuffer };
const scapes = new Map<ArenaId, Promise<ScapeSounds>>();

/** An arena's own sounds and its echo. */
export function scapeOf(arena: ArenaId): Promise<ScapeSounds> {
  let s = scapes.get(arena);
  if (!s) {
    const sides = (what: "bed" | "room") => Promise.all([make({ what, arena, side: 0 }), make({ what, arena, side: 1 })]).then(([l, r]) => buffer(l, r));
    const now = Promise.all(Array.from({ length: SCAPES[arena].now?.takes ?? 0 }, (_, take) => make({ what: "now", arena, take }).then((x) => buffer(x))));
    s = Promise.all([sides("room"), sides("bed"), now]).then(([room, bed, n]) => ({ room, bed, now: n }));
    if (scapes.size >= 2) scapes.delete(scapes.keys().next().value!); // (the last two are kept: a rematch, or a change of mind)
    scapes.set(arena, s);
  }
  return s;
}
