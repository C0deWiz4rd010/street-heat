"""Tide beach buggy: an open tub with side pods, cycle fenders over fat tyres, a tube roll cage, bucket seats, the
engine bare behind them, a snorkel and a spare wheel."""
import math

import kit
from mesh import Mesh, box, chamfer_box, hexa, loft, norm

from common import Body

COCKPIT = -0.11

RECIPE = {
    "rich": True,
    "crown": 0.012,
    "noArch": True,
    "noRise": True,
    "stations": [
        (-0.5, 0.62, -0.19, 0.0, 0.05),
        (-0.44, 0.64, -0.25, 0.01, 0.07),
        (-0.22, 0.66, -0.25, 0.06, 0.12),
        (-0.19, 0.7, -0.25, 0.14, 0.2),
        (0.13, 0.7, -0.25, 0.15, 0.21),
        (0.3, 0.6, -0.25, 0.11, 0.19),
        (0.44, 0.52, -0.22, 0.03, 0.09),
        (0.5, 0.45, -0.16, -0.03, 0.02),
    ],
    "bed": (-0.18, 0.12, COCKPIT, 0.46),
    "cab": (0.115, 0.17),
    "roofSpan": (0.115, 0.125),
    "cabinBase": 0.34,
    "cabinTop": 0.31,
}


def fender(body, wheel, part="paint"):
    """A cycle fender standing free over the tyre."""
    mesh = Mesh()
    side = 1 if wheel["x"] > 0 else -1
    out, inner = body.tyre_out + 0.012, abs(wheel["x"]) - 0.2
    front = wheel["z"] > 0
    angles = [18, 40, 65, 90, 115, 140, 162]
    rows = []
    for a in angles:
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        rows.append([(side * x, wheel["y"] + s * r, wheel["z"] + c * r) for x, r in ((inner, 0.5), (inner, 0.545), (out - 0.05, 0.56), (out, 0.515), (out - 0.03, 0.49))])
    for a, b in zip(rows, rows[1:]):
        radial = norm((0, a[1][1] + b[1][1] - 2 * wheel["y"], a[1][2] + b[1][2] - 2 * wheel["z"]))
        for i in range(5):
            j = (i + 1) % 5
            facing = [(-side, 0, 0), radial, (side, radial[1], radial[2]), (side, 0, 0), (0, -radial[1], -radial[2])][i]
            mesh.face("dark" if i == 4 else part, [a[i], a[j], b[j], b[i]], out=facing, shade=0.5 if i == 4 else 1.0)
    for row, way in ((rows[0], 1), (rows[-1], -1)):
        mesh.face(part, row, out=(0, -1, way * 0.3), shade=0.7)
    return mesh


def cage(body, sides):
    """Tubes along the game's box cage (until that is a model too), braced back to the engine and forward."""
    mesh = Mesh()
    L, W = body.L, body.W
    zc = body.anchors()["roof"][2]
    x = W * 0.38
    top = body.anchors()["tail"][1] + 0.58
    zf, zr = zc + L * 0.12, zc - L * 0.12
    for s in (-1, 1):
        px = s * x
        mesh.merge(kit.tube("dark", [(px, -0.1, zr), (px, top - 0.06, zr), (px, top, zr + 0.07), (px, top, zf - 0.07), (px, top - 0.06, zf), (px, -0.1, zf)], 0.045, sides))
        mesh.merge(kit.tube("dark", [(px, top - 0.05, zr), (s * 0.52, 0.02, -1.5)], 0.035, 4))
        mesh.merge(kit.tube("dark", [(px, top - 0.04, zf), (s * 0.5, 0.2, 0.92)], 0.035, 4))
    for z in (zf - 0.02, zr + 0.02):
        mesh.merge(kit.tube("dark", [(-x, top, z), (x, top, z)], 0.045, sides))
    mesh.merge(kit.tube("dark", [(-x, top, zc), (x, top, zc)], 0.043, sides))
    return mesh


