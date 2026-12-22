"""The traffic sedan, also taxi and patrol cruiser: three clear boxes (hood, tall cabin with two side windows,
trunk). Roof panel and side doors stay flat for the taxi sign and the police door panels."""
from mesh import box

from common import Body, shell

RECIPE = {
    "stations": [
        (-0.5, 0.87, -0.29, 0.10, 0.17),
        (-0.47, 0.96, -0.35, 0.19, 0.245),
        (-0.34, 1.0, -0.37, 0.28, 0.365),
        (-0.20, 1.0, -0.37, 0.285, 0.38),
        (0.12, 0.99, -0.37, 0.275, 0.37),
        (0.32, 1.0, -0.37, 0.235, 0.30),
        (0.44, 0.97, -0.36, 0.11, 0.16),
        (0.5, 0.87, -0.29, 0.015, 0.055),
    ],
    "cabinBase": 0.44,
    "cabinTop": 0.37,
    "bPillar": 0.47,
    "lodMirrors": True,
}


def build(shape, level):
    body = Body(shape, RECIPE, level == "full")
    mesh = shell(body)
    if level != "full":
        return body, mesh
    W = body.W
    front, rear = body.end_front, body.end_rear
    for side in (-1, 1):
        for z in (body.cab_z0 + 0.62, body.cab_z1 - 0.02):
            mesh.merge(body.side_line("dark", side, [(z, -0.27), (z, 0.265)], 0.022))
    mesh.merge(body.deck_line("dark", -W * 0.34, body.cab_z1 + 0.04, W * 0.34, body.cab_z1 + 0.04, 0.05, 0.01, 2))
    mesh.merge(body.grille(W * 0.16, -0.13, 0.01, 1))
    mesh.merge(box("accent", (0, -0.085, rear - 0.01), (W * 0.24, 0.1, 0.018), skip=("front",)))
    return body, mesh

