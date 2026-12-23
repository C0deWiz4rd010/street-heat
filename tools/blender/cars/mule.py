"""Mule van: a tall panel van with a short sloped nose, windows only at the cab, sliding door rails, a loaded roof
rack, twin rear doors and a ladder."""
import kit
from mesh import box, chamfer_box, hexa

from common import Body

RECIPE = {
    "rich": True,
    "crown": 0.01,
    "archStep": 22.5,
    "stations": [
        (-0.5, 0.97, -0.46, 0.43, 0.50),
        (-0.47, 1.0, -0.525, 0.47, 0.525),
        (0.0, 1.0, -0.525, 0.47, 0.525),
        (0.30, 1.0, -0.525, 0.43, 0.50),
        (0.41, 0.99, -0.525, 0.30, 0.39),
        (0.475, 0.97, -0.525, 0.20, 0.27),
        (0.5, 0.93, -0.44, 0.13, 0.19),
    ],
    "cab": (-0.492, 0.35),
    "roofSpan": (-0.484, 0.27),
    "cabinBase": 0.475,
    "cabinTop": 0.44,
    "sidePanes": [(0.035, 0.235)],
    "backPanes": [(0.1, 0.46), (0.54, 0.9)],
    "paneSill": 0.2,
    "paneHead": 0.1,
}


def build(shape, level):
    body = Body(shape, RECIPE, level == "full")
    mesh = kit.shell(body)
    L, W = body.L, body.W
    front, rear = body.end_front, body.end_rear
    roof = body.shape["roofY"] + 0.035
    if level != "full":
        for side in (-1, 1):
            mesh.merge(box("dark", (side * W * 0.34, roof + 0.07, -0.55), (0.09, 0.09, 2.6), skip=("bottom",)))
        mesh.merge(box("accent", (0, roof + 0.1, -1.0), (1.1, 0.16, 1.1), skip=("bottom",)))
        return body, mesh
    # Roof rack with cross bars, a strapped crate and a roll; a vent hood in front of it.
    y = roof + 0.11
    for side in (-1, 1):
        x = side * W * 0.34
        mesh.merge(kit.tube("dark", [(x, y, -2.25), (x, y, 1.0), (x, y - 0.05, 1.2)], 0.035, 4))
        for z in (-2.1, -0.6, 0.9):
            mesh.merge(box("dark", (x, roof + 0.04, z), (0.07, 0.13, 0.09), skip=("bottom",)))
    for z in (-2.1, -1.35, -0.6, 0.15, 0.9):
        mesh.merge(box("dark", (0, y + 0.015, z), (W * 0.68, 0.035, 0.07)))
    mesh.merge(chamfer_box("accent", (-0.2, y + 0.15, -1.4), (0.9, 0.24, 0.95), 0.05))
    for z in (-1.65, -1.15):
        mesh.merge(box("dark", (-0.2, y + 0.155, z), (0.93, 0.25, 0.07), skip=("bottom",)))
    mesh.merge(kit.tube("accent", [(0.5, y + 0.14, -1.9), (0.5, y + 0.14, 0.45)], 0.12, 8))
    mesh.merge(chamfer_box("dark", (0, roof + 0.03, 1.22), (0.5, 0.09, 0.34), 0.035))
    # The engine hump between the seats (the engine upgrade's part sits in it).
    mesh.merge(box("dark", (0, 0.45, 1.3), (0.36, 0.1, 0.46)))
    # Sliding door: gaps, handle, the rail along the rear flank and a rubbing strip on both sides.
    mesh.merge(kit.doors(body, 0.55, 1.62, -0.3))
    for side in (-1, 1):
        x = side * (body.cab_hb - 0.005)
        mesh.merge(box("dark", (x + side * 0.02, body.H / 2 + 0.04, -1.0), (0.055, 0.07, 2.35)))
        mesh.merge(box("accent", (x + side * 0.05, body.H / 2 + 0.04, 0.0), (0.04, 0.09, 0.22)))
        # A pressed rib along the closed panel behind the door.
        mesh.merge(box("paint", (side * (body.cab_hb - 0.022), body.H / 2 + 0.3, -1.15), (0.05, 0.09, 2.1)))
        mesh.merge(kit.side_patch(body, "dark", side, -0.82, 0.82, -0.14, -0.04, 0.012, 2, 0.7))
        mesh.merge(kit.side_patch(body, "accent", side, -0.92, 0.92, 0.24, 0.3, 0.012, 2, 0.9))
    # Rear: the gap between the two doors, hinges, handle, a ladder on the left door and tall lamps on the corners.
    z = body.cab_z0 - 0.012
    mesh.merge(box("dark", (0, body.H / 2 + 0.34, z), (0.022, 0.64, 0.012), shade=0.4, skip=("front",)))
    mesh.merge(box("dark", (0, 0.1, rear - 0.004), (0.022, 0.72, 0.012), shade=0.4, skip=("front",)))
    mesh.merge(box("accent", (0.1, 0.22, rear - 0.015), (0.14, 0.05, 0.03)))
    for side in (-1, 1):
        x = side * -0.0 + (-0.68) + side * 0.17
        mesh.merge(kit.tube("accent", [(x, -0.2, rear - 0.07), (x, 0.5, rear - 0.07), (x, 1.16, body.cab_z0 - 0.09), (x, roof + 0.05, body.cab_z0 + 0.12)], 0.025, 4))
    for y in (0.0, 0.25, 0.7, 0.95):
        mesh.merge(box("accent", (-0.68, y, rear - 0.07 if y < 0.5 else body.cab_z0 - 0.08), (0.34, 0.028, 0.028)))
    # Front: a big grille, a black bumper step and corner guards.
    mesh.merge(kit.grille(body, W * 0.2, -0.2, 0.08, 4))
    mesh.merge(chamfer_box("dark", (0, -0.47, front + 0.02), (W * 0.7, 0.09, 0.2), 0.03, shade=0.7))
    mesh.merge(kit.plate(body, -0.2))
    mesh.merge(kit.exhausts(body, (W * 0.28,), -0.47))
    mesh.merge(kit.flaps(body, 0.34, 0.3, (0,)))
    mesh.merge(kit.strips(body, L * 0.33, L * 0.45, 0.11, steps=4))
    for side in (-1, 1):
        mesh.merge(box("strip", (side * (body.cab_ht - 0.015), roof - 0.012, (body.top_z0 + body.top_z1) / 2), (0.05, 0.018, body.top_z1 - body.top_z0 - 0.2), skip=("bottom",)))
    return body, mesh
