// The game's sound: everything is synthesized in the browser (Web Audio), so
// there is nothing to download and nothing licensed. Two channels, sound
// effects and music, each with its own volume (remembered in this browser), into
// a master with a gentle limiter. The browser only lets sound start after the
// player has clicked or pressed a key, so the context is started on the first one.
//
// Effects can be placed in the world: their volume falls with distance from the
// camera, and they pan left or right of it (see setListener, called by the camera).

import { useSyncExternalStore } from "react";
import type { Element } from "../core/abilities";

export type Volumes = { sfx: number; music: number };
const KEY = "elemental-benders.volume";

let volumes: Volumes = { sfx: 0.8, music: 0.45 };
try {
  const v = JSON.parse(typeof localStorage !== "undefined" ? localStorage.getItem(KEY) ?? "null" : "null") as Partial<Volumes> | null;
  if (v && typeof v.sfx === "number" && typeof v.music === "number") volumes = { sfx: clamp01(v.sfx), music: clamp01(v.music) };
} catch {
  // storage blocked: the defaults
}
function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

const listeners = new Set<() => void>();
export const getVolumes = () => volumes;
export function setVolumes(v: Partial<Volumes>): void {
  volumes = { ...volumes, ...v };
  try {
    localStorage.setItem(KEY, JSON.stringify(volumes));
  } catch {
    // not remembered
  }
  if (bus) {
    bus.sfx.gain.setTargetAtTime(volumes.sfx, bus.ctx.currentTime, 0.05);
    bus.music.gain.setTargetAtTime(volumes.music, bus.ctx.currentTime, 0.05);
  }
  for (const l of listeners) l();
}
export function useVolumes(): Volumes {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    getVolumes,
    getVolumes,
  );
}

// --- the context and its buses ----------------------------------------------------------

type Bus = { ctx: AudioContext; master: GainNode; sfx: GainNode; music: GainNode; reverb: ConvolverNode; noise: AudioBuffer };
let bus: Bus | null = null;
const readyFns: (() => void)[] = [];

/** The audio graph, once the browser allows sound (null before). */
export function audio(): Bus | null {
  return bus;
}

/** Run `fn` as soon as sound can play (now, if it already can). */
export function whenAudioReady(fn: () => void): void {
  if (bus) fn();
  else readyFns.push(fn);
}

/** Start sound on the player's first click or key (call once, in the browser). */
export function unlockAudioOnGesture(): () => void {
  const start = () => {
    if (!bus) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -10;
      limiter.ratio.value = 6;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.2;
      const master = ctx.createGain();
      master.gain.value = 0.9;
      master.connect(limiter).connect(ctx.destination);
      const sfx = ctx.createGain();
      sfx.gain.value = volumes.sfx;
      sfx.connect(master);
      const music = ctx.createGain();
      music.gain.value = volumes.music;
      music.connect(master);
      // A hall's echo, made from decaying noise (for the music, and a touch on the big effects).
      const reverb = ctx.createConvolver();
      reverb.buffer = impulse(ctx, 2.6, 2.2);
      const wet = ctx.createGain();
      wet.gain.value = 0.35;
      reverb.connect(wet).connect(master);
      bus = { ctx, master, sfx, music, reverb, noise: noiseBuffer(ctx) };
      for (const f of readyFns.splice(0)) f();
    }
    if (bus.ctx.state === "suspended") void bus.ctx.resume();
  };
  window.addEventListener("pointerdown", start, true);
  window.addEventListener("keydown", start, true);
  return () => {
    window.removeEventListener("pointerdown", start, true);
    window.removeEventListener("keydown", start, true);
  };
}

function noiseBuffer(ctx: AudioContext): AudioBuffer {
  const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

function impulse(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
  const n = Math.floor(ctx.sampleRate * seconds);
  const b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay);
  }
  return b;
}

// --- where the ears are --------------------------------------------------------------------

const ear = { x: 0, z: 0, rightX: 1, rightZ: 0 };
/** The camera's place and facing (the camera calls this every frame). */
export function setListener(x: number, z: number, yaw: number): void {
  ear.x = x;
  ear.z = z;
  // (yaw 0 looks down -Z; the camera's right is then +X)
  ear.rightX = Math.cos(yaw);
  ear.rightZ = -Math.sin(yaw);
}

