"""Find the strikes in Mixamo clips: when each hand and foot reaches out furthest and fastest.

Run with Blender (headless):

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
        --python scripts/assets/strike_times.py -- public/animations/kenzo/*.fbx

For each clip it prints the length and, per hand and foot, the moments the limb
is furthest from the hips (local peaks of reach), with the reach in body
heights and the speed just before. A strike's AnimCut is roughly
start = peak - 0.3 s (or where the limb starts moving), peak = the reach peak,
end = where the limb has come back. Times are in seconds at 30 fps.
"""
import os, sys
import bpy
from mathutils import Vector

# Hands and feet by default; set STRIKE_LIMBS (comma separated) for elbows (RightForeArm) or knees (RightLeg).
LIMBS = os.environ.get("STRIKE_LIMBS", "RightHand,LeftHand,RightFoot,LeftFoot").split(",")


def bone(arm, name):
    for b in arm.pose.bones:
        if b.name.endswith(name):
            return b
    return None


def measure(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=path)
    arm = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
    act = arm.animation_data.action
    f0, f1 = (int(x) for x in act.frame_range)
    sc = bpy.context.scene
    fps = sc.render.fps / sc.render.fps_base
    hips = bone(arm, "Hips")
    head = bone(arm, "HeadTop_End") or bone(arm, "Head")
    rows = []
    for f in range(f0, f1 + 1):
        sc.frame_set(f)
        mw = arm.matrix_world
        h = mw @ hips.head
        p = {n: mw @ bone(arm, n).head for n in LIMBS}
        rows.append((f, h, p, (mw @ head.head).z - (mw @ bone(arm, "LeftFoot").head).z))
    height = max(r[3] for r in rows[:3]) or 1.0
    print("CLIP %s  frames %d-%d  length %.2fs" % (path.split("/")[-1], f0, f1, (f1 - f0) / fps))
    for n in LIMBS:
        reach = [((r[2][n] - r[1]) * Vector((1, 1, 0.6))).length / height for r in rows]
        speed = [0.0] + [(rows[i][2][n] - rows[i - 1][2][n]).length / height * fps for i in range(1, len(rows))]
        base = sorted(reach)[len(reach) // 4]
        peaks = []
        for i in range(2, len(reach) - 2):
            if reach[i] >= max(reach[i - 2:i + 3]) and reach[i] > base + 0.08:
                sp = max(speed[max(0, i - 4):i + 1])
                if sp > 0.8:
                    peaks.append("%.2fs reach %.2f speed %.1f" % ((rows[i][0] - f0) / fps, reach[i], sp))
        print("  %-12s %s" % (n, " | ".join(peaks) if peaks else "-"))


for path in sys.argv[sys.argv.index("--") + 1:]:
    measure(path)