def far(body):
    """The far model: tub, pods, fender tops, the cage as bars, engine and spare as blocks."""
    W, L = body.W, body.L
    front, rear = body.end_front, body.end_rear
    roof = body.shape["roofY"] + 0.035
    rings = []
    for z, half, deck in ((rear, 0.55, 0.05), (-0.7, 0.62, 0.14), (0.55, 0.62, 0.15), (front, 0.42, 0.02)):
        section = [(-half, -0.25), (half, -0.25), (half, deck - 0.04), (half - 0.13, deck), (-half + 0.13, deck), (-half, deck - 0.04)]
        rings.append([(x, y, z) for x, y in section])
    mesh = loft(rings, lambda g, i: ("dark" if i == 0 or (i == 3 and g == 1) else "paint", 1.0), "paint")
    for s in (-1, 1):
        mesh.merge(box("paint", (s * (W / 2 - 0.2), -0.11, 0), (0.4, 0.24, 1.16), skip=("bottom",)))
    for wheel in body.shape["wheels"]:
        side = 1 if wheel["x"] > 0 else -1
        x0, x1 = side * (abs(wheel["x"]) - 0.2), side * (body.tyre_out + 0.012)
        y, z = wheel["y"], wheel["z"]
        arc = [(y + 0.12, z - 0.5), (y + 0.56, z - 0.2), (y + 0.56, z + 0.2), (y + 0.12, z + 0.5)]
        for (ya, za), (yb, zb) in zip(arc, arc[1:]):
            mesh.face("paint", [(x0, ya, za), (x1, ya, za), (x1, yb, zb), (x0, yb, zb)], out=(0, ya + yb - 2 * y, za + zb - 2 * z))
            mesh.face("paint", [(x1, ya, za), (x1, yb, zb), (x1, yb - 0.09, zb), (x1, ya - 0.09, za)], out=(side, 0, 0))
    pane = [(-0.56, 0.2, 0.62), (0.56, 0.2, 0.62), (0.52, roof - 0.04, 0.46), (-0.52, roof - 0.04, 0.46)]
    mesh.face("glass", pane, out=(0, 0.4, 1))
    mesh.face("glass", [(x, y, z - 0.012) for x, y, z in pane], out=(0, -0.4, -1))
    mesh.merge(box("trim", (0, roof - 0.025, 0.46), (1.12, 0.05, 0.06), skip=("bottom",)))
    anchors = body.anchors()
    x, top, zc = W * 0.38, anchors["tail"][1] + 0.58, anchors["roof"][2]
    for s in (-1, 1):
        mesh.merge(box("dark", (s * x, top, zc), (0.09, 0.09, L * 0.24), skip=("bottom",)))
        for z in (zc - L * 0.12, zc + L * 0.12):
            mesh.merge(box("dark", (s * x, (top - 0.05) / 2, z), (0.08, top + 0.05, 0.08), skip=("bottom", "top")))
    mesh.merge(box("dark", (0, top, zc), (x * 2, 0.08, 0.09), skip=("bottom",)))
    mesh.merge(box("accent", (0, 0.14, -1.12), (0.76, 0.24, 0.6), skip=("bottom",)))
    mesh.merge(box("dark", (0, 0.16, rear - 0.16), (0.7, 0.66, 0.22), skip=("bottom",)))
    mesh.merge(box("dark", (0, -0.175, 0), (W * 0.9, 0.035, L * 0.95), skip=("bottom",)))
    return mesh