export type Where = { x: number; z: number } | null | undefined;

/** A gain and a pan for a sound at `at` (none: at the ears), into the effects bus. */
function placed(b: Bus, at: Where, gain = 1): AudioNode {
  const g = b.ctx.createGain();
  const p = b.ctx.createStereoPanner();
  let vol = gain;
  if (at) {
    const dx = at.x - ear.x, dz = at.z - ear.z;
    const d = Math.hypot(dx, dz);
    vol *= 1 / (1 + Math.max(0, d - 4) / 10);
    p.pan.value = d > 0.5 ? Math.max(-0.8, Math.min(0.8, (dx * ear.rightX + dz * ear.rightZ) / d)) : 0;
  }
  g.gain.value = vol;
  g.connect(p).connect(b.sfx);
  return g;
}

// --- building blocks -------------------------------------------------------------------------

/** A burst of filtered noise: `type` filter around `freq` (swept to `to`), shaped by attack and decay. */
function noise(b: Bus, out: AudioNode, t: number, o: { type: BiquadFilterType; freq: number; to?: number; q?: number; gain: number; attack?: number; decay: number }): void {
  const src = b.ctx.createBufferSource();
  src.buffer = b.noise;
  const f = b.ctx.createBiquadFilter();
  f.type = o.type;
  f.frequency.setValueAtTime(o.freq, t);
  if (o.to) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + o.decay);
  f.Q.value = o.q ?? 1;
  const g = b.ctx.createGain();
  const a = o.attack ?? 0.004;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.gain, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + o.decay);
  src.connect(f).connect(g).connect(out);
  src.start(t, Math.random() * 1.5);
  src.stop(t + a + o.decay + 0.05);
}

/** A tone gliding from `freq` to `to`, shaped by attack and decay. */
function tone(b: Bus, out: AudioNode, t: number, o: { type?: OscillatorType; freq: number; to?: number; gain: number; attack?: number; decay: number }): void {
  const osc = b.ctx.createOscillator();
  osc.type = o.type ?? "sine";
  osc.frequency.setValueAtTime(o.freq, t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + o.decay);
  const g = b.ctx.createGain();
  const a = o.attack ?? 0.003;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.gain, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + o.decay);
  osc.connect(g).connect(out);
  osc.start(t);
  osc.stop(t + a + o.decay + 0.05);
}

/** Each element's colour in sound, laid over a blow or a throw. */
function elementLayer(b: Bus, out: AudioNode, t: number, el: Element, k: number): void {
  if (el === "fire") {
    noise(b, out, t, { type: "bandpass", freq: 2400, to: 900, q: 0.8, gain: 0.35 * k, decay: 0.28 });
    for (let i = 0; i < 4; i++) noise(b, out, t + 0.02 + Math.random() * 0.15, { type: "highpass", freq: 3000, gain: 0.25 * k, decay: 0.012 }); // crackles
  } else if (el === "water") {
    noise(b, out, t, { type: "bandpass", freq: 1400, to: 350, q: 1.4, gain: 0.4 * k, decay: 0.3 });
    tone(b, out, t + 0.01, { freq: 420, to: 900, gain: 0.08 * k, decay: 0.12 }); // a bloop
  } else if (el === "earth") {
    noise(b, out, t, { type: "lowpass", freq: 500, to: 120, gain: 0.55 * k, decay: 0.35 });
    tone(b, out, t, { freq: 70, to: 40, gain: 0.3 * k, decay: 0.3 });
  } else {
    noise(b, out, t, { type: "bandpass", freq: 2200, to: 500, q: 0.9, gain: 0.4 * k, attack: 0.02, decay: 0.3 });
  }
}

// --- the effects -------------------------------------------------------------------------------

/** A blow landing: a body thump and a crack, harder for a heavy hit, in the striker's element. */
export function sfxHit(el: Element, heavy: boolean, at?: Where): void {
  const b = bus;
  if (!b) return;
  const t = b.ctx.currentTime;
  const out = placed(b, at, heavy ? 1.4 : 1.05);
  tone(b, out, t, { freq: heavy ? 150 : 210, to: heavy ? 42 : 70, gain: heavy ? 0.9 : 0.6, decay: heavy ? 0.22 : 0.12 });
  noise(b, out, t, { type: "lowpass", freq: heavy ? 2600 : 3800, to: 400, gain: heavy ? 0.7 : 0.5, decay: heavy ? 0.12 : 0.06 });
  elementLayer(b, out, t + 0.005, el, heavy ? 0.9 : 0.55);
}

