# MVP Implementation Backlog

This backlog is intentionally ordered. Work top-to-bottom and keep each
task small enough to test. The first unchecked task is the next one.

## Milestone 1 --- Project Foundation

-   [x] M1-01 Create Next.js TypeScript app with npm.
-   [x] M1-02 Run starter app at `localhost:3000`.
-   [x] M1-03 Inspect generated folder structure.
-   [x] M1-04 Install Three.js, R3F, Drei, Rapier, and Three.js types.
-   [x] M1-05 Create a client-side `GameCanvas`.
-   [x] M1-06 Render a scene with a camera and lighting.
-   [x] M1-07 Add a ground plane with a fixed Rapier collider.
-   [x] M1-08 Add a capsule placeholder player with a Rapier body.
-   [x] M1-09 Add third-person camera follow.
-   [x] M1-10 Add WASD movement through the physics character.
-   [x] M1-11 Add mouse camera rotation (pointer lock, with a "click to
    resume" prompt when it is released).
-   [x] M1-12 Add sprint, and jump with ground detection.
-   [x] M1-13 Add test obstacles and verify collision.
-   [x] M1-14 Keep the camera from passing through obstacles.
-   [x] M1-15 Test controls and collision in the browser.

**Milestone acceptance:** A placeholder player can walk, sprint, jump,
and collide with the test environment while the third-person camera
follows correctly.

## Milestone 2 --- Character and Animation

-   [x] M2-01 Find a stylized character asset with a suitable license.
-   [x] M2-02 Record asset source and license.
-   [x] M2-03 Load the character in a test scene (FBX, Mixamo skeleton).
-   [x] M2-04 Validate scale, orientation, materials, and rig.
-   [x] M2-05 Load idle animation.
-   [x] M2-06 Add walk/run animation blending.
-   [x] M2-07 Add jump/landing animation if available.
-   [x] M2-08 Replace placeholder mesh.
-   [ ] M2-09 Faster, more agile movement (developer feedback): run
    6.5 m/s, sprint 10.5 m/s, snappier turning, speed-based camera
    field of view.
-   [ ] M2-10 Elemental martial-arts look (developer feedback): cel
    shading and ink outlines, Peasant outfit with dark hair, one outfit
    colourway per element (`?element=`, `?body=`).
-   [ ] M2-11 A different outfit per element (developer feedback): parts
    of both free outfits mixed per element, plus simulated cloth (sash
    tails, tabard, half-cape, scarf).

**Milestone acceptance:** The ready-made character displays and animates
correctly with controller movement.

## Milestone 3 --- Combat Foundation

-   [ ] M3-01 Decide the aiming model and dodge input; record them in
    the GDD. (Free aim; dodge on C.)
-   [ ] M3-02 Set up a unit test runner for pure game logic. (Vitest;
    `npm test`.)
-   [ ] M3-03 Define health and damage rules in `src/game/core/`.
-   [ ] M3-04 Add cooldown rules in `src/game/core/`, with unit tests.
-   [ ] M3-05 Add a training dummy. (Three, left of the spawn point.)
-   [ ] M3-06 Add basic attack input. (Left mouse: jab/cross combo;
    also Q cast and C dodge, with their animations.)
-   [ ] M3-07 Implement hit detection. (Rapier shape query in front of
    the character; targets found by collider.)
-   [ ] M3-08 Add damage and defeat behavior. (Hit flash, wobble,
    damage numbers, health bars, elemental strike bursts, topple and
    respawn; over-the-shoulder camera so targets stay visible.)
-   [ ] M3-09 Add one projectile ability. (Q: elemental bolt, free-aimed
    through the screen centre, element-coloured, swept per physics step.)
-   [ ] M3-10 Add basic combat HUD. (Crosshair, health and tradition,
    ability bar with keys and cooldown sweeps.)
-   [ ] M3-11 Momentum (developer request: agile, fluid, martial arts):
    velocity with acceleration and friction, fading step-in impulses,
    slerped facing, body lean into acceleration and turns.
-   [ ] M3-12 Animation controller (developer request):
    `src/game/animation/AnimationController.ts` on one AnimationMixer,
    named actions, cross-fades, one-shots that return to movement on
    `finished`, speed-matched run, 0.08 s dodge interrupt.
-   [ ] M3-13 Shift dash (developer request): Shift press dashes in the
    steering direction (holding it continues into a sprint; C still
    evades), with invulnerability for the first half of the evade and
    element-coloured particle trails.
-   [ ] M3-14 Attack flow (developer request): every attack has a
    wind-up, a step-in impulse (a minimum one for earth's planted moves),
    and a recovery that gives speed back and that a dodge can cancel;
    enforced by unit tests over all four kits.
-   [ ] M3-15 Lock-on (developer request): T or wheel click locks on to
    the target nearest the view centre; the camera keeps it in view, the
    body faces it (circle-strafing), dodges become sidesteps, attacks and
    shots go at it; breaks on defeat or distance.
-   [ ] M3-16 Impact feedback (developer request): camera shake (trauma,
    heavier for finishers, shots, and specials) and a 50 ms hit-stop
    that freezes the player, animation, projectiles, effects, and
    targets when an attack lands.
-   [ ] M3-17 Martial-arts motion capture (developer feedback: "it does
    not move like a martial art person"): Rokoko's free Tai Chi, kata,
    and fight recordings retargeted onto the characters and cut into
    each element's stance, four-step form, shot, and special.
-   [ ] M3-18 Fluid combat fixes (developer feedback: kicks not showing,
    feet dragging when attacking on the move, fire lagging, stiff arms):
    strikes synced to recorded strike moments, upper-body moves over
    running legs, freeze frames only on heavy hits, longer kicks.
-   [ ] M3-19 Element materials (developer request: "real materials for
    the elements"): animated cel-style fire, water with foam, dust and
    faceted stone for earth, and wind streaks, on shots, bursts, and
    ribbons.

**Milestone acceptance:** Player can attack, damage, and defeat a target
with clear feedback.

## Milestone 4 --- Elemental Classes

**Started early (2026-11-12):** a first implementation of the element
kits (four-step forms, a shot and a special per element, per-element
evades, procedural martial poses) landed on `milestone-3` from work done
outside the agent's session; the developer chose to keep it. It passes
type-check, lint, tests, and build but has not been play-tested yet, so
the tasks below stay open until it is checked and tuned.

**New direction (2026-11-16, developer reference video):** ranged,
world-shaping bending in a walled arena (see HANDOFF, "Milestone 4
direction"). Tasks below are being done in that form.

-   [ ] M4-01a Arena, pulled-back camera, constructs (rock and ice walls
    on right mouse that persist and break), water surfing on an ice
    ramp.
-   [ ] M4-01b Earth: boulder throw that shatters, a pillar that
    launches the bender.
-   [ ] M4-01c Water: whip arc at range.
-   [ ] M4-01d Fire and air kits built the same way.
-   [ ] M4-01e An opponent that uses these kits at range.
-   [ ] M4-01 Define the shared ability schema in `src/game/core/`.
-   [ ] M4-02 Implement Water starter abilities.
-   [ ] M4-03 Implement Earth starter abilities.
-   [ ] M4-04 Implement Fire starter abilities.
-   [ ] M4-05 Implement Air starter abilities.
-   [ ] M4-06 Add distinct VFX.
-   [ ] M4-07 Add cooldown UI.
-   [ ] M4-08 Playtest and tune values.

**Milestone acceptance:** Each element has two usable, visually distinct
abilities.

## Milestone 5 --- Convergence Valley

-   [ ] M5-01 Select a cohesive, licensed environment asset set.
-   [ ] M5-02 Block out the region layout.
-   [ ] M5-03 Add paths and landmarks.
-   [ ] M5-04 Add training area and arena.
-   [ ] M5-05 Add collision to environment.
-   [ ] M5-06 Add quest NPC.
-   [ ] M5-07 Add one hostile enemy.
-   [ ] M5-08 Profile scene performance.

**Milestone acceptance:** Player can explore the region and encounter
the quest giver and enemy.

## Milestone 6 --- Quest, Accounts, and Saving

-   [ ] M6-01 Define quest data model and rules in `src/game/core/`.
-   [ ] M6-02 Add NPC interaction.
-   [ ] M6-03 Add quest acceptance and objectives.
-   [ ] M6-04 Add quest completion.
-   [ ] M6-05 Decide the login method.
-   [ ] M6-06 Create the Node.js TypeScript game-server package.
-   [ ] M6-07 Move `src/game/core/` into a shared package for client and
    server.
-   [ ] M6-08 Add accounts and login.
-   [ ] M6-09 Add MongoDB persistence for characters and quest progress.
-   [ ] M6-10 Grant quest XP and rewards on the server.
-   [ ] M6-11 Load saved state on return.
-   [ ] M6-12 Test persistence after refresh and in a new signed-in
    session.

**Milestone acceptance:** Player completes the intro quest and retains
character progression.

## Milestone 7 --- Multiplayer

-   [ ] M7-01 Choose server hosting.
-   [ ] M7-02 Add Colyseus to the game server.
-   [ ] M7-03 Create a small room type.
-   [ ] M7-04 Connect browser client.
-   [ ] M7-05 Synchronize player presence and movement; reject
    impossible movement on the server.
-   [ ] M7-06 Add server-authoritative combat actions using the shared
    rules.
-   [ ] M7-07 Add duel lifecycle.
-   [ ] M7-08 Test two separate browser sessions.
-   [ ] M7-09 Test disconnect and reconnect.

**Milestone acceptance:** Two players see each other and complete a
simple server-validated duel.

## Milestone 8 --- Release

-   [ ] M8-01 Add loading and error states.
-   [ ] M8-02 Optimize assets and scene.
-   [ ] M8-03 Test target browsers.
-   [ ] M8-04 Audit licenses and attribution.
-   [ ] M8-05 Review server security and validation.
-   [ ] M8-06 Review the working title before any public release.
-   [ ] M8-07 Deploy client and server.
-   [ ] M8-08 Run a small playtest.
-   [ ] M8-09 Triage feedback and fix critical issues.

**Milestone acceptance:** A tester can access the deployed game and
complete the core MVP loop.
