# Game Design Document (GDD)

## 1. High concept

**Elemental Benders** (working title) is a stylized 3D browser action-adventure RPG in
which players join one of four elemental traditions and learn to shape
the world through movement, combat, exploration, and choices.

The experience blends a compact open-world hub with focused combat
encounters. Players can follow a single-player story and enter shared
multiplayer spaces.

## 2. Design pillars

1.  **Elemental identity:** Each element has a distinct combat rhythm,
    silhouette, sound, and visual language.
2.  **Responsive action:** Movement, aiming, dodging, and attacks should
    feel immediate and understandable.
3.  **A world worth exploring:** Small areas should contain landmarks,
    NPCs, secrets, and useful interactions.
4.  **Readable multiplayer:** Players must be able to understand
    attacks, hit areas, cooldowns, and opponent intent.
5.  **Expandable foundation:** Content should be data-driven so new
    abilities, quests, enemies, and regions can be added without
    rewriting core systems.

## 3. World and lore

### Aetheria

Aetheria is an original world shaped by four elemental forces.
Generations ago, the forces were held in balance by ancient conduits. An
event known as **The Shattering** disrupted those conduits and weakened
the boundaries between the elements.

The player arrives during a period of uncertainty. The four traditions
disagree about how the conduits should be restored, while a secretive
faction called **The Hollow Order** seeks to exploit the instability.

### Elemental civilizations

-   **Nymara --- Water:** Adaptability, flow, redirection, recovery, and
    control.
-   **Terravon --- Earth:** Stability, defense, impact, terrain control,
    and endurance.
-   **Solkara --- Fire:** Pressure, momentum, aggressive offense, and
    area denial.
-   **Aeralis --- Air:** Mobility, evasion, spacing, and disruption.

These are original fictional cultures. Avoid borrowing recognizable
symbols, costumes, architecture, terminology, or character designs from
existing franchises.

### Convergence

**The Convergence** is a neutral gathering place where people from all
traditions meet. The first playable area, **Convergence Valley**,
contains a training ground, a small settlement, a quest location, an
arena, and paths that suggest a larger world beyond the MVP boundary.

## 4. Player fantasy and character creation

The player creates an original character and selects one primary
element. The element defines the starting ability set and early combat
identity, not a permanent narrative alignment.

MVP character setup: - Display name. - Basic appearance selection using
available model variants or cosmetic options. - Primary element: Water,
Earth, Fire, or Air.

Do not build a complex character creator for the first milestone. A
small number of reliable presets is enough.

## 5. Core gameplay loop

1.  Enter Convergence Valley.
2.  Speak with an NPC or discover a point of interest.
3.  Accept a short objective.
4.  Explore or enter a combat encounter.
5.  Use movement, basic attacks, and elemental abilities.
6.  Complete the objective and receive XP or a reward.
7.  Improve the character and repeat.

## 6. Controls --- initial desktop proposal

