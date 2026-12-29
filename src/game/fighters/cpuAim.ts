/**
 * The pitch a CPU looks at its opponent with, `rise` metres above it: level
 * when they stand on the same ground, up when they are in the air. As for the
 * player's camera (see input.ts), a negative pitch looks up.
 */
export function cpuPitch(rise: number): number {
  return Math.max(-0.7, Math.min(0.2, 0 - rise * 0.16));
}
