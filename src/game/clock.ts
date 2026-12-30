// The fight's own clock. It runs with real time while the fight is played and
// stands still while it is paused, so everything timed by it (a stagger, a
// cooldown, a dodge, an ice wall, the CPU's next move) has exactly as long left
// after a pause as before it.
//
// Everything in the arena reads the time from here, never from performance.now().
// (Menus, the controller and the network keep real time: they go on in a pause.)

/** When the clock was stopped (performance.now() ms), or null while it runs. */
let heldAt: number | null = null;
/** All the time spent stopped so far (ms). */
let skipped = 0;

/** The time in the fight, in ms. */
export function gameNow(): number {
  return (heldAt ?? performance.now()) - skipped;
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
