// The fight's code (ArenaCanvas: the 3D scene, the physics engine, the effects) is loaded
// apart from the menus. This fetches it; the loading screen and the select screens call it
// early so it is there by the time the fight starts.
export const loadArenaCode = () => import("./ArenaCanvas");
