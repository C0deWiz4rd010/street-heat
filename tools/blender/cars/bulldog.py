"""Bulldog muscle car: a very long hood with a power dome and open scoop, twin stripes, a fastback cabin, wide
rear haunches, window louvres and a ducktail."""
import kit
from mesh import Mesh, box, chamfer_box, hexa

from common import Body

RECIPE = {
    "rich": True,
    "crown": 0.012,
    "archStep": 22.5,
    "stations": [
        (-0.5, 0.91, -0.33, 0.20, 0.27),
        (-0.47, 0.99, -0.42, 0.30, 0.37),
        (-0.38, 1.085, -0.43, 0.40, 0.47),
        (-0.27, 1.085, -0.43, 0.39, 0.465),
        (-0.14, 0.95, -0.43, 0.30, 0.425),
        (0.08, 0.945, -0.43, 0.29, 0.42),
        (0.36, 1.0, -0.43, 0.28, 0.41),
        (0.47, 0.99, -0.43, 0.23, 0.34),
        (0.5, 0.96, -0.37, 0.19, 0.29),
    ],
    "roofSpan": (-0.19, -0.005),
    "cabinBase": 0.42,
    "cabinTop": 0.34,
}


def build(shape, level):
    body = Body(shape, RECIPE, level == "full")
    mesh = kit.shell(body)
    L, W = body.L, body.W
    front, rear = body.end_front, body.end_rear
    deck = body.top_y
    # Ducktail.
    y = deck(0, rear + 0.3)
    half = W * 0.43
    bottom = [(-half, y - 0.04, rear + 0.42), (half, y - 0.04, rear + 0.42), (half, y - 0.05, rear + 0.1), (-half, y - 0.05, rear + 0.1)]
    top = [(-half, y + 0.01, rear + 0.38), (half, y + 0.01, rear + 0.38), (half, y + 0.105, rear + 0.05), (-half, y + 0.105, rear + 0.05)]
    mesh.merge(hexa("paint", bottom, top, skip=("bottom",)))
    if level != "full":
        mesh.merge(kit.hump(body, "paint", [(0.45, 0.46, 0.11), (1.55, 0.42, 0.11), (1.9, 0.3, 0.02)]))
        return body, mesh
    # The power dome swallows the game's box stripe; the two stripes on it are part of the model.
    mesh.merge(kit.hump(body, "paint", [(0.4, 0.47, 0.115), (1.56, 0.46, 0.115), (2.0, 0.33, 0.015)], top=0.92))
    def crest(z):
        """The top of the dome, linear between its stations."""
        low, high = deck(0, 0.4), deck(0, 1.56)
        return low + (high - low) * (z - 0.4) / 1.16 + 0.115

    for side in (-1, 1):
        x0, x1 = sorted((side * 0.29, side * 0.43))
        mesh.merge(kit.deck_patch(body, "accent", x0, x1, rear + 0.36, body.cab_z0 - 0.02, shade=0.9))
        # One band on the dome's own surface: along its top, down the ramp and on to the nose.
        x = side * 0.34
        path = [(x, crest(z), z) for z in (0.42, 0.99, 1.56)]
        path += [(side * 0.24, deck(0.24, 2.0) + 0.02, 2.0), (side * 0.24, deck(0.24, front - 0.1), front - 0.1)]
        mesh.merge(kit.ribbon("accent", path, 0.11, (0, 1, 0), 0.006, 0.9))
    # An open shaker scoop on top: raised box with a dark mouth toward the nose.
    crest = deck(0, 1.0) + 0.1
    bottom = [(-0.27, crest, 0.72), (0.27, crest, 0.72), (0.29, crest, 1.5), (-0.29, crest, 1.5)]
    top = [(-0.2, crest + 0.09, 0.84), (0.2, crest + 0.09, 0.84), (0.25, crest + 0.15, 1.46), (-0.25, crest + 0.15, 1.46)]
    mesh.merge(hexa("paint", bottom, top, skip=("bottom",)))
    mesh.merge(box("dark", (0, crest + 0.082, 1.505), (0.4, 0.085, 0.02), shade=0.25, skip=("back",)))
    # Hood pins and the hood gaps.
    for side in (-1, 1):
        mesh.merge(kit.disc("accent", (side * 0.6, deck(0.6, front - 0.25) + 0.012, front - 0.25), 0.04, 0.02, 8, "x"))
        mesh.merge(kit.deck_line(body, "dark", side * W * 0.31, body.cab_z1 + 0.05, side * W * 0.31, front - 0.14, shade=0.4, steps=4))
    # Fastback louvres over the rear window.
    face = body.cabin_faces()["rear"]
    n = body.face_normal(face)
    for k in range(3):
        v = 0.2 + 0.23 * k
        points = [body.on_face(face, u, v) for u in (0.08, 0.92)]
        mesh.merge(kit.ribbon("dark", points, 0.085, n, 0.03, 0.7))
    mesh.merge(kit.doors(body, body.cab_z0 + 0.55, body.cab_z1 + 0.02))
    mesh.merge(kit.sills(body))
    for side in (-1, 1):
        # Side pipes under the door and three gills behind it.
        x = side * (body.section(0).x + 0.0)
        mesh.merge(kit.tube("accent", [(x, -0.33, -0.75), (x + side * 0.03, -0.34, -0.55), (x + side * 0.03, -0.34, 0.72)], 0.055, 6))
        for k in range(3):
            z = -0.78 - 0.14 * k
            mesh.merge(kit.side_patch(body, "dark", side, z, z + 0.07, 0.02, 0.22, 0.008, 1, 0.3))
    # Square jaw: a full-width split grille with a heavy centre bar, chin spoiler.
    mesh.merge(kit.grille(body, W * 0.19, -0.1, 0.2, 2))
    mesh.merge(box("accent", (0, 0.05, front + 0.028), (0.09, 0.3, 0.03), skip=("back",)))
    mesh.merge(chamfer_box("dark", (0, -0.39, front + 0.0), (W * 0.82, 0.07, 0.18), 0.022, shade=0.7))
    mesh.merge(kit.plate(body, -0.08))
    mesh.merge(box("dark", (0, -0.33, rear - 0.0), (W * 0.74, 0.14, 0.1), shade=0.5))
    mesh.merge(kit.exhausts(body, (-W * 0.3, -W * 0.19, W * 0.19, W * 0.3), -0.36))
    mesh.merge(kit.strips(body, -L * 0.4, L * 0.45, 0.11))
    return body, mesh
