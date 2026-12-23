"""Needle sports car: a needle-pointed low nose, a cabin far forward, flying buttresses over a louvred engine
cover, side intakes with scoop blades and a splitter."""
import kit
from mesh import box, chamfer_box, hexa

from common import Body

RECIPE = {
    "rich": True,
    "crown": 0.012,
    "stations": [
        (-0.5, 0.95, -0.22, 0.11, 0.17),
        (-0.46, 1.02, -0.29, 0.21, 0.27),
        (-0.32, 1.05, -0.29, 0.25, 0.28),
        (-0.15, 0.95, -0.29, 0.17, 0.26),
        (0.06, 0.99, -0.29, 0.14, 0.25),
        (0.2, 0.97, -0.29, 0.18, 0.23),
        (0.32, 1.0, -0.29, 0.14, 0.17),
        (0.44, 0.86, -0.28, 0.01, 0.05),
        (0.5, 0.56, -0.24, -0.09, -0.055),
    ],
    "cab": (-0.13, 0.22),
    "roofSpan": (-0.045, 0.055),
    "cabinBase": 0.4,
    "cabinTop": 0.29,
}


def build(shape, level):
    body = Body(shape, RECIPE, level == "full")
    mesh = kit.shell(body)
    L, W = body.L, body.W
    front, rear = body.end_front, body.end_rear
    deck = body.top_y
    y_roof, z_roof = body.cab_top, body.top_z0
    # Flying buttresses: two thin paint blades running from the roof back to the tail.
    for side in (-1, 1):
        x0, x1 = sorted((side * (body.cab_ht - 0.07), side * (body.cab_ht + 0.03)))
        far = -1.22
        bottom = [(x0, deck(x0, far) - 0.03, far), (x1, deck(x1, far) - 0.03, far), (x1, body.H / 2 - 0.04, z_roof + 0.02), (x0, body.H / 2 - 0.04, z_roof + 0.02)]
        top = [(x0, deck(x0, far) + 0.02, far), (x1, deck(x1, far) + 0.02, far), (x1, y_roof + 0.02, z_roof + 0.02), (x0, y_roof + 0.02, z_roof + 0.02)]
        mesh.merge(hexa("paint", bottom, top, skip=("bottom",)))
    if level != "full":
        return body, mesh
    # Engine cover: dark field with louvres between the buttresses.
    mesh.merge(kit.deck_patch(body, "dark", -0.37, 0.37, -1.5, body.cab_z0 - 0.04, 0.004, 0.25, 4))
    mesh.merge(kit.louvres(body, -1.45, body.cab_z0 - 0.08, 0.33, 4, "paint", 0.05))
    for side in (-1, 1):
        # Side intake: a black field before the rear wheel with three painted strakes running into the arch.
        z0, z1 = body.wheel_z[0] + body.arch_r - 0.02, -0.02
        mesh.merge(kit.side_patch(body, "dark", side, z0, z1, -0.18, 0.12, 0.012, 3, 0.25))
        for y, start in ((-0.125, z1 - 0.04), (-0.03, z1 - 0.12), (0.065, z1 - 0.2)):
            x = side * (body.side_x((z0 + start) / 2, y) + 0.032)
            mesh.merge(box("paint", (x, y, (z0 + start) / 2), (0.05, 0.038, start - z0), skip=("back",)))
        # The clamshell gap.
        mesh.merge(kit.deck_line(body, "dark", side * W * 0.3, body.cab_z1 + 0.06, side * W * 0.17, front - 0.2, shade=0.4, steps=5))
    # One wide air outlet in the nose lid.
    mesh.merge(kit.deck_patch(body, "dark", -0.24, 0.24, front - 0.62, front - 0.46, 0.008, 0.25, 2))
    mesh.merge(kit.deck_patch(body, "accent", -0.24, 0.24, front - 0.545, front - 0.525, 0.012, 0.8, 1))
    mesh.merge(kit.doors(body, body.cab_z0 + 0.14, body.cab_z1 - 0.04))
    mesh.merge(kit.sills(body))
    # Splitter with end plates, a slot under the nose, diffuser and two pipes in the middle.
    mesh.merge(box("dark", (0, -0.265, front - 0.02), (W * 0.6, 0.035, 0.22), skip=("back",)))
    for side in (-1, 1):
        mesh.merge(box("dark", (side * W * 0.29, -0.245, front - 0.02), (0.045, 0.075, 0.2)))
    mesh.merge(box("dark", (0, -0.155, front + 0.004), (W * 0.3, 0.06, 0.012), shade=0.25, skip=("back",)))
    mesh.merge(box("dark", (0, -0.22, rear - 0.005), (W * 0.74, 0.13, 0.1), shade=0.5))
    for k in (-3, -1, 1, 3):
        mesh.merge(box("dark", (k * 0.14, -0.245, rear + 0.02), (0.03, 0.09, 0.18), shade=0.8))
    mesh.merge(kit.exhausts(body, (-0.085, 0.085), -0.09))
    mesh.merge(kit.plate(body, 0.045, 0.19, 0.07))
    mesh.merge(kit.strips(body, -L * 0.42, L * 0.4, 0.09))
    return body, mesh
