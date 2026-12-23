"""Forge hot-rod pickup: a long narrowing nose with a tall chrome grille, a chopped cab set back, side pipes and a
real bed with rails, ribbed floor, roll bar and tailgate."""
import kit
from mesh import box, chamfer_box, hexa

from common import Body

# The bed floor; the rails are 0.325 above it, so the game's box bed (until it is a model) lies inside them.
FLOOR = 0.08

RECIPE = {
    "rich": True,
    "crown": 0.015,
    "archStep": 30,
    "stations": [
        (-0.5, 0.97, -0.38, 0.31, 0.39),
        (-0.474, 1.0, -0.45, 0.31, 0.39),
        (-0.452, 1.0, -0.45, 0.31, 0.39),
        (-0.16, 1.0, -0.45, 0.31, 0.39),
        (-0.135, 0.99, -0.45, 0.33, 0.43),
        (0.14, 0.93, -0.45, 0.32, 0.43),
        (0.32, 0.85, -0.45, 0.28, 0.41),
        (0.45, 0.8, -0.45, 0.25, 0.39),
        (0.5, 0.76, -0.38, 0.22, 0.36),
    ],
    "bed": (-0.474, -0.155, FLOOR, 0.82),
    "cab": (-0.14, 0.14),
    "roofSpan": (-0.125, 0.07),
    "cabinBase": 0.43,
    "cabinTop": 0.36,
}


def build(shape, level):
    body = Body(shape, RECIPE, level == "full")
    mesh = kit.shell(body)
    L, W = body.L, body.W
    front, rear = body.end_front, body.end_rear
    half = W / 2
    # Rails: the thick upper edge of the bed walls, from the tail up to the cab.
    rail_top = FLOOR + 0.328
    z0, z1 = rear + 0.005, body.cab_z0 - 0.02
    for side in (-1, 1):
        x = side * (half - 0.055)
        if level == "full":
            mesh.merge(chamfer_box("paint", (x, rail_top - 0.06, (z0 + z1) / 2), (0.128, 0.12, z1 - z0), 0.025))
        else:
            mesh.merge(box("paint", (x, rail_top - 0.06, (z0 + z1) / 2), (0.128, 0.12, z1 - z0), skip=("bottom",)))
    mesh.merge(box("paint", (0, rail_top - 0.05, rear + 0.075), (W - 0.2, 0.1, 0.13), skip=("bottom",)))
    mesh.merge(box("dark", (0, FLOOR + 0.02, (rear + 0.14 + z1) / 2), (1.62, 0.04, z1 - rear - 0.16), shade=0.55, skip=("bottom",)))
    if level != "full":
        return body, mesh
    # Ribs on the floor, stake pockets on the rails, the tailgate's panel and handle.
    for k in range(-1, 2):
        mesh.merge(box("accent", (k * 0.45, FLOOR + 0.046, (rear + 0.16 + z1 - 0.1) / 2), (0.05, 0.014, z1 - rear - 0.3), shade=0.5, skip=("bottom",)))
    for side in (-1, 1):
        for z in (rear + 0.18,):
            mesh.merge(box("dark", (side * (half - 0.055), rail_top + 0.002, z), (0.07, 0.012, 0.12), shade=0.35, skip=("bottom",)))
        mesh.merge(kit.side_patch(body, "dark", side, rear + 0.2, -0.86, 0.0, 0.03, 0.01, 2, 0.45))
    mesh.merge(box("accent", (0, 0.27, rear - 0.015), (0.3, 0.055, 0.035)))
    # Roll bar behind the cab.
    for side in (-1, 1):
        x = side * 0.7
        mesh.merge(kit.tube("accent", [(x, FLOOR, z1 - 0.62), (x, 0.82, z1 - 0.2), (side * 0.55, 0.9, z1 - 0.14)], 0.045, 4))
        mesh.merge(kit.tube("accent", [(x, FLOOR, z1 - 0.12), (x, 0.82, z1 - 0.2)], 0.035, 4))
    mesh.merge(kit.tube("accent", [(-0.55, 0.9, z1 - 0.14), (0.55, 0.9, z1 - 0.14)], 0.045, 4))
    mesh.merge(kit.doors(body, body.cab_z0 + 0.1, body.cab_z1 - 0.02, -0.27))
    for side in (-1, 1):
        # Two short header pipes out of the long bonnet into a fat side pipe.
        sill = -0.34
        x = side * 0.99
        for k in range(2):
            z = 0.82 + 0.24 * k
            mesh.merge(kit.tube("accent", [(side * 0.83, 0.2, z), (side * 0.98, 0.16, z), (x + side * 0.03, sill, z - 0.14)], 0.04, 4))
        mesh.merge(kit.tube("accent", [(x + side * 0.04, sill, 1.1), (x + side * 0.04, sill, -0.75), (x + side * 0.07, sill, -0.9)], 0.075, 5))
        mesh.merge(box("dark", (x - side * 0.05, -0.44, 0.05), (0.2, 0.05, 1.5), shade=0.6))
    # A raised cowl under the blower (it also takes in the game's box stripe), with two thin pinstripes.
    mesh.merge(kit.hump(body, "paint", [(0.4, 0.42, 0.11), (1.66, 0.38, 0.11)], top=0.94))
    crest = body.top_y(0, 1.0) + 0.115
    for side in (-1, 1):
        mesh.merge(box("accent", (side * 0.3, crest, 1.0), (0.055, 0.012, 1.08), skip=("bottom",)))
    # The tall grille shell.
    gz = front + 0.045
    mesh.merge(chamfer_box("accent", (0, 0.06, gz - 0.02), (0.8, 0.64, 0.12), 0.05))
    mesh.merge(box("dark", (0, 0.05, gz + 0.045), (0.64, 0.48, 0.012), shade=0.3, skip=("back",)))
    for k in range(-2, 3):
        mesh.merge(box("accent", (k * 0.118, 0.05, gz + 0.056), (0.022, 0.48, 0.01), skip=("back",)))
    mesh.merge(chamfer_box("dark", (0, -0.36, front + 0.06), (1.2, 0.07, 0.1), 0.022))
    # A spreader bar across the whole front, under the open fenders.
    mesh.merge(chamfer_box("accent", (0, -0.355, front - 0.2), (W * 0.94, 0.05, 0.24), 0.018))
    mesh.merge(kit.plate(body, -0.12, 0.2))
    mesh.merge(kit.strips(body, -0.62, L * 0.46, 0.09, steps=8))
    return body, mesh
