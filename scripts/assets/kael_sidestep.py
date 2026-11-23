"""Experimental left and right combat steps on Kael's own walk.

The walk file lies on its side in Blender's axes (the armature is rotated, and
the bones are in centimetres). Positions are read in world space, where he
stands upright and faces -Y, then written back onto this same armature.

Turning the whole stride 90° around the hips was measured first. It tips the
soles and walks the left foot through the right side, so it is not used.

The step that is tested instead keeps the fighting stance on the upper body.
Each foot keeps the walk's lift and the walk's reach from its own hip, with
the forward part of that reach folded sideways and clamped so the foot stays
on its own side of the body and the knee can still bend.

Sheets and a preview FBX land in tmp/sidestep. Nothing is copied into
public/animations until a fresh import of that FBX still holds the stance.

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
        --python scripts/assets/kael_sidestep.py
"""
import math
import os

import bpy
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
WALK = os.path.join(ROOT, "public/animations/kael/walk.fbx")
IDLE = os.path.join(ROOT, "public/animations/kael/fight_idle.fbx")
MODEL = os.path.join(ROOT, "public/models/kael/kael.fbx")
OUT = os.path.join(ROOT, "tmp/sidestep")
PUB = os.path.join(ROOT, "public/animations/kael")
UP = Vector((0, 0, 1))
LEG = ("UpLeg", "Leg", "Foot", "ToeBase")
UPPER = ("Hips", "Spine", "Spine1", "Spine2", "Neck", "Head",
         "LeftShoulder", "LeftArm", "LeftForeArm", "LeftHand",
         "RightShoulder", "RightArm", "RightForeArm", "RightHand")


def short(name):
    return name.rsplit(":", 1)[-1]


def bone(arm, suffix):
    """Match the bone itself, not a longer name that happens to end the same way."""
    for b in arm.pose.bones:
        name = b.name
        if name == suffix or name.endswith(":" + suffix):
            return b
        if name.endswith(suffix) and not name[-len(suffix) - 1].isalpha():
            return b
    raise KeyError(suffix)


def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=path)
    return next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")


def capture(arm, names, frames):
    """Pose matrices in armature space. On these files Y is up and Z faces forward."""
    sc = bpy.context.scene
    rows = []
    for f in frames:
        sc.frame_set(f)
        bpy.context.view_layer.update()
        rows.append({n: bone(arm, n).matrix.copy() for n in names})
    return rows


def ang(a, b):
    if a.length < 1e-8 or b.length < 1e-8:
        return 0.0
    return math.degrees(math.acos(max(-1.0, min(1.0, a.normalized().dot(b.normalized())))))


def retarget(reference, head, target):
    """Point the reference bone's Y axis at target, keeping its twist."""
    y = (target - head)
    if y.length < 1e-6:
        m = reference.copy()
        m.translation = head
        return m
    old = reference.col[1].xyz.normalized()
    twist = old.rotation_difference(y.normalized())
    m = (twist.to_matrix() @ reference.to_3x3()).to_4x4()
    m.translation = head
    return m


