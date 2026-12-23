"""The boss's armoured transporter: a bunker on wheels. A wedge plow with teeth and hazard chevrons, slit windows,
riveted skirt plates, a turret hatch, two smoke stacks and amber warning lamps all round the roof."""
import kit
from mesh import Mesh, box, hexa

from common import Body
from police import slab
from traffic import roof_top, stack

RECIPE = {
    "crown": 0.01,
    "archStep": 30,
    "stations": [
        (-0.5, 0.97, -0.44, 0.40, 0.48),
        (-0.47, 1.0, -0.525, 0.43, 0.50),
        (0.0, 1.0, -0.525, 0.43, 0.50),
        (0.26, 1.0, -0.525, 0.43, 0.50),
        (0.34, 1.0, -0.525, 0.36, 0.45),
        (0.46, 0.98, -0.525, 0.24, 0.33),
        (0.5, 0.93, -0.43, 0.14, 0.22),
    ],
    "cab": (-0.485, 0.27),
    "roofSpan": (-0.465, 0.18),
    "cabinBase": 0.485,
    "cabinTop": 0.42,
    "sidePanes": [(0.04, 0.16)],
    "backPanes": [],
    "paneSill": 0.34,
    "paneHead": 0.11,
    "noInterior": True,
}


def spike(part, x, y, z, side, reach, half):
    """A four-sided point sticking out of a flank."""
    mesh = Mesh()
    base = [(x, y - half, z - half), (x, y + half, z - half), (x, y + half, z + half), (x, y - half, z + half)]
    tip = (x + side * reach, y, z)
    for i in range(4):
        a, b = base[i], base[(i + 1) % 4]
        outward = (side * half, (a[1] + b[1]) / 2 - y, (a[2] + b[2]) / 2 - z)
        mesh.face(part, [a, b, tip], out=outward, extra=True)
    return mesh


def _plow(body, full):
    """The wedge in front of the nose."""
    front = body.end_front
    half = body.W * 0.5
    mesh = hexa("dark", [(-half, -0.5, front - 0.04), (half, -0.5, front - 0.04), (half * 0.78, -0.5, front + 0.42), (-half * 0.78, -0.5, front + 0.42)],
                [(-half, 0.08, front - 0.04), (half, 0.08, front - 0.04), (half * 0.78, -0.2, front + 0.4), (-half * 0.78, -0.2, front + 0.4)])
    # Hazard chevrons on the sloped face.
    count = 6 if full else 4
    step = half * 1.5 / count
    for k in range(count):
        if k % 2:
            continue
        x = -half * 0.75 + step * k
        mesh.face("accent", [(x, -0.188, front + 0.405), (x + step, -0.188, front + 0.405), (x + step * 1.6, 0.093, front - 0.02), (x + step * 0.6, 0.093, front - 0.02)],
                  out=(0, 1, 0.6))
    if not full:
        return mesh
    for k in range(3):
        x = half * 0.62 * (k - 1)
        mesh.merge(hexa("accent", [(x - 0.07, -0.42, front + 0.4), (x + 0.07, -0.42, front + 0.4), (x + 0.015, -0.37, front + 0.66), (x - 0.015, -0.37, front + 0.66)],
                        [(x - 0.07, -0.28, front + 0.4), (x + 0.07, -0.28, front + 0.4), (x + 0.015, -0.34, front + 0.66), (x - 0.015, -0.34, front + 0.66)], extra=True, shade=0.8))
    return mesh