def build(shape, level):
    body = Body(shape, RECIPE, level == "full")
    full = level == "full"
    L, W = body.L, body.W
    front, rear = body.end_front, body.end_rear
    roof = body.shape["roofY"] + 0.035
    if not full:
        return body, far(body)
    mesh = Mesh()
    mesh.merge(body.lower())
    for wheel in body.shape["wheels"]:
        mesh.merge(fender(body, wheel))
    # Side pods reach the full width between the wheels.
    for s in (-1, 1):
        inner, outer = s * 0.55, s * (W / 2)
        for way in (-1, 1):
            bottom = [(inner, -0.25, 0.0), (outer, -0.23, 0.0), (outer, -0.23, way * 0.54), (inner, -0.25, way * 0.62)]
            top = [(inner, 0.06, 0.0), (outer - s * 0.07, 0.01, 0.0), (outer - s * 0.07, 0.01, way * 0.5), (inner, 0.06, way * 0.62)]
            mesh.merge(hexa("paint", bottom, top, skip=("back",) if way > 0 else ("front",)))
        mesh.merge(box("strip", (s * (W / 2 - 0.13), 0.04, 0), (0.05, 0.012, 0.96), skip=("bottom",)))
    # Floor pan under everything.
    mesh.merge(box("dark", (0, -0.175, 0), (W * 0.9, 0.035, L * 0.95), shade=0.6))
    # Windscreen: a raked pane in a painted frame whose top is the roof height.
    base = 0.2
    zb, zt = 0.62, 0.46
    pane = [(-0.56, base, zb), (0.56, base, zb), (0.52, roof - 0.04, zt), (-0.52, roof - 0.04, zt)]
    mesh.face("glass", pane, out=(0, 0.4, 1))
    mesh.face("glass", [(x, y, z - 0.012) for x, y, z in pane], out=(0, -0.4, -1))
    mesh.merge(box("trim", (0, roof - 0.025, zt), (1.12, 0.05, 0.06)))
    for s in (-1, 1):
        mesh.merge(kit.tube("dark", [(s * 0.58, base - 0.04, zb), (s * 0.54, roof - 0.04, zt)], 0.035, 4))
    mesh.merge(cage(body, 6))
    # Engine: block, two cylinder banks and intake stacks.
    mesh.merge(chamfer_box("dark", (0, 0.08, -1.12), (0.56, 0.24, 0.62), 0.05))
    for s in (-1, 1):
        mesh.merge(chamfer_box("accent", (s * 0.29, 0.14, -1.12), (0.2, 0.16, 0.56), 0.045))
    mesh.merge(kit.spare((0, 0.16, rear - 0.16), 0.36, 0.22, sides=14))
    for z in (-0.94, -1.12, -1.3):
        mesh.merge(kit.disc("accent", (0, 0.26, z), 0.075, 0.12, 8, "x", 0.9))
        mesh.merge(box("dark", (0, 0.33, z), (0.13, 0.02, 0.13), skip=("bottom",)))
    for s in (-1, 1):
        # Headers sweeping back into two upswept pipes, and the cylinder fins.
        for k in range(3):
            z = -0.94 - 0.18 * k
            mesh.merge(kit.tube("accent", [(s * 0.38, 0.14, z), (s * 0.48, 0.08, z - 0.06), (s * 0.45, -0.02, z - 0.16)], 0.03, 5))
            mesh.merge(box("dark", (s * 0.29, 0.228, z), (0.17, 0.016, 0.045), skip=("bottom",)))
        mesh.merge(kit.tube("accent", [(s * 0.45, -0.02, -1.0), (s * 0.46, -0.05, -1.55), (s * 0.46, 0.1, -1.92)], 0.055, 7))
        mesh.merge(kit.disc("dark", (s * 0.46, 0.1, -1.925), 0.038, 0.02, 7))
        # Bucket seats.
        x = s * 0.24
        mesh.merge(chamfer_box("dark", (x, COCKPIT + 0.07, -0.18), (0.36, 0.1, 0.38), 0.03, shade=0.8))
        back = [(x - 0.18, COCKPIT + 0.05, -0.34), (x + 0.18, COCKPIT + 0.05, -0.34), (x + 0.18, COCKPIT + 0.05, -0.46), (x - 0.18, COCKPIT + 0.05, -0.46)]
        head = [(x - 0.12, 0.42, -0.46), (x + 0.12, 0.42, -0.46), (x + 0.12, 0.42, -0.56), (x - 0.12, 0.42, -0.56)]
        mesh.merge(hexa("accent", back, head, shade=0.55))
        mesh.merge(box("dark", (x, 0.18, -0.415), (0.07, 0.4, 0.05), shade=0.6))
        # Nerf bars outside the pods.
        mesh.merge(kit.tube("dark", [(s * 0.8, -0.17, 0.82), (s * 0.95, -0.15, 0.6), (s * 0.95, -0.15, -0.6), (s * 0.8, -0.17, -0.82)], 0.04, 5))
    # Dashboard and wheel.
    mesh.merge(box("dark", (0, 0.13, 0.38), (0.9, 0.12, 0.14), skip=("bottom",)))
    mesh.merge(kit.disc("accent", (-0.24, 0.22, 0.22), 0.11, 0.035, 10, "z", 0.4))
    # Bumper bars carry the game's neon bars at nose and tail.
    hood = body.anchors()["hood"][1]
    tail = body.anchors()["tail"][1]
    for y, z, end in ((hood + 0.02, front - 0.08, front), (tail + 0.02, rear + 0.08, rear)):
        mesh.merge(kit.tube("dark", [(-0.74, y, z), (0.74, y, z)], 0.035, 5))
        for s in (-1, 1):
            mesh.merge(kit.tube("dark", [(s * 0.3, y, z), (s * 0.26, body.top_y(s * 0.26, end - math.copysign(0.2, end)) - 0.03, z - math.copysign(0.14, end))], 0.03, 4))
    # Snorkel up the right A-pillar, around the game's box one.
    x = W / 2 + 0.02
    mesh.merge(kit.tube("dark", [(0.72, 0.0, 0.45), (x, 0.08, 0.3), (x, hood + 0.86, 0.3)], 0.075, 8))
    mesh.merge(chamfer_box("accent", (x, hood + 0.9, 0.34), (0.19, 0.13, 0.22), 0.045))
    mesh.merge(box("dark", (x, hood + 0.9, 0.455), (0.13, 0.08, 0.012), shade=0.25, skip=("back",)))
    # Nose: tank cap, stripes and two spot lamps on the screen frame.
    for s in (-1, 1):
        mesh.merge(kit.deck_patch(body, "accent", min(s * 0.08, s * 0.2), max(s * 0.08, s * 0.2), 0.7, front - 0.14, shade=0.95))
        mesh.merge(kit.disc("accent", (s * 0.64, 0.33, 0.55), 0.085, 0.09, 8))
    # Bug-eye lamp pods on the front fenders and a mud flap behind every wheel.
    for wheel in body.shape["wheels"]:
        s = 1 if wheel["x"] > 0 else -1
        x = s * (abs(wheel["x"]) - 0.04)
        if wheel["z"] > 0:
            y, z = wheel["y"] + 0.66, wheel["z"] + 0.08
            mesh.merge(kit.disc("dark", (x, y - 0.09, z), 0.03, 0.1, 6, "x"))
            mesh.merge(kit.disc("dark", (x, y, z), 0.115, 0.16, 10))
            mesh.merge(kit.disc("accent", (x, y, z + 0.085), 0.085, 0.02, 10))
        mesh.merge(box("dark", (x, wheel["y"] - 0.02, wheel["z"] - 0.54), (0.34, 0.24, 0.035), shade=0.55))
    mesh.merge(kit.disc("dark", (0, body.top_y(0, 0.95) + 0.02, 0.95), 0.08, 0.04, 8, "x"))
    # The plate hangs on the spare wheel.
    mesh.merge(box("dark", (0, 0.02, rear - 0.275), (0.42, 0.15, 0.02), shade=0.5, skip=("front",)))
    mesh.merge(box("accent", (0, 0.02, rear - 0.29), (0.36, 0.1, 0.012), skip=("front",)))
    mesh.merge(kit.strips(body, L * 0.17, L * 0.45, 0.07, steps=6))
    return body, mesh


