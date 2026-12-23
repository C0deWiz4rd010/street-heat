"""The police shapes that are not the Interceptor: the Pursuit SUV (white with navy roof and doors, push bar, roof
rack), the SWAT truck (armoured box with firing slits, riveted plates, ram and white identification bands) and the
unmarked sedan, which looks like ordinary traffic until its lamps behind the grille and the glass light up."""
import kit
import sedan
from mesh import box, chamfer_box, hexa

from common import Body
from traffic import hatch, roof_top

PURSUIT = {
    "crown": 0.02,
    "archStep": 30,
    "stations": [
        (-0.5, 0.95, -0.39, 0.30, 0.40),
        (-0.47, 1.0, -0.475, 0.36, 0.46),
        (-0.30, 1.0, -0.475, 0.36, 0.47),
        (0.0, 0.98, -0.475, 0.34, 0.465),
        (0.2, 0.99, -0.475, 0.34, 0.46),
        (0.36, 1.0, -0.475, 0.33, 0.43),
        (0.46, 0.97, -0.46, 0.24, 0.33),
        (0.5, 0.91, -0.37, 0.14, 0.22),
    ],
    "cab": (-0.47, 0.19),
    "roofSpan": (-0.44, 0.08),
    "cabinBase": 0.45,
    "cabinTop": 0.38,
    "sidePanes": [(0.04, 0.31), (0.36, 0.63), (0.68, 0.94)],
}

SWAT = {
    "crown": 0.012,
    "archStep": 30,
    "stations": [
        (-0.5, 0.96, -0.46, 0.42, 0.50),
        (-0.47, 1.0, -0.55, 0.45, 0.52),
        (0.0, 1.0, -0.55, 0.45, 0.52),
        (0.28, 1.0, -0.55, 0.44, 0.52),
        (0.35, 1.0, -0.55, 0.37, 0.47),
        (0.46, 0.98, -0.55, 0.26, 0.36),
        (0.5, 0.92, -0.45, 0.14, 0.22),
    ],
    "cab": (-0.485, 0.275),
    "roofSpan": (-0.475, 0.20),
    "cabinBase": 0.485,
    "cabinTop": 0.445,
    "sidePanes": [(0.035, 0.17)],
    "backPanes": [(0.18, 0.40), (0.60, 0.82)],
    "paneSill": 0.2,
    "paneHead": 0.09,
    # Slit windows: nothing to see inside.
    "noInterior": True,
}

UNMARKED = dict(sedan.RECIPE, hiddenBeacons=True)


def push_bar(body, half, y0, y1, reach=0.17, sides=4):
    """A tube frame in front of the nose: two uprights, two rails and the arms that carry it."""
    z = body.end_front + reach
    mesh = kit.tube("dark", [(-half - 0.18, y0 + 0.08, z - 0.1), (-half, y0 + 0.08, z), (half, y0 + 0.08, z), (half + 0.18, y0 + 0.08, z - 0.1)], 0.05, sides)
    mesh.merge(kit.tube("dark", [(-half, y1 - 0.07, z), (half, y1 - 0.07, z)], 0.045, sides))
    for side in (-1, 1):
        mesh.merge(chamfer_box("dark", (side * half * 0.72, (y0 + y1) / 2, z + 0.02), (0.11, y1 - y0, 0.1), 0.03))
        mesh.merge(box("accent", (side * half * 0.72, (y0 + y1) / 2 + 0.05, z + 0.078), (0.06, (y1 - y0) * 0.5, 0.015), skip=("back",)))
        mesh.merge(box("dark", (side * half * 0.72, y0 + 0.1, z - reach / 2 - 0.02), (0.09, 0.1, reach), shade=0.6))
    return mesh


