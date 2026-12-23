"""Hornet hot hatch: short and tall with an upright tail, twin racing stripes over hood and roof, a roof scoop,
four rally spot lamps, mud flaps and a centre exhaust."""
import kit
from mesh import box, chamfer_box, hexa

from common import Body

RECIPE = {
    "rich": True,
    "crown": 0.02,
    "archStep": 22.5,
    "stations": [
        (-0.5, 0.93, -0.28, 0.22, 0.30),
        (-0.465, 0.99, -0.35, 0.28, 0.35),
        (-0.3, 1.04, -0.35, 0.28, 0.36),
        (0.0, 0.96, -0.35, 0.24, 0.35),
        (0.2, 0.95, -0.35, 0.23, 0.34),
        (0.37, 1.01, -0.35, 0.18, 0.25),
        (0.46, 0.96, -0.35, 0.10, 0.16),
        (0.5, 0.88, -0.28, 0.05, 0.11),
    ],
    "cab": (-0.465, 0.15),
    "roofSpan": (-0.425, 0.03),
    "cabinBase": 0.455,
    "cabinTop": 0.385,
    "bPillar": 0.56,
}


def build(shape, level):
    body = Body(shape, RECIPE, level == "full")
    mesh = kit.shell(body)
    L, W = body.L, body.W
    front, rear = body.end_front, body.end_rear
    roof = body.shape["roofY"] + 0.035
    z0, z1 = body.top_z0, body.top_z1
    # Racing stripes over the roof, and the lip spoiler above the hatch.
    for side in (-1, 1):
        mesh.merge(box("accent", (side * 0.2, roof, (z0 + z1) / 2), (0.2, 0.012, z1 - z0 - 0.2), skip=("bottom",)))
    y = body.cab_top
    bottom = [(-0.56, y - 0.02, z0 - 0.17), (0.56, y - 0.02, z0 - 0.17), (0.6, y - 0.03, z0 + 0.06), (-0.6, y - 0.03, z0 + 0.06)]
    top = [(-0.56, y + 0.045, z0 - 0.17), (0.56, y + 0.045, z0 - 0.17), (0.6, y + 0.04, z0 + 0.06), (-0.6, y + 0.04, z0 + 0.06)]
    mesh.merge(hexa("paint", bottom, top))
    if level != "full":
        mesh.merge(box("accent", (0, -0.02, front + 0.08), (1.1, 0.16, 0.08), skip=("back", "bottom")))
        return body, mesh
    # Roof scoop with its mouth to the front.
    bottom = [(-0.22, roof - 0.02, z1 - 0.52), (0.22, roof - 0.02, z1 - 0.52), (0.26, roof - 0.02, z1 - 0.08), (-0.26, roof - 0.02, z1 - 0.08)]
    top = [(-0.14, roof + 0.02, z1 - 0.48), (0.14, roof + 0.02, z1 - 0.48), (0.23, roof + 0.11, z1 - 0.1), (-0.23, roof + 0.11, z1 - 0.1)]
    mesh.merge(hexa("dark", bottom, top, skip=("bottom",)))
    mesh.merge(box("dark", (0, roof + 0.05, z1 - 0.085), (0.4, 0.07, 0.02), shade=0.25, skip=("back",)))
    for side in (-1, 1):
        mesh.merge(kit.deck_patch(body, "accent", min(side * 0.1, side * 0.3), max(side * 0.1, side * 0.3), body.cab_z1 + 0.08, front - 0.05, shade=0.95, steps=4))
        # Hood vents outboard of the stripes.
        mesh.merge(kit.deck_line(body, "dark", side * 0.42, body.cab_z1 + 0.2, side * 0.45, body.cab_z1 + 0.52, 0.13, 0.008, 2, 0.3))
        # A side stripe low on the doors.
        mesh.merge(kit.side_patch(body, "accent", side, -0.55, 0.55, -0.17, -0.09, 0.012, 2, 0.9))
    # Rally lamps on a bar in front of the grille.
    mesh.merge(box("dark", (0, -0.14, front + 0.06), (1.2, 0.04, 0.05)))
    for x, r in ((-0.48, 0.1), (-0.17, 0.12), (0.17, 0.12), (0.48, 0.1)):
        mesh.merge(kit.disc("dark", (x, -0.03, front + 0.085), r + 0.022, 0.07, 10))
        mesh.merge(kit.disc("accent", (x, -0.03, front + 0.125), r, 0.02, 10))
        mesh.merge(kit.disc("dark", (x, -0.03, front + 0.137), r * 0.22, 0.008, 6))
    mesh.merge(kit.doors(body, body.cab_z0 + 0.62, body.cab_z1 + 0.0))
    mesh.merge(kit.sills(body))
    mesh.merge(chamfer_box("dark", (0, -0.31, front + 0.01), (W * 0.66, 0.06, 0.17), 0.02, shade=0.6))
    mesh.merge(kit.plate(body, -0.02, 0.21))
    face = body.cabin_faces()["rear"]
    mesh.merge(kit.ribbon("dark", [body.on_face(face, 0.5, 0.12), body.on_face(face, 0.24, 0.5)], 0.035, body.face_normal(face), 0.012))
    mesh.merge(box("dark", (0, -0.24, rear - 0.005), (W * 0.6, 0.12, 0.1), shade=0.5))
    mesh.merge(kit.exhausts(body, (-0.09, 0.09), -0.26))
    mesh.merge(kit.flaps(body, 0.3, 0.22))
    mesh.merge(kit.disc("accent", (-body.section(-0.85).x - 0.002, 0.14, -0.78), 0.09, 0.035, 8, "x"))
    mesh.merge(kit.strips(body, -L * 0.36, L * 0.42, 0.1, steps=12))
    mesh.merge(kit.antenna(body, W * 0.22, body.cab_z1 + 0.1, 0.3))
    return body, mesh
