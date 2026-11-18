"""
Convert a Rokoko-skeleton motion-capture FBX into an armature-only FBX whose
bones use Mixamo names, so the game's retargeter and analysis tools can read it.

    /Applications/Blender.app/Contents/MacOS/Blender -b --python scripts/mocap/rokoko_to_mixamo.py -- in.fbx out.fbx

- Meshes are removed (they break some FBX loaders and are not needed).
- Mapped bones are renamed. The game's retargeter copies each bone's WORLD
  rotation, so skipped bones (the extra spine joint, fingers) are harmless.
- Fingers are dropped: Kael-style rigs only have a simplified hand.
"""
import sys
import bpy

SRC, DST = sys.argv[sys.argv.index("--") + 1:][:2]

# Rokoko -> Mixamo. The four Rokoko spine joints are spread over Mixamo's three.
NAMES = {
    "Hips": "mixamorigHips",
    "Spine2": "mixamorigSpine", "Spine3": "mixamorigSpine1", "Spine4": "mixamorigSpine2",
    "Neck": "mixamorigNeck", "Head": "mixamorigHead", "HeadVertex": "mixamorigHeadTop_End",
}
for side in ("Left", "Right"):
    NAMES.update({
        f"{side}Thigh": f"mixamorig{side}UpLeg", f"{side}Shin": f"mixamorig{side}Leg",
        f"{side}Foot": f"mixamorig{side}Foot", f"{side}Toe": f"mixamorig{side}ToeBase",
        f"{side}ToeTip": f"mixamorig{side}Toe_End",
        f"{side}Shoulder": f"mixamorig{side}Shoulder", f"{side}Arm": f"mixamorig{side}Arm",
        f"{side}ForeArm": f"mixamorig{side}ForeArm", f"{side}Hand": f"mixamorig{side}Hand",
    })

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=SRC)

for obj in [o for o in bpy.data.objects if o.type == "MESH"]:
    bpy.data.objects.remove(obj, do_unlink=True)

arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
# Rename, and point every animation curve at the new bone names. (Blender 4.5's
# layered actions do not update the curves' data paths on a rename.)
renames = {b.name: NAMES.get(b.name, "skip_" + b.name) for b in arm.data.bones}


def all_fcurves(action):
    if hasattr(action, "fcurves"):  # Blender before 4.4
        yield from action.fcurves
        return
    for layer in action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                yield from bag.fcurves


action = arm.animation_data.action if arm.animation_data else None
curves = list(all_fcurves(action)) if action else []
for fc in curves:
    for old, new in renames.items():
        needle = f'pose.bones["{old}"]'
        if fc.data_path.startswith(needle):
            fc.data_path = fc.data_path.replace(needle, f'pose.bones["{new}"]', 1)
            break

for b in arm.data.bones:
    b.name = "tmp_" + b.name  # first pass: nothing can collide
for b in arm.data.bones:
    b.name = renames[b.name[4:]]
print("CURVES", len(curves))

bpy.ops.object.select_all(action="DESELECT")
arm.select_set(True)
bpy.context.view_layer.objects.active = arm
fps = bpy.context.scene.render.fps
# The exporter bakes over the scene's frame range, which the import leaves alone.
if action:
    lo, hi = action.frame_range
    bpy.context.scene.frame_start = int(lo)
    bpy.context.scene.frame_end = int(hi)
    print("FRAMES", int(lo), int(hi))

# These exporter options keep the animation in Blender 4.5. (Adding
# bake_anim_simplify_factor or bake_anim_use_all_bones silently exports none.)
bpy.ops.export_scene.fbx(
    filepath=DST, use_selection=True, object_types={"ARMATURE"}, add_leaf_bones=False,
    bake_anim=True, bake_anim_use_all_actions=False, bake_anim_use_nla_strips=False,
    bake_anim_force_startend_keying=True, bake_anim_step=max(1.0, fps / 30.0),
    axis_forward="-Z", axis_up="Y",
)
print("CONVERTED", SRC.split("/")[-1], "->", DST.split("/")[-1], "bones", len(arm.data.bones), "fps", fps)
