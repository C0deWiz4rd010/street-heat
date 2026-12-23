"""The scooter with its rider: floorboard, leg shield, front fender, the rounded rear bodywork with a seat, handlebar
and windscreen; on it the rider in a dark jacket and a pale helmet. It is narrow and open, so it has its own
lamps and no loft, arches or bumpers."""
from mesh import Mesh, box, chamfer_box, loft

from common import Body
from traffic import beam, prism, stack

# Only the anchors and the deck height come from the lofted body.
RECIPE = {
    "noArch": True,
    "noRise": True,
    "stations": [(-0.5, 0.45, -0.12, 0.12, 0.16), (-0.2, 0.55, -0.25, 0.14, 0.18), (0.25, 0.55, -0.25, 0.04, 0.08), (0.5, 0.35, -0.16, -0.02, 0.0)],
}


def _cowl(rich):
    """The rear bodywork: rounded cross sections from the tail to the seat post."""
    sections = [(-0.95, 0.09, -0.02, 0.10), (-0.82, 0.19, -0.11, 0.17), (-0.55, 0.22, -0.12, 0.2), (-0.3, 0.2, -0.22, 0.19), (-0.14, 0.14, -0.22, 0.12)]
    if not rich:
        sections = [sections[0], sections[2], sections[4]]
    rings = [[(-w * 0.7, lo, z), (w * 0.7, lo, z), (w, (lo + hi) / 2, z), (w * 0.62, hi, z), (-w * 0.62, hi, z), (-w, (lo + hi) / 2, z)]
             for z, w, lo, hi in sections]
    return loft(rings, lambda g, i: ("paint", 1.0), "paint")


def _rider(rich):
    mesh = Mesh()
    sides = 8 if rich else 6
    # Torso leaning forward, hips on the seat.
    mesh.merge(prism("dark", [(-0.36, 0.27), (-0.1, 0.27), (0.12, 0.68), (0.02, 0.77), (-0.19, 0.73)], -0.19, 0.19))
    mesh.merge(stack("accent", 0, 0.07, [(0.77, 0.08), (0.83, 0.155), (0.95, 0.165), (1.05, 0.11), (1.08, 0.03)], sides))
    for side in (-1, 1):
        mesh.merge(beam("dark", (side * 0.2, 0.67, 0.0), (side * 0.29, 0.4, 0.42), 0.1, 0.1, extra=True))
        mesh.merge(beam("dark", (side * 0.14, 0.3, -0.2), (side * 0.15, 0.27, 0.2), 0.13, 0.13))
        mesh.merge(beam("dark", (side * 0.15, 0.3, 0.2), (side * 0.14, -0.17, 0.36), 0.11, 0.11))
    if rich:
        mesh.merge(box("glass", (0, 0.94, 0.215), (0.22, 0.09, 0.05), skip=("back",)))
        # The pale stripe across the back of the jacket.
        mesh.merge(prism("accent", [(-0.262, 0.5), (-0.215, 0.6), (-0.19, 0.585), (-0.24, 0.485)], -0.195, 0.195))
    return mesh


def build(shape, level):
    rich = level == "full"
    body = Body(shape, RECIPE, rich)
    mesh = _cowl(rich)
    # Floorboard and leg shield.
    mesh.merge(box("paint", (0, -0.21, 0.1), (0.42, 0.08, 0.62)))
    mesh.merge(prism("paint", [(0.38, -0.25), (0.48, -0.25), (0.58, 0.24), (0.49, 0.26)], -0.23, 0.23))
    # The front fender over the wheel, to the very front.
    mesh.merge(prism("paint", [(0.5, -0.13), (0.95, -0.13), (0.9, -0.05), (0.72, 0.0), (0.54, -0.02)], -0.11, 0.11))
    mesh.merge(chamfer_box("dark", (0, 0.225, -0.42), (0.27, 0.09, 0.56), 0.035) if rich else box("dark", (0, 0.225, -0.42), (0.27, 0.09, 0.56), skip=("bottom",)))
    # Headset, handlebar and the little screen.
    mesh.merge(box("trim", (0, 0.355, 0.52), (0.26, 0.14, 0.16)))
    mesh.merge(box("dark", (0, 0.385, 0.45), (0.8, 0.05, 0.05), extra=True))
    mesh.merge(prism("glass", [(0.55, 0.425), (0.6, 0.425), (0.55, 0.62), (0.51, 0.62)], -0.14, 0.14))
    mesh.merge(_rider(rich))
    if rich:
        for side in (-1, 1):
            mesh.merge(chamfer_box("accent", (side * 0.4, 0.385, 0.45), (0.09, 0.075, 0.075), 0.02, extra=True))
            mesh.merge(box("accent", (side * 0.21, -0.02, -0.55), (0.035, 0.05, 0.5)))
            mesh.merge(beam("dark", (side * 0.09, 0.3, 0.52), (side * 0.09, -0.3, 0.69), 0.04, 0.05))
        mesh.merge(box("dark", (0, -0.14, -0.3), (0.2, 0.18, 0.4), shade=0.6))
        mesh.merge(chamfer_box("accent", (0.13, -0.3, -0.62), (0.08, 0.08, 0.42), 0.025))
        mesh.merge(box("accent", (0, 0.21, -0.86), (0.3, 0.025, 0.14)))
    return body, mesh


def lights(body, style):
    """One head lamp on the leg shield, one tail lamp on the cowl."""
    rich = body.detail
    mesh = Mesh()
    mesh.merge(box("head", (0, 0.2, 0.595), (0.17, 0.11, 0.05), skip=("back",)))
    mesh.merge(box("tail", (0, 0.07, -0.968), (0.16, 0.07, 0.035), skip=("front",)))
    mesh.merge(box("head", (0, 0.432, 0.52), (0.12, 0.012, 0.1), skip=("bottom",)))
    mesh.merge(box("tail", (0, 0.166, -0.9), (0.13, 0.014, 0.1), skip=("bottom",)))
    if rich:
        mesh.merge(box("dark", (0, 0.2, 0.575), (0.21, 0.15, 0.045), skip=("back",)))
    return mesh
