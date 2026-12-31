// The mixing desk. Every sound goes through here, on its way to one of two sliders:
//
//   blows, steps, big moves ─ world ┐
//   swings, things that go on ─ air ┤ (softened by a hard blow)
//   the arena itself ─────── scene ┤ (softened by a hard blow)
//   what the room gives back ─ room ┴─ hold ─ muffle ─┐
//   drums, gong, menus, a big move gathering ─ front ─┴─ SOUND slider ─┐
//   music ─ its own hall ─ (softened by a hard blow) ─── MUSIC slider ─┴─ limiter
//
// "hold" is silent while the fight is paused; "muffle" closes as the fight goes into
// slow motion, and everything on the world's side slows down with it. Sounds in the
// world fall away with distance from the camera and pan left or right of it (see
// setListener, called by the camera). The sounds themselves are in bank.ts.
//
// The browser only lets sound start after the player has clicked or pressed a key, so
// the desk is set up on the first one.

import { useSyncExternalStore } from "react";
import { takeOf } from "./bank";
import { RATE } from "./dsp";
import { RECIPES } from "./recipes";
import type { SoundName } from "./recipes";

/** How it is all balanced. */
export const MIX = {
  /** What a slider at its first setting comes to, over its square (so both begin where they are meant to be heard). */
  sound: 0.92, music: 2.3,
  /** No two playings of a sound are alike: up to this much off its pitch (semitones) and its loudness (dB). */
  vary: { pitch: 0.9, loud: 1.6 },
  /** The same sound does not start twice within this (s): it would only be louder. */
  again: 0.024,
  /** At most this many at once; the oldest gives way. */
  voices: 44,
  /** Heard in full from this near (m); half as loud this much further on; dulled past `dull`. */
  near: 4, half: 10, dull: 11,
  /** The end of the line: nothing gets past this (dB). A net, not a part of the sound. */
  limit: { at: -6, ratio: 12, attack: 0.002, release: 0.12 },
} as const;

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

/** A slider (0 to 1) as loudness: squared, so all of its travel can be heard; 0 is silence. */
export function sliderGain(v: number): number {
  return clamp01(v) * clamp01(v);
}
/** Decibels as a factor. */
export const dB = (db: number) => Math.pow(10, db / 20);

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
    bus.sfx.gain.setTargetAtTime(sliderGain(volumes.sfx) * MIX.sound, bus.ctx.currentTime, 0.05);
    bus.music.gain.setTargetAtTime(sliderGain(volumes.music) * MIX.music, bus.ctx.currentTime, 0.05);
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

// --- the desk --------------------------------------------------------------------------

/** Where a sound goes in: see the plan at the top. */
export type Via = "world" | "air" | "scene" | "front";
export type Bus = {
  ctx: AudioContext;
  /** The two sliders. */
  sfx: GainNode; music: GainNode;
  /** The ways in. */
  world: GainNode; air: GainNode; scene: GainNode; front: GainNode;
  /** Into the echo of the arena, and into the music's own hall. */
  room: ConvolverNode; echo: GainNode; hall: ConvolverNode;
  /** The music, before its slider: what a hard blow softens. */
  score: GainNode;
  hold: GainNode; muffle: BiquadFilterNode;
  /** Two seconds of noise, for what is still made as it plays (synth.ts). */
  noise: AudioBuffer;
};
let bus: Bus | null = null;
const readyFns: (() => void)[] = [];

/** The desk, once the browser allows sound (null before). */
export function audio(): Bus | null {
  return bus;
}

/** Run `fn` as soon as sound can play (now, if it already can). */
export function whenAudioReady(fn: () => void): void {
  if (bus) fn();
  else readyFns.push(fn);
}