/** A blow on a guard: a dull knock and a short ring. */
export function sfxBlock(at?: Where): void {
  const b = bus;
  if (!b) return;
  const t = b.ctx.currentTime;
  const out = placed(b, at, 1.1);
  tone(b, out, t, { type: "triangle", freq: 620, to: 540, gain: 0.25, decay: 0.15 });
  tone(b, out, t, { freq: 110, to: 70, gain: 0.5, decay: 0.1 });
  noise(b, out, t, { type: "bandpass", freq: 1800, q: 2, gain: 0.35, decay: 0.05 });
}

/** A parry: a bright ring that hangs in the air. */
export function sfxParry(at?: Where): void {
  const b = bus;
  if (!b) return;
  const t = b.ctx.currentTime;
  const out = placed(b, at, 0.9);
  for (const [f, g] of [[1760, 0.3], [2640, 0.18], [3950, 0.1]] as const) tone(b, out, t, { freq: f, gain: g, decay: 0.7 });
  noise(b, out, t, { type: "highpass", freq: 4000, gain: 0.3, decay: 0.05 });
  const send = b.ctx.createGain();
  send.gain.value = 0.4;
  out.connect(send).connect(b.reverb);
}

/** A strike thrown (a swing through the air), bigger for a heavy one. */
export function sfxSwing(el: Element, heavy: boolean, at?: Where): void {
  const b = bus;
  if (!b) return;
  const t = b.ctx.currentTime;
  const out = placed(b, at, heavy ? 0.55 : 0.4);
  noise(b, out, t, { type: "bandpass", freq: heavy ? 500 : 700, to: heavy ? 1600 : 2200, q: 1.2, gain: 0.5, attack: 0.04, decay: heavy ? 0.2 : 0.13 });
  if (heavy) elementLayer(b, out, t + 0.05, el, 0.3);
}

/** Something thrown: a shot, a blast. */
export function sfxShot(el: Element, big: boolean, at?: Where): void {
  const b = bus;
  if (!b) return;
  const t = b.ctx.currentTime;
  const out = placed(b, at, big ? 0.8 : 0.5);
  elementLayer(b, out, t, el, big ? 1 : 0.6);
  noise(b, out, t, { type: "bandpass", freq: 900, to: 300, q: 0.8, gain: 0.35, attack: 0.01, decay: big ? 0.3 : 0.16 });
}

/** A special technique: a swell of the element, then a hit of weight. */
export function sfxSpecial(el: Element, at?: Where): void {
  const b = bus;
  if (!b) return;
  const t = b.ctx.currentTime;
  const out = placed(b, at, 0.9);
  noise(b, out, t, { type: "bandpass", freq: 300, to: 2400, q: 0.7, gain: 0.5, attack: 0.25, decay: 0.35 });
  elementLayer(b, out, t + 0.3, el, 1);
  tone(b, out, t + 0.3, { freq: 90, to: 40, gain: 0.6, decay: 0.4 });
}

/** An ultimate: a long rising charge, a boom, and the room ringing with it. */
export function sfxUltimate(el: Element, at?: Where): void {
  const b = bus;
  if (!b) return;
  const t = b.ctx.currentTime;
  const out = placed(b, at, 1);
  tone(b, out, t, { type: "sawtooth", freq: 110, to: 660, gain: 0.12, attack: 0.6, decay: 0.3 });
  noise(b, out, t, { type: "bandpass", freq: 200, to: 3000, q: 0.6, gain: 0.45, attack: 0.7, decay: 0.25 });
  tone(b, out, t + 0.85, { freq: 70, to: 30, gain: 1, decay: 0.9 });
  noise(b, out, t + 0.85, { type: "lowpass", freq: 1800, to: 200, gain: 0.8, decay: 0.8 });
  elementLayer(b, out, t + 0.85, el, 1.2);
  const send = b.ctx.createGain();
  send.gain.value = 0.5;
  out.connect(send).connect(b.reverb);
}

/**
 * A technique let loose: lightning cracks and rolls, lava rumbles up out of
 * the ground, a whip snaps, water surges into arms, a sphere of wind howls.
 */
