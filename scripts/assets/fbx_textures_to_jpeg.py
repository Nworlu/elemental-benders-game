"""Shrink the textures packed inside binary FBX models, leaving everything else as it is.

Most of a character model's size is its texture, packed in as a PNG. This
rewrites each packed PNG (and TGA/BMP) as a JPEG of the same size (macOS `sips`
does the encoding), and points the file name at .jpg so loaders treat it as
one. The skeleton, mesh, skin weights and animation data are copied byte for
byte: only the texture blobs change, and the nodes' end offsets are recomputed.

    python3 scripts/assets/fbx_textures_to_jpeg.py public/models/kael/kael.fbx ... [--quality 85] [--max 2048]

Binary FBX 7.x (32-bit offsets before 7500, 64-bit from 7500).
"""
import os, struct, subprocess, sys, tempfile

MAGIC = b"Kaydara FBX Binary  \x00\x1a\x00"


class Node:
    __slots__ = ("name", "props", "children", "closed")

    def __init__(self, name, props, children, closed):
        # closed: the node's record ended with a null record (kept as found, so the rest of the file is unchanged)
        self.name, self.props, self.children, self.closed = name, props, children, closed


def read_prop(data, pos):
    """One property: returns (type, raw bytes after the type code, new position). Arrays are kept encoded."""
    t = chr(data[pos]); pos += 1
    fixed = {"Y": 2, "C": 1, "I": 4, "F": 4, "D": 8, "L": 8}
    if t in fixed:
        n = fixed[t]
        return t, data[pos:pos + n], pos + n
    if t in "fdlib":
        length, enc, clen = struct.unpack_from("<III", data, pos)
        elem = {"f": 4, "d": 8, "l": 8, "i": 4, "b": 1}[t]
        size = clen if enc else length * elem
        return t, data[pos:pos + 12 + size], pos + 12 + size
    if t in "SR":
        (n,) = struct.unpack_from("<I", data, pos)
        return t, data[pos + 4:pos + 4 + n], pos + 4 + n
    raise ValueError(f"unknown property type {t!r} at {pos}")


def read_node(data, pos, wide):
    head = "<QQQ" if wide else "<III"
    hs = struct.calcsize(head)
    end, nprops, plen = struct.unpack_from(head, data, pos)
    nlen = data[pos + hs]
    if end == 0:
        return None, pos + hs + 1  # the null record that closes a list
    name = data[pos + hs + 1:pos + hs + 1 + nlen].decode("ascii", "replace")
    p = pos + hs + 1 + nlen
    props = []
    for _ in range(nprops):
        t, raw, p = read_prop(data, p)
        props.append((t, raw))
    children = []
    closed = p < end
    while p < end:
        child, p = read_node(data, p, wide)
        if child is None:
            break
        children.append(child)
    return Node(name, props, children, closed), end


def write_prop(t, raw):
    if t in "SR":
        return t.encode() + struct.pack("<I", len(raw)) + raw
    return t.encode() + raw


def write_node(node, offset, wide):
    head = "<QQQ" if wide else "<III"
    hs = struct.calcsize(head)
    name = node.name.encode("ascii")
    props = b"".join(write_prop(t, raw) for t, raw in node.props)
    body = bytearray()
    cur = offset + hs + 1 + len(name) + len(props)
    for c in node.children:
        b = write_node(c, cur, wide)
        body += b
        cur += len(b)
    if node.closed:
        null = b"\x00" * (hs + 1)
        body += null
        cur += len(null)
    return struct.pack(head, cur, len(node.props), len(props)) + bytes([len(name)]) + name + props + bytes(body)


def to_jpeg(blob, quality, max_px):
    with tempfile.TemporaryDirectory() as d:
        src, dst = os.path.join(d, "in"), os.path.join(d, "out.jpg")
        with open(src, "wb") as f:
            f.write(blob)
        cmd = ["sips", "-s", "format", "jpeg", "-s", "formatOptions", str(quality)]
        if max_px:
            cmd += ["-Z", str(max_px)]  # fit within max_px, keeping the aspect (UVs are 0..1, so any size maps the same)
        subprocess.run(cmd + [src, "--out", dst], check=True, capture_output=True)
        with open(dst, "rb") as f:
            return f.read()


def walk(nodes):
    for n in nodes:
        yield n
        yield from walk(n.children)


def convert(path, quality, max_px=0):
    data = open(path, "rb").read()
    if not data.startswith(MAGIC):
        print(f"skip {path}: not a binary FBX")
        return
    (version,) = struct.unpack_from("<I", data, 23)
    wide = version >= 7500
    pos, nodes = 27, []
    while True:
        node, pos = read_node(data, pos, wide)
        if node is None:
            break
        nodes.append(node)
    changed = 0
    for n in walk(nodes):
        if n.name != "Video":
            continue
        for c in n.children:
            if c.name == "Content" and c.props and c.props[0][0] == "R" and len(c.props[0][1]) > 1000:
                blob = c.props[0][1]
                if blob[:3] == b"\xff\xd8\xff":
                    continue  # already a JPEG
                c.props[0] = ("R", to_jpeg(blob, quality, max_px))
                changed += 1
            if c.name in ("RelativeFilename", "Filename") and c.props and c.props[0][0] == "S":
                s = c.props[0][1].decode("utf-8", "replace")
                root, ext = os.path.splitext(s)
                if ext.lower() in (".png", ".tga", ".bmp"):
                    c.props[0] = ("S", (root + ".jpg").encode())
        # The texture node's file names too, so they match.
    for n in walk(nodes):
        if n.name == "Texture":
            for c in n.children:
                if c.name in ("FileName", "RelativeFilename") and c.props and c.props[0][0] == "S":
                    s = c.props[0][1].decode("utf-8", "replace")
                    root, ext = os.path.splitext(s)
                    if ext.lower() in (".png", ".tga", ".bmp"):
                        c.props[0] = ("S", (root + ".jpg").encode())
    if not changed:
        print(f"{path}: no packed PNG to shrink")
        return
    out = bytearray(data[:27])
    off = 27
    for n in nodes:
        b = write_node(n, off, wide)
        out += b
        off += len(b)
    out += data[pos - (25 if wide else 13):]  # the null record closing the top level, and the footer, as they were
    before = len(data)
    with open(path, "wb") as f:
        f.write(out)
    print(f"{path}: {before / 1e6:.1f} MB -> {len(out) / 1e6:.1f} MB ({changed} texture{'s' if changed > 1 else ''})")


if __name__ == "__main__":
    args = sys.argv[1:]
    opts = {"--quality": 85, "--max": 0}
    for k in list(opts):
        if k in args:
            i = args.index(k)
            opts[k] = int(args[i + 1])
            del args[i:i + 2]
    for p in args:
        convert(p, opts["--quality"], opts["--max"])
