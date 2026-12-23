"""Pickup and tow truck: a short cab in the middle, a long hood and an open bed. The pickup carries a bar behind
the cab and a tailgate; the tow truck a slanted boom with a hook and an amber light bar."""
import kit
from mesh import box, chamfer_box

from common import Body
from traffic import beam, far_box, roof_top, stripe

PICKUP = {
    "stations": [
        (-0.5, 0.97, -0.34, 0.30, 0.42),
        (-0.47, 1.0, -0.43, 0.33, 0.43),
        (0.0, 1.0, -0.43, 0.33, 0.43),
        (0.34, 0.99, -0.43, 0.32, 0.42),
        (0.45, 0.98, -0.43, 0.24, 0.32),
        (0.5, 0.92, -0.33, 0.11, 0.17),
    ],
    "cab": (0.005, 0.34),
    "roofSpan": (0.035, 0.24),
    "cabinBase": 0.45,
    "cabinTop": 0.385,
    "bed": (-0.465, -0.035, 0.08, 0.74),
}

TOW = dict(PICKUP, stations=[(z, w, -0.45 if yb == -0.43 else yb - 0.02, ys + 0.01, yd + 0.02) for z, w, yb, ys, yd in PICKUP["stations"]],
           bed=(-0.465, -0.035, 0.14, 0.76))


def _bed_floor(body, far):
    """The far model has no bed in its loft: a dark field stands for it."""
    z0, z1, _, half = body.bed
    return far_box("dark", (0, body.H / 2 + 0.015, (z0 + z1) / 2), (half * 2, 0.012, z1 - z0))


def _cab_details(body):
    mesh = kit.doors(body, body.cab_z0 + 0.07, body.cab_z1 - 0.02)
    mesh.merge(kit.deck_line(body, "dark", -body.cab_hb * 0.9, body.cab_z1 + 0.05, body.cab_hb * 0.9, body.cab_z1 + 0.05, 0.05, steps=2))
    mesh.merge(kit.grille(body, body.W * 0.22, -0.16, 0.08, 3))
    mesh.merge(kit.plate(body, -0.12, 0.22))
    mesh.merge(kit.exhausts(body, (body.W * 0.28,), -0.34))
    return mesh


def build(shape, level):
    body = Body(shape, PICKUP, level == "full")
    mesh = kit.shell(body)
    W, H = body.W, body.H
    z0, z1, floor, half = body.bed
    rail = H / 2 + 0.06
    for side in (-1, 1):
        mesh.merge(box("dark", (side * (half + 0.09), rail, (z0 + z1) / 2), (0.11, 0.09, z1 - z0), skip=("bottom",)))
    mesh.merge(box("dark", (0, rail, z0 - 0.04), (half * 2 + 0.28, 0.09, 0.1), skip=("bottom",)))
    if level != "full":
        mesh.merge(_bed_floor(body, True))
        return body, mesh
    # A tube bar behind the cab and ribs on the bed floor.
    bar = body.cab_top - 0.04
    for side in (-1, 1):
        mesh.merge(beam("accent", (side * 0.7, floor, z1 - 0.1), (side * 0.7, bar, z1 - 0.1), 0.07, 0.07))
        mesh.merge(beam("accent", (side * 0.7, bar, z1 - 0.1), (side * 0.7, rail, z1 - 0.55), 0.06, 0.06))
    mesh.merge(box("accent", (0, bar, z1 - 0.1), (1.47, 0.07, 0.07)))
    for x in (-0.5, -0.25, 0.0, 0.25, 0.5):
        mesh.merge(box("accent", (x, floor + 0.012, (z0 + z1) / 2), (0.05, 0.024, z1 - z0 - 0.08), shade=0.35, skip=("bottom",)))
    mesh.merge(_cab_details(body))
    mesh.merge(kit.flaps(body, 0.4, 0.26, (0,)))
    return body, mesh


def build_tow(shape, level):
    body = Body(shape, TOW, level == "full")
    mesh = kit.shell(body)
    W, H = body.W, body.H
    z0, z1, floor, half = body.bed
    deck = H / 2
    foot, tip = (0, floor + 0.15, z1 - 0.35), (0, deck + 1.0, z0 + 0.25)
    # The winch drum, the post behind the cab and the boom that leans out over the tail.
    mesh.merge(box("accent", (0, floor + 0.2, z1 - 0.3), (0.9, 0.4, 0.42), skip=("bottom",)))
    mesh.merge(beam("accent", foot, tip, 0.24, 0.2))
    for side in (-1, 1):
        mesh.merge(beam("dark", (side * 0.55, floor, z0 + 0.7), (side * 0.07, deck + 0.72, z0 + 0.66), 0.1, 0.1))
    # The amber bar on the cab roof: a dark base with two lamps.
    top = roof_top(body)
    bar_z = (body.top_z0 + body.top_z1) / 2
    mesh.merge(box("dark", (0, top + 0.04, bar_z), (W * 0.66, 0.08, 0.32), skip=("bottom",)))
    for side in (-1, 1):
        mesh.merge(box("head", (side * W * 0.21, top + 0.13, bar_z), (W * 0.2, 0.1, 0.24), skip=("bottom",)))
    if level != "full":
        mesh.merge(_bed_floor(body, True))
        return body, mesh
    mesh.merge(box("dark", (0, top + 0.11, bar_z), (W * 0.18, 0.08, 0.2), skip=("bottom",)))
    mesh.merge(beam("dark", tip, (0, deck + 0.3, z0 + 0.02), 0.035, 0.035))
    mesh.merge(chamfer_box("accent", (0, deck + 0.26, z0 + 0.02), (0.2, 0.1, 0.1), 0.03))
    mesh.merge(chamfer_box("dark", (0, tip[1], tip[2]), (0.32, 0.16, 0.16), 0.05))
    # Tool boxes along both sides of the bed, and hazard bars across the tailgate.
    for side in (-1, 1):
        x = side * (half + 0.08)
        mesh.merge(box("paint", (x, deck + 0.14, z1 - 0.62), (0.3, 0.2, 0.9), extra=True, skip=("bottom",)))
        mesh.merge(box("dark", (x, deck + 0.245, z1 - 0.62), (0.24, 0.02, 0.8), extra=True, skip=("bottom",)))
    for k in (-3, -1, 1, 3):
        mesh.merge(box("accent", (k * W * 0.09, deck - 0.14, body.end_rear - 0.008), (W * 0.09, 0.09, 0.012), skip=("front",)))
    mesh.merge(stripe(body, "accent", body.cab_z0 + 0.1, body.cab_z1 - 0.1, -0.08, 0.04))
    mesh.merge(_cab_details(body))
    mesh.merge(kit.flaps(body, 0.4, 0.26, (0,)))
    return body, mesh
