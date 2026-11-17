# Technical Architecture

## 1. Architecture overview

Use a browser client for rendering, input, UI, and immediate visual
feedback. Use a backend for authentication, persistence, room
coordination, and authoritative multiplayer state.

**Important:** The first milestone is client-only. Do not build the full
backend or multiplayer layer before the local game prototype works. The
server arrives in Milestone 6.

The 3D engine is **Three.js only**. Do not mix in a second engine such
as Babylon.js: engines cannot share a scene, materials, or physics, and
a second one roughly doubles the 3D code shipped to the browser.

## 2. Technology stack

### Client

-   Next.js App Router
-   React
-   TypeScript
-   Tailwind CSS for menus and HUD
-   Three.js
-   React Three Fiber
-   React Three Drei
-   `@react-three/rapier` for physics and collision

### Server --- from Milestone 6

-   Node.js + TypeScript: one server for accounts, saving, and
    multiplayer
-   Accounts and saving arrive in Milestone 6; Colyseus rooms are added
    to the same server in Milestone 7
-   Colyseus for authoritative multiplayer rooms
-   WebSockets through the multiplayer framework
-   MongoDB for account and character persistence
-   Redis only if a demonstrated scaling or coordination need appears

The game server needs a host that runs a long-lived Node.js process with
WebSocket support. Serverless function hosting is not suitable for it,
even if the Next.js client is deployed that way. Choose the host before
Milestone 7.

Do not add every dependency at project creation. Install libraries when
the milestone needs them.

## 3. High-level system

``` text
Browser
├── Next.js application shell
├── React UI (menus, HUD, inventory, quest UI)
└── R3F / Three.js game scene
    ├── Input system
    ├── Character controller
    ├── Camera controller
    ├── Physics and collision
    ├── Combat presentation
    └── Asset loading
             │
             │ network messages (later)
             ▼
Node.js game server
├── Authentication / session
├── Colyseus room
├── Movement sanity checks and authoritative combat validation
├── Quest / progression services
└── Persistence layer
             │
             ▼
          MongoDB
```

## 4. Client folder structure

The structure evolves as features arrive; keep responsibilities
separate. As of Milestone 3 (files marked *planned* do not exist yet):

``` text
src/
  app/                  # Next.js routes: layout, page, global CSS
  components/
    ui/                 # HTML overlays: ClickToPlay, CombatHud
  game/
    GameLoader.tsx      # client-only loader for the canvas
    GameCanvas.tsx      # <Canvas>, <Physics>, scene composition
    core/               # shared game rules, unit-tested (see §5)
      health.ts
      cooldowns.ts
      abilities.ts      # ability data (§8)
      projectiles.ts    # aim and flight
      elements.ts
    player/             # Player (physics body, input, actions), PlayerModel,
                        # playerActions (state machine), movement,
                        # locomotion, appearance, playerConfig
    combat/             # CombatSystem (hit resolution), Projectiles,
                        # Effects, DamageNumbers, targets, hudStore
    camera/             # ThirdPersonCamera
    input/              # useGameInput, usePointerLock
    rendering/          # toon shading and outlines, ClothStrip
    world/              # Ground, Lighting, Sky, TestCourse, TrainingDummy
                        # ConvergenceValley (planned, Milestone 5)
    assets/             # assetManifest
    debug.ts            # development-only URL switches
scripts/
  assets/               # asset pipeline (§7)
  dev/                  # development helpers
```

When the server is created in Milestone 6, `core/` moves into a shared
workspace package that both the client and the server import. Decide
the exact repository layout at that point.

## 5. Rendering and simulation rules

-   Use React for application structure and menus.
-   Use React Three Fiber for the scene graph.
-   Use `useFrame` for per-frame updates.
-   Do not call React state setters every frame for position, velocity,
    or camera rotation.
-   Use refs and the physics engine for frequently changing simulation
    values.
-   Use React state for low-frequency UI state such as selected menu,
    health display updates, quest state, and inventory visibility.
-   Keep game logic independent from presentation where practical.

### Shared game rules

Combat, ability, cooldown, and quest rules live in `src/game/core/` as
plain TypeScript functions and types:

-   No imports from React, React Three Fiber, Three.js, or Rapier.
-   Inputs and outputs are plain data, and the current time is passed
    in rather than read from a clock.
-   The client runs these rules for immediate feedback. In multiplayer,
    the server runs the same rules to decide authoritative results.

This keeps Milestone 7 from rewriting the combat code written in
Milestones 3 and 4, and lets the rules be unit-tested without a browser.