function setUp(ctx: AudioContext): Bus {
  const gain = (to: AudioNode, value = 1) => {
    const g = ctx.createGain();
    g.gain.value = value;
    g.connect(to);
    return g;
  };
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = MIX.limit.at;
  limiter.knee.value = 2;
  limiter.ratio.value = MIX.limit.ratio;
  limiter.attack.value = MIX.limit.attack;
  limiter.release.value = MIX.limit.release;
  // (the browser's compressor turns itself up by 0.6 of what it would take off the loudest sound: undone here)
  limiter.connect(gain(ctx.destination, dB(0.6 * MIX.limit.at * (1 - 1 / MIX.limit.ratio))));

  const sfx = gain(limiter, sliderGain(volumes.sfx) * MIX.sound);
  const music = gain(limiter, sliderGain(volumes.music) * MIX.music);
  const muffle = ctx.createBiquadFilter();
  muffle.type = "lowpass";
  muffle.frequency.value = PACE.open;
  muffle.Q.value = 0.5;
  muffle.connect(sfx);
  const hold = gain(muffle);
  const room = ctx.createConvolver();
  room.normalize = false;
  const echo = gain(hold, 0);
  room.connect(echo);
  // The music's hall: its echo goes to the music's own slider.
  const score = gain(music);
  const hall = ctx.createConvolver();
  hall.buffer = hallEcho(ctx, 2.6, 2.2);
  hall.connect(gain(score, 0.35));
  return { ctx, sfx, music, world: gain(hold), air: gain(hold), scene: gain(hold), front: gain(sfx), room, echo, hall, score, hold, muffle, noise: noiseBuffer(ctx) };
}

/** Start sound on the player's first click or key (call once, in the browser). */
export function unlockAudioOnGesture(): () => void {
  const start = () => {
    if (!bus) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      let ctx: AudioContext;
      try {
        ctx = new Ctx({ sampleRate: RATE }); // (what the sounds are made at)
      } catch {
        ctx = new Ctx();
      }
      bus = setUp(ctx);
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
function hallEcho(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
  const n = Math.floor(ctx.sampleRate * seconds);
  const b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay);
  }
  return b;
}

/** The echo of the arena being fought in, and how much of it there is. */
export function setRoom(sound: AudioBuffer, much: number): void {
  const b = bus;
  if (!b) return;
  // (an echo has to be at the desk's own rate, which a few browsers choose for themselves)
  let fits = sound;
  if (sound.sampleRate !== b.ctx.sampleRate) {
    const by = sound.sampleRate / b.ctx.sampleRate;
    fits = b.ctx.createBuffer(sound.numberOfChannels, Math.floor(sound.length / by), b.ctx.sampleRate);
    for (let c = 0; c < sound.numberOfChannels; c++) {
      const from = sound.getChannelData(c), to = fits.getChannelData(c);
      for (let i = 0; i < to.length; i++) to[i] = (from[Math.floor(i * by)] ?? 0) * by;
    }
  }
  b.room.buffer = fits;
  b.echo.gain.setTargetAtTime(much, b.ctx.currentTime, 0.05);
}

// --- where the ears are --------------------------------------------------------------------

export type Where = { x: number; z: number } | null | undefined;
type Ear = { x: number; z: number; rightX: number; rightZ: number };
const ear: Ear = { x: 0, z: 0, rightX: 1, rightZ: 0 };
/** The camera's place and facing (the camera calls this every frame). */
export function setListener(x: number, z: number, yaw: number): void {
  ear.x = x;
  ear.z = z;
  // (yaw 0 looks down -Z; the camera's right is then +X)
  ear.rightX = Math.cos(yaw);
  ear.rightZ = -Math.sin(yaw);
}

/** A sound at `at` as heard from `e`: how loud, how far left (-1) or right (1), and what is left of its high notes (Hz; none lost: 0). */
export function heardFrom(e: Ear, at: Where): { gain: number; pan: number; dull: number } {
  if (!at) return { gain: 1, pan: 0, dull: 0 };
  const dx = at.x - e.x, dz = at.z - e.z;
  const d = Math.hypot(dx, dz);
  return {
    gain: 1 / (1 + Math.max(0, d - MIX.near) / MIX.half),
    pan: d > 0.5 ? Math.max(-0.8, Math.min(0.8, (dx * e.rightX + dz * e.rightZ) / d)) : 0,
    dull: d > MIX.dull ? Math.max(2200, 16000 * (MIX.dull / d) ** 2) : 0,
  };
}

// --- playing ---------------------------------------------------------------------------------

type Voice = { src: AudioBufferSourceNode; gain: GainNode; /** (a sound with two sides of its own has none) */ pan?: StereoPannerNode; via: Via; speed: number };
const voices = new Set<Voice>();
const lastStart = new Map<SoundName, number>();