def build(shape, level):
    full = level == "full"
    body = Body(shape, RECIPE, full)
    mesh = kit.shell(body)
    W, H = body.W, body.H
    rear = body.end_rear
    top, z0, z1 = roof_top(body), body.top_z0, body.top_z1
    y0 = body.cab_base
    mesh.merge(_plow(body, full))
    # The amber lamps: a row over the windscreen and long strips along the roof edges (lit body parts).
    edge = body.cab_ht - 0.04
    mesh.merge(box("dark", (0, top + 0.045, z1 - 0.12), (body.cab_ht * 1.8, 0.09, 0.18), skip=("bottom",)))
    for x in (-0.62, 0.0, 0.62):
        mesh.merge(box("head", (x * body.cab_ht / 0.95, top + 0.105, z1 - 0.12), (0.32, 0.05, 0.13), skip=("bottom",)))
    for side in (-1, 1):
        mesh.merge(box("head", (side * edge, top + 0.035, z0 + 1.15), (0.09, 0.07, 1.9), skip=("bottom",)))
    # A raised grey armour plate: the roof does not disappear into the night.
    mesh.merge(box("paint", (0, top + 0.02, z0 + 1.15), (body.cab_ht * 1.45, 0.06, 1.75), extra=True, skip=("bottom",)))
    # The turret with its hatch, set back behind the middle of the roof.
    turret = z0 + 1.15
    if full:
        mesh.merge(stack("paint", 0, turret, [(top - 0.02, 0.62), (top + 0.2, 0.52), (top + 0.24, 0.4)], 8))
        mesh.merge(stack("dark", 0, turret, [(top + 0.22, 0.36), (top + 0.29, 0.3), (top + 0.31, 0.05)], 8))
    else:
        mesh.merge(stack("dark", 0, turret, [(top - 0.02, 0.56), (top + 0.24, 0.42)], 4))
    # Two smoke stacks behind the turret.
    for side in (-1, 1):
        x = side * body.cab_ht * 0.7
        if full:
            mesh.merge(stack("dark", x, z0 + 0.22, [(top - 0.02, 0.13), (top + 0.42, 0.13), (top + 0.45, 0.17), (top + 0.52, 0.15)], 6))
        else:
            mesh.merge(box("dark", (x, top + 0.25, z0 + 0.22), (0.28, 0.54, 0.28), skip=("bottom",)))
    # The water cannon on the turret.
    mesh.merge(box("dark", (0, top + 0.25, turret + 0.78), (0.2, 0.17, 0.8), extra=True, skip=("back",)))
    if full:
        mesh.merge(box("accent", (0, top + 0.25, turret + 1.22), (0.27, 0.23, 0.14), extra=True))
    # Hazard bars across the front and the back of the roof.
    for z, keys in ((z1 - 0.3, (-2, 0, 2)), (z0 + 0.14, (-1, 1) if full else ())):
        for k in keys:
            x = k * 0.36
            mesh.face("accent", [(x - 0.17, top + 0.012, z - 0.32), (x + 0.03, top + 0.012, z - 0.32), (x + 0.19, top + 0.012, z), (x - 0.01, top + 0.012, z)], out=(0, 1, 0))
    for side in (-1, 1):
        # Armour skirts: a thick belt between the wheels, spikes along it and along the shoulder.
        x = side * (body.section(0).x + 0.05)
        mesh.merge(box("dark", (x, -0.24, 0), (0.12, 0.46, 2.1), extra=True))
        for z in ((-0.8, -0.27, 0.27, 0.8) if full else ()):
            mesh.merge(spike("accent", x + side * 0.05, -0.1, z, side, 0.3, 0.1))
        if not full:
            continue
        # Plates on the bunker, a firing port in each.
        for k in range(2):
            za = body.cab_z0 + 0.18 + 1.38 * k
            mesh.merge(slab(body, "trim", side, za, za + 1.2, y0 + 0.06, y0 + 0.6, 0.05))
            mesh.merge(slab(body, "accent", side, za + 0.34, za + 0.86, y0 + 0.32, y0 + 0.47, 0.056, 0.55))
            mesh.merge(slab(body, "dark", side, za + 0.4, za + 0.8, y0 + 0.365, y0 + 0.425, 0.066, 0.25))
        # Ram bars along the front fenders.
        mesh.merge(kit.tube("dark", [(side * W * 0.46, 0.02, body.end_front + 0.05), (side * W * 0.46, 0.34, body.end_front - 0.2), (side * W * 0.44, 0.45, body.end_front - 0.75)], 0.07, 4))
    if not full:
        return body, mesh
    # Grilles over the windscreen, a bolted rear door, mud flaps and exhausts.
    face = body.cabin_faces()["front"]
    n = body.face_normal(face)
    for u in (0.25, 0.5, 0.75):
        mesh.merge(kit.ribbon("dark", [body.on_face(face, u, 0.45), body.on_face(face, u, 0.9)], 0.07, n, 0.014))
    zd = body.cab_z0 - 0.02
    mesh.merge(box("dark", (0, y0 + 0.34, zd), (1.3, 0.62, 0.05), shade=0.8, skip=("front",)))
    mesh.merge(box("dark", (0, -0.36, rear - 0.1), (W * 0.82, 0.16, 0.2), shade=0.8))
    mesh.merge(kit.plate(body, -0.1, 0.22))
    mesh.merge(kit.exhausts(body, (-W * 0.3, W * 0.3), -0.42))
    mesh.merge(kit.flaps(body, 0.44, 0.3, (0,)))
    return body, mesh