### Next.js integration

The game canvas is a client component; WebGL never renders on the
server. This project uses Next.js 16 with `cacheComponents` enabled in
`next.config.ts`. Read the bundled docs in `node_modules/next/dist/docs/`
before deciding how the canvas is loaded.

## 6. Physics and movement

Use Rapier for:

-   Ground detection.
-   Character collision.
-   World obstacle collision.
-   Rigid-body interactions where required.

Add physics before movement. Begin with a simple capsule collider and a
flat ground plane, and move the player through its Rapier body or
character controller rather than moving the mesh directly. This avoids
rewriting movement when collision arrives. Add slope handling, steps,
and advanced movement only after the basic controller works.

## 7. Asset pipeline

-   Prefer `.glb` for bundled models.
-   Use compressed textures and geometry when appropriate.
-   Keep a central asset manifest with paths and metadata.
-   Normalize scale, orientation, and origin/pivot during integration.
-   Verify rig compatibility before relying on animation clips.
-   Test assets in the browser before building gameplay around them.
-   Track asset source, author, license, attribution, and modifications.

`scripts/assets/build-character-assets.mjs` (`npm run assets:characters
-- <raw-dir>`) turns raw downloads into the files under `public/models/`:
it merges character parts onto one skeleton, keeps only the animation
clips the game uses, shrinks textures to 1024 px WebP, and applies
meshopt compression. `src/game/assets/assetManifest.ts` lists the
runtime paths. Models load with drei's `useGLTF(path, false)`: meshopt
is decoded by a decoder bundled with drei, and Draco is off so nothing
is fetched from an external CDN.

## 8. Ability data model

Abilities should be data-driven rather than hard-coded separately for
every element. Ability definitions live with the shared game rules in
`src/game/core/` (see §5).

Example TypeScript shape:

``` ts
export type AbilityDefinition = {
  id: string;
  name: string;
  element: "water" | "earth" | "fire" | "air";
  cooldownMs: number;
  range: number;
  damage: number;
  castTimeMs: number;
  effectType: "projectile" | "shield" | "dash" | "area";
};
```

The values above are illustrative. Balance them through testing. The
client may play responsive effects, but the server must validate
authoritative combat outcomes in multiplayer.

## 9. Multiplayer authority

MVP authority split:

-   **Movement:** each client simulates its own player and sends its
    position and orientation. The server rejects or corrects updates
    that exceed the maximum movement speed or leave the playable bounds.
    Clients interpolate remote players for smoothness.
-   **Combat:** the server decides. Clients send intents (ability id,
    aim direction, timestamp), never damage, hits, or duel results. The
    server checks cooldowns, range, and hits with the shared game rules
    (§5) and broadcasts the result.

Fully server-authoritative movement (server-side physics with client
prediction and reconciliation) is out of scope for the MVP. Revisit it
only if movement cheating becomes a real problem.

Also:

-   Use sequence numbers or timestamps to manage updates.
-   Add rate limits and input validation.
-   Never trust a client-supplied damage amount or duel result.

Start with a small room and low player count. Measure before optimizing.

## 10. Persistence model --- Milestone 6

Login method: not decided yet. Decide it before Milestone 6.

Initial conceptual collections:

-   `users`: identity and account metadata.
-   `characters`: userId, displayName, element, level, xp, health/stats,
    cosmetic selections.
-   `questProgress`: characterId, questId, objective states, completion
    state.
-   `duelResults`: participants, result, timestamp (only if needed for
    MVP).

The server grants XP and rewards from quest data. Clients report quest
events, never XP amounts.

Do not store rapidly changing frame-by-frame positions in MongoDB.
Persist durable progression and account data, not transient simulation
state.

## 11. Security and reliability

-   Keep secrets server-side.
-   Validate all incoming payloads.
-   Add authentication and authorization before exposing persistent
    player data.
-   Prevent clients from choosing their own XP, damage, or rewards.
-   Apply request and message rate limits.
-   Handle reconnects and stale sessions.
-   Log server errors without logging passwords, tokens, or unnecessary
    personal data.

## 12. Testing

-   Unit-test the shared game rules (§5) with a test runner such as
    Vitest, starting in Milestone 3.
-   Test movement, camera, and combat feel manually in the browser; they
    are judged by playing, not by unit tests.
-   In Milestone 7, test server validation by sending invalid intents
    (cooldown not ready, target out of range, forged damage) and
    confirming the server rejects them.
