# Character Design Brief

How player characters should look, tradition by tradition. Read with
[GDD §3](GDD.md) (lore) and [GDD §13](GDD.md) (art direction).

## 1. The feel we want

The developer wants the game to **feel and look like** *Avatar: The
Last Airbender*, *The Legend of Korra*, and *Avatar: Seven Havens*
(decision, 2026-11-12). Those shows get their feel from four things, and
none of them is owned by the shows:

1.  **Hand-drawn animation:** flat colour, two or three tones of
    shading, and dark ink outlines around characters. Backgrounds are
    painted, without ink lines.
2.  **Practical martial-arts clothing** taken from real dress: high
    collars with toggle buttons, wrapped tunics, sashes and wide belts,
    loose trousers gathered at the shin, wrapped forearms and legs,
    soft boots. The shows drew on Chinese, Japanese, Tibetan, Inuit, and
    other real clothing; we draw on the same real sources.
3.  **One colour family per element,** the standard elemental code:
    blues for water, greens and browns for earth, reds with black for
    fire, warm light colours for air.
4.  **Martial-arts movement:** stances, footwork, and gestures from real
    styles drive each element's abilities.

We take all of that. We **never** take the shows' own designs: specific
characters, costumes, hairstyles, tattoos, symbols, creatures,
locations, or names (section 2). Copying those is ruled out by the
project's rules ([README](README.md), [GDD §3](GDD.md)) and would be a
legal risk.

Principles every character follows:

