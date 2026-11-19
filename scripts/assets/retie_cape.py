"""Re-tie loose cape panels in a Mixamo-rigged binary FBX so they hang from the shoulders.

Mixamo's auto-rigger skins every vertex to its nearest bones, so a cape panel
that hangs under the arm in the T-pose gets tied to the arm and flaps about
with every punch. This finds the panels (separate pieces of the mesh, by vertex
count), takes them out of every bone's skin cluster, and ties each one to its
own side's shoulder and the upper back at the top, blending down through the
spine to the hips at the hem: the panel hangs from the shoulders and follows
the body, not the arm. Everything else in the file is copied as it was (only
the skin clusters' index and weight arrays change).

    python3 scripts/assets/retie_cape.py in.fbx out.fbx [--min 300 --max 400]

Check the result in Blender (or the game) with a clip that moves the arms.
"""
import os, struct, sys, zlib
from collections import defaultdict

sys.path.insert(0, os.path.dirname(__file__))
from fbx_textures_to_jpeg import MAGIC, read_node, walk, write_node  # noqa: E402

ELEM = {"f": ("f", 4), "d": ("d", 8), "l": ("q", 8), "i": ("i", 4), "b": ("?", 1)}


def decode(t, raw):
    length, enc, clen = struct.unpack_from("<III", raw, 0)
    body = raw[12:12 + clen]
    if enc:
        body = zlib.decompress(body)
    code, _ = ELEM[t]
    return list(struct.unpack(f"<{length}{code}", body))


def encode(t, values):
    code, size = ELEM[t]
    body = struct.pack(f"<{len(values)}{code}", *values)
    return struct.pack("<III", len(values), 0, len(body)) + body


def child(node, name):
    return next((c for c in node.children if c.name == name), None)


def node_id(n):
    return struct.unpack("<q", n.props[0][1])[0]


def node_name(n):
    return n.props[1][1].split(b"\x00")[0].decode("utf-8", "replace")


def components(nverts, polys):
    adj = defaultdict(set)
    poly = []
    for i in polys:
        v = ~i if i < 0 else i
        poly.append(v)
        if i < 0:
            for a, b in zip(poly, poly[1:] + poly[:1]):
                adj[a].add(b); adj[b].add(a)
            poly = []
    comp = [-1] * nverts
    parts = []
    for s in range(nverts):
        if comp[s] >= 0:
            continue
        stack, members = [s], []
        comp[s] = len(parts)
        while stack:
            v = stack.pop(); members.append(v)
            for o in adj[v]:
                if comp[o] < 0:
                    comp[o] = len(parts); stack.append(o)
        parts.append(members)
    return parts


def weights_for(t, side):
    """Bone weights down a panel: t is 0 at its top edge, 1 at its hem."""
    w = {
        f"mixamorig:{side}Shoulder": max(0.0, 0.55 - t) * 1.1,
        "mixamorig:Spine2": max(0.0, 1 - abs(t - 0.25) * 2.2) * 0.8,
        "mixamorig:Spine1": max(0.0, 1 - abs(t - 0.6) * 2.5) * 0.7,
        "mixamorig:Spine": max(0.0, 1 - abs(t - 0.85) * 3) * 0.6,
        "mixamorig:Hips": max(0.0, t - 0.7) * 1.6,
    }
    s = sum(w.values()) or 1.0
    return {k: v / s for k, v in w.items() if v > 0}


def retie(src, dst, lo, hi):
    data = open(src, "rb").read()
    assert data.startswith(MAGIC), "not a binary FBX"
    (version,) = struct.unpack_from("<I", data, 23)
    wide = version >= 7500
    pos, nodes = 27, []
    while True:
        node, pos = read_node(data, pos, wide)
        if node is None:
            break
        nodes.append(node)

    geo = next(n for n in walk(nodes) if n.name == "Geometry" and child(n, "Vertices"))
    vp = child(geo, "Vertices").props[0]
    verts = decode(vp[0], vp[1])
    pp = child(geo, "PolygonVertexIndex").props[0]
    nverts = len(verts) // 3
    parts = components(nverts, decode(pp[0], pp[1]))
    panels = [p for p in parts if lo <= len(p) <= hi]
    print(f"{nverts} vertices, {len(parts)} pieces; cape panels: {[len(p) for p in panels]}")
    if not panels:
        raise SystemExit("no cape panels found (adjust --min/--max)")

    # Which bone each skin cluster belongs to (Connections: the bone's Model is connected to its Cluster).
    models = {node_id(n): node_name(n) for n in walk(nodes) if n.name == "Model" and len(n.props) >= 2}
    clusters = {node_id(n): n for n in walk(nodes) if n.name == "Deformer" and len(n.props) >= 3 and n.props[2][1] == b"Cluster"}
    conns = next(n for n in nodes if n.name == "Connections")
    bone_of = {}
    for c in conns.children:
        if c.name == "C" and c.props[0][1] == b"OO":
            a, b = struct.unpack("<q", c.props[1][1])[0], struct.unpack("<q", c.props[2][1])[0]
            if a in models and b in clusters:
                bone_of[b] = models[a]
    by_bone = {bone_of[k]: v for k, v in clusters.items() if k in bone_of}

    # The new weights for every panel vertex.
    new = defaultdict(dict)  # bone -> {vertex: weight}
    cape = set()
    for p in panels:
        cape.update(p)
        ext = [max(verts[v * 3 + a] for v in p) - min(verts[v * 3 + a] for v in p) for a in range(3)]
        up = ext.index(max(ext))  # the panel hangs along its longest extent
        top = max(verts[v * 3 + up] for v in p); bot = min(verts[v * 3 + up] for v in p)
        side = "Left" if sum(verts[v * 3] for v in p) > 0 else "Right"
        for v in p:
            t = (top - verts[v * 3 + up]) / max(1e-9, top - bot)
            for bone, w in weights_for(t, side).items():
                new[bone][v] = w
    missing = [b for b in new if b not in by_bone]
    if missing:
        raise SystemExit(f"no skin cluster for {missing}")

    for bone, cl in by_bone.items():
        ip, wp = child(cl, "Indexes"), child(cl, "Weights")
        idx = decode(ip.props[0][0], ip.props[0][1]) if ip else []
        wts = decode(wp.props[0][0], wp.props[0][1]) if wp else []
        pairs = [(i, w) for i, w in zip(idx, wts) if i not in cape]
        pairs += sorted(new.get(bone, {}).items())
        if ip and wp:
            ip.props[0] = (ip.props[0][0], encode(ip.props[0][0], [i for i, _ in pairs]))
            wp.props[0] = (wp.props[0][0], encode(wp.props[0][0], [w for _, w in pairs]))
        elif new.get(bone):
            raise SystemExit(f"cluster for {bone} has no weight arrays")

    out = bytearray(data[:27])
    off = 27
    for n in nodes:
        b = write_node(n, off, wide)
        out += b
        off += len(b)
    out += data[pos - (25 if wide else 13):]
    with open(dst, "wb") as f:
        f.write(out)
    print(f"{dst}: {len(cape)} cape vertices re-tied to {sorted(new)}")


if __name__ == "__main__":
    a = sys.argv[1:]
    lo, hi = 300, 400
    if "--min" in a:
        i = a.index("--min"); lo = int(a[i + 1]); del a[i:i + 2]
    if "--max" in a:
        i = a.index("--max"); hi = int(a[i + 1]); del a[i:i + 2]
    retie(a[0], a[1], lo, hi)
