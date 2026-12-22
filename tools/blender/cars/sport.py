"""The police Interceptor: a low wedge nose, pronounced haunches over the wheels, a small cabin set back, hood
vents, side intakes and a ducktail."""
from mesh import box, hexa

from common import Body, shell

RECIPE = {
    "stations": [
        (-0.5, 0.91, -0.24, 0.09, 0.17),
        (-0.47, 0.97, -0.29, 0.19, 0.265),
        (-0.39, 1.0, -0.31, 0.25, 0.31),
        (-0.22, 0.99, -0.31, 0.23, 0.32),
        (-0.04, 0.95, -0.31, 0.21, 0.31),
        (0.14, 0.955, -0.31, 0.20, 0.29),
        (0.31, 1.0, -0.31, 0.17, 0.22),
        (0.43, 0.97, -0.30, 0.07, 0.11),
        (0.5, 0.80, -0.23, -0.035, 0.0),
    ],
    "cabinBase": 0.42,
    "cabinTop": 0.33,
    "crown": 0.018,
}


def build(shape, level):
    body = Body(shape, RECIPE, level == "full")
    mesh = shell(body)
    if level != "full":
        return body, mesh
    W = body.W
    front, rear = body.end_front, body.end_rear
    # Two vents on the hood and a centre crease.
    for side in (-1, 1):
        mesh.merge(body.deck_line("dark", side * W * 0.13, body.cab_z1 + 0.16, side * W * 0.19, body.cab_z1 + 0.56, 0.12, 0.012, 2, shade=0.45))
        # Side intakes in front of the rear wheels.
        z = body.wheel_z[0] + body.arch_r + 0.22
        x = side * (body.side_x(z, 0.02) + 0.004)
        mesh.merge(box("dark", (x, 0.02, z), (0.03, 0.15, 0.3), shade=0.4))
        for seam in (body.cab_z1 - 0.05,):
            mesh.merge(body.side_line("dark", side, [(seam, -0.22), (seam, 0.19)], 0.022))
    mesh.merge(body.grille(W * 0.2, -0.18, -0.075, 1, "dark"))
    mesh.merge(box("dark", (0, -0.295, front - 0.01), (W * 0.9, 0.045, 0.22), skip=("back",)))
    # Diffuser, pipes and a ducktail.
    mesh.merge(box("dark", (0, -0.255, rear - 0.01), (W * 0.62, 0.11, 0.1), shade=0.5))
    mesh.merge(body.exhausts((-W * 0.22, W * 0.22), -0.24))
    y = body.top_y(0, rear + 0.12)
    half_w = W * 0.45
    bottom = [(-half_w, y - 0.03, rear + 0.24), (half_w, y - 0.03, rear + 0.24), (half_w, y - 0.04, rear + 0.04), (-half_w, y - 0.04, rear + 0.04)]
    top = [(-half_w, y + 0.012, rear + 0.2), (half_w, y + 0.012, rear + 0.2), (half_w, y + 0.075, rear + 0.02), (-half_w, y + 0.075, rear + 0.02)]
    mesh.merge(hexa("paint", bottom, top, skip=("bottom",)))
    return body, mesh