export type Playing = {
  at?: Where;
  /** How loud (1: as it is made) and how high (1: as it is made). */
  gain?: number; pitch?: number;
  /** In so many seconds. */
  delay?: number;
  via?: Via;
  /** How much of it the room gives back (none said: as the sound itself says). */
  echo?: number;
};

/** Play one of the fight's sounds (see recipes.ts), if it is ready. */
export function play(name: SoundName, o: Playing = {}): void {
  const b = bus;
  if (!b || b.ctx.state !== "running") return;
  const t = b.ctx.currentTime + Math.max(0, o.delay ?? 0);
  if (Math.abs(t - (lastStart.get(name) ?? -1)) < MIX.again) return;
  const sound = takeOf(name);
  if (!sound) return;
  lastStart.set(name, t);
  const off = () => Math.random() * 2 - 1;
  playBuffer(sound, {
    ...o,
    gain: (o.gain ?? 1) * dB(off() * MIX.vary.loud),
    pitch: (o.pitch ?? 1) * Math.pow(2, (off() * MIX.vary.pitch) / 12),
    echo: o.echo ?? RECIPES[name].echo ?? 0,
  });
}

/** Play a sound as it is. */
export function playBuffer(sound: AudioBuffer, o: Playing & { loop?: boolean } = {}): Voice | null {
  const b = bus;
  if (!b) return null;
  if (voices.size >= MIX.voices) for (const v of voices) if (!v.src.loop) { stopVoice(v, 0.03); break; }
  const via = o.via ?? "world";
  const heard = heardFrom(ear, o.at);
  const src = b.ctx.createBufferSource();
  src.buffer = sound;
  src.loop = o.loop ?? false;
  const v: Voice = { src, gain: b.ctx.createGain(), via, speed: o.pitch ?? 1 };
  src.playbackRate.value = speedOf(v);
  v.gain.gain.value = (o.gain ?? 1) * heard.gain;
  let from: AudioNode = src;
  if (heard.dull) {
    const f = b.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = heard.dull;
    f.Q.value = 0.5;
    from = from.connect(f);
  }
  from.connect(v.gain);
  if (sound.numberOfChannels === 1) {
    const p = b.ctx.createStereoPanner();
    p.pan.value = heard.pan;
    v.pan = p;
    v.gain.connect(p).connect(b[via]);
  } else v.gain.connect(b[via]);
  if (o.echo) {
    const send = b.ctx.createGain();
    // (from further off, more of what is heard is the room)
    send.gain.value = o.echo / Math.sqrt(heard.gain);
    v.gain.connect(send).connect(b.room);
  }
  voices.add(v);
  src.onended = () => { voices.delete(v); v.gain.disconnect(); };
  src.start(b.ctx.currentTime + Math.max(0, o.delay ?? 0));
  return v;
}

function stopVoice(v: Voice, over: number): void {
  const b = bus;
  if (!b) return;
  voices.delete(v);
  const t = b.ctx.currentTime;
  v.gain.gain.cancelScheduledValues(t);
  v.gain.gain.setTargetAtTime(0, t, over / 3);
  v.src.playbackRate.value ||= 0.5; // (one held still by a pause would never end)
  try {
    v.src.stop(t + over);
  } catch {
    // it had ended
  }
}

// --- what goes on for a while ---------------------------------------------------------------------

type Sustained = { voice: Voice; fresh: boolean };
const going = new Map<string, Sustained>();
/**
 * Keep a sound going, this frame, for whatever `key` names: a fire held in the hands, a
 * shield up. Say so every frame; the first frame nobody does, it dies away (tend()).
 */
