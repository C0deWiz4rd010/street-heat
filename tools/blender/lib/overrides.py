"""Hand-made models: overrides/<name>.blend replaces the script model of that name (see build.mjs --only).
In the file, objects are named <level>.<part> ("full.paint", "lod.glass"; a Blender suffix like .001 is fine),
empties anchor.<name> move anchors. Blender's front (-Y) is the game's front. A level without objects keeps the
script model."""
import os

import bpy

from glb import PART_ORDER
from mesh import Mesh


def game(v):
    return (v[0], v[2], -v[1])


def apply(tool, name, level, mesh, extras):
    path = os.path.join(tool, "overrides", "%s.blend" % name)
    if not name or not os.path.exists(path):
        return mesh
    with bpy.data.libraries.load(path) as (source, target):
        target.objects = sorted(source.objects)
    out = Mesh()
    objects = [o for o in target.objects if o is not None]
    for obj in sorted(objects, key=lambda o: o.name):
        pieces = obj.name.split(".")
        if pieces[0] == "anchor" and len(pieces) > 1 and extras and "anchors" in extras:
            extras["anchors"][pieces[1]] = [round(v, 4) for v in game(obj.location)]
        if pieces[0] != level or len(pieces) < 2 or obj.type != "MESH":
            continue
        part = pieces[1]
        if part not in PART_ORDER:
            raise ValueError("%s: unknown part %s" % (path, part))
        data = obj.data
        data.calc_loop_triangles()
        for tri in data.loop_triangles:
            out.tri(part, *[game(obj.matrix_basis @ data.vertices[i].co) for i in tri.vertices])
    for obj in objects:
        bpy.data.objects.remove(obj)
    if not out.tris:
        return mesh
    print("[art] override %s.blend replaces %s (%s)" % (name, name, level))
    return out
