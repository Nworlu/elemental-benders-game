/** Has the player asked their computer for less motion? (Then no camera flourishes and nothing rushing across the picture.) */
export function lessMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}
