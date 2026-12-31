// How loose cloth moves: a net of points joined by threads (clothNet.ts), each
// with weight and air to push through, drawn towards where the animation has it.
//
// The usual way for games ("position based dynamics", Müller et al. 2007): let
// every point fly free for a moment, then move the points the little it takes
// to put right what must hold: threads keep their length, nothing goes into a
// limb or through the floor, nothing strays too far. What speed is left over is
// what it carries into the next moment. That cannot blow up, however hard a
// fighter is thrown.

import { CLOTH } from "./clothConfig";
import type { ClothNet } from "./clothNet";

/** Where the animation has everything this frame (metres, in the world). */
export type ClothPose = {
  /** Each point of the net. */
  at: Float32Array;
  /** Away from the body at each point (length 1). */
  out: Float32Array;
  /** What was straight down on the upright body at each point (length 1). */
  down: Float32Array;
  /** The limbs: both ends of each (six numbers). */
  limbs: Float32Array;
  /** Each foot: where it is (x, z), how far it is lifted, and a point up its leg (x, z). Five numbers. */
  feet: Float32Array;
  floor: number;
};

/** A pose with room for a net of `nodes` points, `limbs` limbs and two feet. */
export const emptyPose = (nodes: number, limbs: number): ClothPose => ({ at: new Float32Array(nodes * 3), out: new Float32Array(nodes * 3), down: new Float32Array(nodes * 3), limbs: new Float32Array(limbs * 6), feet: new Float32Array(10), floor: 0 });

/** One fighter's loose cloth. `size` is how big the fighter is in the world beside the net it was measured on. */
export class Cloth {
  /** Where each point of the net is now (metres, in the world). */
  readonly x: Float32Array;
  /** How many times a foot has come down so far. */
  footfalls = 0;
  private readonly v: Float32Array;
  private readonly from: Float32Array;
  private readonly was: Float32Array;
  private readonly limbsWas: Float32Array;
  private readonly near: Float32Array;
  private readonly lengths: Float32Array;
  /** Per foot: the highest it has been since it last came down, how high it was last frame, how fast it was falling just before, and how it lately stood. */
  private readonly top = [0, 0];
  private readonly liftWas = [0, 0];
  private readonly fall = [0, 0];
  private readonly ground = [0, 0];
  private started = false;
  private time = 0;

  constructor(private readonly net: ClothNet, private readonly radii: Float32Array, private readonly size = 1) {
    const n = net.free.length;
    this.x = new Float32Array(n * 3);
    this.v = new Float32Array(n * 3);
    this.from = new Float32Array(n * 3);
    this.was = new Float32Array(n * 3);
    this.limbsWas = new Float32Array(radii.length * 6);
    this.near = new Float32Array(n * radii.length);
    this.lengths = new Float32Array(net.lengths.length);
  }

  /** Move on by `dt` seconds to a new pose. */
  move(pose: ClothPose, dt: number): void {
    const { net, x, v, was } = this, n = net.free.length;
    if (!this.started || this.jumped(pose)) {
      this.place(pose);
      this.started = dt > 0; // (until the first moment passes the fighter is still being put in its place)
      return;
    }
    if (dt <= 0) {
      // (nothing passes, as in a hit-stop: it stays as it is on the body)
      for (let k = 0; k < x.length; k++) x[k] += pose.at[k] - was[k];
      return this.keep(pose);
    }
    this.measure(pose);
    this.step(pose, dt);
    const steps = Math.min(CLOTH.mostSteps, Math.max(1, Math.round(dt / CLOTH.step))), h = Math.min(dt / steps, CLOTH.step * 1.5);
    for (let s = 1; s <= steps; s++) this.fly(pose, (s - 1) / steps, s / steps, h);
    for (let i = 0; i < n; i++) if (net.free[i] === 0) for (let k = i * 3; k < i * 3 + 3; k++) { x[k] = pose.at[k]; v[k] = 0; }
    this.keep(pose);
  }

  /** Put it just where the animation has it, at rest. */
  place(pose: ClothPose): void {
    this.x.set(pose.at);
    this.v.fill(0);
    for (let f = 0; f < 2; f++) { this.top[f] = pose.feet[f * 5 + 2]; this.fall[f] = 0; this.ground[f] = pose.feet[f * 5 + 2]; }
    this.keep(pose);
  }

  private keep(pose: ClothPose): void {
    this.was.set(pose.at);
    this.limbsWas.set(pose.limbs);
    for (let f = 0; f < 2; f++) this.liftWas[f] = pose.feet[f * 5 + 2];
  }