| Input | Action |
| --- | --- |
| W / A / S / D | Move |
| Mouse movement | Rotate camera (while the mouse is captured) |
| Left mouse | Basic attack: a four-step form (press again or hold to chain) |
| Right mouse | Raise a wall of the element at the crosshair (earth, water; Milestone 4) |
| T / middle mouse | Lock on to the target nearest the view centre (toggle) |
| Q | The element's shot (for example Water Shot, Flame Bolt) |
| E | The element's special (for example Flow Guard, Ember Dash) |
| C | Evade: each element's own dodge |
| R / F | Additional ability slots (reserved for later) |
| Space | Jump |
| Shift | Dash (the element's evade); keep holding to sprint. Water: keep holding to surf on an ice ramp |
| Tab | Character / game menu |
| Esc | Pause / close menu (see browser constraints below) |

Controls are provisional. Validate them through playtesting and make
them remappable later.

Browser constraints:

-   Camera control captures the mouse with the browser's pointer lock.
    The browser always uses Esc to release pointer lock and may not pass
    that key press to the game. Open the pause menu when pointer lock is
    released, rather than by listening for Esc.
-   Tab moves keyboard focus in browsers. The game must prevent that
    default while it has focus.
-   **Dodge (decided 2026-11-12, Milestone 3):** the MVP has a dodge,
    on its own key, **C**, so it never conflicts with jump (Space) or
    sprint (Shift). It is a short, fast move in the movement direction
    (or forward when standing still), with a short cooldown; each
    element has its own version (for example water's Redirect, air's
    Slip). C sits next to the movement keys and has no browser
    meaning (unlike Ctrl, where Ctrl+W closes the tab, or Alt, which
    opens the menu bar on some systems).

## 7. Camera and movement

-   Primary camera: third-person 3D.
-   Camera follows the player with smoothing and collision handling.
-   Character movement is relative to camera direction.
-   Initial prototype supports walking, sprinting, jumping, and basic
    collision.
-   Click-to-move is a possible later accessibility/alternate control
    mode, not a blocker for the first playable milestone.

## 8. Combat

### Combat principles

-   Combat is real-time and action-oriented.
-   Each attack communicates its start-up, active, and recovery phases.
-   Abilities have range, cooldown, resource cost if needed, damage, and
    effect definitions.
-   Server-side validation is required for multiplayer damage and
    cooldowns.
-   Visual effects must not obscure important combat information.

### Element identities

  Element   Combat identity           MVP ability examples
  --------- ------------------------- ----------------------------
  Water     Control and redirection   Water Shot; Flow Guard
  Earth     Defense and impact        Stone Burst; Earthen Guard
  Fire      Aggressive pressure       Flame Bolt; Ember Dash
  Air       Mobility and disruption   Wind Push; Air Step

These are working names. Final names, balance values, VFX, and animation
timings are to be tested. Each element begins with two abilities; avoid
adding more until the base combat loop is fun.

### Basic combat sequence

1.  Player enters combat range.
2.  Player aims or faces the target.
3.  Player triggers a basic attack or ability.
4.  Client plays immediate responsive effects.
5.  Server validates the action, cooldown, range, and hit result in
    multiplayer.
6.  Server broadcasts the authoritative result.
7.  Health and combat state update.

**Aiming model (decided 2026-11-12, Milestone 3): free aim.** A
crosshair sits at the centre of the screen and attacks go where the
camera points. While attacking, the character turns to face that way.

-   Why: it suits skill-shot projectiles, needs no targeting UI or
    target-cycling input, and gives the server a simple intent to check
    in multiplayer (ability id plus aim direction).
-   Projectiles fly from the character's hands toward the point under
    the crosshair (found with a ray from the camera), so they land where
    the crosshair points even though the camera sits behind and above.
-   Soft lock-on stays possible later as an accessibility assist.

The developer asked the agent to proceed with Milestone 3 and did not
pick these options; both are easy to revisit before Milestone 4.

## 9. Enemies and NPCs

MVP NPC types: - Quest giver / tutorial guide. - Training target. - One
simple hostile enemy archetype.

Enemy AI can use a small state machine: - Idle. - Patrol or wait. -
Detect player. - Approach. - Attack. - Recover. - Return / defeated.

Do not start with complex behavior trees.

## 10. Story and first quest

### Intro premise

The player reaches Convergence Valley as disturbances begin appearing
around an old conduit. A local guide asks the player to test their
elemental control and investigate a nearby disturbance.

### Intro quest: The Unsteady Conduit

Objectives: 1. Speak to the valley guide. 2. Visit the training area. 3.
Perform a basic attack and use the two starter abilities. 4. Defeat or
repel a small hostile creature. 5. Return to the guide. 6. Receive XP
and unlock the next story lead.

The quest teaches controls and combat while introducing the Shattering
without requiring cinematic production.

## 11. Progression

MVP progression: - XP from the intro quest and combat. - Character
level. - Element-specific ability unlock structure, initially limited to
two starter abilities. - Basic health and combat stats. - Persistent
character record.

Avoid complex skill trees, crafting, trading, player housing, and
monetization in the MVP.

## 12. Multiplayer

MVP multiplayer is a small shared room: - Players can join the same
room. - Players see other connected players. - Basic movement
replication. - Simple 1v1 duel flow. - Server validates combat actions
and outcomes. - Reconnection and disconnect handling should be basic but
safe.

No MMO-scale shard architecture is required initially.

## 13. Art and audio direction

-   Stylized 3D fantasy with the look of hand-drawn animation: cel
    shading and ink outlines on characters, painted-looking
    backgrounds. The intended feel is that of *Avatar: The Last
    Airbender* and its sequels, built from the same genre and real-world
    sources, never from the shows' own designs
    ([Character Design Brief](CHARACTER_DESIGN.md)).
-   Colorful but coherent environments.
-   Expressive, readable character silhouettes.
-   Characters have adult, grounded proportions. Avoid cute, chibi, or
    toy-like styles (developer decision, 2026-11-12). Per-tradition
    looks are in the [Character Design Brief](CHARACTER_DESIGN.md).
-   Distinct elemental color and motion languages.
-   Moderate visual detail to protect browser performance.
-   Original or properly licensed music and sound effects.

Use ready-made assets as a production shortcut, but maintain a
consistent style through selection, lighting, materials, scale, and
color grading.

## 14. MVP success criteria

The MVP is successful when a new player can: - Load the game in a
supported desktop browser. - Create or select a character and choose an
element. - Move around Convergence Valley with a stable third-person
camera. - Fight a basic enemy using a basic attack and two elemental
abilities. - Complete the intro quest. - See progression persist after
reloading. - Join a multiplayer room, see another player, and complete a
simple duel.
