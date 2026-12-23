"""Build checks. A model that fails one of them is not written."""
import gzip
import math

from mathutils import Vector

import bake
from mesh import cross, dot, norm, sub

TOLERANCE = 0.05
FENDER_REACH = 0.32  # around an axle, beyond the tyre radius, the flank may swell into a fender
FILE_LIMIT = 650 * 1024
TOTAL_LIMIT = 1400 * 1024
# Triangles per car including its four wheels (section 5 of the plan).
LIMITS = {"player": {"full": 5500, "lod": 650}, "npc": {"full": 3000, "lod": 650}}


class CheckError(Exception):
    pass


def finite(name, mesh, normals, shading):
    for (_, points, _, _), corners, values in zip(mesh.tris, normals, shading):
        for q in list(points) + list(corners):
            if not all(math.isfinite(v) for v in q):
                raise CheckError("%s: NaN or infinite coordinate" % name)
        if not all(math.isfinite(v) for v in values):
            raise CheckError("%s: NaN shading" % name)


def bounds(mesh, parts=None):
    points = [q for part, tri, extra, _ in mesh.tris if not extra and (parts is None or part in parts) for q in tri]
    return [min(q[k] for q in points) for k in range(3)], [max(q[k] for q in points) for k in range(3)]


def dimensions(name, mesh, shape):
    """Lower body, roof height and wheel arches as the game has them today, within 5 cm."""
    half_l, half_w, half_h = shape["length"] / 2, shape["width"] / 2, shape["height"] / 2
    low, high = bounds(mesh, ("paint",))
    bike = len(shape["wheels"]) == 2
    # The width of the body is measured beside the wheels; over them the fenders reach out to the tyre's face.
    tyre_out = abs(shape["wheels"][0]["x"]) + shape["tyreWidth"] / 2
    beside, fender = 0.0, 0.0
    for part, tri, extra, _ in mesh.tris:
        if part != "paint" or extra:
            continue
        for x, y, z in tri:
            if y >= half_h - 0.1:
                continue
            if any(abs(z - w["z"]) < w["radius"] + FENDER_REACH for w in shape["wheels"]):
                fender = max(fender, abs(x))
            else:
                beside = max(beside, abs(x))
    checks = [
        ("rear end", low[2], -half_l), ("front end", high[2], half_l),
        ("side beside the wheels", beside, half_w),
        ("bottom", low[1], -half_h),
        ("roof", bounds(mesh, ("trim",))[1][1], shape["roofY"] + 0.035),
    ]
    # A bike is open: it has no flanks to measure and no fenders that reach a tyre's face.
    if bike:
        checks = [c for c in checks if c[0] != "side beside the wheels"]
    elif not tyre_out - 0.005 <= fender <= tyre_out + 0.03:
        raise CheckError("%s: fender at %.3f, tyre face at %.3f" % (name, fender, tyre_out))
    for label, value, wanted in checks:
        if abs(value - wanted) > TOLERANCE:
            raise CheckError("%s: %s at %.3f, expected %.3f" % (name, label, value, wanted))
    for wheel in shape["wheels"]:
        for part, tri, _, _ in mesh.tris:
            if part != "paint":
                continue
            for x, y, z in tri:
                if abs(x - wheel["x"]) < 0.17 and math.hypot(y - wheel["y"], z - wheel["z"]) < wheel["radius"] - 0.01:
                    raise CheckError("%s: body cuts into the wheel at (%.2f, %.2f, %.2f)" % (name, x, y, z))


def wheel_size(name, mesh, radius, width):
    low, high = bounds(mesh)
    for label, value, wanted in (("radius", high[1], radius), ("radius", -low[1], radius), ("width", high[0] - low[0], width)):
        if abs(value - wanted) > TOLERANCE:
            raise CheckError("%s: %s %.3f, expected %.3f" % (name, label, value, wanted))


def rim_size(name, mesh, radius, deepest):
    """A rim has only its outer face (+x) and must not stick out."""
    low, high = bounds(mesh)
    if abs(high[1] - radius) > TOLERANCE or not 0.1 < high[0] <= deepest + 0.002 or low[0] < 0:
        raise CheckError("%s: radius %.3f, depth %.3f..%.3f" % (name, high[1], low[0], high[0]))


def facing(tri):
    a, b, c = tri
    return norm(cross(sub(b, a), sub(c, a)))


def holes(name, mesh, shape):
    """Every ray from above over the footprint must end on an upward surface above the floor of the car."""
    tris = [t[1] for t in mesh.tris]
    tree = bake.tree_of(tris)
    floor = -shape["height"] / 2 + 0.08
    bad = []
    for iz in range(90):
        for ix in range(31):
            x = (ix / 30 - 0.5) * shape["width"] * 0.86 + 0.0013
            z = (iz / 89 - 0.5) * shape["length"] * 0.93 + 0.0017
            hit = tree.ray_cast(Vector((x, 5.0, z)), Vector((0, -1, 0)))
            if hit[0] is None or hit[0].y < floor or facing(tris[hit[2]])[1] <= 0:
                bad.append((round(x, 2), round(z, 2)))
    if bad:
        raise CheckError("%s: %d holes seen from above, e.g. %s" % (name, len(bad), bad[:4]))


def flipped(name, mesh):
    """Seen from above, the sides, front and rear, the first surface on a ray must face the viewer."""
    tris = [t[1] for t in mesh.tris]
    tree = bake.tree_of(tris)
    low = [min(q[k] for t in tris for q in t) for k in range(3)]
    high = [max(q[k] for t in tris for q in t) for k in range(3)]
    for axis, sign in ((1, -1), (0, 1), (0, -1), (2, 1), (2, -1)):
        u, v = (axis + 1) % 3, (axis + 2) % 3
        direction = [0, 0, 0]
        direction[axis] = sign
        rays = bad = 0
        culprits = []
        for i in range(60):
            for j in range(60):
                origin = [0.0, 0.0, 0.0]
                origin[axis] = -sign * 9
                origin[u] = low[u] + (high[u] - low[u]) * (i + 0.5137) / 60
                origin[v] = low[v] + (high[v] - low[v]) * (j + 0.4871) / 60
                hit = tree.ray_cast(Vector(origin), Vector(direction))
                if hit[0] is None:
                    continue
                rays += 1
                if dot(facing(tris[hit[2]]), direction) > 0.02:
                    bad += 1
                    part = mesh.tris[hit[2]][0]
                    culprits.append((part, tuple(round(c, 2) for c in hit[0])))
        if bad > rays * 0.004:
            raise CheckError("%s: %d of %d rays hit a flipped face (axis %d, direction %d): %s" % (name, bad, rays, axis, sign, culprits[:5]))


def triangles(name, count, group, level):
    limit = LIMITS["player" if group == "player" else "npc"][level]
    if count > limit:
        raise CheckError("%s %s: %d triangles with wheels, limit %d" % (name, level, count, limit))


def file_sizes(paths):
    total = 0
    for path in paths:
        with open(path, "rb") as handle:
            size = len(gzip.compress(handle.read(), compresslevel=9, mtime=0))
        if size > FILE_LIMIT:
            raise CheckError("%s: %d bytes gzipped, limit %d" % (path, size, FILE_LIMIT))
        total += size
    if total > TOTAL_LIMIT:
        raise CheckError("models: %d bytes gzipped together, limit %d" % (total, TOTAL_LIMIT))
