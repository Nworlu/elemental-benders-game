# Elemental Benders

**Project type:** Browser-based 3D elemental action-adventure RPG\
**Initial platform:** Desktop web browsers\
**Development model:** Solo developer, AI-assisted\
**Current milestone:** Milestone 1 --- Project Foundation

Elemental Benders is an original fantasy game about mastering elemental
abilities, exploring a shared world, completing quests, and competing or
cooperating with other players. It takes inspiration from broad
elemental-fantasy themes, but all characters, lore, names, visual
designs, music, dialogue, and environments must be original.

*Elemental Benders* is a working title. "Bending" is the signature term
of *Avatar: The Last Airbender*, so review the title before any public
release (see the decision gates in [ROADMAP.md](ROADMAP.md)).

## Documentation map

-   [Handoff](HANDOFF.md) --- start here when resuming: current status,
    next step, working conventions, and non-obvious decisions.
-   [Game Design Document](GDD.md) --- world, story, gameplay pillars,
    combat, progression, and player experience.
-   [Character Design Brief](CHARACTER_DESIGN.md) --- the look of each
    elemental tradition, and the inspirations' signature designs to
    avoid.
-   [Product Requirements](PRD.md) --- MVP scope, features,
    requirements, and acceptance criteria.
-   [Technical Architecture](ARCHITECTURE.md) --- client/server design,
    stack, data flow, and code organization.
-   [Development Roadmap](ROADMAP.md) --- decision gates, milestones,
    deliverables, and completion gates.
-   [Asset Workflow](ASSET_WORKFLOW.md) --- ready-made models,
    animation, licensing, and asset integration.
-   [Development Guide](DEVELOPMENT.md) --- setup, commands,
    conventions, and step-by-step workflow.
-   [MVP Backlog](BACKLOG.md) --- actionable implementation tasks.

## Product direction

The game combines: 1. A compact explorable 3D world. 2. Real-time
elemental combat. 3. Story-driven single-player progression. 4.
Multiplayer social spaces and simple duels.

The first release is **not** a full MMO. It is a small, polished
vertical slice that proves movement, combat, one quest, persistence, and
a basic multiplayer room.

## MVP boundaries

The initial playable slice is set in **Convergence Valley**, a neutral
training and gathering region. It includes four selectable elements, two
starter abilities per element, a small set of NPCs, one introductory
quest, basic progression, and a multiplayer room supporting visible
players and simple 1v1 duels.

Do not build all four elemental homelands, a large open world, guilds,
trading, complex economies, or large-scale MMO infrastructure during the
MVP.

## Non-negotiable development principles

-   Build one tested step at a time.
-   Keep the first playable scope small.
-   Use original intellectual property; do not copy protected Avatar
    characters, names, symbols, locations, dialogue, music, or designs.
-   Use `.glb`/`.gltf` assets where practical and verify each asset's
    license.
-   Keep rendering and per-frame simulation out of React component
    state.
-   Treat the server as authoritative for multiplayer combat and
    persistent state. In the MVP each client controls its own movement,
    and the server sanity-checks it.
-   Write combat, ability, cooldown, and quest rules as plain TypeScript
    with no React or Three.js imports, so the server can reuse them.
-   Use Three.js as the only 3D engine.
-   Make controls and combat readable before adding visual complexity.
