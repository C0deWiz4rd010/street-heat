"""Ambient occlusion per corner: rays in fixed golden-spiral directions against the model's own BVH (plus
optional occluders and a ground plane). No Cycles, no GPU, no random numbers."""
import math

from mathutils import Vector
from mathutils.bvhtree import BVHTree

RAYS = 72
REACH = 1.1
STRENGTH = 0.85
FLOOR = 0.3
# Glowing parts stay unshaded so they keep passing the bloom threshold; glass too.
UNSHADED = ("glass", "head", "tail", "glow", "strip", "red", "blue")

DIRECTIONS = []
for _i in range(RAYS):
    _y = 1 - (2 * _i + 1) / RAYS
    _r = math.sqrt(1 - _y * _y)
    _a = _i * 2.399963229728653
    DIRECTIONS.append(Vector((_r * math.cos(_a), _y, _r * math.sin(_a))))


def tree_of(triangles):
    vertices = []
    faces = []
    for points in triangles:
        n = len(vertices)
        vertices.extend(Vector(p) for p in points)
        faces.append((n, n + 1, n + 2))
    return BVHTree.FromPolygons(vertices, faces, all_triangles=True)


def bake(mesh, normals, occluders=(), ground=None, unshaded=()):
    """One occlusion value (FLOOR..1) per corner of `mesh`; parts in UNSHADED or `unshaded` get 1."""
    tree = tree_of([t[1] for t in mesh.tris] + [t[1] for m in occluders for t in m.tris])
    cache = {}

    def occlusion(point, normal):
        n = Vector(normal)
        origin = Vector(point) + n * 0.012
        total = hit = 0.0
        for d in DIRECTIONS:
            c = d.dot(n)
            if c <= 0.05:
                continue
            total += c
            found = tree.ray_cast(origin, d, REACH)
            if found[0] is not None:
                hit += c * math.sqrt(1 - found[3] / REACH)
            elif ground is not None and d.y < 0 and (origin.y - ground) / -d.y < REACH:
                hit += c * 0.7
        return max(FLOOR, 1 - STRENGTH * hit / max(total, 1e-6))

    out = []
    for (part, points, _, shade), corners in zip(mesh.tris, normals):
        values = []
        for q, n in zip(points, corners):
            if part in UNSHADED or part in unshaded:
                values.append(1.0)
                continue
            # Sample a little toward the triangle's centre, so corners in a crease do not start inside a neighbour.
            centre = [(points[0][k] + points[1][k] + points[2][k]) / 3 for k in range(3)]
            inner = tuple(q[k] + (centre[k] - q[k]) * 0.04 for k in range(3))
            key = (tuple(round(v, 3) for v in q), tuple(round(v, 1) for v in n))
            if key not in cache:
                cache[key] = occlusion(inner, n)
            values.append(cache[key] * shade)
        out.append(values)
    return out
