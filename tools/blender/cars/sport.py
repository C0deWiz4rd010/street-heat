"""The police Interceptor: a low wedge nose, pronounced fenders, a small cabin set back, hood vents, side intakes
and a ducktail."""
import kit
from mesh import box, hexa

from common import Body

RECIPE = {
    "stations": [
        (-0.5, 0.93, -0.24, 0.09, 0.17),
        (-0.47, 0.97, -0.29, 0.19, 0.265),
        (-0.39, 1.0, -0.31, 0.25, 0.31),
        (-0.22, 0.99, -0.31, 0.23, 0.32),
        (-0.04, 0.96, -0.31, 0.21, 0.31),
        (0.14, 0.965, -0.31, 0.20, 0.29),
        (0.31, 1.0, -0.31, 0.17, 0.22),
        (0.43, 0.97, -0.30, 0.075, 0.115),
        (0.5, 0.86, -0.23, -0.035, 0.0),
    ],
    "cabinBase": 0.42,
    "cabinTop": 0.33,
    "crown": 0.018,
}


def build(shape, level):
    body = Body(shape, RECIPE, level == "full")
    mesh = kit.shell(body)
    if level != "full":
        return body, mesh
    W = body.W
    front, rear = body.end_front, body.end_rear
    mesh.merge(kit.doors(body, body.cab_z0 + 0.12, body.cab_z1 - 0.05))
    for side in (-1, 1):
        # Two vents on the hood.
        mesh.merge(kit.deck_line(body, "dark", side * W * 0.13, body.cab_z1 + 0.18, side * W * 0.18, body.cab_z1 + 0.56, 0.11, 0.008, 3, 0.4))
        mesh.merge(kit.deck_line(body, "dark", side * W * 0.28, body.cab_z1 + 0.06, side * W * 0.24, front - 0.28, shade=0.4, steps=4))
        # Side intakes in front of the rear wheels.
        z = body.wheel_z[0] + body.arch_r + 0.2
        mesh.merge(kit.side_patch(body, "dark", side, z - 0.1, z + 0.14, -0.08, 0.1, 0.007, 2, 0.35))
    mesh.merge(kit.sills(body))
    mesh.merge(kit.grille(body, W * 0.19, -0.18, -0.075, 1, "dark"))
    mesh.merge(box("dark", (0, -0.295, front - 0.01), (W * 0.82, 0.045, 0.22), skip=("back",)))
    # Diffuser, plate, pipes and a ducktail.
    mesh.merge(box("dark", (0, -0.255, rear - 0.005), (W * 0.62, 0.11, 0.09), shade=0.5))
    mesh.merge(kit.plate(body, -0.08, 0.2, 0.1))
    mesh.merge(kit.exhausts(body, (-W * 0.24, W * 0.24), -0.24))
    y = body.top_y(0, rear + 0.24)
    half_w = W * 0.42
    bottom = [(-half_w, y - 0.03, rear + 0.36), (half_w, y - 0.03, rear + 0.36), (half_w, y - 0.04, rear + 0.17), (-half_w, y - 0.04, rear + 0.17)]
    top = [(-half_w, y + 0.012, rear + 0.32), (half_w, y + 0.012, rear + 0.32), (half_w, y + 0.075, rear + 0.16), (-half_w, y + 0.075, rear + 0.16)]
    mesh.merge(hexa("paint", bottom, top, skip=("bottom",)))
    mesh.merge(kit.antenna(body, W * 0.3, body.cab_z0 - 0.25, 0.36))
    return body, mesh
