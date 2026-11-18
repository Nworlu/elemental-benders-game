# Fighting Styles

Each tradition fights with its own real martial art, and each character plays
that art in their own way. This follows the broad idea behind the series that
inspired the game, using **real, public martial arts** as the basis. The
characters, names, moves and designs stay original (see
[CHARACTER_DESIGN.md](CHARACTER_DESIGN.md) for what to avoid).

## Where the idea comes from

The series' fight choreography is widely reported to use one real martial art
per element, with kung fu consultant Sifu Kisu behind it. These sources are
fan and journalism articles, not primary material, so treat the mapping as
inspiration and not as a spec.

| Element | Real art | Look and feel |
| --- | --- | --- |
| Water | Tai Chi | Circular, flowing, soft; redirect force and counter |
| Earth | Hung Gar | Low, rooted stances; short powerful strikes; hold ground |
| Fire | Northern Shaolin | Long, fast, linear; big kicks, jumps, sweeping and aggressive |
| Air | Baguazhang | Circle-walking, spiralling palms; evasive and always moving |

Sources: [Looper](https://www.looper.com/961152/how-accurate-are-the-martial-arts-in-avatar-the-last-airbender),
[Slashfilm](https://www.slashfilm.com/1526194/avatar-the-last-airbender-powers-explained),
[Combat Museum](https://combatmuseum.com/what-martial-arts-are-used-in-avatar-the-last-airbender/),
[Martial Journal](https://martialjournal.com/the-martial-arts-in-avatar-the-last-airbender),
[a CUNY student paper](https://openlab.citytech.cuny.edu/angyvasquez-eportfolio/research-project/).
The series also gives one character a branch of Southern Praying Mantis
(close-range, fast hand strikes): a model for a second earth character with a
very different style.

## The four characters

| Character | Element | Style | Combat identity | Moves (first draft) |
| --- | --- | --- | --- | --- |
| **Kael** | Fire | Northern Shaolin | Aggressive pressure | **Left mouse** depends on how he moves: standing = Shaolin chain (Jab, Cross, Front Kick, Roundhouse, from his own Mixamo clips); W = advancing lunges ending in a **Flying Kick** (a real leap); S = retreating strikes; A/D = a sidestepping flow ending in a **Leg Sweep**; in the air = an air chain. **Right mouse**: Tiger chain (Hook, Hook, Haymaker, Great Circle). **Q**: rapid flame shots ending in the great flame (homing). **E**: Rising Phoenix, a rising kick that hops and throws a fire pillar. **C**: Ember Jet, a fire-propelled dive (the dive pose from his own clip), steered by the camera, burning what it passes through; a light attack right after becomes a Jet Strike. **Space twice in the air**: fire flight (left mouse in flight plays the air chain, spin kick included; double-tap a direction key or Space while flying for a super boost: about 12 m forward or 9 m up in 0.4 s, costs a fifth of the tank, short cooldown). **R**: Ashen Tempest, a charge-meter ultimate. He takes a **fighting stance** while a fight is on, and staggers when hit (hit reaction). |
| Lian | Water | Tai Chi | Control and redirection | Circular palm sweeps; a guard that redirects a hit into a counter; water whips; ice ramps later |
| Toren | Earth | Hung Gar | Defence and impact | Slow, heavy tiger-claw and bridge-hand strikes from a horse stance; stomp; stone guard; boulder throw |
| Aera | Air | Baguazhang | Mobility and disruption | Spiralling palm strikes; side-stepping evades; gust push; air step |

Every character shares the same slots (left mouse combo, Q shot, E special, C
evade) so controls stay learnable; what changes is the animation, the timing,
the range and the effect. Fire is fast and long; earth is slow and heavy; water
is smooth with parries; air is quick with evasion.

## How it is built

-   Abilities and combos are **data** in `src/game/core/abilities.ts`; adding a
    character means adding a kit, not new combat code.
-   Each strike is a **cut** from motion capture (`src/game/animation/combatCuts.ts`):
    the clip, where the move starts, where it lands, where it ends. The game
    plays the cut so the strike lands at the end of the ability's wind-up.
-   Each element gets its own **effect look** in `src/game/combat/` (fire is
    the flame-particle system; water, earth and air need their own materials).
-   Fire trails off the striking limb so a move leaves a flame arc: the same
    idea will give water flowing ribbons, earth rock chips and air spirals.

## Animation sources (what to download per style)

Mixamo clips for the character you rig, plus the packs already in
`assets-src/combat/`.

-   **Fire / Northern Shaolin (Kael):** Boxing (jab, cross), Big Front Kick,
    Roundhouse Kick (all from the Combat pack, in use). Wanted: a jump kick, a
    sweeping kick, a hit reaction, a fighting stance.
-   **Water / Tai Chi (Lian):** the Tai Chi recording in the Martial Arts pack
    (Rokoko skeleton, needs a retarget). Wanted: slow circular palm moves,
    a parry.
-   **Earth / Hung Gar (Toren):** the kata recording in the Martial Arts pack,
    Mixamo kicks and heavy punches with a wide stance. Wanted: a stomp, a
    guard.
-   **Air / Baguazhang (Aera):** spins, side-steps, dodges and flips from
    Mixamo. Wanted: a spiralling palm strike.

## Design problems to fix before modelling

The concept art breaks the project's own avoid list in
[CHARACTER_DESIGN.md](CHARACTER_DESIGN.md) §2:

-   **Aera** has a **blue arrow tattoo on a shaved head** and a saffron-and-yellow
    robe. Both are on the avoid list as the Air Nomads' signature. Redesign
    before generating a model: hair or a different headpiece, no arrow, and a
    different colour cut (the doc suggests warm light colours).
-   **Lian** has a **white fur collar** and swirl emblems. Fur-trimmed blue
    clothing and wave emblems are on the avoid list. Drop the fur and use a
    different motif.
-   **Kael and Toren** look clear of the list. Keep the flame and the earth
    symbols original, and avoid flame-shaped hair pieces.
-   Words like "bender", "bending" and the series' nation names are on the
    avoid list too; the title review is already a decision gate.

## Adding a fighting style or a character (data, not code)

The game plays whatever the **active kit** says. A kit is built from three
layers (`src/game/core/kit.ts`): the **element** has a default **style**, the
style is a set of moves in slots, and the **character** picks a style and
overrides what is theirs.

**Slots** (what each input plays): `light` (left mouse), `forward` / `back` /
`side` (left mouse while moving that way), `air` (left mouse in the air),
`heavy` (right mouse), `shot` (Q, a rapid projectile chain), `special` (E),
`evade` (C), `followup` (a light attack right after the evade) and `ultimate`
(R, charged by landing hits). A style fills the slots it has; empty slots just
do nothing.

**A move** is one object: its numbers (damage, timing, reach, step), its
animation cut (`anim`: file plus start, peak and end seconds), its fire limb
(`limb`) and an optional effect tag (`fx: "pillar" | "explosion"`). The strike
lands at the end of the wind-up, so a cut's `peak` is the moment of impact.

**Add a character with no code change:** drop a JSON file in
`public/characters/<id>.json` and open the game with `?character=<id>`:

```json
{
  "id": "ren", "name": "Ren", "element": "fire", "style": "northern-shaolin",
  "slotFrom": { "light": "northern-shaolin.heavy", "heavy": "northern-shaolin.light" },
  "moveOverrides": { "fire_palm": { "damage": 26 } },
  "ultimateOverrides": { "chargePerDamage": 1.2, "explosionRadius": 7 },
  "tweaks": { "speed": 1.15, "damage": 0.9 },
  "traits": { "flight": false }
}
```

-   `slotFrom` takes a whole slot from another style (`"style.slot"`).
-   `slotOverrides` replaces a slot with the character's own moves.
-   `moveOverrides` patches single moves by id; `ultimateOverrides` patches the ultimate.
-   `tweaks` multiplies the whole kit: `damage`, `speed` (shorter timings), `range`, `cooldown`.
-   `traits` turns abilities on or off (for example `flight`).

The file is checked (`parseCharacter`), resolved and validated (`validateKit`)
before use, so a mistake is reported clearly and the current kit stays active.

**Add a new martial art:** write a `StyleDef` in `src/game/data/styles.ts`
(moves in slots) and register it in `STYLES`; set it as an element's default
in `ELEMENT_DEFAULT_STYLE`. Fire's cuts are in `src/game/animation/combatCuts.ts`;
`src/game/data/moves.ts` joins a move's numbers to its cut. A style for another
element needs its own animation cuts (see "Animation sources" above) and its own
effect look (fire is the flame-particle system).

**Switching at runtime:** `loadCharacter(id)` (`src/game/data/kitStore.ts`)
swaps the active kit; the combat state resets, the animation clips rebuild and
the HUD redraws. In development it is also on `window.__loadCharacter`.

## Bringing in a motion-capture file from another skeleton

`scripts/mocap/rokoko_to_mixamo.py` (run with Blender in the background) turns a
Rokoko-skeleton mocap FBX into an armature-only FBX with Mixamo bone names:

```bash
/Applications/Blender.app/Contents/MacOS/Blender -b --python scripts/mocap/rokoko_to_mixamo.py -- in.fbx out.fbx
```

The game's retargeter copies each bone's *world* rotation change, so skipped
bones (extra spine joints, fingers) do not matter. Notes from the Tai Chi file
(`MARTIAL-ARTS-MOCAP/thaichitake-12_DEFAULT_QUP.fbx`, converted to
`assets-src/water/taichi-mixamo.fbx`, 32 s at 30 fps):

-   About 5-8 s: the arms rise and push out, then lower (an opening, flowing push).
-   About 13-17 s: a left-foot step with both arms out; about 19-24 s: a right-foot
    step with extended arms (stepping pushes).
-   About 29-32 s: a sudden fast finishing strike.
-   Everything else is slow and gentle, which suits redirect and parry moves.

Blender 4.5's FBX exporter drops animation with some options (for example
`bake_anim_simplify_factor` together with `bake_anim_use_all_actions=False`); the
script uses a combination that works.

## Characters in progress

-   **Kael** (fire): model, rig and clips done. Source clips live in `assets-src/kael/clips/`; the ones the game uses are copied to `public/animations/kael/` (`moves/` holds the combat clips).
-   **Lian** (water, Tai Chi): the concept art was revised to remove the fur collar, the swirl emblems and the forehead mark (`public/images/Lian revised T-pose (no fur, original emblems).png`). Her model was generated (Meshy `01a1eb25-fed8-75a9-85d5-4595de852254`) and zipped for Mixamo at `assets-src/lian/lian-for-mixamo.zip`. Next: rig it on Mixamo, download the seven standard clips, then build the Tai Chi style from `assets-src/water/taichi-mixamo.fbx` and her water effects.
