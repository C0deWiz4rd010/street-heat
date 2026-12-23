"""The traffic sedan, also taxi and patrol cruiser: three clear boxes (hood, tall cabin with two side windows,
trunk). Roof panel and side doors stay calm for the taxi sign and the police door panels."""
import kit
from mesh import box

from common import Body

RECIPE = {
    "stations": [
        (-0.5, 0.89, -0.29, 0.10, 0.17),
        (-0.47, 0.96, -0.35, 0.21, 0.26),
        (-0.34, 1.0, -0.37, 0.285, 0.365),
        (-0.20, 1.0, -0.37, 0.285, 0.38),
        (0.12, 0.99, -0.37, 0.275, 0.37),
        (0.32, 1.0, -0.37, 0.235, 0.30),
        (0.44, 0.97, -0.36, 0.12, 0.17),
        (0.5, 0.89, -0.29, 0.02, 0.06),
    ],
    "cabinBase": 0.44,
    "cabinTop": 0.37,
    "bPillar": 0.47,
}


def build(shape, level, recipe=RECIPE):
    body = Body(shape, recipe, level == "full")
    mesh = kit.shell(body)
    if level != "full":
        return body, mesh
    W = body.W
    mesh.merge(kit.doors(body, body.cab_z0 + 0.62, body.cab_z1 - 0.02))
    for side in (-1, 1):
        mesh.merge(kit.side_line(body, "dark", side, [(body.cab_z0 + 0.08, -body.H * 0.3), (body.cab_z0 + 0.62, -body.H * 0.3)], shade=0.45))
        mesh.merge(kit.deck_line(body, "dark", side * W * 0.3, body.cab_z1 + 0.08, side * W * 0.27, body.end_front - 0.24, shade=0.45, steps=3))
    mesh.merge(kit.deck_line(body, "dark", -body.cab_hb * 0.9, body.cab_z1 + 0.05, body.cab_hb * 0.9, body.cab_z1 + 0.05, 0.05, steps=2))
    mesh.merge(kit.deck_line(body, "dark", -W * 0.31, body.cab_z0 - 0.08, W * 0.31, body.cab_z0 - 0.08, steps=2, shade=0.45))
    mesh.merge(kit.sills(body))
    mesh.merge(kit.grille(body, W * 0.16, -0.125, 0.005, 2))
    mesh.merge(kit.plate(body, -0.085, 0.22))
    mesh.merge(kit.exhausts(body, (W * 0.28,), -0.25))
    return body, mesh
