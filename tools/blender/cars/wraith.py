"""Wraith wedge: one flat-faceted blade from a knife nose over a long screen to a chopped tail, with angular
arches, flush lamps, side blades, a slatted deck, canted tail fins and a deep diffuser."""
import kit
from mesh import box, chamfer_box, hexa

from common import Body

RECIPE = {
    "rich": True,
    "crown": 0.0,
    "archStep": 45,
    "flush": True,
    "stations": [
        (-0.5, 0.97, -0.26, 0.14, 0.21),
        (-0.46, 1.0, -0.26, 0.21, 0.265),
        (-0.22, 1.0, -0.26, 0.19, 0.265),
        (0.05, 0.96, -0.26, 0.11, 0.19),
        (0.2, 1.0, -0.26, 0.09, 0.14),
        (0.36, 0.9, -0.26, -0.01, 0.035),
        (0.5, 0.6, -0.26, -0.175, -0.135),
    ],
    "cab": (-0.3, 0.19),
    "roofSpan": (-0.14, -0.02),
    "cabinBase": 0.41,
    "cabinTop": 0.27,
}


def build(shape, level):
    body = Body(shape, RECIPE, level == "full")
    mesh = kit.shell(body)
    L, W = body.L, body.W
    front, rear = body.end_front, body.end_rear
    deck = body.top_y
    # Two canted blades on the tail.
    for side in (-1, 1):
        x = side * (W * 0.4)
        y = deck(x, rear + 0.3)
        bottom = [(x - 0.035, y - 0.05, rear + 0.75), (x + 0.035, y - 0.05, rear + 0.75), (x + 0.035, y - 0.07, rear + 0.04), (x - 0.035, y - 0.07, rear + 0.04)]
        top = [(x + side * 0.07 - 0.012, y + 0.02, rear + 0.6), (x + side * 0.07 + 0.012, y + 0.02, rear + 0.6),
               (x + side * 0.15 + 0.012, y + 0.2, rear - 0.01), (x + side * 0.15 - 0.012, y + 0.2, rear - 0.01)]
        mesh.merge(hexa("paint", bottom, top, skip=("bottom",)))
    if level != "full":
        # The chin blade: the far model's flares start high, this closes the nose under them.
        mesh.merge(box("dark", (0, -0.215, front - 0.36), (W * 0.88, 0.1, 0.06), skip=("bottom",)))
        return body, mesh
    # A knife splitter across the whole nose.
    blade = [(-0.87, -0.176, 1.66), (0.87, -0.176, 1.66), (0.87, -0.19, 2.08), (0.42, -0.19, front + 0.03), (-0.42, -0.19, front + 0.03), (-0.87, -0.19, 2.08)]
    top = [(x * 0.98, y + 0.022, z) for x, y, z in blade]
    mesh.face("dark", top, out=(0, 1, 0))
    mesh.face("dark", blade, out=(0, -1, 0), shade=0.5)
    for i in range(len(blade)):
        j = (i + 1) % len(blade)
        outward = ((blade[i][0] + blade[j][0]) / 2, 0, (blade[i][2] + blade[j][2]) / 2 - 1.85)
        mesh.face("accent" if i in (2, 3, 4) else "dark", [blade[i], blade[j], top[j], top[i]], out=outward)
    # A faceted spine down the tail and angular haunches over all four arches.
    mesh.merge(kit.hump(body, "paint", [(rear + 0.12, 0.05, 0.075), (body.cab_z0 - 0.02, 0.17, 0.12)], top=0.3))
    for wheel in body.shape["wheels"]:
        side = 1 if wheel["x"] > 0 else -1
        z, x = wheel["z"], side * (W / 2 - 0.13)
        y = deck(x, z) - 0.03
        ridge = y + (0.14 if z < 0 else 0.115)
        bottom = [(x - side * 0.13, y, z - 0.55), (x + side * 0.16, y, z - 0.45), (x + side * 0.16, y, z + 0.45), (x - side * 0.13, y, z + 0.55)]
        top = [(x, ridge, z - 0.2), (x + side * 0.1, ridge - 0.05, z - 0.18), (x + side * 0.1, ridge - 0.05, z + 0.08), (x, ridge, z + 0.1)]
        mesh.merge(hexa("paint", bottom, top, skip=("bottom",)))
    mesh.merge(kit.louvres(body, rear + 0.28, body.cab_z0 - 0.08, 0.42, 5, "dark", 0.045))
    for side in (-1, 1):
        # Side blade: a long flat facet standing out low between the wheels, with a wedge intake above it.
        x = side * (W / 2 - 0.03)
        bottom = [(x, -0.27, -0.86), (x + side * 0.05, -0.27, -0.86), (x + side * 0.02, -0.27, 0.86), (x, -0.27, 0.86)]
        top = [(x, -0.12, -0.86), (x + side * 0.02, -0.12, -0.86), (x + side * 0.008, -0.19, 0.86), (x, -0.19, 0.86)]
        mesh.merge(hexa("dark", bottom, top))
        xs = side * (body.side_x(-0.55, 0.0) + 0.012)
        mesh.face("dark", [(xs, -0.07, -0.86), (xs, 0.14, -0.86), (side * (body.side_x(0.1, -0.03) + 0.012), -0.05, 0.1)], out=(side, 0, 0), shade=0.2)
        mesh.merge(box("accent", (xs + side * 0.006, 0.15, -0.66), (0.02, 0.022, 0.42)))
        # Hood facet lines running to the point of the nose.
        mesh.merge(kit.deck_line(body, "dark", side * W * 0.28, body.cab_z1 + 0.05, side * W * 0.07, front - 0.1, 0.022, 0.008, 6, 0.4))
        mesh.merge(kit.deck_line(body, "accent", side * W * 0.17, body.cab_z1 + 0.35, side * W * 0.13, front - 0.45, 0.04, 0.009, 3, 0.8))
    za = body.cab_z0 + 0.35
    mesh.merge(kit.doors(body, za, body.cab_z1 - 0.3, -0.13, handle=False))
    for side in (-1, 1):
        # Flush handles; two slim lit slits high on the knife nose, in a dark bezel.
        hz = za + 0.19
        hy = body.section(hz).ys - 0.06
        mesh.merge(box("accent", (side * (body.side_x(hz, hy) + 0.006), hy, hz), (0.012, 0.025, 0.18)))
        for part, width, offset in (("dark", 0.14, 0.01), ("head", 0.075, 0.018)):
            points = []
            for x, z in ((0.22, front - 0.3), (0.42, front - 0.43), (0.6, front - 0.62)):
                points.append((side * x, deck(x, z), z))
            mesh.merge(kit.ribbon(part, points, width, (0, 1, 0), offset))
    mesh.merge(box("dark", (0, -0.235, front - 0.05), (W * 0.62, 0.03, 0.22), skip=("back",)))
    # Diffuser with tall fins and two square pipes.
    mesh.merge(box("dark", (0, -0.17, rear - 0.005), (W * 0.8, 0.17, 0.09), shade=0.4))
    for k in (-2, -1, 0, 1, 2):
        mesh.merge(box("dark", (k * 0.21, -0.23, rear + 0.02), (0.035, 0.14, 0.22)))
    for side in (-1, 1):
        mesh.merge(box("accent", (side * 0.52, -0.15, rear - 0.055), (0.2, 0.09, 0.05), skip=("front",)))
        mesh.merge(box("dark", (side * 0.52, -0.15, rear - 0.082), (0.15, 0.05, 0.012), shade=0.2, skip=("front",)))
    mesh.merge(kit.plate(body, 0.02, 0.2))
    mesh.merge(kit.strips(body, -L * 0.42, L * 0.43, 0.3, 0.035))
    return body, mesh