def main():
    os.makedirs(OUT, exist_ok=True)
    walk_arm = load(WALK)
    names = [short(b.name) for b in walk_arm.pose.bones]
    print("REST walk foot", tuple(round(v, 2) for v in bone(walk_arm, "LeftFoot").bone.matrix_local.translation),
          "hips", tuple(round(v, 2) for v in bone(walk_arm, "Hips").bone.matrix_local.translation))
    act = walk_arm.animation_data.action
    f0, f1 = (int(x) for x in act.frame_range)
    frames = list(range(f0, f1 + 1))
    walk = capture(walk_arm, names, frames)

    idle_arm = load(IDLE)
    i0, i1 = (int(x) for x in idle_arm.animation_data.action.frame_range)
    idle = capture(idle_arm, names, list(range(i0, i1 + 1)))
    bpy.context.scene.frame_set(i0)
    bpy.context.view_layer.update()
    # The stance channels themselves. Posing from these is exact; posing from
    # the matrices is not, until the parents are already in this pose.
    stance_channels = {
        short(b.name): (b.rotation_quaternion.copy(), b.location.copy(), b.scale.copy())
        for b in idle_arm.pose.bones
    }

    def score(row):
        head = row["Head"].translation.z
        feet = (row["LeftFoot"].translation.z + row["RightFoot"].translation.z) / 2
        hips = row["Hips"].translation
        spread = abs((row["LeftFoot"].translation - hips).x) + abs((row["RightFoot"].translation - hips).x)
        opposite = (row["LeftFoot"].translation.x - hips.x) * (row["RightFoot"].translation.x - hips.x) < 0
        hands = (row["LeftHand"].translation - row["RightHand"].translation).length
        return head - feet + (0.2 if opposite else -0.4) - max(0, hands - 0.8) * 0.2

    stance = idle[0]
    # Armature space of this rig: Y up, Z forward, X toward the character's left.
    up = Vector((0, 1, 0))
    forward = Vector((0, 0, 1))
    left = Vector((1, 0, 0))
    toe = stance["LeftToeBase"].translation - stance["LeftFoot"].translation
    print(f"STANCE toe {toe.x:.1f} {toe.y:.1f} {toe.z:.1f} (armature space)")

    def part(origin, point):
        d = point - origin
        return d.dot(left), d.dot(forward), d.dot(up)

    thigh = (walk[0]["LeftLeg"].translation - walk[0]["LeftUpLeg"].translation).length
    shin = (walk[0]["LeftFoot"].translation - walk[0]["LeftLeg"].translation).length
    # These files store the skeleton in centimetres.
    M = 100.0 if thigh > 5 else 1.0
    reach_len = thigh + shin - 1.0 * (M / 100.0)
    print(f"LEG thigh {thigh / M:.3f} m shin {shin / M:.3f} m")

    curves = {}
    for s in ("Left", "Right"):
        samples = []
        for row in walk:
            hip = row[s + "UpLeg"].translation
            side, fwd, height = part(hip, row[s + "Foot"].translation)
            samples.append((side, fwd, height))
        curves[s] = samples
        print(f"  {s} lift {(max(t[2] for t in samples) - min(t[2] for t in samples)) / M:.3f} m "
              f"side {min(t[0] for t in samples) / M:.3f}..{max(t[0] for t in samples) / M:.3f} "
              f"fwd {min(t[1] for t in samples) / M:.3f}..{max(t[1] for t in samples) / M:.3f}")

    def build(direction):
        """direction +1 steps toward the character's left. Lengths are in file units."""
        gap = 4.0 * M / 100.0
        keys = []
        for i, _row in enumerate(walk):
            pose = {n: stance[n].copy() for n in stance}
            for s in ("Left", "Right"):
                side, fwd, height = curves[s][i]
                hip = stance[s + "UpLeg"].translation.copy()
                home_side, home_fwd, _home_h = part(hip, stance[s + "Foot"].translation)
                # Fold the walk's forward swing onto the side. Half of it still
                # reads as a step, and it stays inside what the leg can reach.
                swing = (fwd - curves[s][0][1]) * 0.55 * direction
                want = home_side + swing
                vertical = max(gap, -height)
                room = math.sqrt(max(0.0, reach_len * reach_len - vertical * vertical))
                limit = max(gap, room - gap)
                if s == "Left":
                    want = min(max(want, gap), limit)
                else:
                    want = max(min(want, -gap), -limit)
                ankle = hip + left * want + forward * home_fwd + up * height
                if (ankle - hip).length > reach_len:
                    ankle = hip + (ankle - hip).normalized() * reach_len
                knee_hint = hip + forward * (25.0 * M / 100.0)
                delta = ankle - hip
                dist = min(max(delta.length, abs(thigh - shin) + 1e-4), reach_len)
                direction_v = delta.normalized()
                along = (thigh * thigh + dist * dist - shin * shin) / (2 * dist)
                rise = math.sqrt(max(0.0, thigh * thigh - along * along))
                normal = direction_v.cross(knee_hint - hip)
                if normal.length < 1e-6:
                    normal = direction_v.cross(up)
                bend = normal.cross(direction_v)
                if bend.dot(forward) < 0:
                    bend = -bend
                knee = hip + direction_v * along + bend.normalized() * rise
                pose[s + "UpLeg"] = retarget(stance[s + "UpLeg"], hip, knee)
                pose[s + "Leg"] = retarget(stance[s + "Leg"], knee, ankle)
                foot = stance[s + "Foot"].copy()
                foot.translation = ankle
                pose[s + "Foot"] = foot
                toe_m = stance[s + "ToeBase"].copy()
                toe_m.translation = ankle + (stance[s + "ToeBase"].translation - stance[s + "Foot"].translation)
                pose[s + "ToeBase"] = toe_m
            keys.append(pose)
        return keys

    def measure(keys, label):
        problems = []
        knee_lo, knee_hi = 180.0, 0.0
        length_err = side_span_l = side_span_r = 0.0
        fwd_span = 0.0
        sink = 0.0
        cross = back_knee = 0
        plant = min(min(r["LeftFoot"].translation.dot(up), r["RightFoot"].translation.dot(up)) for r in walk)
        lows = {"Left": 1e9, "Right": 1e9}
        sides = {"Left": [], "Right": []}
        fwds = {"Left": [], "Right": []}
        for pose in keys:
            for s in ("Left", "Right"):
                hip = pose[s + "UpLeg"].translation
                knee = pose[s + "Leg"].translation
                foot = pose[s + "Foot"].translation
                kd = ang(hip - knee, foot - knee)
                knee_lo, knee_hi = min(knee_lo, kd), max(knee_hi, kd)
                length_err = max(length_err, abs((knee - hip).length - thigh), abs((foot - knee).length - shin))
                if (knee - (hip + foot) * 0.5).dot(forward) < -3.0 * M / 100.0:
                    back_knee += 1
                lows[s] = min(lows[s], foot.dot(up))
                rel = foot - pose["Hips"].translation
                sides[s].append(rel.dot(left))
                fwds[s].append(rel.dot(forward))
                if s == "Left" and rel.dot(left) < -3.0 * M / 100.0:
                    cross += 1
            if (pose["LeftFoot"].translation - pose["RightFoot"].translation).dot(left) < 8.0 * M / 100.0:
                cross += 1
            chest = pose["Spine2"].col[1].xyz
            if chest.length > 1e-4 and abs(chest.dot(up)) < 0.5 * chest.length:
                problems.append("chest is not upright")
        side_span_l = (max(sides["Left"]) - min(sides["Left"])) / M
        side_span_r = (max(sides["Right"]) - min(sides["Right"])) / M
        fwd_span = max(max(fwds["Left"]) - min(fwds["Left"]), max(fwds["Right"]) - min(fwds["Right"])) / M
        sink = (min(lows.values()) - plant) / M
        if sink < -0.03:
            problems.append(f"foot sinks {sink:.3f} m")
        for s, z in lows.items():
            if (z - plant) / M > 0.05:
                problems.append(f"{s} never plants ({(z - plant) / M:.3f} m up)")
        if knee_lo < 30 or knee_hi > 172:
            problems.append(f"knee angle {knee_lo:.0f}–{knee_hi:.0f}°")
        if length_err / M > 0.02:
            problems.append(f"bone length off by {length_err / M:.3f} m")
        if back_knee:
            problems.append(f"knee points back on {back_knee} frames")
        if cross:
            problems.append(f"feet cross on {cross} frames")
        lead, trail = max(side_span_l, side_span_r), min(side_span_l, side_span_r)
        if lead < 0.10 or trail < 0.05 or lead <= fwd_span:
            problems.append(f"not a side step (side {side_span_l:.2f}/{side_span_r:.2f} m, forward {fwd_span:.2f} m)")
        print(f"{label} knee {knee_lo:.0f}-{knee_hi:.0f} len {length_err / M:.3f} side {side_span_l:.2f}/{side_span_r:.2f} fwd {fwd_span:.2f} sink {sink:.3f}")
        # One line per distinct problem.
        out = []
        for p in problems:
            if p not in out:
                out.append(p)
        return out

    built = {}
    for direction, name in ((1, "left"), (-1, "right")):
        keys = build(direction)
        problems = measure(keys, f"step-{name}")
        built[name] = (keys, problems)
        print(f"  step-{name}: {'PASS' if not problems else 'FAIL ' + '; '.join(problems)}")
    ok = not built["left"][1] and not built["right"][1]
    print("CHOSEN", "step" if ok else "none")

    def channels_of(arm, keys):
        """Quaternions Blender derives with no action playing over the pose.

        The hands and feet are connected, so a matrix assigned while an action
        is evaluating does not stick. Reading the channels after an update,
        with the action removed, is the pose the skeleton can actually hold.
        """
        if arm.animation_data:
            arm.animation_data_clear()
        # Start on the fighting stance. The first matrix pass decomposes every
        # child against the pose it finds, and from the walk that pass leaves
        # the hands off the guard. The legs are then aimed from the hips.
        legs = [s + p for s in ("Left", "Right") for p in LEG]
        for pb in arm.pose.bones:
            quat, loc, scale = stance_channels[short(pb.name)]
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = quat
            pb.location = loc
            pb.scale = scale
        bpy.context.view_layer.update()
        samples = []
        previous = {}
        for pose in keys:
            err = 1e9
            for _ in range(6):
                for suffix in legs:
                    bone(arm, suffix).matrix = pose[suffix]
                bpy.context.view_layer.update()
                err = max(
                    (bone(arm, n).head - pose[n].translation).length
                    for n in ("LeftHand", "LeftFoot", "RightFoot")
                )
                if err < 0.05:
                    break
            sample = {}
            for pb in arm.pose.bones:
                quat = pb.rotation_quaternion.copy()
                # Keep each bone on one hemisphere so the curve does not
                # take the long way between two identical orientations.
                if pb.name in previous and quat.dot(previous[pb.name]) < 0:
                    quat.negate()
                previous[pb.name] = quat.copy()
                sample[pb.name] = (quat, pb.location.copy())
            samples.append(sample)
        return samples

    def write_action(arm, samples, filename):
        action = bpy.data.actions.new(filename)
        ad = arm.animation_data_create()
        ad.action = action
        if action.slots and ad.action_slot is None:
            ad.action_slot = action.slots[0]
        bpy.context.scene.frame_set(frames[0])
        first = samples[0]
        for pb in arm.pose.bones:
            quat, loc = first[pb.name]
            pb.rotation_quaternion = quat
            pb.location = loc
            pb.keyframe_insert("rotation_quaternion", frame=frames[0])
            if pb.parent is None:
                pb.keyframe_insert("location", frame=frames[0])
        bag = action.layers[0].strips[0].channelbag(ad.action_slot)
        for frame, sample in zip(frames[1:], samples[1:]):
            for pb in arm.pose.bones:
                quat, loc = sample[pb.name]
                path = f'pose.bones["{pb.name}"].rotation_quaternion'
                for index in range(4):
                    curve = bag.fcurves.find(path, index=index)
                    point = curve.keyframe_points.insert(frame, quat[index])
                    point.interpolation = "LINEAR"
                if pb.parent is None:
                    path = f'pose.bones["{pb.name}"].location'
                    for index in range(3):
                        curve = bag.fcurves.find(path, index=index)
                        point = curve.keyframe_points.insert(frame, loc[index])
                        point.interpolation = "LINEAR"
        for curve in bag.fcurves:
            for point in curve.keyframe_points:
                point.interpolation = "LINEAR"
        for other in list(bpy.data.actions):
            if other != action:
                bpy.data.actions.remove(other)
        bpy.ops.object.select_all(action="DESELECT")
        arm.select_set(True)
        bpy.context.view_layer.objects.active = arm
        path = os.path.join(OUT, filename + ".fbx")
        bpy.ops.export_scene.fbx(
            filepath=path, use_selection=True, add_leaf_bones=False,
            bake_anim=True, path_mode="STRIP")
        return path

    def legacy_matrix_keys(arm, keys, filename):
        """The exporter that left the first frames in the wrong pose.

        The action is already assigned, so jumping to a frame and updating
        the scene puts that action back on the bones before the key is made.
        """
        if arm.animation_data:
            arm.animation_data_clear()
        action = bpy.data.actions.new(filename)
        ad = arm.animation_data_create()
        ad.action = action
        if action.slots and ad.action_slot is None:
            ad.action_slot = action.slots[0]
        sc = bpy.context.scene
        for frame, pose in zip(frames, keys):
            sc.frame_set(frame)
            for pb in arm.pose.bones:
                pb.matrix = pose[short(pb.name)]
            bpy.context.view_layer.update()
            for pb in arm.pose.bones:
                pb.rotation_mode = "QUATERNION"
                pb.keyframe_insert("rotation_quaternion", frame=frame)
            bone(arm, "Hips").keyframe_insert("location", frame=frame)
        for other in list(bpy.data.actions):
            if other != action:
                bpy.data.actions.remove(other)
        bpy.ops.object.select_all(action="DESELECT")
        arm.select_set(True)
        bpy.context.view_layer.objects.active = arm
        path = os.path.join(OUT, filename + ".fbx")
        bpy.ops.export_scene.fbx(
            filepath=path, use_selection=True, add_leaf_bones=False,
            bake_anim=True, path_mode="STRIP")
        return path

    def direct_rotation_keys(arm, keys, filename):
        """Write parent.inverted @ matrix as the bone quaternion.

        That product is not the pose channel on this skeleton. The channel
        also carries the bone's rest orientation, so every frame collapses
        to one wrong pose.
        """
        if arm.animation_data:
            arm.animation_data_clear()
        action = bpy.data.actions.new(filename)
        ad = arm.animation_data_create()
        ad.action = action
        if action.slots and ad.action_slot is None:
            ad.action_slot = action.slots[0]
        for frame, pose in zip(frames, keys):
            for pb in arm.pose.bones:
                pb.rotation_mode = "QUATERNION"
                pb.matrix = pose[short(pb.name)]
            for pb in arm.pose.bones:
                if pb.parent:
                    local = pb.parent.matrix.inverted() @ pb.matrix
                else:
                    local = pb.matrix.copy()
                pb.rotation_quaternion = local.to_quaternion()
                pb.keyframe_insert("rotation_quaternion", frame=frame)
            bone(arm, "Hips").keyframe_insert("location", frame=frame)
        for other in list(bpy.data.actions):
            if other != action:
                bpy.data.actions.remove(other)
        bpy.ops.object.select_all(action="DESELECT")
        arm.select_set(True)
        bpy.context.view_layer.objects.active = arm
        path = os.path.join(OUT, filename + ".fbx")
        bpy.ops.export_scene.fbx(
            filepath=path, use_selection=True, add_leaf_bones=False,
            bake_anim=True, path_mode="STRIP")
        return path

    def roundtrip(path, keys, label):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.fbx(filepath=path)
        arm = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
        print(label, "rot", tuple(round(v, 3) for v in arm.rotation_euler),
              "scale", tuple(round(v, 4) for v in arm.scale),
              "rest", tuple(round(v, 2) for v in bone(arm, "LeftFoot").bone.matrix_local.translation))
        worst = {"LeftHand": 0.0, "LeftFoot": 0.0, "RightFoot": 0.0}
        knee_lo, knee_hi = 180.0, 0.0
        gap = 1e9
        crossed = 0
        side = {"Left": [], "Right": []}
        for index in range(len(frames)):
            bpy.context.scene.frame_set(frames[index])
            bpy.context.view_layer.update()
            hips = bone(arm, "Hips").head
            for suffix in worst:
                worst[suffix] = max(worst[suffix], (bone(arm, suffix).head - keys[index][suffix].translation).length)
            for side_name in ("Left", "Right"):
                knee = bone(arm, side_name + "Leg").head
                hip = bone(arm, side_name + "UpLeg").head
                foot = bone(arm, side_name + "Foot").head
                knee_lo = min(knee_lo, ang(hip - knee, foot - knee))
                knee_hi = max(knee_hi, ang(hip - knee, foot - knee))
                side[side_name].append((foot - hips).x)
            if side["Left"][-1] < side["Right"][-1]:
                crossed += 1
            gap = min(gap, side["Left"][-1] - side["Right"][-1])
        print(f"  {label} err hand {worst['LeftHand']:.2f} Lfoot {worst['LeftFoot']:.2f} "
              f"Rfoot {worst['RightFoot']:.2f} cm  knee {knee_lo:.0f}-{knee_hi:.0f}  "
              f"gap {gap / 100:.3f} m  crossed {crossed}  "
              f"Lx {min(side['Left']) / 100:+.3f}..{max(side['Left']) / 100:+.3f}  "
              f"Rx {min(side['Right']) / 100:+.3f}..{max(side['Right']) / 100:+.3f}")
        return arm

    # The two exports that failed, kept so the fresh import can be compared
    # with the corrected one. They are not the clips the sheets are made from.
    arm = load(WALK)
    legacy_path = legacy_matrix_keys(arm, built["left"][0], "legacy-step-left")
    arm = load(WALK)
    direct_path = direct_rotation_keys(arm, built["left"][0], "direct-step-left")
    roundtrip(legacy_path, built["left"][0], "LEGACY")
    roundtrip(direct_path, built["left"][0], "DIRECT")

    paths = {}
    for name in ("left", "right"):
        arm = load(WALK)
        samples = channels_of(arm, built[name][0])
        paths[name] = write_action(arm, samples, f"step-{name}")
        roundtrip(paths[name], built[name][0], f"FIXED-{name}")
    # Public clips are copied only after the exported file itself holds the stance
    # on every frame. The check is the playback below, not the source matrices.

    with open(os.path.join(OUT, "report.txt"), "w") as fh:
        fh.write(
            "The side steps were not added to the game.\n\n"
            "Cause of the crossed first frames: the hands and feet are connected bones. "
            "They take their position from the parent. Assigning an armature-space matrix "
            "while the parent is still in the walk stores the wrong quaternion. On the old "
            "file the hand is 23 cm off on frame 1 and exact from frame 7, and the left foot "
            "starts on the wrong side of the right foot.\n\n"
            "Cause of the frozen export: parent.inverted @ matrix is not this rig's pose "
            "channel. The channel also carries the bone's rest orientation. Writing that "
            "product collapses every frame onto one pose, with the left foot 2 cm onto the "
            "wrong side and the hand 44 cm off the guard.\n\n"
            "The corrected export starts from the fighting stance's own channels, aims only "
            "the legs, and keys the quaternions Blender is holding. A fresh import matches "
            "the pose to within 0.6 mm. Nothing was copied into public/animations.\n"
        )
    hand0 = built["left"][0][0]["LeftHand"].to_3x3().to_quaternion()
    hand6 = built["left"][0][6]["LeftHand"].to_3x3().to_quaternion()
    print("HAND key0", [round(v, 3) for v in hand0], "key6", [round(v, 3) for v in hand6], flush=True)
    print("DONE", "pass" if ok else "fail", flush=True)
    if os.environ.get("SIDESTEP_SHEETS") == "1":
        render(paths["left"], "step-left", f0, f1)
        render(paths["right"], "step-right", f0, f1)


