"""The police motorcycle with its rider: white fairing and panniers with navy bands, a windscreen, the rider in a
dark jacket under a white helmet. Narrow and open like the scooter, so it has its own lamps."""
from mesh import Mesh, box, chamfer_box, loft

from common import Body
from traffic import beam, prism, stack

# Only the anchors and the deck height come from the lofted body.
RECIPE = {
    "noArch": True,
    "noRise": True,
    "stations": [(-0.5, 0.45, -0.12, 0.12, 0.16), (-0.2, 0.6, -0.27, 0.12, 0.18), (0.25, 0.65, -0.27, 0.1, 0.16), (0.5, 0.35, -0.16, -0.02, 0.0)],
}


def _shell(sections, rich):
    """A rounded body from cross sections (z, half width, bottom, top)."""
    rings = [[(-w * 0.7, lo, z), (w * 0.7, lo, z), (w, (lo + hi) / 2, z), (w * 0.62, hi, z), (-w * 0.62, hi, z), (-w, (lo + hi) / 2, z)]
             for z, w, lo, hi in sections]
    return loft(rings, lambda g, i: ("paint", 1.0), "paint")


def _rider(rich):
    mesh = Mesh()
    sides = 8 if rich else 6
    mesh.merge(prism("dark", [(-0.42, 0.3), (-0.12, 0.3), (0.14, 0.74), (0.03, 0.84), (-0.22, 0.79)], -0.22, 0.22))
    helmet = [(0.83, 0.09), (0.9, 0.17), (1.03, 0.18), (1.14, 0.12), (1.18, 0.03)]
    mesh.merge(stack("accent", 0, 0.08, helmet if rich else [helmet[0], helmet[2], helmet[4]], sides))
    for side in (-1, 1):
        mesh.merge(beam("dark", (side * 0.23, 0.73, 0.0), (side * 0.33, 0.45, 0.46), 0.12, 0.12))
        mesh.merge(beam("dark", (side * 0.17, 0.33, -0.22), (side * 0.2, 0.28, 0.28), 0.15, 0.15))
        if rich:
            mesh.merge(beam("dark", (side * 0.2, 0.3, 0.27), (side * 0.2, -0.2, 0.38), 0.13, 0.13))
    if rich:
        mesh.merge(box("glass", (0, 1.01, 0.245), (0.24, 0.1, 0.05), skip=("back",)))
        # The pale band across the back of the jacket, and a dark crest on the helmet.
        mesh.merge(prism("accent", [(-0.3, 0.55), (-0.25, 0.66), (-0.22, 0.645), (-0.275, 0.535)], -0.228, 0.228))
        mesh.merge(box("dark", (0, 1.17, 0.07), (0.07, 0.035, 0.24), skip=("bottom",)))
    # The rider does not count for the size of the machine.
    mesh.tris = [(part, points, True, shade) for part, points, _, shade in mesh.tris]
    return mesh


def build(shape, level):
    rich = level == "full"
    body = Body(shape, RECIPE, rich)
    tail = [(-1.06, 0.1, 0.08, 0.2), (-0.9, 0.2, 0.03, 0.27), (-0.55, 0.22, -0.08, 0.28), (-0.2, 0.2, -0.2, 0.3), (0.14, 0.22, -0.2, 0.42), (0.45, 0.2, -0.14, 0.36)]
    nose = [(0.4, 0.3, -0.16, 0.28), (0.62, 0.3, -0.02, 0.4), (0.82, 0.16, 0.08, 0.3)]
    if not rich:
        tail = [tail[0], tail[2], tail[4], tail[5]]
        nose = [nose[0], nose[2]]
    mesh = _shell(tail, rich)
    mesh.merge(_shell(nose, rich))
    # Belly pan, front fender to the very front, the panniers with their navy bands.
    mesh.merge(prism("paint", [(-0.5, -0.275), (0.5, -0.275), (0.55, -0.12), (-0.52, -0.1)], -0.18, 0.18))
    mesh.merge(prism("paint", [(0.66, 0.02), (1.25, -0.05), (1.2, 0.04), (0.95, 0.11), (0.7, 0.08)], -0.12, 0.12))
    for side in (-1, 1):
        x = side * 0.31
        size = (0.26, 0.3, 0.62)
        mesh.merge(chamfer_box("paint", (x, 0.08, -0.94), size, 0.07) if rich else box("paint", (x, 0.08, -0.94), size, skip=("bottom",)))
        if rich:
            mesh.merge(box("trim", (x, 0.235, -0.94), (0.14, 0.012, 0.56), skip=("bottom",)))
    # The frame of the windscreen is the highest part of the machine.
    mesh.merge(box("trim", (0, 0.43, 0.66), (0.44, 0.12, 0.08)))
    mesh.merge(prism("glass", [(0.64, 0.45), (0.7, 0.45), (0.58, 0.72), (0.53, 0.72)], -0.19, 0.19))
    mesh.merge(box("dark", (0, 0.42, 0.52), (0.86, 0.055, 0.055), extra=True))
    mesh.merge(_rider(rich))
    if rich:
        for side in (-1, 1):
            mesh.merge(chamfer_box("accent", (side * 0.43, 0.42, 0.52), (0.1, 0.08, 0.08), 0.022, extra=True))
            mesh.merge(beam("dark", (side * 0.1, 0.28, 0.7), (side * 0.12, -0.3, 0.925), 0.05, 0.06))
            mesh.merge(box("trim", (side * 0.3, 0.1, 0.46), (0.014, 0.1, 0.34)))
            mesh.merge(chamfer_box("accent", (side * 0.2, -0.24, -0.62), (0.1, 0.09, 0.66), 0.03))
        mesh.merge(box("dark", (0, -0.14, 0.05), (0.42, 0.2, 0.5), shade=0.6))
        mesh.merge(chamfer_box("dark", (0, 0.31, -0.3), (0.26, 0.09, 0.56), 0.03))
    return body, mesh


def lights(body, style):
    """A head lamp in the fairing, a tail lamp between the panniers."""
    rich = body.detail
    mesh = Mesh()
    mesh.merge(box("head", (0, 0.19, 0.83), (0.2, 0.13, 0.05), skip=("back",)))
    mesh.merge(box("tail", (0, 0.13, -1.07), (0.18, 0.08, 0.035), skip=("front",)))
    mesh.merge(box("tail", (0, 0.215, -1.0), (0.14, 0.014, 0.12), skip=("bottom",)))
    if rich:
        mesh.merge(box("dark", (0, 0.19, 0.815), (0.24, 0.17, 0.04), skip=("back",)))
    return mesh
