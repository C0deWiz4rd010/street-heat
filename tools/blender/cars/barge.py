"""Barge cruiser: a very long, low land yacht with tall tail fins, a chrome side spear and bumpers with
bumperettes, a tooth grille, a hood ornament and a spare wheel moulded into the boot lid."""
import math

import kit
from mesh import Mesh, box, chamfer_box, hexa, loft

from common import Body

RECIPE = {
    "rich": True,
    "crown": 0.018,
    "archStep": 30,
    "stations": [
        (-0.5, 0.93, -0.30, 0.19, 0.27),
        (-0.47, 0.99, -0.38, 0.29, 0.36),
        (-0.36, 1.0, -0.40, 0.31, 0.38),
        (-0.2, 0.99, -0.40, 0.29, 0.39),
        (0.14, 0.97, -0.40, 0.28, 0.385),
        (0.34, 1.0, -0.40, 0.28, 0.37),
        (0.48, 0.98, -0.40, 0.24, 0.33),
        (0.5, 0.94, -0.33, 0.20, 0.28),
    ],
    "roofSpan": (-0.22, 0.045),
    "cabinBase": 0.43,
    "cabinTop": 0.36,
    "bPillar": 0.47,
}


def fin(body, side):
    """Grows out of the rear fender: a broad foot, a narrow chamfered crest that rises to the tail lamp."""
    rings = []
    for z, rise, foot in fin_stations(body):
        base = body.top_y(body.W / 2 - 0.15, z) - 0.07
        crest = body.top_y(0, z) + rise
        outer, inner = body.W / 2 - 0.012, body.W / 2 - 0.012 - foot
        low = base + (crest - base) * 0.55
        rings.append([(side * inner, base, z), (side * outer, base, z), (side * outer, low, z), (side * (outer - 0.035), crest, z),
                      (side * (outer - 0.085), crest, z), (side * (inner + 0.03), low, z)])
    return loft(rings, lambda g, i: ("paint", 1.0), "paint")


def fin_stations(body):
    """(z, height over the middle of the deck, width of the foot) from the tail forward."""
    return [(body.end_rear + 0.01, 0.24, 0.2), (-2.3, 0.27, 0.23), (-1.6, 0.15, 0.2), (-0.85, 0.015, 0.14)]


def build(shape, level):
    body = Body(shape, RECIPE, level == "full")
    mesh = kit.shell(body)
    L, W = body.L, body.W
    front, rear = body.end_front, body.end_rear
    deck = body.top_y
    for side in (-1, 1):
        mesh.merge(fin(body, side))
    if level != "full":
        return body, mesh
    for side in (-1, 1):
        # Chrome: the spear along the whole flank and the fin's top edge.
        mesh.merge(kit.side_line(body, "accent", side, [(rear + 0.14, 0.14), (-2.0, 0.12), (-0.9, 0.04), (1.0, 0.04), (1.44, 0.1)], 0.05, 0.014))
        x = side * (W / 2 - 0.072)
        mesh.merge(kit.tube("accent", [(x, deck(0, z) + rise, z) for z, rise, _ in reversed(fin_stations(body))], 0.02, 4))
        mesh.merge(kit.deck_line(body, "dark", side * W * 0.29, body.cab_z1 + 0.06, side * W * 0.3, front - 0.16, shade=0.4, steps=4))
    # Hood: a centre ridge ending in an ornament.
    mesh.merge(kit.hump(body, "accent", [(body.cab_z1 + 0.1, 0.022, 0.028), (front - 0.3, 0.018, 0.025)]))
    z = front - 0.22
    mesh.merge(hexa("accent", [(-0.035, deck(0, z), z - 0.08), (0.035, deck(0, z), z - 0.08), (0.035, deck(0, z), z + 0.06), (-0.035, deck(0, z), z + 0.06)],
                    [(-0.006, deck(0, z) + 0.13, z - 0.02), (0.006, deck(0, z) + 0.13, z - 0.02), (0.006, deck(0, z) + 0.05, z + 0.1), (-0.006, deck(0, z) + 0.05, z + 0.1)]))
    # Continental spare moulded into the boot lid.
    z = rear + 0.6
    y = deck(0, z)
    mesh.merge(dome(y, z))
    mesh.merge(kit.doors(body, body.cab_z0 + 0.72, body.cab_z1 + 0.0))
    mesh.merge(kit.sills(body))
    # Tooth grille across the nose, chrome bumpers with two bumperettes each.
    mesh.merge(kit.grille(body, W * 0.2, -0.1, 0.14, 1))
    for k in range(-4, 5):
        mesh.merge(box("accent", (k * 0.095, 0.02, front + 0.02), (0.028, 0.22, 0.014), skip=("back",)))
    for end, sign in ((front, 1), (rear, -1)):
        yb = body.section(end - sign * 0.01).yb
        mesh.merge(chamfer_box("accent", (0, yb + 0.09, end + sign * 0.085), (W * 0.82, 0.075, 0.06), 0.022))
        for side in (-1, 1):
            mesh.merge(chamfer_box("accent", (side * W * 0.24, yb + 0.12, end + sign * 0.11), (0.1, 0.2, 0.08), 0.03))
    mesh.merge(kit.plate(body, -0.08, 0.24))
    mesh.merge(kit.exhausts(body, (-W * 0.31, W * 0.31), -0.34))
    mesh.merge(kit.strips(body, -0.82, L * 0.46, 0.12))
    mesh.merge(kit.antenna(body, -W * 0.36, body.cab_z1 + 0.14, 0.46))
    return body, mesh


def dome(y, z):
    """A shallow round cover (the spare's place) with a chrome hub."""
    mesh = Mesh()
    rings = [(0.42, y - 0.03), (0.37, y + 0.065), (0.24, y + 0.09), (0.0, y + 0.09)]
    count = 14
    for (r0, y0), (r1, y1) in zip(rings, rings[1:]):
        for k in range(count):
            a, b = 2 * math.pi * k / count, 2 * math.pi * (k + 1) / count
            mesh.face("paint", [(r0 * math.cos(a), y0, z + r0 * math.sin(a)), (r0 * math.cos(b), y0, z + r0 * math.sin(b)),
                                (r1 * math.cos(b), y1, z + r1 * math.sin(b)), (r1 * math.cos(a), y1, z + r1 * math.sin(a))],
                      out=(math.cos(a), 1.5, math.sin(a)))
    mesh.merge(box("accent", (0, y + 0.098, z), (0.18, 0.02, 0.18), skip=("bottom",)))
    return mesh