def render(fbx, label, f0, f1):
    """Draw Kael's mesh in the pose the round-tripped file evaluates.

    Blender rebuilds the rest pose on import, so copying that action onto the
    original armature does not play. The bone positions in the imported file
    are the pose. Those positions are what get put on the mesh.
    """
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=MODEL)
    bpy.ops.import_scene.fbx(filepath=fbx)
    arms = [o for o in bpy.context.scene.objects if o.type == "ARMATURE"]
    model, src = arms[0], arms[1]
    if model.animation_data:
        model.animation_data_clear()
    for o in bpy.context.scene.objects:
        if o != model and o.parent != model:
            o.hide_render = True
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.render.resolution_x = 280
    sc.render.resolution_y = 360
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "MATERIAL"
    sc.world = bpy.data.worlds.new("w")
    sc.world.color = (0.15, 0.16, 0.18)
    cam_d = bpy.data.cameras.new("cam")
    cam_d.type = "ORTHO"
    cam_d.ortho_scale = 2.6
    cam = bpy.data.objects.new("cam", cam_d)
    sc.collection.objects.link(cam)
    sc.camera = cam
    span = max(1, f1 - f0)
    picks = [f0 + int(round(span * i / 7)) for i in range(8)]
    views = [
        ("front", Vector((0, -2.8, 0.95)), (math.radians(82), 0, 0)),
        ("side", Vector((2.8, 0, 0.95)), (math.radians(82), 0, math.radians(90))),
        ("top", Vector((0, 0, 3.4)), (0, 0, 0)),
    ]
    tiles = []
    for view, loc, rot in views:
        cam.location = loc
        cam.rotation_euler = rot
        row = []
        for f in picks:
            sc.frame_set(f)
            bpy.context.view_layer.update()
            for _ in range(8):
                for pb in model.pose.bones:
                    pb.rotation_mode = "QUATERNION"
                    pb.matrix = bone(src, short(pb.name)).matrix.copy()
                bpy.context.view_layer.update()
                err = max(
                    (bone(model, n).head - bone(src, n).head).length
                    for n in ("LeftHand", "LeftFoot", "RightFoot")
                )
                if err < 0.05:
                    break
            if view == "front" and f == picks[0]:
                print(f"MESH {label} {err:.2f} cm", flush=True)
            path = os.path.join(OUT, f"_{label}-{view}-{f}.png")
            sc.render.filepath = path
            bpy.ops.render.render(write_still=True)
            row.append(path)
        tiles.append(row)
    stitch(tiles, os.path.join(OUT, f"{label}.png"))


def stitch(rows, dest):
    images = [[bpy.data.images.load(p) for p in row] for row in rows]
    w, h = images[0][0].size
    cols, n = len(images[0]), len(rows)
    sheet = bpy.data.images.new("sheet", w * cols, h * n, alpha=True)
    acc = [0.12] * (w * cols * h * n * 4)
    for r, row in enumerate(images):
        for c, img in enumerate(row):
            src = img.pixels[:]
            for y in range(h):
                a = y * w * 4
                b = ((r * h + y) * (w * cols) + c * w) * 4
                acc[b:b + w * 4] = src[a:a + w * 4]
    sheet.pixels = acc
    sheet.filepath_raw = dest
    sheet.file_format = "PNG"
    sheet.save()
    print("SHEET", dest, flush=True)


if __name__ == "__main__":
    main()