def lights(body, style):
    """A buggy's lamps: round ones in housings on the nose bar (slits and the bar as short or long strips), small
    ones beside the spare at the tail."""
    rich = body.detail
    mesh = Mesh()
    front, rear = body.end_front, body.end_rear
    hood, tail = body.anchors()["hood"][1], body.anchors()["tail"][1]
    sides = 10
    y, z = hood + 0.02, front - 0.04
    if not rich:
        # Far away one block per lamp.
        for s in (-1, 1):
            mesh.merge(box("head", (s * 0.33, y + 0.02, z), (0.2, 0.13, 0.09), skip=("bottom",)))
            mesh.merge(box("tail", (s * 0.52, tail + 0.02, rear + 0.06), (0.2, 0.09, 0.08), skip=("bottom",)))
        return mesh
    if style == "ledBar":
        mesh.merge(box("dark", (0, y, z - 0.015), (0.86, 0.11, 0.08), skip=("back",)))
        mesh.merge(box("head", (0, y, z + 0.035), (0.8, 0.055, 0.025), skip=("back",)))
    elif style == "slit":
        for s in (-1, 1):
            mesh.merge(box("dark", (s * 0.3, y, z - 0.015), (0.3, 0.1, 0.08), skip=("back",)))
            mesh.merge(box("head", (s * 0.3, y, z + 0.035), (0.25, 0.045, 0.025), skip=("back",)))
    else:
        spots, radius = ([0.19, 0.42], 0.078) if style == "quad" else ([0.33], 0.11)
        for s in (-1, 1):
            for x in spots:
                mesh.merge(kit.disc("dark", (s * x, y + 0.02, z - 0.02), radius + 0.022, 0.1, sides))
                mesh.merge(kit.disc("head", (s * x, y + 0.02, z + 0.035), radius, 0.025, sides))
    for s in (-1, 1):
        for k in ((0.44, 0.6) if style == "quad" else (0.52,)):
            width = 0.12 if style == "quad" else 0.18
            mesh.merge(box("dark", (s * k, tail + 0.02, rear + 0.07), (width + 0.04, 0.12, 0.08)))
            mesh.merge(box("tail", (s * k, tail + 0.02, rear + 0.025), (width, 0.075, 0.025)))
    return mesh
