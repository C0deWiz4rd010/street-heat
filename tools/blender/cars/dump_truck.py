"""The dump truck: a separate cab with two exhaust pipes, then an open tub full of gravel, tipped a little on its
hydraulic ram."""
import math

import kit
from mesh import Mesh, box, chamfer_box, hexa

from common import Body
from traffic import beam, prism, stack, stripe

RECIPE = {
    "stations": [
        (-0.5, 0.95, -0.46, 0.28, 0.36),
        (-0.47, 0.98, -0.55, 0.33, 0.37),
        (0.14, 0.98, -0.55, 0.33, 0.37),
        (0.21, 1.0, -0.55, 0.47, 0.55),
        (0.46, 1.0, -0.55, 0.44, 0.54),
        (0.5, 0.93, -0.46, 0.16, 0.24),
    ],
    "cab": (0.215, 0.47),
    "roofSpan": (0.23, 0.43),
    "cabinBase": 0.46,
    "cabinTop": 0.41,
    "paneSill": 0.1,
}

TILT = 0.045


def build(shape, level):
    body = Body(shape, RECIPE, level == "full")
    mesh = kit.shell(body)
    L, W, H = body.L, body.W, body.H
    z0, z1 = -L * 0.49, L * 0.08
    half, thick = W * 0.49, 0.13
    base = 0.50

    def at(x, y, z):
        """A point of the tub: its front end is raised."""
        return (x, y + (z - z0) * TILT, z)

    def slab(part, x0, x1, ya, yb, za, zb, shade=1.0):
        bottom = [at(x0, ya, za), at(x1, ya, za), at(x1, ya, zb), at(x0, ya, zb)]
        top = [at(x0, yb, za), at(x1, yb, za), at(x1, yb, zb), at(x0, yb, zb)]
        return hexa(part, bottom, top, shade=shade)

    rim = base + 0.72
    # The tipping frame: it fills the wedge between the chassis and the raised tub.
    mesh.merge(prism("dark", [(z0 + 0.2, 0.3), (z1 - 0.05, 0.3), at(0, base - 0.09, z1 - 0.05)[:0:-1], at(0, base - 0.09, z0 + 0.2)[:0:-1]],
                     -W * 0.36, W * 0.36, shade=0.7))
    # The dark frame and tanks under the flanks: a truck chassis, not a car's side.
    mesh.merge(stripe(body, "dark", body.wheel_z[0] + body.arch_r + 0.14, body.wheel_z[-1] - body.arch_r - 0.14, -0.5, -0.08, 2))
    mesh.merge(slab("paint", -half, half, base - 0.1, base + 0.08, z0 + 0.1, z1))
    far = level != "full"
    for side in (-1, 1):
        a, b = sorted((side * (half - thick), side * half))
        mesh.merge(slab("paint", a, b, base, rim, z0 + 0.05, z1))
        if not far:
            mesh.merge(slab("accent", a, b, rim, rim + 0.07, z0 + 0.05, z1))
    mesh.merge(slab("paint", -half, half, base, rim + 0.18, z1 - thick, z1))
    if not far:
        mesh.merge(slab("accent", -half, half, rim + 0.18, rim + 0.25, z1 - thick, z1))
    mesh.merge(slab("paint", -half + thick, half - thick, base, rim - 0.12, z0 + 0.05, z0 + 0.05 + thick))
    # The load: a gravel heap with lumps.
    inner = half - thick
    floor = base + 0.08
    crest = [(0.12, 0.28), (0.3, 0.52), (0.5, 0.68), (0.72, 0.56), (0.9, 0.34)]
    previous = None
    zs = z0 + 0.05 + thick
    length = z1 - thick - zs
    rings = []
    if far:
        crest = [(0.5, 0.66)]
    for k, (f, height) in enumerate(crest):
        z = zs + length * f
        ring = [at(-inner, floor, z), at(-inner * 0.55, floor + height * 0.8, z + 0.06), at(0.1 - 0.2 * (k % 2), floor + height, z),
                at(inner * 0.55, floor + height * 0.75, z - 0.07), at(inner, floor, z)]
        rings.append(ring)
    ends = [[at(x, floor, zs) for x in (-inner, -inner * 0.55, 0, inner * 0.55, inner)]]
    rings = ends + rings + [[at(x, floor, zs + length) for x in (-inner, -inner * 0.55, 0, inner * 0.55, inner)]]
    for g, (a, b) in enumerate(zip(rings, rings[1:])):
        for i in range(4):
            mesh.face("dark", [a[i], a[i + 1], b[i + 1], b[i]], out=(0, 1, 0), shade=(1.0, 0.7, 0.9, 0.6)[(g + i) % 4])
    # Exhaust pipes behind the cab.
    for side in (-1, 1):
        x, z = side * W * 0.4, body.cab_z0 - 0.16
        if far:
            mesh.merge(stack("accent", x, z, [(0.4, 0.1), (body.cab_top + 0.3, 0.1)], 4))
            continue
        mesh.merge(stack("accent", x, z, [(0.4, 0.09), (body.cab_top + 0.22, 0.09)], 6))
        mesh.merge(stack("dark", x, z, [(body.cab_top + 0.2, 0.11), (body.cab_top + 0.34, 0.11)], 6, 0.6))
    if far:
        return body, mesh
    # Boulders on the heap and a dark lining inside the tub: a load, not a bathtub.
    for i, (x, y, z, size) in enumerate(((0.55, 0.4, 0.22, 0.3), (-0.62, 0.42, 0.62, 0.28), (-0.15, 0.66, 0.66, 0.24), (0.5, 0.42, 0.78, 0.24), (-0.3, 0.45, 0.24, 0.26))):
        mesh.merge(box("accent", at(x, floor + y - 0.08, zs + length * z), (size, size * 0.65, size), shade=(0.42, 0.14, 0.3)[i % 3], skip=("bottom",)))
    for side in (-1, 1):
        x = side * (inner - 0.006)
        mesh.face("dark", [at(x, floor, zs), at(x, rim, zs), at(x, rim, z1 - thick), at(x, floor, z1 - thick)], out=(-side, 0, 0), shade=0.6)
    # Ribs on the tub walls, the hinge, the ram and hazard bars at the tail.
    for side in (-1, 1):
        for k in range(1, 4):
            z = z0 + (z1 - z0) * k / 4
            a, b = sorted((side * (half - 0.01), side * (half + 0.045)))
            mesh.merge(slab("paint", a, b, base, rim, z - 0.06, z + 0.06, 0.7))
    mesh.merge(beam("accent", (0, 0.36, z1 + 0.34), (0, base + 0.55, z1 - 0.02), 0.16, 0.16))
    mesh.merge(beam("dark", (0, 0.36, z1 + 0.34), (0, base + 0.22, z1 + 0.16), 0.24, 0.24))
    for k in (-3, -1, 1, 3):
        mesh.merge(box("accent", (k * W * 0.09, 0.14, body.end_rear - 0.008), (W * 0.09, 0.13, 0.012), skip=("front",)))
    mesh.merge(kit.doors(body, body.cab_z0 + 0.1, body.cab_z1 - 0.04, -0.3))
    mesh.merge(kit.grille(body, W * 0.22, -0.28, 0.1, 4))
    mesh.merge(chamfer_box("accent", (0, -0.45, body.end_front + 0.09), (W * 0.86, 0.14, 0.12), 0.04))
    mesh.merge(kit.plate(body, -0.3, 0.22))
    return body, mesh
