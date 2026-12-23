"""Traffic vans. The plain panel van also carries the news crew's dish, so its roof stays flat in the middle. The
ice cream van has a lit serving hatch under a striped awning and a big double scoop on the roof."""
import kit
from mesh import box, chamfer_box

from common import Body
from traffic import far_box, hatch, prism, roof_top, stack, stripe

STATIONS = [
    (-0.5, 0.97, -0.40, 0.40, 0.46),
    (-0.47, 1.0, -0.475, 0.44, 0.48),
    (0.0, 1.0, -0.475, 0.44, 0.48),
    (0.30, 1.0, -0.475, 0.40, 0.47),
    (0.42, 0.99, -0.475, 0.26, 0.35),
    (0.48, 0.97, -0.475, 0.16, 0.23),
    (0.5, 0.92, -0.40, 0.10, 0.16),
]

PANEL = {
    "stations": STATIONS,
    "cab": (-0.49, 0.36),
    "roofSpan": (-0.48, 0.265),
    "cabinBase": 0.475,
    "cabinTop": 0.43,
    "sidePanes": [(0.035, 0.24)],
    "backPanes": [(0.12, 0.45), (0.55, 0.88)],
    "paneSill": 0.2,
    "paneHead": 0.1,
}

ICE = dict(PANEL, stations=[(z, w, yb - 0.025, ys + 0.02, yd + 0.02) for z, w, yb, ys, yd in STATIONS], backPanes=[])


def _front(body):
    mesh = kit.grille(body, body.W * 0.19, -0.2, 0.05, 3)
    mesh.merge(kit.plate(body, -0.2, 0.22))
    mesh.merge(kit.exhausts(body, (body.W * 0.28,), -0.42))
    mesh.merge(kit.doors(body, 0.62, 1.55, -0.28))
    return mesh


def build(shape, level):
    body = Body(shape, PANEL, level == "full")
    mesh = kit.shell(body)
    top, z0, z1, W = roof_top(body), body.top_z0, body.top_z1, body.W
    # A painted roof with two dark seams along it, flat enough for a dish or a rack above.
    mesh.merge(box("paint", (0, top + 0.004, (z0 + z1) / 2), (body.cab_ht * 1.74, 0.02, z1 - z0 - 0.2), skip=("bottom",)))
    for side in (-1, 1):
        mesh.merge(box("dark", (side * W * 0.24, top + 0.018, (z0 + z1) / 2), (0.05, 0.012, z1 - z0 - 0.4), skip=("bottom",)))
    if level != "full":
        return body, mesh
    mesh.merge(hatch(body, z0 + 0.45, 0.22, 0.36))
    mesh.merge(box("dark", (0, top + 0.02, z1 - 0.3), (0.62, 0.045, 0.24), skip=("bottom",)))
    for side in (-1, 1):
        x = side * (body.cab_hb - 0.005)
        mesh.merge(box("dark", (x + side * 0.02, body.H / 2 + 0.06, -0.85), (0.055, 0.06, 1.9)))
        mesh.merge(kit.side_patch(body, "dark", side, -0.8, 0.85, -0.12, -0.02, 0.012, 2, 0.7))
    # The gap between the two rear doors.
    mesh.merge(box("dark", (0, body.H / 2 + 0.33, body.cab_z0 - 0.012), (0.022, 0.62, 0.012), shade=0.4, skip=("front",)))
    mesh.merge(box("dark", (0, 0.1, body.end_rear - 0.004), (0.022, 0.7, 0.012), shade=0.4, skip=("front",)))
    mesh.merge(_front(body))
    mesh.merge(kit.flaps(body, 0.34, 0.28, (0,)))
    return body, mesh


