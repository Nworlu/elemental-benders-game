// The fight's own clock. It runs with real time while the fight is played,
// slower in slow motion (a knockout), and stands still while it is paused, so
// everything timed by it (a stagger, a cooldown, a dodge, an ice wall, the CPU's
// next move) has exactly as long left after a pause as before it.
//
// Everything in the arena reads the time from here, never from performance.now().
// (Menus, the controller and the network keep real time: they go on in a pause.)

/** When the clock was stopped (performance.now() ms), or null while it runs. */
let heldAt: number | null = null;
/** All the time spent stopped so far (ms). */
let skipped = 0;
/** How fast the fight goes (1: real time), and the two clocks when that last changed. */
let rate = 1;
let fightThen = 0;
let playThen = 0;

/** The time played, in ms: real time without the pauses. For what does not slow down with the fight (the camera). */
export function playNow(): number {
  return (heldAt ?? performance.now()) - skipped;
}

/** The time in the fight, in ms. */
export function gameNow(): number {
  return fightThen + (playNow() - playThen) * rate;
}

/** Slow motion: how fast the fight goes from now on (1: real time). */
export function setClockRate(to: number): void {
  if (to === rate) return;
  fightThen = gameNow();
  playThen = playNow();
  rate = to;
}
export function clockRate(): number {
  return rate;
}

/** Stop the clock, or let it run on from where it stopped. */
export function holdClock(hold: boolean): void {
  if (hold === clockHeld()) return;
  if (heldAt === null) heldAt = performance.now();
  else {
    skipped += performance.now() - heldAt;
    heldAt = null;
  }
}

/** The fight is paused. */
export function clockHeld(): boolean {
  return heldAt !== null;
}
