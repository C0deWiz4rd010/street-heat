"""The estate: a long roof that runs to the tail, three side windows and two raised roof rails."""
import kit
from mesh import box, chamfer_box

from common import Body
from traffic import prism, roof_top

RECIPE = {
    "stations": [
        (-0.5, 0.94, -0.29, 0.19, 0.30),
        (-0.47, 0.98, -0.38, 0.29, 0.385),
        (-0.30, 1.0, -0.39, 0.30, 0.39),
        (0.14, 0.99, -0.39, 0.29, 0.385),
        (0.33, 1.0, -0.39, 0.25, 0.31),
        (0.45, 0.97, -0.37, 0.13, 0.18),
        (0.5, 0.89, -0.29, 0.03, 0.07),
    ],
    "cab": (-0.485, 0.15),
    "roofSpan": (-0.455, 0.04),
    "cabinBase": 0.45,
    "cabinTop": 0.385,
    "sidePanes": [(0.06, 0.34), (0.38, 0.66), (0.70, 0.95)],
}


def build(shape, level):
    body = Body(shape, RECIPE, level == "full")
    mesh = kit.shell(body)
    top, z0, z1 = roof_top(body), body.top_z0, body.top_z1
    rail_x = body.cab_ht - 0.05
    for side in (-1, 1):
        mesh.merge(box("accent", (side * rail_x, top + 0.075, (z0 + z1) / 2), (0.065, 0.055, z1 - z0 - 0.1), skip=("bottom",)))
    if level != "full":
        return body, mesh
    # Two cross bars between the rails: a surfboard rests on them.
    for z in ((z0 + z1) / 2 - 0.6, (z0 + z1) / 2 + 0.6):
        mesh.merge(box("dark", (0, top + 0.072, z), (rail_x * 2, 0.026, 0.07)))
        mesh.merge(box("dark", (0, top + 0.03, z), (0.05, 0.06, 0.05), skip=("bottom",)))
    for side in (-1, 1):
        for z in (z0 + 0.14, (z0 + z1) / 2, z1 - 0.14):
            mesh.merge(box("dark", (side * rail_x, top + 0.02, z), (0.07, 0.07, 0.12), skip=("bottom",)))
    mesh.merge(prism("dark", [(z0 - 0.13, body.cab_top + 0.005), (z0 + 0.04, body.cab_top - 0.02), (z0 + 0.04, body.cab_top + 0.05), (z0 - 0.13, body.cab_top + 0.03)],
                     -body.cab_ht * 0.8, body.cab_ht * 0.8))
    mesh.merge(kit.doors(body, body.cab_z0 + 1.02, body.cab_z1 - 0.02))
    for side in (-1, 1):
        mesh.merge(kit.side_line(body, "dark", side, [(body.cab_z0 + 0.45, -body.H * 0.3), (body.cab_z0 + 1.02, -body.H * 0.3)], shade=0.45))
    mesh.merge(kit.deck_line(body, "dark", -body.cab_hb * 0.9, body.cab_z1 + 0.05, body.cab_hb * 0.9, body.cab_z1 + 0.05, 0.05, steps=2))
    mesh.merge(kit.grille(body, body.W * 0.18, -0.12, 0.01, 2))
    mesh.merge(kit.plate(body, -0.08, 0.22))
    mesh.merge(kit.exhausts(body, (body.W * 0.28,), -0.28))
    return body, mesh