def _cone(body, z):
    """Waffle cone and two scoops."""
    top = roof_top(body)
    if not body.detail:
        mesh = stack("dark", 0, z, [(top - 0.02, 0.05), (top + 0.5, 0.31)], 5)
        mesh.merge(stack("accent", 0, z, [(top + 0.48, 0.36), (top + 0.86, 0.2)], 6))
        mesh.merge(stack("paint", 0.02, z + 0.02, [(top + 0.84, 0.24), (top + 1.16, 0.06)], 5))
        return mesh
    mesh = box("accent", (0, top + 0.035, z), (0.62, 0.07, 0.62), skip=("bottom",))
    mesh.merge(stack("dark", 0, z, [(top + 0.06, 0.05), (top + 0.5, 0.31)], 8))
    mesh.merge(stack("accent", 0, z, [(top + 0.48, 0.34), (top + 0.66, 0.36), (top + 0.84, 0.25), (top + 0.9, 0.08)], 8))
    mesh.merge(stack("paint", 0.02, z + 0.02, [(top + 0.84, 0.22), (top + 0.98, 0.24), (top + 1.12, 0.14), (top + 1.17, 0.02)], 8))
    return mesh


def build_ice(shape, level):
    body = Body(shape, ICE, level == "full")
    mesh = kit.shell(body)
    top, z0, z1, W, H = roof_top(body), body.top_z0, body.top_z1, body.W, body.H
    # A pastel roof cap: from above it is the one van that is not dark on top.
    mesh.merge(box("paint", (0, top + 0.004, (z0 + z1) / 2), (body.cab_ht * 1.7, 0.02, z1 - z0 - 0.24), skip=("bottom",)))
    # The big scoop, a quarter larger than life.
    centre = z0 + (z1 - z0) * 0.55
    cone = _cone(body, centre)
    cone.tris = [(part, tuple((q[0] * 1.3, top + (q[1] - top) * 1.3, centre + (q[2] - centre) * 1.3) for q in points), extra, shade)
                 for part, points, extra, shade in cone.tris]
    mesh.merge(cone)
    # The awning on the right side, striped: seen from above it is the hatch.
    wall = body.cab_ht + 0.02
    eave, head = body.cab_top - 0.04, H / 2 + 0.52
    a, b = -1.5, 0.35
    count = 6 if level == "full" else 1
    for k in range(count):
        za, zb = a + (b - a) * k / count, a + (b - a) * (k + 1) / count
        part = "accent" if k % 2 == 0 else "trim"
        mesh.merge(_awning(part, wall, eave, head, za, zb))
    if level != "full":
        mesh.merge(far_box("head", (body.cab_hb - 0.02, H / 2 + 0.3, (a + b) / 2), (0.06, 0.36, b - a - 0.2)))
        return body, mesh
    # The lit hatch with its frame and counter.
    x = body.cab_hb - 0.035
    mesh.merge(box("head", (x, H / 2 + 0.29, (a + b) / 2), (0.04, 0.34, b - a - 0.24), skip=("left",)))
    for z in (a + 0.09, (a + b) / 2, b - 0.09):
        mesh.merge(box("dark", (x + 0.03, H / 2 + 0.29, z), (0.04, 0.38, 0.05)))
    mesh.merge(chamfer_box("accent", (W / 2 + 0.02, H / 2 + 0.09, (a + b) / 2), (0.2, 0.05, b - a), 0.015, extra=True))
    # A lit sign over the windscreen and a serving bell horn.
    mesh.merge(box("dark", (0, top + 0.07, z1 - 0.14), (W * 0.62, 0.15, 0.12), skip=("bottom",)))
    mesh.merge(box("head", (0, top + 0.07, z1 - 0.072), (W * 0.54, 0.09, 0.02), skip=("back",)))
    mesh.merge(box("head", (0, top + 0.15, z1 - 0.14), (W * 0.54, 0.015, 0.07), skip=("bottom",)))
    mesh.merge(stack("accent", -0.45, z0 + 0.35, [(top - 0.01, 0.07), (top + 0.14, 0.09), (top + 0.2, 0.17)], 8))
    mesh.merge(stripe(body, "accent", -2.0, 2.0, -0.1, 0.06, 6))
    mesh.merge(stripe(body, "trim", -2.0, 2.0, 0.1, 0.15, 6))
    mesh.merge(_front(body))
    return body, mesh


def _awning(part, wall, eave, head, za, zb):
    from mesh import hexa
    out = wall + 0.34
    bottom = [(wall, eave - 0.06, za), (out, head - 0.04, za), (out, head - 0.04, zb), (wall, eave - 0.06, zb)]
    upper = [(wall, eave, za), (out, head, za), (out, head, zb), (wall, eave, zb)]
    return hexa(part, bottom, upper, extra=True)
