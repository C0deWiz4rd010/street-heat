"""Shapes the traffic recipes share: extruded side profiles, round stacks, beams and the roof furniture that makes
a class readable from the camera above."""
import math

import kit
from mesh import Mesh, box, chamfer_box, hexa, loft


def prism(part, profile, x0, x1, extra=False, shade=1.0):
    """A convex side profile [(z, y), ...] drawn across from x0 to x1."""
    mesh = loft([[(x, y, z) for z, y in profile] for x in (x0, x1)], lambda g, i: (part, shade), part)
    if extra:
        mesh.tris = [(p, points, True, s) for p, points, _, s in mesh.tris]
    return mesh


def stack(part, x, z, levels, sides=8, shade=1.0):
    """A round body of rings [(y, radius)] around a vertical axis (cones, scoops, helmets, drums)."""
    rings = [[(x + math.cos(2 * math.pi * k / sides) * r, y, z + math.sin(2 * math.pi * k / sides) * r)
              for k in range(sides)] for y, r in levels]
    return loft(rings, lambda g, i: (part, shade), part)


def roof_top(body):
    return body.shape["roofY"] + 0.035


def hatch(body, z, half=0.28, depth=0.42, x=0.0):
    """A roof hatch: a pale rim around a dark lid."""
    y = roof_top(body)
    mesh = box("accent", (x, y + 0.012, z), (half * 2, 0.05, depth), skip=("bottom",))
    mesh.merge(box("dark", (x, y + 0.045, z), (half * 1.5, 0.025, depth * 0.72), skip=("bottom",)))
    return mesh


def vent_unit(body, z, width, depth, height=0.14, fans=2):
    """An air conditioner on a roof: a bevelled pale case with dark fans."""
    y = roof_top(body)
    mesh = box("accent", (0, y + height / 2, z), (width, height, depth), skip=("bottom",))
    for k in range(fans):
        offset = (k - (fans - 1) / 2) * depth / fans
        radius = min(width, depth / fans) * 0.32
        mesh.merge(stack("dark", 0, z + offset, [(y + height - 0.01, radius), (y + height + 0.02, radius * 0.85)], 8, 0.8))
    return mesh


def panel(body, part, side, z0, z1, y0, y1, offset=0.012, columns=1, shade=1.0):
    """An upright field on a flank (stripes, door leaves): it follows the wall along z, but stays vertical, so a
    tall flank that leans a little never turns it away from the camera above."""
    mesh = Mesh()
    zs = [z0 + (z1 - z0) * i / columns for i in range(columns + 1)]
    for a, b in zip(zs, zs[1:]):
        xa, xb = (side * (body.side_x(z, y1) + offset) for z in (a, b))
        mesh.face(part, [(xa, y0, a), (xb, y0, b), (xb, y1, b), (xa, y1, a)], out=(side, 0, 0), shade=shade)
    return mesh


def stripe(body, part, z0, z1, y0, y1, columns=2):
    """A band along both flanks."""
    mesh = Mesh()
    for side in (-1, 1):
        mesh.merge(panel(body, part, side, z0, z1, y0, y1, 0.012, columns))
    return mesh


def far_box(part, centre, size):
    return box(part, centre, size, skip=("bottom",))


def beam(part, a, b, width, height, extra=False, shade=1.0):
    """A square bar from a to b (both in the middle plane or parallel to it): [(x, y, z)]."""
    dz, dy = b[2] - a[2], b[1] - a[1]
    n = math.hypot(dz, dy) or 1.0
    uy, uz = dz / n * height / 2, -dy / n * height / 2

    def ring(p):
        return [(p[0] - width / 2, p[1] - uy, p[2] - uz), (p[0] + width / 2, p[1] - uy, p[2] - uz),
                (p[0] + width / 2, p[1] + uy, p[2] + uz), (p[0] - width / 2, p[1] + uy, p[2] + uz)]

    return hexa(part, ring(a), ring(b), extra=extra, shade=shade)
