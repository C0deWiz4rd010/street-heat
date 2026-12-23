"""The stretch limousine: a very long low cabin with a band of five windows, extra doors, chrome along both
sides and a trunk deck with an antenna."""
import kit
from mesh import box

from common import Body
from traffic import roof_top, stripe

RECIPE = {
    "stations": [
        (-0.5, 0.90, -0.27, 0.11, 0.18),
        (-0.47, 0.96, -0.31, 0.21, 0.27),
        (-0.36, 1.0, -0.33, 0.27, 0.33),
        (-0.22, 1.0, -0.33, 0.27, 0.34),
        (0.17, 0.99, -0.33, 0.265, 0.33),
        (0.34, 1.0, -0.33, 0.24, 0.29),
        (0.45, 0.97, -0.32, 0.14, 0.19),
        (0.5, 0.90, -0.26, 0.05, 0.09),
    ],
    "cab": (-0.37, 0.20),
    "roofSpan": (-0.325, 0.135),
    "cabinBase": 0.44,
    "cabinTop": 0.375,
    "sidePanes": [(0.03, 0.17), (0.20, 0.39), (0.42, 0.61), (0.64, 0.80), (0.86, 0.97)],
}


def build(shape, level):
    body = Body(shape, RECIPE, level == "full")
    mesh = kit.shell(body)
    top, z0, z1, L, W = roof_top(body), body.top_z0, body.top_z1, body.L, body.W
    # Chrome along the roof edges: the long band that reads from above.
    for side in (-1, 1):
        mesh.merge(box("accent", (side * (body.cab_ht - 0.035), top + 0.008, (z0 + z1) / 2), (0.05, 0.026, z1 - z0 - 0.14), skip=("bottom",)))
    mesh.merge(box("dark", (0, top + 0.012, z0 + 0.75), (W * 0.46, 0.022, 0.8), skip=("bottom",)))
    if level != "full":
        return body, mesh
    mesh.merge(box("glass", (0, top + 0.012, z1 - 0.6), (W * 0.46, 0.022, 0.55), skip=("bottom",)))
    mesh.merge(stripe(body, "accent", -L * 0.45, L * 0.45, 0.12, 0.165, 5))
    for za, zb in ((body.cab_z0 + 0.2, body.cab_z0 + 1.0), (body.cab_z1 - 1.05, body.cab_z1 - 0.04)):
        mesh.merge(kit.doors(body, za, zb))
    mesh.merge(kit.deck_line(body, "dark", -W * 0.31, body.cab_z0 - 0.08, W * 0.31, body.cab_z0 - 0.08, steps=2, shade=0.45))
    mesh.merge(kit.deck_line(body, "accent", 0.0, body.cab_z1 + 0.1, 0.0, body.end_front - 0.12, 0.035, steps=3))
    mesh.merge(kit.antenna(body, W * 0.28, body.end_rear + 0.3, 0.45))
    mesh.merge(kit.sills(body))
    mesh.merge(kit.grille(body, W * 0.18, -0.11, 0.04, 4))
    mesh.merge(kit.plate(body, -0.08, 0.22))
    mesh.merge(kit.exhausts(body, (-W * 0.28, W * 0.28), -0.23))
    return body, mesh
