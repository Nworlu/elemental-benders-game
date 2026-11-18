# Handoff

Read this first when resuming work. It records where the project stands,
what to do next, and the decisions and traps that are not obvious from the
code. **Update it in the same commit as the change it describes.**

**Last updated:** 2026-11-17 --- Milestones 1 and 2 built on branch
`milestone-1`: a Rapier-driven third-person controller with the animated
Kael character.

## Where things stand

| Milestone | State |
| --- | --- |
| 1 --- Project Foundation | Built and played in the browser. Awaiting the developer's go-ahead to merge into `main`. |
| 2 --- Character and Animation | Kael is loaded and animated (idle, run and sprint, jump, fall, land). Awaiting the developer's check. |
| 3 --- Combat Foundation | In progress, uncommitted: Kael's full fire kit (directional combo chains, tiger chain ending in the Great Circle, air chain, rapid flame shots with a homing great flame, Rising Phoenix, Ember Jet and Jet Strike, fire flight, Ashen Tempest ultimate, landing roll), flame-particle effects, training dummies, kit-driven HUD, 50 unit tests. **The kit system is connected**: combat, the model's animation loading, the HUD and the player all read the active kit (`core/kit.ts`, `data/`); characters can be loaded from JSON at runtime (see FIGHTING_STYLES.md). Needs the developer's play-test. |

**Next steps:**

1.  The developer plays through the Milestone 1 and 2 checks (below) and
    approves, then `milestone-1` merges into `main`.
2.  Milestone 3 (combat foundation) starts, beginning with the two decision
    gates in [ROADMAP.md](ROADMAP.md): aiming model and dodge input.
3.  The other characters (Aera, Toren, Lian) follow the pipeline in
    [ASSET_WORKFLOW.md](ASSET_WORKFLOW.md) §5 when they are needed.

## What works in the browser

Open `http://localhost:3000` (or 3001 if 3000 is taken), click to play.

-   WASD move, Shift sprint, Space jump (only from the ground), mouse look
    (pointer lock; Esc releases it and a "Click to play" prompt returns).
-   Third-person camera that pulls in when a wall is behind the player.
-   A test course of five blocks (low step, tall wall, long barrier, very
    low step, pillar) and a 100 m ground.
-   Kael plays idle when still, run when moving (faster playback at sprint
    speed), jump while rising, fall while descending, and a short landing.

## Code map

```text
src/app/                 Next.js layout and page (page renders <GameLoader />)
src/components/ui/       TitleScreen, CharacterSelect, MatchHud, PauseOverlay, CombatHud, Controls
src/game/
  GameLoader.tsx         client-only loader (dynamic import, ssr: false)
  GameCanvas.tsx         the screens, and the arena <Canvas> (lights, <Physics>, fighters)
  match/                 matchStore (screens, setup, rounds, timer, K.O.), difficulty, roster
  fighters/fighter.ts    a Fighter (kit, combat, input, body, health) and bindFighter()
  fighters/CpuBrain.tsx  the CPU: drives its fighter's input like a player would
  fighters/FighterRig.tsx  one fighter in the scene: Player + CombatSystem (+ brain, ground ring)
  combat/                CombatSystem, effects (fire/water/earth), targets, hit events
  input/input.ts         humanInput (keyboard and mouse) and per-fighter input objects
  player/Player.tsx      Rapier capsule body, movement, knockback, the K.O. fall
  player/PlayerModel.tsx loads the fighter's model and clips, picks the clip to play
  camera/ThirdPersonCamera.tsx  follows the human fighter
  world/arenas.ts        the arenas: sky, fog, light, spawns, water sources
  world/                 Arena (Convergence Ring), FrozenLake, CliffTemple, EmberCaldera, arenaKit
public/models/<name>/*.fbx            the characters (Mixamo skeleton)
public/portraits/*.jpg                select-screen portraits, cropped from public/images
assets-src/                           source assets (git-ignored)
```

### Two fighters, one set of combat code

The combat, movement and animation code reads module-level "current fighter"
bindings: `combat`, `playerState`, `input`, `playerBody`, `getKit()`, and the
look and owner in effectsState. Every per-fighter frame (Player, PlayerModel,
CombatSystem) starts with `bindFighter(f)`, which points them all at that
fighter's own objects. Rules that follow from this:

-   Code outside a fighter's frame (HUD, camera, effects drawing) must use a
    fighter explicitly (`humanFighter()`, `allFighters()`), never the bindings.
-   Particles and projectiles store their element (`elem`) and owner when
    spawned. Each CombatSystem moves only its own projectiles and waves.
-   `allTargets()` skips the current fighter's own target. `onHit` returns
    false for a dodge (invulnerable), and callers then show no damage.
-   A CPU fighter never reads the camera; `aimPoint` aims at its opponent.

## Decisions and traps

-   **Next.js here has breaking changes.** `AGENTS.md` says to read
    `node_modules/next/dist/docs/` before writing code. The canvas is a
    client component loaded with `dynamic(..., { ssr: false })` from
    another client component (`GameLoader`), as the lazy-loading guide
    describes. The project uses `src/` (`tsconfig` alias `@/*` maps to
    `./src/*`).
-   **Physics first.** The character moves through its Rapier body from the
    start. Movement values: walk 6.5 m/s, sprint 10.5 m/s, jump 1.2 m,
    gravity -20 m/s^2.
-   **One rig per character, no retargeting.** Kael's model and clips all
    come from one Mixamo session, so bone names, rest pose and scale
    match exactly. An earlier attempt mixed a Meshy rig with Mixamo clips;
    the bones pointed in different directions (up to about 170 degrees at
    the shoulders) and the body twisted. Do not mix rigs.
-   **Place the model from the animated pose.** Kael's rest pose is centred
    on the hips (feet at about -46 units), but the animation stands on the
    ground (hips at about 51). `PlayerModel` therefore measures the bounding
    box from the idle clip's first frame to size the model and place its
    feet on the capsule.
-   **Physics owns the jump height.** For the jump, fall and land clips the
    hips are clamped to the standing height (`clips.ts`), so the clip's own
    rise does not stack on the physics jump. The jump clip starts at its
    push-off and is sped up to fit the physics rise time (`jumpWindow`).
-   **Hips are pinned horizontally** in every clip; the physics body does
    the moving. Clips keep only rotations plus the hips position.
-   **The model faces +Z.** The player group starts turned to face -Z, away
    from the camera.
-   **FBX is loaded as it is** (7 MB character, about 1.7 MB of clips). It
    can be converted to a compressed GLB later.
-   **Meshy credits cost money.** Ask before spending. Kael used 15
    credits (smart topology, `meshy-t2.5`).
-   Skinned-mesh warning "more than 4 skinning weights": harmless, the
    loader drops the extras.

## Known gaps and follow-ups

-   The walk clip is loaded but unused (6.5 m/s is a jog).
-   Hands are simplified (one finger chain per hand) because the Mixamo
    "fewer fingers" rig was used; fine at gameplay distance.
-   No combat, enemies, HUD, audio, accounts, saving or multiplayer yet.
-   The root `README.md` is still the create-next-app default.
-   Check Meshy and Mixamo terms before any public release.

## Open decisions

See the decision gates in [ROADMAP.md](ROADMAP.md): aiming model and dodge
input (before Milestone 3), login method (before Milestone 6), server
hosting (before Milestone 7), and the final title (before any public
release).