export function sfxTechnique(kind: "bolt" | "whip" | "tentacles" | "lava" | "sphere", el: Element, at?: Where): void {
  const b = bus;
  if (!b) return;
  const t = b.ctx.currentTime;
  const out = placed(b, at, 1);
  if (kind === "bolt") {
    // The crack (a sharp tear of bright noise, stuttering), then thunder rolling low.
    for (let i = 0; i < 5; i++) noise(b, out, t + i * 0.025 + Math.random() * 0.01, { type: "highpass", freq: 2500 + Math.random() * 2500, gain: 0.7 - i * 0.1, decay: 0.03 });
    noise(b, out, t, { type: "bandpass", freq: 5200, to: 1800, q: 0.6, gain: 0.5, decay: 0.18 });
    noise(b, out, t + 0.05, { type: "lowpass", freq: 400, to: 60, gain: 0.8, attack: 0.04, decay: 1.1 });
    tone(b, out, t + 0.05, { freq: 55, to: 32, gain: 0.5, decay: 0.9 });
  } else if (kind === "whip") {
    noise(b, out, t, { type: "bandpass", freq: 600, to: 2800, q: 1.2, gain: 0.4, attack: 0.08, decay: 0.12 });
    noise(b, out, t + 0.2, { type: "highpass", freq: 3500, gain: 0.8, decay: 0.035 }); // the snap at the tip
    elementLayer(b, out, t + 0.05, el, 0.6);
  } else if (kind === "tentacles") {
    noise(b, out, t, { type: "bandpass", freq: 250, to: 1400, q: 0.9, gain: 0.6, attack: 0.15, decay: 0.5 });
    elementLayer(b, out, t + 0.1, el, 1);
    tone(b, out, t + 0.1, { freq: 160, to: 320, gain: 0.15, decay: 0.4 });
  } else if (kind === "lava") {
    noise(b, out, t, { type: "lowpass", freq: 300, to: 90, gain: 0.7, attack: 0.25, decay: 0.5 }); // the ground groaning
    noise(b, out, t + 0.42, { type: "lowpass", freq: 1800, to: 150, gain: 1, decay: 0.7 }); // breaking through
    tone(b, out, t + 0.42, { freq: 60, to: 28, gain: 0.9, decay: 0.9 });
    for (let i = 0; i < 6; i++) noise(b, out, t + 0.5 + Math.random() * 0.6, { type: "bandpass", freq: 900 + Math.random() * 600, q: 3, gain: 0.25, decay: 0.05 }); // bubbling
  } else {
    noise(b, out, t, { type: "bandpass", freq: 400, to: 1600, q: 1.5, gain: 0.55, attack: 0.2, decay: 1.2 }); // a howl
    tone(b, out, t, { type: "triangle", freq: 220, to: 330, gain: 0.08, attack: 0.2, decay: 1 });
  }
  const send = b.ctx.createGain();
  send.gain.value = 0.35;
  out.connect(send).connect(b.reverb);
}

/** Leaving the ground, and coming down on it. */
export function sfxJump(at?: Where): void {
  const b = bus;
  if (!b) return;
  const t = b.ctx.currentTime;
  const out = placed(b, at, 0.35);
  noise(b, out, t, { type: "bandpass", freq: 600, to: 1500, q: 0.8, gain: 0.4, attack: 0.02, decay: 0.12 });
}
export function sfxLand(hard: boolean, at?: Where): void {
  const b = bus;
  if (!b) return;
  const t = b.ctx.currentTime;
  const out = placed(b, at, hard ? 0.7 : 0.35);
  tone(b, out, t, { freq: 90, to: 45, gain: 0.6, decay: hard ? 0.18 : 0.08 });
  noise(b, out, t, { type: "lowpass", freq: 900, to: 200, gain: 0.4, decay: hard ? 0.15 : 0.06 });
}

