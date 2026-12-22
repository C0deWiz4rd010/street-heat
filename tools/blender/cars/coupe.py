"""Comet: the player's starter coupe. Long hood with seams, haunches over the wheels, a short raked cabin and
the detail the garage shows up close."""
from mesh import box, chamfer_box, hexa

from common import Body, interior, shell

RECIPE = {
    "rich": True,
    "stations": [
        (-0.5, 0.86, -0.28, 0.10, 0.17),
        (-0.47, 0.95, -0.34, 0.21, 0.26),
        (-0.40, 1.0, -0.36, 0.27, 0.34),
        (-0.29, 1.0, -0.36, 0.29, 0.375),
        (0.0, 0.965, -0.36, 0.27, 0.37),
        (0.13, 0.965, -0.36, 0.27, 0.36),
        (0.30, 1.0, -0.36, 0.23, 0.305),
        (0.43, 0.975, -0.36, 0.125, 0.18),
        (0.485, 0.92, -0.33, 0.055, 0.10),
        (0.5, 0.85, -0.28, 0.02, 0.06),
    ],
}


def build(shape, level):
    body = Body(shape, RECIPE, level == "full")
    mesh = shell(body)
    if level != "full":
        return body, mesh
    L, W, H = body.L, body.W, body.H
    front, rear = body.end_front, body.end_rear
    mesh.merge(interior(body))
    # Hood: two long seams, a cross seam behind the nose, a raised power bulge between them.
    for side in (-1, 1):
        mesh.merge(body.deck_line("dark", side * W * 0.31, body.cab_z1 + 0.05, side * W * 0.25, front - 0.3, 0.028, 0.011, shade=0.5))
    mesh.merge(body.deck_line("dark", -W * 0.25, front - 0.3, W * 0.25, front - 0.3, 0.028, 0.011, 4, shade=0.5))
    z0, z1 = body.cab_z1 + 0.16, front - 0.46
    y0, y1 = body.top_y(0, z0), body.top_y(0, z1)
    bottom = [(-0.34, y0 - 0.02, z0), (0.34, y0 - 0.02, z0), (0.22, y1 - 0.02, z1), (-0.22, y1 - 0.02, z1)]
    top = [(-0.26, y0 + 0.062, z0 + 0.03), (0.26, y0 + 0.062, z0 + 0.03), (0.16, y1 + 0.04, z1 - 0.06), (-0.16, y1 + 0.04, z1 - 0.06)]
    mesh.merge(hexa("paint", bottom, top, skip=("bottom",)))
    mesh.merge(box("dark", (0, y0 + 0.03, z0 + 0.018), (0.34, 0.026, 0.012), shade=0.3, skip=("back",)))
    # The neon edge lines of the player car, on top of the shoulder so the camera above sees them.
    for side in (-1, 1):
        points = []
        for i in range(13):
            z = L * (-0.36 + 0.7 * i / 12)
            x = body.section(z)[0] - 0.06
            points.append((side * x, body.top_y(x, z), z))
        mesh.merge(body.ribbon("strip", points, 0.055, (0, 1, 0), 0.014))
    # Cowl with wipers.
    mesh.merge(body.deck_line("dark", -body.cab_hb * 0.95, body.cab_z1 + 0.035, body.cab_hb * 0.95, body.cab_z1 + 0.035, 0.07, 0.01, 4))
    face = body.cabin_faces()["front"]
    n = body.face_normal(face)
    for a, b in ((0.16, 0.5), (0.56, 0.9)):
        mesh.merge(body.ribbon("dark", [body.on_face(face, a, 0.12), body.on_face(face, b, 0.27)], 0.028, n, 0.004))
    # Doors: seams, handle and a sill strip.
    za, zb = body.cab_z0 + 0.5, body.cab_z1 + 0.02
    for side in (-1, 1):
        for z in (za, zb):
            mesh.merge(body.side_line("dark", side, [(z, -0.24), (z, 0.13), (z, 0.262)], 0.022))
        mesh.merge(body.side_line("dark", side, [(za, -0.24), (zb, -0.24)], 0.022))
        x = side * (body.side_x(za + 0.16, 0.16) + 0.012)
        mesh.merge(box("accent", (x, 0.165, za + 0.17), (0.03, 0.035, 0.15)))
        mesh.merge(chamfer_box("dark", (side * (W / 2 - 0.025), -0.31, 0), (0.09, 0.1, 1.56), 0.025))
    # Dark fascias frame the lamps of every layout.
    for end, sign in ((front, 1), (rear, -1)):
        top = body.top_y(W * 0.3, end - sign * 0.005) - (0.015 if sign < 0 else 0)
        mesh.merge(box("dark", (0, top - 0.06, end), (W * 0.82, 0.125, 0.022), shade=0.7, skip=("back",) if sign > 0 else ("front",)))
    # Nose: grille between the lamps, splitter below; tail: plate field, twin pipes, lip spoiler.
    mesh.merge(body.grille(W * 0.155, -0.125, 0.015, 3))
    mesh.merge(box("dark", (0, -0.335, front + 0.02), (W * 0.62, 0.05, 0.14), shade=0.6))
    mesh.merge(box("dark", (0, -0.09, rear - 0.004), (W * 0.3, 0.14, 0.022), shade=0.6, skip=("front",)))
    mesh.merge(box("accent", (0, -0.09, rear - 0.018), (W * 0.24, 0.095, 0.012), skip=("front",)))
    # A diffuser under the rear bumper carries the two tips.
    mesh.merge(box("dark", (0, -0.3, rear - 0.01), (W * 0.78, 0.13, 0.12), shade=0.5))
    mesh.merge(body.exhausts((-W * 0.3, W * 0.3), -0.3))
    lip = body.top_y(0, rear + 0.1)
    mesh.merge(chamfer_box("paint", (0, lip + 0.025, rear + 0.11), (W * 0.8, 0.055, 0.14), 0.022))
    return body, mesh
