// The workbench the game's sounds are made on: noise through moving filters, tones
// that glide, struck things that ring, and a way to make each sound as loud to the
// ear as it is meant to be. Plain numbers in, plain samples out: nothing here needs
// a browser, so sounds can be made in the background (bank.ts) and measured in tests.

/** Samples a second. */
export const RATE = 48000;

/** A source of chance that gives the same numbers each time for the same seed (mulberry32), so a sound is the same on every visit. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One value, or several passed through in equal steps over the length of the sound (evenly to the ear: by ratio). */
export type Glide = number | readonly number[];

export function glideAt(g: Glide, k: number): number {
  if (typeof g === "number") return g;
  const x = Math.min(1, Math.max(0, k)) * (g.length - 1), i = Math.min(g.length - 2, Math.floor(x));
  return g.length === 1 ? g[0] : g[i] * Math.pow(g[i + 1] / g[i], x - i);
}

/** How a sound comes and goes (s): it swells over `attack`, stays for `hold`, and has all but died away `decay` later. */
export type Shape = { at?: number; gain: number; attack?: number; hold?: number; decay: number };

export type Noise = Shape & {
  /** The filter: what it lets through, round which frequency (Hz), and how narrowly. */
  pass?: "low" | "band" | "high";
  freq: Glide;
  q?: number;
  /** 0: hissing (white). 1: rushing (pink), as wind and flames. */
  pink?: number;
  /** It wavers this many times a second, by this share: a flame's flutter, the turning of a whirl. */
  flutter?: { hz: number; depth: number };
};

export type Tone = Shape & {
  freq: Glide;
  /** How much of its octaves sound with it: 0 is a pure tone, 1 is rich. */
  rich?: number;
};

export type Struck = {
  at?: number;
  gain: number;
  /** The lowest note of the thing struck (Hz), and the others as multiples of it. */
  hz: number;
  ratios: readonly number[];
  /** How long the lowest rings (s); the higher ones die sooner. */
  decay: number;
  /** How much duller each higher note is (0: all as loud). */
  dull?: number;
  /** Each note is off by up to this share, so no two strikes are alike. */
  loose?: number;
};

const TAU = Math.PI * 2;
/** ln(1000): "died away" is 60 dB down. */
const DIED = 6.9;

/** One sound being made. */
export class Sketch {
  readonly out: Float32Array;

  constructor(readonly seconds: number, readonly rnd: () => number) {
    this.out = new Float32Array(Math.ceil(seconds * RATE));
  }

  /** A number between `a` and `b`. */
  between(a: number, b: number): number { return a + (b - a) * this.rnd(); }

  /** Rushing, hissing, rumbling: noise through a filter that can move. */
  noise(o: Noise): this {
    const { out, rnd } = this, attack = o.attack ?? 0.002, hold = o.hold ?? 0, from = Math.round((o.at ?? 0) * RATE);
    const n = Math.min(out.length - from, Math.round((attack + hold + o.decay * 1.15) * RATE)), q = 1 / (o.q ?? 0.8), pink = o.pink ?? 0;
    let low = 0, band = 0, g = 0, a1 = 0, a2 = 0, a3 = 0, p0 = 0, p1 = 0, p2 = 0;
    const wave = o.flutter ? rnd() * TAU : 0;
    for (let i = 0; i < n; i++) {
      if ((i & 31) === 0) {
        g = Math.tan(Math.PI * Math.min(0.45, Math.max(15, glideAt(o.freq, i / n)) / RATE));
        a1 = 1 / (1 + g * (g + q)); a2 = g * a1; a3 = g * a2;
      }
      const white = rnd() * 2 - 1;
      p0 = 0.99765 * p0 + white * 0.099046; p1 = 0.963 * p1 + white * 0.2965164; p2 = 0.57 * p2 + white * 1.0526913;
      const x = white + pink * ((p0 + p1 + p2 + white * 0.1848) * 0.45 - white);
      const v3 = x - low, v1 = a1 * band + a2 * v3, v2 = low + a2 * band + a3 * v3;
      band = 2 * v1 - band; low = 2 * v2 - low;
      const heard = o.pass === "low" ? v2 : o.pass === "high" ? x - q * v1 - v2 : v1 * q;
      const waver = o.flutter ? 1 - o.flutter.depth * (0.5 + 0.5 * Math.sin(wave + (i / RATE) * o.flutter.hz * TAU)) : 1;
      if (from + i >= 0) out[from + i] += heard * o.gain * shapeAt(i / RATE, attack, hold, o.decay) * waver;
    }
    return this;
  }

  /** A tone that can glide: a thump falls, a bubble rises. */
  tone(o: Tone): this {
    const { out } = this, attack = o.attack ?? 0.002, hold = o.hold ?? 0, from = Math.round((o.at ?? 0) * RATE);
    const n = Math.min(out.length - from, Math.round((attack + hold + o.decay * 1.15) * RATE)), rich = o.rich ?? 0;
    let turn = 0;
    for (let i = 0; i < n; i++) {
      // (a glide in pitch is quickest at first, as when a drum's skin settles)
      turn += (TAU * glideAt(o.freq, 1 - Math.pow(1 - i / n, 2))) / RATE;
      const v = Math.sin(turn) + (rich ? rich * (0.5 * Math.sin(2 * turn) + 0.33 * Math.sin(3 * turn) + 0.2 * Math.sin(5 * turn)) : 0);
      out[from + i] += v * o.gain * shapeAt(i / RATE, attack, hold, o.decay);
    }
    return this;
  }