export function sustain(key: string, name: SoundName, at: Where, level: number, pitch = 1): void {
  const b = bus;
  if (!b || b.ctx.state !== "running" || level <= 0) return;
  const t = b.ctx.currentTime;
  const heard = heardFrom(ear, at);
  let s = going.get(key);
  if (!s) {
    const sound = takeOf(name);
    const voice = sound && playBuffer(sound, { via: "air", loop: true, gain: 0, at });
    if (!voice) return;
    voice.gain.gain.setValueAtTime(0, t);
    s = { voice, fresh: true };
    going.set(key, s);
  }
  s.fresh = true;
  s.voice.gain.gain.setTargetAtTime(level * heard.gain, t, 0.05);
  s.voice.pan?.pan.setTargetAtTime(heard.pan, t, 0.05);
  if (Math.abs(pitch - s.voice.speed) > 0.01) {
    s.voice.speed = pitch;
    s.voice.src.playbackRate.setTargetAtTime(speedOf(s.voice), t, 0.05);
  }
}
/** Once a frame, after everything that goes on has said so: let the rest die away. */
export function tend(): void {
  for (const [key, s] of going) {
    if (!s.fresh) { stopVoice(s.voice, 0.3); going.delete(key); }
    s.fresh = false;
  }
}

// --- slow motion, hard blows, the pause -------------------------------------------------------------

/** Slow motion: how far shut the muffle is, and how much slower sounds go, when the fight all but stops. */
export const PACE = { open: 20000, shut: 520, slowest: 0.5, after: 0.055 } as const;
/** What is heard of the world when the fight goes this fast (1: real time). */
export function paceOf(rate: number): { cut: number; speed: number } {
  const k = Math.sqrt(clamp01(rate));
  return { cut: PACE.shut * Math.pow(PACE.open / PACE.shut, k), speed: PACE.slowest + (1 - PACE.slowest) * k };
}
let paceNow = 1;
let held = false;
function speedOf(v: Voice): number {
  return v.via === "front" ? v.speed : held ? 0 : v.speed * paceOf(paceNow).speed;
}

/** How fast the fight goes now (every frame). */
export function setPace(rate: number): void {
  const b = bus;
  if (!b || Math.abs(rate - paceNow) < 0.004) return;
  const slower = rate < paceNow;
  paceNow = rate;
  // (a blow that stops the fight is heard whole before the world closes over it)
  const t = b.ctx.currentTime + (slower ? PACE.after : 0);
  const to = paceOf(rate);
  b.muffle.frequency.cancelScheduledValues(b.ctx.currentTime);
  b.muffle.frequency.setTargetAtTime(to.cut, t, slower ? 0.03 : 0.08);
  if (!held) for (const v of voices) if (v.via !== "front") v.src.playbackRate.setTargetAtTime(speedOf(v), t, 0.03);
}

let dipped = { to: 1, until: 0 };
/** A hard blow: the music and the arena drop by `db` for `holdMs`, then come back over `backMs`, so that the blow has the room to itself. */
export function dip(db: number, holdMs: number, backMs: number): void {
  const b = bus;
  if (!b) return;
  const t = b.ctx.currentTime;
  // (a lighter blow never brings the music back early from a harder one)
  const to = t < dipped.until ? Math.min(dipped.to, dB(-db)) : dB(-db);
  const until = Math.max(t < dipped.until ? dipped.until : 0, t + holdMs / 1000);
  dipped = { to, until };
  for (const [node, much] of [[b.score, 1], [b.scene, 1], [b.air, 0.5]] as const) {
    node.gain.cancelScheduledValues(t);
    node.gain.setTargetAtTime(Math.pow(to, much), t, 0.008);
    node.gain.setTargetAtTime(1, until, backMs / 3000);
  }
}

/** The fight is paused, or goes on: the world stops where it was, mid-sound, and carries on from there. */
export function holdWorld(on: boolean): void {
  const b = bus;
  if (!b || on === held) return;
  held = on;
  const t = b.ctx.currentTime;
  b.hold.gain.cancelScheduledValues(t);
  b.hold.gain.setTargetAtTime(on ? 0 : 1, t, on ? 0.012 : 0.03);
  for (const v of voices) {
    if (v.via === "front") continue;
    v.src.playbackRate.cancelScheduledValues(t);
    v.src.playbackRate.setValueAtTime(speedOf(v), on ? t + 0.05 : t);
  }
}

/** The fight is over and left: stop all of its sounds. */
export function clearWorld(): void {
  for (const v of [...voices]) if (v.via !== "front") stopVoice(v, 0.4);
  going.clear();
  holdWorld(false);
  setPace(1);
}

/** How many sounds are playing (for tests and the curious). */
export function voicesNow(): number {
  return voices.size;
}
