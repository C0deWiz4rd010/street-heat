"""Comet: the player's starter coupe. Long hood with a power bulge, flared fenders, a short raked cabin and the
detail the garage shows up close."""
import kit
from mesh import box, chamfer_box, hexa

from common import Body

RECIPE = {
    "rich": True,
    "stations": [
        (-0.5, 0.88, -0.28, 0.10, 0.17),
        (-0.47, 0.95, -0.34, 0.21, 0.26),
        (-0.40, 1.0, -0.36, 0.27, 0.34),
        (-0.29, 1.0, -0.36, 0.29, 0.375),
        (0.0, 0.975, -0.36, 0.27, 0.37),
        (0.13, 0.975, -0.36, 0.265, 0.36),
        (0.30, 1.0, -0.36, 0.23, 0.305),
        (0.43, 0.975, -0.36, 0.125, 0.18),
        (0.485, 0.93, -0.33, 0.06, 0.105),
        (0.5, 0.87, -0.28, 0.025, 0.065),
    ],
}


def build(shape, level):
    body = Body(shape, RECIPE, level == "full")
    mesh = kit.shell(body)
    if level != "full":
        return body, mesh
    L, W = body.L, body.W
    front, rear = body.end_front, body.end_rear
    # Hood: two long gaps, a cross gap behind the nose, a raised power bulge between them; the trunk lid.
    for side in (-1, 1):
        mesh.merge(kit.deck_line(body, "dark", side * W * 0.31, body.cab_z1 + 0.05, side * W * 0.26, front - 0.3, shade=0.4))
        mesh.merge(kit.deck_line(body, "dark", side * W * 0.29, rear + 0.3, side * W * 0.31, body.cab_z0 - 0.07, shade=0.4, steps=4))
    mesh.merge(kit.deck_line(body, "dark", -W * 0.26, front - 0.3, W * 0.26, front - 0.3, steps=4, shade=0.4))
    mesh.merge(kit.deck_line(body, "dark", -W * 0.31, body.cab_z0 - 0.07, W * 0.31, body.cab_z0 - 0.07, steps=4, shade=0.4))
    z0, z1 = body.cab_z1 + 0.16, front - 0.46
    y0, y1 = body.top_y(0, z0), body.top_y(0, z1)
    bottom = [(-0.34, y0 - 0.02, z0), (0.34, y0 - 0.02, z0), (0.22, y1 - 0.02, z1), (-0.22, y1 - 0.02, z1)]
    top = [(-0.26, y0 + 0.062, z0 + 0.03), (0.26, y0 + 0.062, z0 + 0.03), (0.16, y1 + 0.04, z1 - 0.06), (-0.16, y1 + 0.04, z1 - 0.06)]
    mesh.merge(hexa("paint", bottom, top, skip=("bottom",)))
    mesh.merge(box("dark", (0, y0 + 0.03, z0 + 0.018), (0.34, 0.026, 0.012), shade=0.3, skip=("back",)))
    # The neon edge lines of the player car run along the deck edge, so the camera above sees them.
    for side in (-1, 1):
        points = []
        for i in range(25):
            z = L * (-0.39 + 0.76 * i / 24)
            x = body.section(z).x - 0.13
            points.append((side * x, body.top_y(x, z), z))
        mesh.merge(kit.ribbon("strip", points, 0.045, (0, 1, 0), 0.012))
    mesh.merge(kit.doors(body, body.cab_z0 + 0.5, body.cab_z1 + 0.02))
    mesh.merge(kit.sills(body))
    # Nose: grille between the lamps, splitter below; tail: plate field, twin pipes, lip spoiler.
    mesh.merge(kit.grille(body, W * 0.15, -0.12, 0.01, 3))
    mesh.merge(chamfer_box("dark", (0, -0.335, front + 0.02), (W * 0.6, 0.05, 0.16), 0.018, shade=0.6))
    mesh.merge(kit.plate(body, -0.085))
    mesh.merge(box("dark", (0, -0.29, rear - 0.005), (W * 0.7, 0.12, 0.11), shade=0.5))
    mesh.merge(kit.exhausts(body, (-W * 0.28, W * 0.28), -0.3))
    mesh.merge(kit.underbody(body))
    lip = body.top_y(0, rear + 0.26)
    mesh.merge(chamfer_box("paint", (0, lip + 0.022, rear + 0.27), (W * 0.72, 0.055, 0.14), 0.022))
    mesh.merge(kit.antenna(body, -W * 0.37, body.cab_z0 - 0.22))
    return body, mesh