  /** Something struck, ringing with its own notes: stone, wood, ice, metal. */
  struck(o: Struck): this {
    const { out } = this, from = Math.round((o.at ?? 0) * RATE), loose = o.loose ?? 0.03;
    for (const r of o.ratios) {
      const hz = o.hz * r * (1 + (this.rnd() * 2 - 1) * loose), decay = o.decay / Math.pow(r / o.ratios[0], 0.7);
      if (hz > RATE * 0.45) continue;
      const w = (TAU * hz) / RATE, fall = Math.exp(-DIED / (decay * RATE)), n = Math.min(out.length - from, Math.round(decay * 1.15 * RATE));
      const c = Math.cos(w) * fall, s = Math.sin(w) * fall, gain = (o.gain / Math.pow(r / o.ratios[0], o.dull ?? 0.6)) * this.between(0.7, 1);
      let x = 0, y = gain;
      for (let i = 0; i < n; i++) { out[from + i] += x; const t = x * c + y * s; y = y * c - x * s; x = t; }
    }
    return this;
  }

  /** Many small sounds one after another: crackling, rubble, bubbles. `early`: over 1 crowds them toward the start. */
  scatter(n: number, from: number, to: number, early: number, one: (at: number, k: number) => void): this {
    for (let i = 0; i < n; i++) {
      const k = Math.pow((i + this.rnd()) / n, early);
      one(from + (to - from) * k, k);
    }
    return this;
  }

  /** Drive it harder than it can go: the loudest parts are squashed, which the ear takes for force. */
  drive(by: number): this {
    const { out } = this;
    let peak = 1e-9;
    for (const v of out) peak = Math.max(peak, Math.abs(v));
    for (let i = 0; i < out.length; i++) out[i] = Math.tanh((out[i] / peak) * by);
    return this;
  }
}

function shapeAt(t: number, attack: number, hold: number, decay: number): number {
  if (t < attack) { const k = t / attack; return k * k; }
  return t < attack + hold ? 1 : Math.exp((-DIED * (t - attack - hold)) / decay);
}

// --- loudness -----------------------------------------------------------------------------

/** The stretch of a sound its loudness is taken from (s): about as long as the ear needs to judge one. */
const HEARD = 0.125;

/** How loud a sound is to the ear at its loudest (dB; 0 is as loud as can be): weighed as broadcasters do (ITU-R BS.1770). */
export function loudness(x: Float32Array): number {
  // (the two filters of the standard, at 48,000 samples a second: a lift to the highs, a cut of the lowest lows)
  const once = biquad(x, 1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585);
  const y = biquad(once, 1, -2, 1, -1.99004745483398, 0.99007225036621);
  const span = Math.min(y.length, Math.round(HEARD * RATE));
  let sum = 0, most = 0;
  for (let i = 0; i < y.length; i++) {
    sum += y[i] * y[i];
    if (i >= span) sum -= y[i - span] * y[i - span];
    if (sum > most) most = sum;
  }
  return -0.691 + 10 * Math.log10(Math.max(1e-12, most / Math.round(HEARD * RATE)));
}

function biquad(x: Float32Array, b0: number, b1: number, b2: number, a1: number, a2: number): Float32Array {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}

/** The highest a sample may stand: past it, it is bent over smoothly instead of being cut off. */
export const CEILING = 0.96;

/** Make a sound this loud (dB, see `loudness`), without its peaks ever being cut off; and end it in silence (unless it goes `round`). */
export function finish(x: Float32Array, loud: number, round = false): Float32Array {
  // (bending the peaks over makes it a little quieter, so it is weighed again)
  for (let pass = 0; pass < 3; pass++) {
    const k = Math.pow(10, (loud - loudness(x)) / 20);
    for (let i = 0; i < x.length; i++) x[i] = bend(x[i] * k);
  }
  if (round) return x;
  const tail = Math.min(x.length, Math.round(0.008 * RATE));
  for (let i = 0; i < tail; i++) x[x.length - 1 - i] *= i / tail;
  return x;
}
const KNEE = 0.7;
function bend(v: number): number {
  const a = Math.abs(v);
  return a <= KNEE ? v : Math.sign(v) * (KNEE + (CEILING - KNEE) * Math.tanh((a - KNEE) / (CEILING - KNEE)));
}

/** Join the end of a sound to its start, so it can go round without a seam: the last `over` seconds melt into the first. */
export function looped(x: Float32Array, over: number): Float32Array {
  const n = Math.round(over * RATE), len = x.length - n, y = x.slice(0, len);
  for (let i = 0; i < n; i++) {
    const k = (i / n) * (Math.PI / 2);
    y[i] = x[i] * Math.sin(k) + x[len + i] * Math.cos(k);
  }
  return y;
}
