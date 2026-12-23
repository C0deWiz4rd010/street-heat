"""The small hatchback: a short sloped nose, a tall cabin that ends in a steep tail door, a roof spoiler over it."""
import kit
from mesh import box, chamfer_box

from common import Body
from traffic import prism

RECIPE = {
    "stations": [
        (-0.5, 0.92, -0.28, 0.20, 0.29),
        (-0.46, 0.98, -0.36, 0.28, 0.355),
        (-0.30, 1.0, -0.36, 0.28, 0.36),
        (0.0, 1.0, -0.36, 0.28, 0.36),
        (0.14, 0.99, -0.36, 0.27, 0.355),
        (0.34, 0.99, -0.36, 0.21, 0.27),
        (0.45, 0.94, -0.34, 0.08, 0.13),
        (0.5, 0.82, -0.27, -0.02, 0.02),
    ],
    "cab": (-0.475, 0.16),
    "roofSpan": (-0.40, 0.03),
    "cabinBase": 0.45,
    "cabinTop": 0.38,
    "bPillar": 0.5,
}


def build(shape, level):
    body = Body(shape, RECIPE, level == "full")
    mesh = kit.shell(body)
    top, z0, W = body.cab_top, body.top_z0, body.W
    # The roof spoiler over the tail door.
    mesh.merge(prism("dark", [(z0 - 0.19, top + 0.005), (z0 + 0.05, top - 0.02), (z0 + 0.05, top + 0.075), (z0 - 0.19, top + 0.04)],
                     -body.cab_ht * 0.95, body.cab_ht * 0.95))
    if level != "full":
        return body, mesh
    mesh.merge(kit.doors(body, body.cab_z0 + 0.6, body.cab_z1 - 0.02))
    # A black rubbing strip and a two-part sunroof set it apart from the sedan.
    for side in (-1, 1):
        mesh.merge(kit.side_patch(body, "dark", side, -0.62, 0.62, -0.13, -0.06, 0.012, 2, 0.8))
    for z in (body.top_z0 + 0.3, body.top_z1 - 0.3):
        mesh.merge(box("dark", (0, top + 0.053, z), (W * 0.5, 0.012, 0.34), skip=("bottom",)))
    mesh.merge(kit.deck_line(body, "dark", -body.cab_hb * 0.9, body.cab_z1 + 0.05, body.cab_hb * 0.9, body.cab_z1 + 0.05, 0.05, steps=2))
    mesh.merge(kit.grille(body, W * 0.14, -0.13, -0.04, 1))
    mesh.merge(kit.plate(body, -0.09, 0.2))
    mesh.merge(kit.exhausts(body, (W * 0.26,), -0.28))
    mesh.merge(chamfer_box("accent", (0.16, top - 0.2, body.end_rear + 0.08), (0.18, 0.04, 0.04), 0.01))
    return body, mesh
