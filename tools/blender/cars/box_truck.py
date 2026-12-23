"""The box truck: a separate cab, a gap, then a ribbed cargo box with a roller door and an air deflector on the
cab roof."""
import kit
from mesh import box, chamfer_box

from common import Body
from traffic import prism, roof_top, stripe

RECIPE = {
    "stations": [
        (-0.5, 0.95, -0.42, 0.28, 0.36),
        (-0.47, 0.98, -0.50, 0.33, 0.37),
        (0.10, 0.98, -0.50, 0.33, 0.37),
        (0.17, 1.0, -0.50, 0.43, 0.50),
        (0.44, 1.0, -0.50, 0.40, 0.49),
        (0.5, 0.93, -0.42, 0.14, 0.22),
    ],
    "cab": (0.175, 0.47),
    "roofSpan": (0.19, 0.425),
    "cabinBase": 0.47,
    "cabinTop": 0.425,
    "paneSill": 0.1,
}


def build(shape, level):
    body = Body(shape, RECIPE, level == "full")
    mesh = kit.shell(body)
    L, W, H = body.L, body.W, body.H
    z0, z1 = -L * 0.485, L * 0.06
    y0, y1 = 0.36, H / 2 + H * 1.15
    half = W * 0.49
    mid, length = (z0 + z1) / 2, z1 - z0
    mesh.merge(chamfer_box("paint", (0, (y0 + y1) / 2, mid), (half * 2, y1 - y0, length), 0.06 if level == "full" else 0.001)
               if level == "full" else box("paint", (0, (y0 + y1) / 2, mid), (half * 2, y1 - y0, length), skip=("bottom",)))
    stripe_y = y0 + (y1 - y0) * 0.45
    for side in (-1, 1):
        mesh.merge(box("accent", (side * half, stripe_y, mid), (0.02, 0.16, length - 0.16), skip=("bottom",)))
    # Roof ribs across the box: what the camera above sees.
    count = 6 if level == "full" else 3
    for k in range(count):
        z = z0 + length * (k + 0.5) / count
        mesh.merge(box("accent", (0, y1 + 0.012, z), (half * 1.84, 0.035, 0.11), skip=("bottom",)))
    # The air deflector on the cab.
    top = roof_top(body)
    mesh.merge(prism("paint", [(body.top_z0 + 0.04, top - 0.03), (body.top_z1 - 0.3, top - 0.03), (body.top_z0 + 0.14, top + 0.28), (body.top_z0 + 0.04, top + 0.28)],
                     -body.cab_ht * 0.82, body.cab_ht * 0.82))
    # The dark chassis frame under the flanks, between the wheels.
    mesh.merge(stripe(body, "dark", body.wheel_z[0] + body.arch_r + 0.14, body.wheel_z[-1] - body.arch_r - 0.14, -0.46, -0.06, 2))
    if level != "full":
        return body, mesh
    for side in (-1, 1):
        for k in range(1, 6):
            mesh.merge(box("dark", (side * (half + 0.002), (y0 + y1) / 2, z0 + length * k / 6), (0.014, y1 - y0 - 0.14, 0.045), shade=0.6, skip=("bottom",)))
        mesh.merge(box("dark", (side * half, y1 - 0.035, mid), (0.04, 0.07, length - 0.06), shade=0.7))
        mesh.merge(box("accent", (side * (W / 2 - 0.01), -0.27, -0.2), (0.05, 0.07, 1.7)))
    # Roller door at the back.
    for k in range(1, 6):
        mesh.merge(box("dark", (0, y0 + (y1 - y0) * k / 6, z0 - 0.004), (half * 1.7, 0.022, 0.012), shade=0.5, skip=("front",)))
    mesh.merge(box("dark", (0, y0 + 0.05, z0 - 0.02), (half * 1.8, 0.09, 0.05)))
    mesh.merge(kit.doors(body, body.cab_z0 + 0.1, body.cab_z1 - 0.04, -0.3))
    mesh.merge(kit.grille(body, W * 0.2, -0.24, 0.08, 4))
    mesh.merge(kit.plate(body, -0.26, 0.22))
    mesh.merge(kit.exhausts(body, (W * 0.28,), -0.44))
    mesh.merge(kit.flaps(body, 0.42, 0.3, (0,)))
    return body, mesh
