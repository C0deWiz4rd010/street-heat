"""Scarab rally SUV: lifted on fat tyres, black cladding round the arches, a ridged bonnet, skid plates, rock
sliders, a spare wheel on the tailgate and a ladder up to the roof."""
import kit
from mesh import box, chamfer_box, hexa

from common import Body

RECIPE = {
    "rich": True,
    "crown": 0.02,
    "archStep": 30,
    # Room for the fat front tyres at full lock.
    "archGap": 0.07,
    "stations": [
        (-0.5, 0.94, -0.40, 0.30, 0.40),
        (-0.465, 1.0, -0.475, 0.36, 0.47),
        (-0.3, 1.02, -0.475, 0.36, 0.475),
        (0.0, 0.96, -0.475, 0.33, 0.465),
        (0.2, 0.97, -0.475, 0.33, 0.46),
        (0.36, 1.02, -0.475, 0.32, 0.43),
        (0.46, 0.97, -0.45, 0.24, 0.32),
        (0.5, 0.9, -0.36, 0.16, 0.23),
    ],
    "cab": (-0.47, 0.17),
    "roofSpan": (-0.43, 0.07),
    "cabinBase": 0.445,
    "cabinTop": 0.371,
    "bPillar": 0.46,
}


def build(shape, level):
    body = Body(shape, RECIPE, level == "full")
    mesh = kit.shell(body)
    L, W = body.L, body.W
    front, rear = body.end_front, body.end_rear
    deck = body.top_y
    if level != "full":
        mesh.merge(kit.disc("dark", (0.18, 0.2, rear - 0.17), 0.37, 0.22, 7))
        return body, mesh
    mesh.merge(kit.spare((0.18, 0.2, rear - 0.17), 0.38, 0.22, sides=10))
    mesh.merge(kit.arch_bead(body, "dark", 0.04, 0.05, step=45))
    # Two ridges and a vent panel on the bonnet.
    for side in (-1, 1):
        mesh.merge(kit.hump(body, "paint", [(body.cab_z1 + 0.04, 0.11, 0.075), (front - 0.45, 0.1, 0.065), (front - 0.22, 0.07, 0.01)])
                   .moved((side * 0.47, 0, 0)))
    mesh.merge(kit.deck_patch(body, "dark", -0.24, 0.24, body.cab_z1 + 0.25, body.cab_z1 + 0.6))
    for k in range(3):
        z = body.cab_z1 + 0.3 + 0.11 * k
        mesh.merge(box("accent", (0, deck(0, z) + 0.015, z), (0.4, 0.018, 0.035), skip=("bottom",)))
    mesh.merge(kit.doors(body, -0.6, 0.7, -0.27))
    for side in (-1, 1):
        x = side * (body.section(0).x + 0.06)
        # Rock sliders: a tube step carried on two struts.
        mesh.merge(kit.tube("accent", [(x - side * 0.14, -0.38, 0.95), (x, -0.44, 0.78), (x, -0.44, -0.78), (x - side * 0.14, -0.38, -0.95)], 0.05, 6))
        mesh.merge(kit.side_patch(body, "dark", side, -0.95, 0.95, -0.41, -0.22, 0.012, 2, 0.6))
    # Skid plates front and rear with tow hooks, a push grille and fog lamp pods.
    for end, sign in ((front, 1), (rear, -1)):
        a, b = end - sign * 0.14, end + sign * 0.1
        bottom = [(-0.5, -0.5, a), (0.5, -0.5, a), (0.38, -0.42, b), (-0.38, -0.42, b)]
        top = [(-0.56, -0.4, a), (0.56, -0.4, a), (0.44, -0.33, b), (-0.44, -0.33, b)]
        mesh.merge(hexa("accent", bottom, top, shade=0.85))
        if sign > 0:
            for side in (-1, 1):
                mesh.merge(box("dark", (side * 0.3, -0.39, end + 0.12), (0.08, 0.1, 0.07)))
    mesh.merge(kit.grille(body, W * 0.2, -0.16, 0.12, 2))
    for side in (-1, 1):
        mesh.merge(kit.disc("accent", (side * 0.68, -0.2, front + 0.11), 0.08, 0.05, 5))
    # Ladder on the tailgate, left of the spare.
    for x in (-0.7, -0.42):
        mesh.merge(kit.tube("accent", [(x, -0.22, rear - 0.07), (x, 0.55, rear - 0.07), (x, body.cab_top - 0.05, body.cab_z0 - 0.09),
                                       (x, body.cab_top + 0.08, body.cab_z0 + 0.22)], 0.025, 4))
    for y, z in ((0.0, rear - 0.07), (0.34, rear - 0.07), (0.72, body.cab_z0 - 0.09)):
        mesh.merge(box("accent", (-0.56, y, z), (0.3, 0.028, 0.028)))
    mesh.merge(kit.plate(body, -0.2, 0.2))
    mesh.merge(kit.exhausts(body, (W * 0.27,), -0.34))
    mesh.merge(kit.flaps(body, 0.4, 0.34))
    mesh.merge(kit.strips(body, -L * 0.3, L * 0.42, 0.09, steps=5))
    return body, mesh
