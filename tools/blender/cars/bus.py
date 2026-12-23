"""The city bus: a flat-fronted box with a window row, two doors on the kerb side, a lit route display and a roof
full of equipment (two air conditioners, two hatches, a pipe run)."""
import kit
from mesh import box, chamfer_box

from common import Body
from traffic import hatch, panel, roof_top, stripe, vent_unit

RECIPE = {
    "stations": [
        (-0.5, 0.95, -0.60, 0.54, 0.62),
        (-0.48, 1.0, -0.65, 0.59, 0.655),
        (0.48, 1.0, -0.65, 0.59, 0.655),
        (0.5, 0.95, -0.60, 0.48, 0.58),
    ],
    "cab": (-0.485, 0.485),
    "roofSpan": (-0.475, 0.455),
    "cabinBase": 0.485,
    "cabinTop": 0.455,
    "sidePanes": [(0.02, 0.14), (0.16, 0.28), (0.30, 0.42), (0.44, 0.56), (0.58, 0.70), (0.72, 0.84), (0.86, 0.975)],
    "backPanes": [(0.08, 0.92)],
    "paneSill": 0.12,
    "paneHead": 0.12,
    "archStep": 30,
}


def build(shape, level):
    body = Body(shape, RECIPE, level == "full")
    mesh = kit.shell(body)
    top, z0, z1, W, H = roof_top(body), body.top_z0, body.top_z1, body.W, body.H
    # The route display over the windscreen.
    mesh.merge(box("dark", (0, top + 0.07, z1 - 0.13), (W * 0.7, 0.16, 0.2), skip=("bottom",)))
    mesh.merge(box("head", (0, top + 0.155, z1 - 0.12), (W * 0.56, 0.015, 0.12), skip=("bottom",)))
    mesh.merge(box("head", (0, top + 0.07, z1 - 0.022), (W * 0.56, 0.09, 0.02), skip=("back",)))
    if level != "full":
        for z, depth in ((-1.6, 1.7), (1.3, 1.1)):
            mesh.merge(box("accent", (0, top + 0.08, z), (W * 0.5, 0.16, depth), skip=("bottom",)))
        for z in (0.2, 2.5):
            mesh.merge(box("dark", (0, top + 0.02, z), (0.6, 0.05, 0.6), skip=("bottom",)))
        return body, mesh
    mesh.merge(vent_unit(body, -1.7, W * 0.54, 1.9, 0.17, 3))
    mesh.merge(vent_unit(body, 1.25, W * 0.46, 1.1, 0.13, 2))
    mesh.merge(hatch(body, 0.25, 0.36, 0.62))
    mesh.merge(hatch(body, 2.4, 0.36, 0.62))
    for side in (-1, 1):
        mesh.merge(kit.tube("dark", [(side * W * 0.34, top + 0.04, -3.0), (side * W * 0.34, top + 0.04, 2.9)], 0.035, 4))
    mesh.merge(stripe(body, "accent", -3.45, 3.45, 0.32, 0.44, 8))
    # Two double doors with tall glass on the kerb (right) side, painted frames and a step light.
    for z in (-0.55, 2.55):
        side = 1
        mesh.merge(panel(body, "dark", side, z - 0.52, z + 0.52, -0.5, 0.58, 0.02, 1, 0.55))
        for za, zb in ((z - 0.47, z - 0.04), (z + 0.04, z + 0.47)):
            mesh.merge(panel(body, "glass", side, za, zb, -0.4, 0.54, 0.03))
        x = body.cab_hb + 0.02
        mesh.merge(box("dark", (x, H / 2 + 0.3, z), (0.05, 0.6, 1.06), skip=("left",)))
        for dz in (-0.25, 0.25):
            mesh.merge(box("glass", (x + 0.028, H / 2 + 0.3, z + dz), (0.012, 0.52, 0.42), skip=("left",)))
    # Engine louvres at the tail, and a destination plate.
    for y in (-0.28, -0.18, -0.08):
        mesh.merge(box("dark", (0, y, body.end_rear - 0.008), (W * 0.55, 0.05, 0.014), shade=0.45, skip=("front",)))
    mesh.merge(kit.plate(body, 0.1, 0.24))
    mesh.merge(kit.grille(body, W * 0.14, -0.32, -0.14, 2))
    mesh.merge(kit.exhausts(body, (W * 0.3,), -0.55))
    mesh.merge(chamfer_box("dark", (0, -0.55, body.end_front + 0.03), (W * 0.9, 0.12, 0.1), 0.03))
    return body, mesh