  private jumped(pose: ClothPose): boolean {
    return Math.hypot(pose.at[0] - this.was[0], pose.at[1] - this.was[1], pose.at[2] - this.was[2]) > CLOTH.jump;
  }

  /** What this pose allows: a limb may be as near as the animation itself brings it, and a thread as long as the animation pulls it. */
  private measure(pose: ClothPose): void {
    const { net, near, radii, lengths } = this, at = pose.at, limbs = radii.length;
    const reach = (CLOTH.mostStray + CLOTH.margin) * this.size;
    for (let i = 0; i < net.free.length; i++) if (net.free[i] > 0) for (let l = 0; l < limbs; l++) {
      const far = fromLimb(at, i * 3, pose.limbs, l * 6), thick = radii[l] + CLOTH.clear;
      near[i * limbs + l] = far > thick + reach ? 0 : Math.min(thick, far); // (0: it cannot get there this frame)
    }
    for (let t = 0; t < lengths.length; t++) {
      const a = net.threads[t * 2] * 3, b = net.threads[t * 2 + 1] * 3;
      const x = at[a] - at[b], y = at[a + 1] - at[b + 1], z = at[a + 2] - at[b + 2];
      lengths[t] = Math.max(net.lengths[t] * this.size, Math.sqrt(x * x + y * y + z * z));
    }
  }

  /** Each foot that comes down shakes the cloth round its leg. */
  private step(pose: ClothPose, dt: number): void {
    const { net, v } = this, { foot, kick } = CLOTH;
    for (let f = 0; f < 2; f++) {
      const [fx, fz, high, lx, lz] = pose.feet.subarray(f * 5, f * 5 + 5);
      this.ground[f] = Math.min(high, Math.max(-foot.sunk, this.ground[f] + foot.settle * dt));
      const falling = (this.liftWas[f] - high) / dt;
      this.fall[f] = Math.max(falling, this.fall[f] * Math.exp(-dt * 12));
      this.top[f] = Math.max(this.top[f], high);
      // It has come down: it was lifted, it has stopped falling, and it is near the ground.
      if (this.top[f] - high < foot.lift || falling > foot.stops || high > this.ground[f] + foot.near) continue;
      this.top[f] = high;
      this.footfalls++;
      const hard = Math.min(1, Math.max(kick.least, this.fall[f] / kick.full));
      for (let i = 0; i < net.free.length; i++) {
        const o = i * 3, x = this.x[o] - (fx + lx) / 2, z = this.x[o + 2] - (fz + lz) / 2, d = Math.hypot(x, z);
        const much = hard * net.free[i] * Math.max(0, 1 - d / kick.radius);
        if (much === 0) continue;
        v[o] += (x / (d || 1)) * kick.out * much; v[o + 1] += kick.up * much; v[o + 2] += (z / (d || 1)) * kick.out * much;
      }
    }
  }