1.  **Silhouette first.** Readable from behind at gameplay distance (the
    player mostly sees their character's back).
2.  **Cloth that moves.** Sashes, coat tails, wraps, and scarves show
    the element's rhythm, short enough not to hide the pose in combat.
3.  **Built to move.** Practical layers and wraps. No full plate, no
    robes that hide the legs.
4.  **Colour codes the element** (section 3), so a player's element is
    readable at a glance in multiplayer.
5.  **No hoods, quivers, or bows on player characters.** With a green
    tunic they read as a comic-book archer (the old Ranger outfit's
    problem).
6.  **Adult proportions.** No chibi, toy-like, or cute styles
    ([GDD §13](GDD.md)).

## 2. Do not use

These are the shows' signature designs. Avoid them outright, and avoid
close variations:

| Avoid | Why |
| --- | --- |
| Blue arrow tattoos on head or hands; shaved heads paired with tattoos | Air Nomad signature |
| Monk robes in the show's saffron-and-yellow cut; glider staffs | Air Nomad signature |
| Blue fur-trimmed parkas; "wolf tail" topknots; hair loops at the temples | Water Tribe signature |
| Crescent-moon or wave emblems in the show's style | Water Tribe signature |
| Conical straw hats as a uniform; Kyoshi-style white face paint and fans | Earth Kingdom signature |
| Flame-shaped hair crowns or topknot pieces | Fire Nation signature |
| Pointed, flared shoulder armour; skull-faced masks | Fire Nation signature |
| The four nations' emblem shapes or anything resembling them | Recognisable symbols |
| Any of the shows' characters' outfits or faces, even recoloured | Character designs |
| 1920s-city outfits, pro-sports bending uniforms, arena helmets | *Legend of Korra* signature |
| The words "bender", "bending", "Avatar", or any nation or character name | Terminology (title review is already a decision gate) |

## 3. The four traditions

Each tradition has a **main** colour (tunic, sleeves) and a **second**
colour (trousers, belt, trims, bodice). Leather, metal, and skin keep
their own colours. These are the colours the asset pipeline uses today
(`OUTFIT_COLOURWAYS` in `scripts/assets/build-character-assets.mjs`).

### Nymara --- Water

-   **Rhythm:** flow, redirection, recovery.
-   **Colours:** main ocean blue `#2f74b5`, second deep navy `#1b2a4a`;
    accents pearl and white.
-   **Silhouette to aim for:** fitted wrap coat closing across the chest
    with two tails at the back; wide sash; forearm wraps. No fur.
-   **Motifs:** interlocking rings and ripples, braided cords.

### Terravon --- Earth

-   **Rhythm:** stability, impact, endurance.
-   **Colours:** main moss green `#5f8f3e`, second earth brown
    `#5a4430`; accents sandstone and copper.
-   **Silhouette to aim for:** broad and low; heavy layered tabard over
    a padded tunic; one rounded stone shoulder plate; thick wrapped
    boots; wide belt with a squared buckle.
-   **Motifs:** stacked strata lines, hexagonal basalt columns.

### Solkara --- Fire

-   **Rhythm:** pressure, momentum, area denial.
-   **Colours:** main crimson `#a8302a`, second charcoal `#2b2326`;
    accents brass.
-   **Silhouette to aim for:** sharp and forward-leaning; cropped
    jacket with an angled hem; half-cape over one shoulder; bracers.
    Angles come from hems and the cape, never pointed shoulder armour.
-   **Motifs:** lines radiating from a point, soot-dark hems.

### Aeralis --- Air

-   **Rhythm:** mobility, evasion, disruption.
-   **Colours:** main pale gold `#e2bf5c`, second slate blue-grey
    `#5d6b80`; accents cloud white and silver.
-   **Silhouette to aim for:** light and trailing; short tunic with
    wide sleeves bound at the wrist; wrapped trousers; a long scarf that
    streams behind when moving.
-   **Motifs:** spirals and open circles, feather-light line work.

## 4. What exists, and the route to more

**Now (Milestone 2):**

-   Cel shading and ink outlines on the character
    (`src/game/rendering/toon.ts`); flat cel shading and a painted
    gradient sky for the world, with no outlines on scenery.
-   **A different outfit per tradition**, mixed from the parts of the
    two free Quaternius outfits (Peasant and Ranger) and completed by
    simulated cloth pieces that swing and stream as the character moves
    (`src/game/rendering/ClothStrip.ts`):

    | Tradition | Parts | Cloth piece |
    | --- | --- | --- |
    | Water | Belted vest, loose sleeves and trousers, soft boots | Two pale sash tails from the back of the belt |
    | Earth | Tunic, heavy buckled boots, grey stone shoulder plate | Brown tabard flaps, front and back |
    | Fire | Belted vest, long fitted sleeves, close trousers | Crimson half-cape down the back |
    | Air | Light tunic, loose trousers, soft boots | Long white scarf from the neck |

-   Each tradition's colours, as recoloured outfit textures that fit
    both bodies. Dark hair. Pick with `?element=water|earth|fire|air`
    and `?body=male|female` until character creation exists;
    `?parts=Peasant_Body,Ranger_Legs,...` previews any part mix.
-   Known limits: the cloth pieces are flat strips (no thickness or
    outline) and can fold awkwardly when the character stops sharply;
    all outfits still come from two source outfits.

**Next steps, in order of cost:**

| Step | What it gives | Cost |
| --- | --- | --- |
| 1. Fighting-stance idle and martial-arts ability animations (Milestones 3--4) | The movement half of the feel; the free animation set has punches and a spell cast but no stance | Free options first; Quaternius paid animation tiers or other licensed sources if needed |
| 2. Buy the Quaternius Source tiers (all 12 outfits, 62 parts, all bodies and hair, `.blend` files) and combine parts per tradition | Many more parts to mix, so each tradition looks further apart (robes, coats, armour) | About $40 |
| 3. Add signature pieces (sashes, coat tails, scarf, stone shoulder plate) as simple models made with Blender scripts | The silhouettes in section 3 | Free, agent work; needs Blender installed |
| 4. Commission an artist for a final hero character per tradition | Production-quality, fully original designs | Artist fee |

Steps 2 and 3 need no game-code changes: each variant is another file
from the asset pipeline and an entry in the asset manifest.
