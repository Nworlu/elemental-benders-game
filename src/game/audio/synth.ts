// What is still made as it plays: the notes of the music, and the menus' small sounds.

import { audio } from "./audio";
import type { Bus } from "./audio";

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
function pluck(b: Bus, out: AudioNode, t: number, freq: number, gain: number): void {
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

/** The building blocks, for the music. */
export const synth = { noise, tone, pluck };

function front(b: Bus, gain: number): GainNode {
  const g = b.ctx.createGain();
  g.gain.value = gain;
  g.connect(b.front);
  return g;
}

/** A rising or falling run of plucked notes: a win, a loss, a level gained. */
export function sfxSting(kind: "win" | "lose" | "level"): void {
  const b = audio();
  if (!b) return;
  const t = b.ctx.currentTime;
  const out = front(b, 0.8);
  const notes = kind === "lose" ? [293.7, 261.6, 220, 196] : kind === "win" ? [293.7, 349.2, 392, 440, 587.3] : [440, 523.3, 587.3, 659.3, 880];
  notes.forEach((f, i) => pluck(b, out, t + i * (kind === "lose" ? 0.22 : 0.11), f, 0.5));
  const send = b.ctx.createGain();
  send.gain.value = 0.5;
  out.connect(send).connect(b.room);
}

/** A menu click. */
export function sfxClick(): void {
  const b = audio();
  if (!b) return;
  const t = b.ctx.currentTime;
  const out = front(b, 0.35);
  tone(b, out, t, { freq: 1500, to: 1100, gain: 0.25, decay: 0.03 });
  noise(b, out, t, { type: "highpass", freq: 5000, gain: 0.1, decay: 0.01 });
}

/** The selection moving in a menu (a controller): a soft wooden tick, quieter than a click. */
export function sfxFocus(): void {
  const b = audio();
  if (b) tone(b, front(b, 0.16), b.ctx.currentTime, { freq: 760, to: 620, gain: 0.2, decay: 0.025 });
}