  private fly(pose: ClothPose, u0: number, u1: number, h: number): void {
    const { net, x, v, was, from, near, lengths, radii, limbsWas } = this, n = net.free.length, limbs = radii.length;
    const { at, out, down } = pose, slow = Math.exp(-CLOTH.drag * h), pull = (2 * Math.PI * CLOTH.swing) ** 2 * h, fall = CLOTH.gravity * h, share = u1 - u0;
    this.time += h;
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      if (net.free[i] === 0) { for (let k = o; k < o + 3; k++) x[k] = was[k] + (at[k] - was[k]) * u1; continue; }
      // Light air: slow gusts that reach one part of the cloth a little after another.
      const p = this.time * 1.7 + net.nodes[o] * 4 + net.nodes[o + 1] * 3, gust = CLOTH.breeze * (0.55 + 0.45 * Math.sin(p * 0.63));
      const wx = gust * Math.sin(p * 0.21 + 1), wy = gust * 0.35 * Math.sin(p * 1.9), wz = gust * Math.cos(p * 0.21 + 1);
      for (let k = 0; k < 3; k++) {
        const moved = at[o + k] - was[o + k], aim = was[o + k] + moved * u1, wind = k === 0 ? wx : k === 1 ? wy : wz;
        x[o + k] += moved * share * CLOTH.carried;
        let s = v[o + k] + (aim - x[o + k]) * pull - down[o + k] * CLOTH.drawnHanging * fall;
        if (k === 1) s -= fall;
        s = wind + (s - wind) * slow;
        from[o + k] = x[o + k];
        x[o + k] += Math.max(-CLOTH.fastest, Math.min(CLOTH.fastest, s)) * h;
      }
    }
    for (let pass = 0; pass < CLOTH.passes; pass++) {
      // (what keeps it from folding is soft: once a step is enough)
      for (let t = 0, last = pass === 0 ? lengths.length : net.taut; t < last; t++) {
        const ia = net.threads[t * 2], ib = net.threads[t * 2 + 1], a = ia * 3, b = ib * 3;
        const dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, over = d - lengths[t];
        const wa = net.free[ia] > 0 ? 1 : 0, wb = net.free[ib] > 0 ? 1 : 0, m = ((over / d) * net.firm[t] * (over > 0 ? 1 : CLOTH.push)) / (wa + wb);
        x[a] += dx * m * wa; x[a + 1] += dy * m * wa; x[a + 2] += dz * m * wa;
        x[b] -= dx * m * wb; x[b + 1] -= dy * m * wb; x[b + 2] -= dz * m * wb;
      }
    }
    for (let i = 0; i < n; i++) {
      if (net.free[i] === 0) continue;
      const o = i * 3;
      // Out of the limbs.
      for (let l = 0; l < limbs; l++) {
        const q = l * 6, need = near[i * limbs + l];
        if (need === 0) continue;
        const ax = limbsWas[q] + (pose.limbs[q] - limbsWas[q]) * u1, ay = limbsWas[q + 1] + (pose.limbs[q + 1] - limbsWas[q + 1]) * u1, az = limbsWas[q + 2] + (pose.limbs[q + 2] - limbsWas[q + 2]) * u1;
        const bx = limbsWas[q + 3] + (pose.limbs[q + 3] - limbsWas[q + 3]) * u1 - ax, by = limbsWas[q + 4] + (pose.limbs[q + 4] - limbsWas[q + 4]) * u1 - ay, bz = limbsWas[q + 5] + (pose.limbs[q + 5] - limbsWas[q + 5]) * u1 - az;
        const px = x[o] - ax, py = x[o + 1] - ay, pz = x[o + 2] - az, t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz || 1)));
        const ex = px - bx * t, ey = py - by * t, ez = pz - bz * t, d = Math.sqrt(ex * ex + ey * ey + ez * ez);
        if (d >= need || d === 0) continue;
        const m = need / d - 1;
        x[o] += ex * m; x[o + 1] += ey * m; x[o + 2] += ez * m;
      }
      // Not into the body behind it, nor too far from where it belongs.
      const ax = was[o] + (at[o] - was[o]) * u1, ay = was[o + 1] + (at[o + 1] - was[o + 1]) * u1, az = was[o + 2] + (at[o + 2] - was[o + 2]) * u1;
      const deep = (x[o] - ax) * out[o] + (x[o + 1] - ay) * out[o + 1] + (x[o + 2] - az) * out[o + 2] + Math.max(CLOTH.inward, net.gap[i] * CLOTH.ofGap) * this.size;
      if (deep < 0) { x[o] -= out[o] * deep; x[o + 1] -= out[o + 1] * deep; x[o + 2] -= out[o + 2] * deep; }
      const sx = x[o] - ax, sy = x[o + 1] - ay, sz = x[o + 2] - az, far = Math.sqrt(sx * sx + sy * sy + sz * sz), most = Math.min(CLOTH.mostStray, net.reach[i] * CLOTH.stray) * this.size;
      if (far > most) { const m = most / far; x[o] = ax + sx * m; x[o + 1] = ay + sy * m; x[o + 2] = az + sz * m; }
      const low = Math.min(pose.floor + CLOTH.clear, ay);
      if (x[o + 1] < low) x[o + 1] = low;
      for (let k = o; k < o + 3; k++) v[k] = (x[k] - from[k]) / h;
    }
  }
}

/** How far a point is from the line along a limb. */
function fromLimb(p: Float32Array, o: number, limbs: Float32Array, q: number): number {
  const bx = limbs[q + 3] - limbs[q], by = limbs[q + 4] - limbs[q + 1], bz = limbs[q + 5] - limbs[q + 2], px = p[o] - limbs[q], py = p[o + 1] - limbs[q + 1], pz = p[o + 2] - limbs[q + 2];
  const t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz || 1)));
  const x = px - bx * t, y = py - by * t, z = pz - bz * t;
  return Math.sqrt(x * x + y * y + z * z); // (Math.hypot is many times slower, and this runs for every point and limb)
}
