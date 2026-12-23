"""Writes the vehicle models as glTF 2.0 binary (KHR_mesh_quantization), deterministically.

THE CONTRACT between Blender and the game (the reader in the game and scripts/lib/glbRead.mjs follow it):
  axes      x across (the car's "left" parts have x < 0, as in wheelLayout), y up, z forward; metres
  files     cars.glb: player bodies and their lights. traffic.glb: every other body and its lights, tyres, rims,
            beacons
  version   asset.extras.contract = CONTRACT
  nodes     one node with one mesh per model and level, all listed in scene 0, placed at the origin:
              body/<shape key>/<level>              parts paint glass trim dark accent glow strip
              lights/<style>/<shape key>/<level>    parts head tail (with the thin light strips of Phase 8) and dark
                                                    (the lamp housings, near level only)
              beacons/<style>/<shape key>/<level>   parts base red blue
              part/<name>/<shape key>/<level>       an attachment of vehicleParts.js, fitted to that body, in the body's
                                                    coordinates; parts paint trim dark accent head glow
              upgrade/<name>/<shape key>/full       one upgrade part of the player's car (applyTuning), part dark:
                                                    skirtL skirtR wing postL postR scoop bumper
              tire/<style>/<level>                  part tire, axle along x, centred; no inner side
              rim/<style>/<level>                   part rim, axle along x, centred: only the outer face, toward +x
                                                    (with the brake disc). The game turns left wheels round.
            <shape key> = body:length:width:height as in the game data; <level> = full | lod; wheels also have "player" (optional for the
            reader, which falls back to full).
            A part without triangles is left out.
            (upgrade nodes have no lod.)
  extras    node.extras = {kind, level, name, key?, style?, anchors?, builtIn?}; builtIn (body nodes) names the parts
            of vehicleParts.js the body already has, so the game adds no boxes for them; anchors (body nodes, metres, not scaled):
            roof hood tail frontBumper rearBumper sideL sideR lightbar exhaustL exhaustR trailL trailR -> [x, y, z]
            primitive.extras = {part}
  vertices  POSITION   int16 x3, not normalised, stride 8; node.scale = 1 / 2048 turns it into metres
            NORMAL     int8 x3 normalised, stride 4
            COLOR_0    uint8 x3 normalised, stride 4: the baked shading (ambient occlusion) as grey; the game
                       multiplies it with the part colour. 1 (white) on glass and glowing parts.
            indices    uint16
"""
import json
import struct

# Version of the contract above; the game's reader takes no other (an outdated file falls back).
CONTRACT = 1
UNITS = 2048
PART_ORDER = ["paint", "glass", "trim", "dark", "accent", "head", "tail", "glow", "strip", "base", "red", "blue", "tire", "rim"]


def pad(data, fill=b"\0"):
    return data + fill * (-len(data) % 4)


def write(path, nodes):
    """nodes: [(name, extras, mesh, normals, shading)] in the order they are stored."""
    buffer = b""
    views, accessors, meshes, out_nodes = [], [], [], []

    def view(data, target, stride=None):
        nonlocal buffer
        entry = {"buffer": 0, "byteOffset": len(buffer), "byteLength": len(data), "target": target}
        if stride:
            entry["byteStride"] = stride
        views.append(entry)
        buffer += pad(data)
        return len(views) - 1

    for name, extras, mesh, normals, shading in nodes:
        parts = {}
        for (part, points, _, _), corner_normals, values in zip(mesh.tris, normals, shading):
            entry = parts.setdefault(part, {"map": {}, "vertices": [], "indices": []})
            tri = []
            for q, n, a in zip(points, corner_normals, values):
                vertex = (
                    *(int(round(q[k] * UNITS)) for k in range(3)),
                    *(int(round(n[k] * 127)) for k in range(3)),
                    int(round(255 * min(1.0, max(0.0, a)))),
                )
                index = entry["map"].get(vertex)
                if index is None:
                    index = entry["map"][vertex] = len(entry["vertices"])
                    entry["vertices"].append(vertex)
                tri.append(index)
            if len(set(tri)) == 3:
                entry["indices"].extend(tri)
        primitives = []
        for part in PART_ORDER:
            if part not in parts:
                continue
            vertices, indices = parts[part]["vertices"], parts[part]["indices"]
            if len(vertices) > 65535:
                raise ValueError("%s %s: too many vertices" % (name, part))
            count = len(vertices)
            position = b"".join(struct.pack("<3h2x", *v[:3]) for v in vertices)
            normal = b"".join(struct.pack("<3bx", *v[3:6]) for v in vertices)
            color = b"".join(struct.pack("<3Bx", v[6], v[6], v[6]) for v in vertices)
            attributes = {}
            for key, data, component, stride, normalized in (
                ("POSITION", position, 5122, 8, False),
                ("NORMAL", normal, 5120, 4, True),
                ("COLOR_0", color, 5121, 4, True),
            ):
                accessor = {"bufferView": view(data, 34962, stride), "componentType": component, "count": count, "type": "VEC3"}
                if normalized:
                    accessor["normalized"] = True
                if key == "POSITION":
                    accessor["min"] = [min(v[i] for v in vertices) for i in range(3)]
                    accessor["max"] = [max(v[i] for v in vertices) for i in range(3)]
                attributes[key] = len(accessors)
                accessors.append(accessor)
            data = struct.pack("<%dH" % len(indices), *indices)
            accessors.append({"bufferView": view(data, 34963), "componentType": 5123, "count": len(indices), "type": "SCALAR"})
            primitives.append({"attributes": attributes, "indices": len(accessors) - 1, "material": PART_ORDER.index(part), "extras": {"part": part}})
        out_nodes.append({"name": name, "mesh": len(meshes), "scale": [1 / UNITS] * 3, "extras": extras})
        meshes.append({"name": name, "primitives": primitives})

    document = {
        "asset": {"version": "2.0", "generator": "street-heat tools/blender", "extras": {"contract": CONTRACT}},
        "extensionsUsed": ["KHR_mesh_quantization"],
        "extensionsRequired": ["KHR_mesh_quantization"],
        "scene": 0,
        "scenes": [{"nodes": list(range(len(out_nodes)))}],
        "nodes": out_nodes,
        "meshes": meshes,
        "materials": [{"name": part} for part in PART_ORDER],
        "accessors": accessors,
        "bufferViews": views,
        "buffers": [{"byteLength": len(buffer)}],
    }
    text = pad(json.dumps(document, separators=(",", ":"), sort_keys=True).encode(), b" ")
    data = (
        struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(buffer))
        + struct.pack("<I4s", len(text), b"JSON") + text
        + struct.pack("<I4s", len(buffer), b"BIN\0") + buffer
    )
    with open(path, "wb") as handle:
        handle.write(data)
    return len(data)
