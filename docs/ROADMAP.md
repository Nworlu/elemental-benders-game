# Development Roadmap

## Working method

Work in small, testable increments. Each step should end with a visible
result and a manual test. Do not move to the next step until the current
acceptance check passes.

## Decision gates

Some choices shape the code built after them. Make each decision before
the milestone that depends on it, and record the outcome in the listed
document.

| Decision | Options | Decide before | Record in |
| --- | --- | --- | --- |
| Aiming model | **Decided: free aim** (screen-centre crosshair) | Milestone 3 | GDD §8 |
| Dodge input | **Decided: its own key, C** | Milestone 3 | GDD §6 |
| Login method | For example email magic link, an OAuth provider, or guest accounts upgraded later | Milestone 6 | ARCHITECTURE §10 |
| Server hosting | Any host that runs a long-lived Node.js process with WebSockets | Milestone 7 | ARCHITECTURE §2 |
| Final game title | Keep or replace the working title | Any public release | README |

## Milestone 1 --- Project Foundation

**Goal:** A browser page renders a 3D scene with a controllable
placeholder character.

Physics comes before movement. The character moves through its Rapier
body from the start, so the movement code is not rewritten when
collision arrives.

Tasks:

1.  Verify Node.js, npm, and Git.
2.  Create the Next.js TypeScript project.
3.  Run the starter application.
4.  Install Three.js, React Three Fiber, Drei, and Rapier.
5.  Create a client-side game canvas.
6.  Render lighting and a ground plane with a fixed physics collider.
7.  Add a capsule placeholder character with a physics body.
8.  Add a third-person camera.
9.  Add WASD movement through the physics character.
10. Add mouse camera control.
11. Add sprint, and jump with ground detection.
12. Add test obstacles and verify collision.
13. Keep the camera from passing through obstacles.
14. Test on the target desktop browser.

**Exit criteria:** The player can move around a small test scene with a
stable camera and reliable collision.

## Milestone 2 --- Character and Animation

**Goal:** Replace the placeholder with a ready-made animated character.

Tasks:

-   Select a licensed humanoid model.
-   Confirm GLB/GLTF loading.
-   Inspect scale, orientation, rig, and animation clips.
-   Add idle, walk, run, jump, and landing animations where available.
-   Blend movement animations.
-   Add a basic character selection placeholder.

**Exit criteria:** Character model animates correctly while moving and
jumping.

## Milestone 3 --- Combat Foundation

**Goal:** Implement a basic combat loop.

**Before starting:** decide the aiming model and dodge input (see
[Decision gates](#decision-gates)).

Tasks:

-   Set up unit tests for pure game logic.
-   Health and damage rules in `src/game/core/` (see ARCHITECTURE §5).
-   Cooldown system in `src/game/core/`, with unit tests.
-   Target dummy or simple enemy.
-   Basic attack input.
-   Hit detection.
-   Damage and defeat state.
-   Basic HUD.
-   First projectile and impact effect.

**Exit criteria:** Player can attack and defeat a target with visible
feedback.

## Milestone 4 --- Four Elemental Classes

**Goal:** Make each element playable and distinct.

Tasks:

-   Define the data-driven ability schema in `src/game/core/`.
-   Implement two Water abilities.
-   Implement two Earth abilities.
-   Implement two Fire abilities.
-   Implement two Air abilities.
-   Add cooldown indicators.
-   Add element-specific VFX and audio.
-   Test readability and balance.

**Exit criteria:** All four elements can use their two starter abilities
reliably.

## Milestone 5 --- Convergence Valley

**Goal:** Build the first compact explorable region.

Tasks:

-   Select licensed environment assets.
-   Block out paths, landmarks, training area, settlement, and arena.
-   Add collision.
-   Add NPC interaction.
-   Add one simple enemy.
-   Add ambient audio and basic environmental polish.
-   Optimize asset sizes and draw calls.

**Exit criteria:** The area is navigable and supports the intro quest
and combat loop.

## Milestone 6 --- Intro Quest, Accounts, and Saving

**Goal:** Complete one end-to-end story activity and keep progress
between sessions.

**Before starting:** decide the login method (see
[Decision gates](#decision-gates)).

This milestone creates the game server. It handles accounts and saving
now, and Milestone 7 adds multiplayer rooms to the same server, so the
project has one backend and one login system.

Tasks:

-   Quest data model and rules in `src/game/core/`.
-   Dialogue / interaction UI.
-   Quest acceptance.
-   Objective tracking.
-   Quest completion.
-   Create the Node.js TypeScript server package.
-   Move `src/game/core/` into a shared package used by both client and
    server.
-   Add accounts and login.
-   Add MongoDB persistence for characters and quest progress.
-   Grant XP and rewards on the server from quest data; the client never
    sends XP amounts.
-   Save and load character progression.

**Exit criteria:** Player can finish the quest and keep their progress
after reloading and after signing in again in a new session.

## Milestone 7 --- Multiplayer Prototype

**Goal:** Two or more players share a room.

**Before starting:** choose server hosting (see
[Decision gates](#decision-gates)).

Tasks:

-   Add Colyseus to the existing game server.
-   Create a Colyseus room.
-   Connect client to room.
-   Replicate player presence and movement. Each client controls its own
    movement; the server rejects impossible speed and out-of-bounds
    positions.
-   Add server-side combat validation using the shared game rules.
-   Add duel start/end state.
-   Test disconnect and reconnect.

**Exit criteria:** Two separate browser sessions can see each other and
complete a simple server-validated duel.

## Milestone 8 --- Polish and Deployment

**Goal:** Prepare a controlled playtest release.

Tasks:

-   Loading and error states.
-   Audio and visual polish.
-   Browser compatibility checks.
-   Performance profiling.
-   Security review.
-   Asset license audit.
-   Review the working title before any public release.
-   Deploy client and server.
-   Invite testers and gather feedback.

**Exit criteria:** A tester can access the game, complete the MVP loop,
and report no critical blocker.

## Scope protection

If a feature does not help prove movement, combat, the first quest,
progression, or the small multiplayer room, defer it. Do not expand the
map or add more systems while the current milestone is unstable.
