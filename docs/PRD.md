# Product Requirements Document (PRD)

## 1. Product summary

Elemental Benders is a browser-based 3D elemental action-adventure game.
The MVP validates the core experience with one compact region, four
elemental choices, basic PvE, one quest, saved progression, and a small
multiplayer duel room.

## 2. Target users

-   Desktop browser players interested in fantasy action games.
-   Players who enjoy elemental abilities, exploration, quests, and
    lightweight PvP.
-   Initial testing audience: a small group of invited testers.

## 3. Goals

-   Deliver a playable browser prototype.
-   Prove third-person movement and camera controls.
-   Prove a satisfying basic combat loop.
-   Demonstrate four distinct elemental identities.
-   Deliver one complete quest and persistent progression.
-   Demonstrate basic real-time multiplayer.

## 4. Non-goals for MVP

-   Full MMO or hundreds of concurrent players.
-   Mobile-first controls or mobile release.
-   All four elemental homelands.
-   Large-scale open-world streaming.
-   Complex economy, crafting, guilds, trading, or player housing.
-   Ranked matchmaking, tournaments, or spectator mode.
-   Advanced character customization.
-   Voice chat.
-   Monetization or paid items.

## 5. MVP feature requirements

### F-01: Game loading

-   The game loads in a supported desktop browser.
-   Loading state and recoverable error state are visible.
-   Unsupported WebGL or device conditions receive a helpful message.

**Acceptance:** A tester can open the game URL and reach the playable
scene without manual developer intervention.

### F-02: Character and element selection

-   Player can select one of four elements.
-   Selection is associated with the character profile.
-   The selected element determines the starter abilities.

**Acceptance:** The selected element and its ability configuration
remain consistent after reloading. (Testable once saving exists in
Milestone 6.)

### F-03: Third-person controller

-   WASD movement.
-   Mouse-controlled camera.
-   Jump and sprint.
-   Collision with ground and world obstacles.
-   Camera smoothing and reasonable camera bounds.

**Acceptance:** The player can navigate the prototype area without
falling through the floor, passing through solid obstacles, or losing
camera control.

### F-04: Combat

-   Basic attack.
-   Two abilities per element.
-   Cooldowns.
-   Health and damage.
-   At least one enemy target.
-   Clear hit feedback.

**Acceptance:** The player can defeat the MVP enemy using attacks and
abilities; cooldowns and health behave consistently.

### F-05: Intro quest

-   Quest giver interaction.
-   Objective tracking.
-   Completion state.
-   Reward.

**Acceptance:** A new player can complete the full intro quest without
developer tools.

### F-06: Progression and persistence

-   XP and level.
-   Character data saved to the backend.
-   Data loads when the player returns.
-   The server grants XP and rewards; the client never sends XP amounts.

**Acceptance:** XP, level, and selected element persist across a browser
refresh and a new authenticated session.

### F-07: Multiplayer room

-   Players can join a shared room.
-   Players see each other's position and orientation.
-   Basic movement synchronization. Each client controls its own
    movement; the server rejects impossible speed and out-of-bounds
    positions.
-   1v1 duel start and end state.
-   Server validates combat outcomes.

**Acceptance:** Two testers on separate browser sessions can join the
same room, see each other, and complete a basic duel without the client
deciding authoritative damage.

## 6. Quality requirements

-   Target a stable, playable desktop experience on reasonably modern
    hardware.
-   Use loading indicators for large assets.
-   Keep asset sizes controlled; compress models and textures where
    practical.
-   Avoid unnecessary React re-renders during frame updates.
-   Handle network disconnects and server errors gracefully.
-   Validate all untrusted client input on the server.
-   Do not expose secrets or database credentials in browser code.
-   Track performance during development: frame rate, memory, load time,
    and network update frequency.
-   Core game rules (combat, cooldowns, quests) have unit tests.

## 7. MVP analytics / playtest questions

Collect simple, privacy-conscious feedback: - Did the game load? - Could
the player understand the controls? - Did movement feel responsive? -
Could the player identify each ability? - Was the quest
understandable? - Did multiplayer movement feel stable? - Where did
players get stuck?

Do not add invasive tracking. Get consent before collecting identifiable
playtest data.

## 8. Release gate

Do not call the MVP complete until:

-   Core acceptance criteria pass.
-   No known critical crash or progression-loss bug remains.
-   All third-party assets have verified licenses.
-   Multiplayer server validation is tested.
-   A short playtest has been completed and feedback triaged.
-   The working title has been reviewed before any public release.