def build_pursuit(shape, level):
    body = Body(shape, PURSUIT, level == "full")
    mesh = kit.shell(body)
    W, H = body.W, body.H
    front, rear = body.end_front, body.end_rear
    top, z0, z1 = roof_top(body), body.top_z0, body.top_z1
    # The colour split: navy door skins on the white body, a white field on the navy roof.
    mesh.merge(kit.door_panels(body, -0.98, 0.95, "trim", level))
    mesh.merge(box("accent", (0, top + 0.006, z0 + 0.62), (body.cab_ht * 1.3, 0.012, 0.66), skip=("bottom",)))
    mesh.merge(kit.deck_patch(body, "trim", -W * 0.19, W * 0.19, body.cab_z1 + 0.12, front - 0.2, 0.008, 1.0, 2 if level == "full" else 1))
    rail_x, rail_y = body.cab_ht - 0.03, top + 0.07
    if level != "full":
        for side in (-1, 1):
            mesh.merge(box("dark", (side * rail_x, rail_y, (z0 + z1) / 2), (0.07, 0.07, z1 - z0 - 0.2), skip=("bottom",)))
        mesh.merge(box("dark", (0, -0.13, front + 0.16), (W * 0.6, 0.34, 0.1), skip=("bottom", "back")))
        return body, mesh
    # Roof rack: two rails on feet, cross bars clear of the light bar.
    for side in (-1, 1):
        mesh.merge(box("dark", (side * rail_x, rail_y, (z0 + z1) / 2), (0.06, 0.05, z1 - z0 - 0.16), extra=True))
        for z in (z0 + 0.15, z1 - 0.15):
            mesh.merge(box("dark", (side * rail_x, top + 0.025, z), (0.08, 0.07, 0.12), extra=True, skip=("bottom",)))
    for z in (z0 + 0.14, z0 + 1.1):
        mesh.merge(box("dark", (0, rail_y + 0.005, z), (rail_x * 2, 0.04, 0.07), extra=True))
    mesh.merge(push_bar(body, W * 0.24, -0.42, 0.14))
    # Side steps with a bright tread.
    for side in (-1, 1):
        x = side * (body.section(0).x + 0.04)
        mesh.merge(chamfer_box("dark", (x, -0.45, 0), (0.2, 0.08, 1.95), 0.025, extra=True))
        mesh.merge(box("accent", (x + side * 0.02, -0.405, 0), (0.07, 0.015, 1.7), extra=True, skip=("bottom",)))
    mesh.merge(kit.doors(body, -0.98, 0.95, -0.27))
    mesh.merge(kit.grille(body, W * 0.19, -0.18, 0.09, 3))
    mesh.merge(kit.plate(body, -0.1, 0.22))
    mesh.merge(kit.exhausts(body, (W * 0.27,), -0.36))
    # Rear step bumper, spotlight at the windscreen pillar, a tall antenna.
    mesh.merge(box("dark", (0, -0.36, rear - 0.1), (W * 0.64, 0.07, 0.2), shade=0.7))
    mesh.merge(kit.disc("accent", (-(body.cab_hb + 0.05), H / 2 + 0.16, body.cab_z1 - 0.12), 0.09, 0.12, 6))
    mesh.merge(kit.antenna(body, W * 0.3, body.cab_z0 - 0.1, 0.55))
    return body, mesh


def _wall_x(body, y):
    """Half width of the upright superstructure at height y."""
    t = (y - body.cab_base) / (body.cab_top - body.cab_base)
    return body.cab_hb + (body.cab_ht - body.cab_hb) * t


def slab(body, part, side, z0, z1, y0, y1, thick, shade=1.0):
    """A plate lying on a wall of the superstructure."""
    bottom = [(side * (_wall_x(body, y0) + dx), y0, z) for dx, z in ((-0.01, z0), (thick, z0), (thick, z1), (-0.01, z1))]
    top = [(side * (_wall_x(body, y1) + dx), y1, z) for dx, z in ((-0.01, z0), (thick, z0), (thick, z1), (-0.01, z1))]
    return hexa(part, bottom, top, extra=True, shade=shade)


