// The music, generated as it plays: plucked strings, a low drone and taiko
// drums on a D minor pentatonic scale (D F G A C). Two themes:
//   menu:  slow and open, a drone with a few plucked notes drifting over it;
//   fight: driving, taiko drums, a plucked bass figure and a melody above it.
// A theme never repeats exactly (the melody is a random walk on the scale), but
// it keeps its shape. Switching theme cross-fades. Notes are scheduled a little
// ahead on the audio clock, so timing stays steady even when frames are slow.

import { audio, whenAudioReady } from "./audio";
import { synth } from "./synth";

export type Theme = "menu" | "fight";

// D minor pentatonic, from D2 up.
const SCALE = [73.42, 87.31, 98.0, 110.0, 130.81, 146.83, 174.61, 196.0, 220.0, 261.63, 293.66, 349.23, 392.0, 440.0, 523.25, 587.33];
const LOOKAHEAD = 0.3; // seconds of music scheduled ahead
const TICK_MS = 60;

type Playing = {
  theme: Theme;
  gain: GainNode;
  step: number;
  nextAt: number;
  /** The melody's place on the scale (a random walk). */
  note: number;
  drone: OscillatorNode[];
  timer: ReturnType<typeof setInterval>;
};

let current: Playing | null = null;
let wanted: Theme | null = null;

const BPM: Record<Theme, number> = { menu: 66, fight: 108 };

/** Play this theme (cross-fading from the one playing), or none. */
export function setTheme(theme: Theme | null): void {
  wanted = theme;
  whenAudioReady(() => {
    if (wanted === (current?.theme ?? null)) return;
    if (current) fadeOut(current);
    current = wanted ? start(wanted) : null;
  });
}

function start(theme: Theme): Playing | null {
  const b = audio();
  if (!b) return null;
  const t = b.ctx.currentTime;
  const gain = b.ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(1, t + 2);
  gain.connect(b.score);
  // (and some of it to the hall, for space)
  const send = b.ctx.createGain();
  send.gain.value = theme === "menu" ? 0.8 : 0.35;
  gain.connect(send).connect(b.hall);

  // The drone under everything: D and A, low, breathing slowly.
  const drone: OscillatorNode[] = [];
  const droneGain = b.ctx.createGain();
  droneGain.gain.value = theme === "menu" ? 0.07 : 0.04;
  const lp = b.ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 400;
  droneGain.connect(lp).connect(gain);
  const lfo = b.ctx.createOscillator();
  lfo.frequency.value = 0.08;
  const lfoGain = b.ctx.createGain();
  lfoGain.gain.value = 0.03;
  lfo.connect(lfoGain).connect(droneGain.gain);
  for (const f of [73.42, 110.0, 146.83]) {
    const o = b.ctx.createOscillator();
    o.type = "triangle";
    o.frequency.value = f;
    o.detune.value = (Math.random() - 0.5) * 8;
    o.connect(droneGain);
    o.start(t);
    drone.push(o);
  }
  lfo.start(t);
  drone.push(lfo);

  const p: Playing = { theme, gain, step: 0, nextAt: t + 0.1, note: 10, drone, timer: setInterval(() => schedule(p), TICK_MS) };
  return p;
}

function fadeOut(p: Playing): void {
  const b = audio();
  clearInterval(p.timer);
  if (!b) return;
  const t = b.ctx.currentTime;
  p.gain.gain.cancelScheduledValues(t);
  p.gain.gain.setValueAtTime(Math.max(0.0001, p.gain.gain.value), t);
  p.gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
  for (const o of p.drone) o.stop(t + 1.6);
  setTimeout(() => p.gain.disconnect(), 1800);
}

/** Lay down every step that falls within the lookahead. */
function schedule(p: Playing): void {
  const b = audio();
  if (!b || current !== p) return;
  const sixteenth = 60 / BPM[p.theme] / 4;
  // (after a long stall, pick up from now rather than playing a pile of late notes)
  if (p.nextAt < b.ctx.currentTime - 0.2) p.nextAt = b.ctx.currentTime + 0.05;
  while (p.nextAt < b.ctx.currentTime + LOOKAHEAD) {
    if (p.theme === "menu") menuStep(p, p.nextAt);
    else fightStep(p, p.nextAt);
    p.step++;
    p.nextAt += sixteenth;
  }
}

/** The melody's next note: a step or two up or down the scale, kept within `lo`..`hi`. */
function walk(p: Playing, lo: number, hi: number): number {
  const r = Math.random();
  const move = r < 0.35 ? 1 : r < 0.7 ? -1 : r < 0.85 ? 2 : -2;
  p.note = Math.max(lo, Math.min(hi, p.note + move));
  return SCALE[p.note];
}

function menuStep(p: Playing, t: number): void {
  const b = audio()!;
  const inBar = p.step % 16;
  const bar = Math.floor(p.step / 16);
  // A low root every two bars, a fifth on the bars between.
  if (inBar === 0) synth.pluck(b, p.gain, t, bar % 2 === 0 ? SCALE[0] * 2 : SCALE[3] * 2, 0.32);
  // A few notes drifting over it, on the eighths, more often than not resting.
  if (inBar % 2 === 0 && Math.random() < 0.3) {
    const f = walk(p, 8, 15);
    synth.pluck(b, p.gain, t, f, 0.22);
    if (Math.random() < 0.2) synth.pluck(b, p.gain, t + 0.02, f * 1.5, 0.1); // now and then a fifth with it
  }
}

// The fight's drums and bass, step by step through a bar of sixteenths.
const BIG = new Set([0, 6, 8, 11]);
const SMALL = new Set([4, 12, 14]);
const BASS: Record<number, number> = { 0: 0, 3: 0, 6: 3, 8: 4, 11: 0, 14: 1 };

function fightStep(p: Playing, t: number): void {
  const b = audio()!;
  const inBar = p.step % 16;
  const bar = Math.floor(p.step / 16);
  const building = bar % 8 >= 4; // the second half of every eight bars drives harder
  // Taiko: the big drum, the small drum, and a shaker.
  if (BIG.has(inBar)) {
    synth.tone(b, p.gain, t, { freq: 110, to: 46, gain: inBar === 0 ? 0.42 : 0.3, decay: 0.32 });
    synth.noise(b, p.gain, t, { type: "lowpass", freq: 600, to: 140, gain: 0.25, decay: 0.15 });
  }
  if (SMALL.has(inBar) || (building && inBar === 15)) {
    synth.tone(b, p.gain, t, { freq: 260, to: 150, gain: 0.22, decay: 0.12 });
    synth.noise(b, p.gain, t, { type: "bandpass", freq: 2200, q: 1.5, gain: 0.12, decay: 0.03 });
  }
  if (inBar % 2 === 0 || building) synth.noise(b, p.gain, t, { type: "highpass", freq: 7000, gain: inBar % 4 === 0 ? 0.07 : 0.04, decay: 0.03 });
  // The bass figure.
  if (inBar in BASS) synth.pluck(b, p.gain, t, SCALE[BASS[inBar]] * (bar % 4 === 3 && inBar >= 8 ? 1.5 : 1), 0.45);
  // The melody: phrases of two bars, then two bars of rest; more notes as it builds.
  const phrase = bar % 4 < 2;
  if (phrase && inBar % 2 === 0 && Math.random() < (building ? 0.6 : 0.42)) synth.pluck(b, p.gain, t, walk(p, 9, 15), 0.26);
}