/** A taiko drum, for "Round 1" and "Fight!" (twice, close together, for the start). */
export function sfxDrum(double = false): void {
  const b = bus;
  if (!b) return;
  const t = b.ctx.currentTime;
  const out = placed(b, null, 1);
  for (const dt of double ? [0, 0.16] : [0]) {
    tone(b, out, t + dt, { freq: 120, to: 48, gain: 1, decay: 0.45 });
    noise(b, out, t + dt, { type: "lowpass", freq: 700, to: 150, gain: 0.6, decay: 0.25 });
    noise(b, out, t + dt, { type: "bandpass", freq: 2500, q: 1.5, gain: 0.2, decay: 0.02 }); // the stick
  }
  const send = b.ctx.createGain();
  send.gain.value = 0.35;
  out.connect(send).connect(b.reverb);
}

/** A gong, for a knockout. */
export function sfxGong(): void {
  const b = bus;
  if (!b) return;
  const t = b.ctx.currentTime;
  const out = placed(b, null, 0.9);
  // (inharmonic partials, as a struck metal disc has)
  for (const [f, g, d] of [[98, 0.5, 3.2], [196 * 1.38, 0.25, 2.4], [98 * 5.4, 0.14, 1.6], [98 * 8.9, 0.07, 1.0]] as const) {
    tone(b, out, t, { freq: f, to: f * 0.985, gain: g, attack: 0.01, decay: d });
  }
  noise(b, out, t, { type: "bandpass", freq: 600, q: 1, gain: 0.3, decay: 0.1 });
  const send = b.ctx.createGain();
  send.gain.value = 0.6;
  out.connect(send).connect(b.reverb);
}

/** A rising or falling run of plucked notes: a win, a loss, a level gained. */
export function sfxSting(kind: "win" | "lose" | "level"): void {
  const b = bus;
  if (!b) return;
  const t = b.ctx.currentTime;
  const out = placed(b, null, 0.8);
  const notes = kind === "lose" ? [293.7, 261.6, 220, 196] : kind === "win" ? [293.7, 349.2, 392, 440, 587.3] : [440, 523.3, 587.3, 659.3, 880];
  notes.forEach((f, i) => pluck(b, out, t + i * (kind === "lose" ? 0.22 : 0.11), f, 0.5));
  const send = b.ctx.createGain();
  send.gain.value = 0.5;
  out.connect(send).connect(b.reverb);
}

/** A menu click. */
export function sfxClick(): void {
  const b = bus;
  if (!b) return;
  const t = b.ctx.currentTime;
  const out = placed(b, null, 0.35);
  tone(b, out, t, { freq: 1500, to: 1100, gain: 0.25, decay: 0.03 });
  noise(b, out, t, { type: "highpass", freq: 5000, gain: 0.1, decay: 0.01 });
}

/** The selection moving in a menu (a controller): a soft wooden tick, quieter than a click. */
export function sfxFocus(): void {
  const b = bus;
  if (!b) return;
  const t = b.ctx.currentTime;
  tone(b, placed(b, null, 0.16), t, { freq: 760, to: 620, gain: 0.2, decay: 0.025 });
}

// --- plucked strings (the music uses these too) ---------------------------------------------------

const plucks = new Map<number, AudioBuffer>();
/**
 * A plucked string at `freq` (Karplus-Strong: a burst of noise fed round a
 * delay the length of one wave, softened each pass), made once per pitch.
 */
function pluckBuffer(ctx: AudioContext, freq: number): AudioBuffer {
  const key = Math.round(freq * 10);
  const cached = plucks.get(key);
  if (cached) return cached;
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * 2.2);
  const buf = ctx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);
  const period = Math.max(2, Math.round(sr / freq));
  const ring = new Float32Array(period);
  for (let i = 0; i < period; i++) ring[i] = Math.random() * 2 - 1;
  let idx = 0;
  const damp = 0.996;
  for (let i = 0; i < len; i++) {
    const next = (idx + 1) % period;
    const v = damp * 0.5 * (ring[idx] + ring[next]);
    d[i] = ring[idx];
    ring[idx] = v;
    idx = next;
  }
  plucks.set(key, buf);
  return buf;
}

/** Play a plucked note at time `t`. */
export function pluck(b: Bus, out: AudioNode, t: number, freq: number, gain: number): void {
  const src = b.ctx.createBufferSource();
  src.buffer = pluckBuffer(b.ctx, freq);
  const f = b.ctx.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = Math.min(6000, freq * 6);
  const g = b.ctx.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(out);
  src.start(t);
  src.stop(t + 2.2);
}

/** For the music: the building blocks, on its own bus. */
export const synth = { noise, tone, pluck };