def build_swat(shape, level):
    full = level == "full"
    body = Body(shape, SWAT, full)
    mesh = kit.shell(body)
    W, H = body.W, body.H
    front, rear = body.end_front, body.end_rear
    top, z0, z1 = roof_top(body), body.top_z0, body.top_z1
    y0 = body.cab_base
    back, door = body.cab_z0 + 0.12, body.cab_z1 - 0.95
    for side in (-1, 1):
        # The white identification band along the box and a white field on the cab door.
        mesh.merge(slab(body, "accent", side, back, door, y0 + 0.12, y0 + 0.27, 0.014))
    mesh.merge(kit.door_panels(body, 0.55, 1.12, "accent", "lod"))
    # White bands across the roof, front and rear: what the camera above reads besides the light bar.
    for z, depth in ((z1 - 0.3, 0.34), (z0 + 0.22, 0.2)):
        mesh.merge(box("accent", (0, top + 0.008, z), (body.cab_ht * 1.84, 0.016, depth), skip=("bottom",)))
    mesh.merge(hatch(body, z0 + 0.95, 0.42, 0.66))
    ram_z = front + 0.2
    mesh.merge(chamfer_box("dark", (0, -0.24, ram_z), (W * 0.86, 0.3, 0.2), 0.06) if full
               else box("dark", (0, -0.24, ram_z), (W * 0.86, 0.3, 0.2), skip=("bottom", "back")))
    # A pale stripe on the ram.
    mesh.merge(box("accent", (0, -0.24, ram_z + 0.104), (W * 0.62, 0.07, 0.012), skip=("back",)))
    if not full:
        for side in (-1, 1):
            mesh.merge(box("dark", (side * (body.section(0).x + 0.06), -0.45, 0), (0.18, 0.12, 2.1), skip=("bottom",)))
        return body, mesh
    for side in (-1, 1):
        # Firing slits in pale frames, riveted plates under the band.
        for z in (back + 0.6, back + 1.8):
            mesh.merge(slab(body, "accent", side, z - 0.2, z + 0.2, y0 + 0.31, y0 + 0.45, 0.028, 0.55))
            mesh.merge(slab(body, "dark", side, z - 0.13, z + 0.13, y0 + 0.355, y0 + 0.405, 0.038, 0.25))
        x = side * (body.section(0).x + 0.018)
        for za, zb in ((-1.12, -0.38), (-0.32, 0.42)):
            mesh.merge(box("trim", (x, 0.06, (za + zb) / 2), (0.04, 0.6, zb - za), extra=True))
            for z, y in ((za + 0.08, 0.29), (zb - 0.08, -0.17)):
                mesh.merge(box("accent", (x + side * 0.026, y, z), (0.02, 0.07, 0.07), extra=True, skip=("left", "bottom") if side > 0 else ("right", "bottom")))
        step = side * (body.section(0).x + 0.07)
        mesh.merge(chamfer_box("dark", (step, -0.46, -0.03), (0.22, 0.09, 2.2), 0.025, extra=True))
        mesh.merge(box("accent", (step + side * 0.03, -0.41, -0.03), (0.06, 0.015, 2.0), extra=True, skip=("bottom",)))
        # Ram horns that run back to the fenders.
        mesh.merge(kit.tube("dark", [(side * W * 0.34, -0.4, ram_z + 0.08), (side * W * 0.34, 0.2, ram_z + 0.08), (side * W * 0.34, 0.24, front - 0.06)], 0.075, 4))
    # Wire guards over the windscreen.
    face = body.cabin_faces()["front"]
    n = body.face_normal(face)
    for u in (0.27, 0.5, 0.73):
        mesh.merge(kit.ribbon("dark", [body.on_face(face, u, 0.3), body.on_face(face, u, 0.86)], 0.03, n, 0.012))
    mesh.merge(kit.grille(body, W * 0.2, -0.06, 0.14, 2, "dark"))
    mesh.merge(kit.doors(body, 0.52, 1.16, -0.3))
    # Ladder and a split door at the back, a rear step.
    for x in (-0.72, -0.44):
        mesh.merge(kit.tube("accent", [(x, -0.2, rear - 0.08), (x, body.cab_top - 0.05, rear - 0.02), (x, body.cab_top + 0.07, z0 + 0.12)], 0.025, 4))
    for y in (0.2, 0.7):
        mesh.merge(box("accent", (-0.58, y, rear - 0.05), (0.28, 0.03, 0.03)))
    mesh.merge(box("dark", (0.1, y0 + 0.28, body.cab_z0 - 0.012), (0.03, 0.56, 0.014), shade=0.35, skip=("front",)))
    mesh.merge(box("dark", (0, -0.4, rear - 0.1), (W * 0.7, 0.08, 0.2), shade=0.7))
    # Two whip antennas on the rear corners of the roof, air vents.
    for side in (-1, 1):
        mesh.merge(box("dark", (side * body.cab_ht * 0.82, top + 0.34, z0 + 0.4), (0.022, 0.6, 0.022), extra=True, skip=("bottom",)))
    mesh.merge(box("dark", (body.cab_ht * 0.55, top + 0.03, z1 - 0.72), (0.34, 0.06, 0.28), extra=True, skip=("bottom",)))
    mesh.merge(kit.plate(body, -0.14, 0.22))
    mesh.merge(kit.exhausts(body, (W * 0.3,), -0.42))
    mesh.merge(kit.flaps(body, 0.44, 0.3, (0,)))
    return body, mesh


def build_unmarked(shape, level):
    """The civilian sedan in every visible line; only a short antenna and a dark spotlight stub up close."""
    body, mesh = sedan.build(shape, level, UNMARKED)
    if level != "full":
        return body, mesh
    mesh.merge(kit.disc("dark", (-(body.cab_hb + 0.03), body.H / 2 + 0.14, body.cab_z1 - 0.12), 0.055, 0.09, 6))
    mesh.merge(kit.antenna(body, body.W * 0.24, body.cab_z0 - 0.28, 0.22))
    return body, mesh
