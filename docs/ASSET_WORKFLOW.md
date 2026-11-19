# 3D Asset Workflow

## 1. Chosen approach

The project uses **ready-made 3D assets**. The developer does not need
to learn Blender to begin.

Use: - Ready-made character models. - Ready-made animation clips. -
Ready-made environment props and modular environment kits. -
Code-generated elemental projectiles, shields, trails, particles, and
impact effects.

## 2. Preferred formats

-   `.glb`: preferred single-file delivery format for models with
    embedded materials and textures.
-   `.gltf`: also supported, often accompanied by separate texture and
    binary files.
-   Animation files: confirm the rig and skeleton match the character
    before using them.

## 3. Potential asset sources

These are discovery sources, not blanket permission to use every
asset:

-   Sketchfab
-   Mixamo --- downloads are FBX, not GLB, so each file needs converting
    (in Blender or with a command-line converter such as FBX2glTF). Its
    animations fit characters rigged by Mixamo (its own characters, or a
    model uploaded to its auto-rigger); other skeletons need
    retargeting.
-   Poly Pizza
-   Kenney
-   Quaternius and KayKit --- stylized character and environment packs,
    often with animations included and glTF downloads.
-   ambientCG

For the first animated character (Milestone 2), prefer a pack that ships
GLB/glTF with its animations already on the same skeleton. That avoids
both format conversion and retargeting.

Check each asset's current license and terms individually before
downloading or shipping it.

## 4. License checklist

For every asset, record: - Asset name. - Creator / author. - Source page
URL. - License name and version. - Whether commercial use is allowed. -
Whether modification is allowed. - Whether attribution is required. -
Required attribution text. - Date checked. - Any restrictions on
redistribution or use in games.

Do not assume that free download means free commercial use. Avoid assets
with unclear licensing.

## 5. Asset register

| Asset | Type | Creator | Source | License / terms | Checked | Status |
| --- | --- | --- | --- | --- | --- | --- |
| Kael | Character model, about 15k triangles, 2K base-colour texture | Generated with Meshy (image to 3D, `meshy-t2.5`, smart topology, T-pose) from the project's own concept art (`public/images/Kael full-body T-pose reference-2.png`) | Meshy task `01a1ea80-4e62-7148-af3e-278a7a80e38b` | Meshy terms for the account's plan (check them before any public release); the concept art is the project's own | 2026-11-17 | In use |
| Kael rig | Skeleton (Mixamo "fewer fingers", 33 bones) | Mixamo auto-rigger (Adobe) | <https://www.mixamo.com> | Mixamo terms: free to use in projects; do not redistribute the animations as a standalone pack | 2026-11-17 | In use |
| Kael clips: Breathing Idle, Walking, Running, Jumping, Falling Idle, Landing | Animation (FBX, 30 fps, no skin; Walking and Running in place) | Mixamo (Adobe) | <https://www.mixamo.com> | Same Mixamo terms | 2026-11-17 | In use |
| Aera, Toren, Lian | Character concept art (T-pose references) | Project's own | `public/images/` | Project's own | 2026-11-17 | Reference only, not yet modelled |
| Valley ground / terrain | Environment | TBD | TBD | TBD | | Needed |
| Trees / rocks / props | Props | TBD | TBD | TBD | | Needed |
| Enemy model | Character | TBD | TBD | TBD | | Needed |

Both Meshy and Mixamo terms must be re-read before any public release
(see the PRD release gate).

### Character pipeline (one per character)

1.  Concept art: a full-body, front-view T-pose picture with open hands on
    a plain background.
2.  Meshy: image to 3D with `pose_mode` t-pose. For a game character use
    smart topology (`meshy-t2.5`, about 15k triangles, 2K texture). It
    costs 15 credits.
3.  Mixamo: upload the FBX and its texture as one zip, place the markers
    (chin, wrists, elbows, knees, groin), keep Use Symmetry on, and
    auto-rig. Download the character (FBX Binary, T-pose, with skin),
    then each clip (FBX Binary, without skin, 30 fps, keyframe reduction
    none; tick In Place for walk and run).
4.  Because the clips come from the same Mixamo session, they share the
    character's skeleton exactly and play with **no retargeting**. Mixing
    rigs from different sources (for example a Meshy rig with Mixamo
    clips) twists the body and is not supported.
5.  Source files live in `assets-src/<name>/` (git-ignored). The files the
    game loads are copied to `public/models/<name>/` and
    `public/animations/<name>/`, and listed in
    `src/game/animation/clips.ts` (shared clips) or the character's style
    file (its moves). `src/game/animation/assets.ts` works out every file
    a fighter needs, so the loading screen fetches them before the fight.
6.  Shrink the model's texture before committing it. Mixamo packs it in
    as a 2048 px PNG, most of a 7 MB file; this rewrites it as a 1536 px
    JPEG and leaves the skeleton, mesh and skin weights exactly as they
    were (about 7 MB to 2 MB):

        python3 scripts/assets/fbx_textures_to_jpeg.py public/models/<name>/<name>.fbx --quality 85 --max 1536

    A test (`src/game/data/data.test.ts`) fails if a model still has a
    PNG packed in. Clips need nothing: they hold no texture, and the
    server compresses them on the way.
7.  Capes and loose cloth. Mixamo ties every vertex to its nearest bones,
    so a cape panel hanging under the arm in the T-pose ends up tied to
    the arm and flaps off the forearm with every punch (Zhara's did).
    When a panel is its own piece of the mesh, re-tie it to the shoulder
    and spine, from the rigged FBX, before shrinking the texture:

        python3 scripts/assets/retie_cape.py assets-src/<name>/<name>-for-rigged.fbx public/models/<name>/<name>.fbx

    It finds the panels by size (300 to 400 vertices by default; set
    `--min` and `--max`), changes only their skin weights, and leaves the
    rest of the file as it was. Check the result with a clip that moves
    the arms. To find a strike's timing in a new clip, run
    `scripts/assets/strike_times.py` in Blender (see its header).

FBX is used as it is otherwise. A later step could convert the models to
GLB with compressed meshes, for a little more.

## 6. Integration checklist

Before integrating an asset: 1. Confirm license. 2. Confirm file format.
3. Check file size. 4. Check model scale and orientation. 5. Check
origin / pivot location. 6. Check materials and texture paths. 7. Check
animation clips and rig compatibility. 8. Test in a minimal R3F scene.
9. Add it to the asset manifest. 10. Record source and license in the
asset register.

## 7. Visual consistency

Ready-made assets may come from different artists. Keep the world
cohesive by selecting assets with compatible: - Stylization and
proportions. - Texture detail. - Lighting assumptions. - Color
palette. - Scale. - Material roughness and brightness.

Prefer a consistent asset family or creator where possible. Do not mix
realistic scanned assets with cartoon low-poly characters unless the
contrast is intentional.

## 8. Performance rules

-   Prefer optimized meshes.
-   Use texture sizes appropriate to on-screen size.
-   Reuse repeated props and materials.
-   Use instancing for repeated scenery where practical.
-   Avoid loading every region at once.
-   Add distance-based detail reduction later if profiling shows it is
    needed.
-   Test on an ordinary laptop, not only a powerful development machine.

## 9. Elemental effects

Build custom elemental effects in code so they remain visually distinct
and lightweight: - Water: flowing ribbons, droplets, splashes, curved
projectiles. - Earth: stone fragments, ground impact rings, temporary
barriers. - Fire: glowing projectile, ember particles, controlled flame
trails. - Air: wind arcs, pressure rings, dust trails, directional
gusts.

These are visual starting points. Effects must be readable, performant,
and original.
