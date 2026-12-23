"""Wheels (axle along x, the outer face toward +x; the game turns the left ones round) and police beacons.

Levels: "player" (the player's car, 20 segments, brake disc), "full" (NPC cars near, 16), "lod" (far, 10)."""
import math

from mesh import Mesh, box, hexa, revolve

RIM_RADIUS = 0.285
RIM_HALF = 0.175     # no rim reaches further out than this
FACE = 0.155         # the outer edge of the rim lip
SEGMENTS = {"player": 20, "full": 16, "lod": 10}


def tire(spec, level):
    """Tread, bevelled shoulder, sidewall with a step and the dark barrel the rim sits deep in. The inner side is
    left out: nobody sees it."""
    r, half = spec["radius"], spec["width"] / 2
    bevel = 0.06 if spec["width"] < 0.4 else 0.085
    seat = RIM_RADIUS
    segments = SEGMENTS[level]
    if level == "lod":
        return revolve("tire", [(-half, r), (half - bevel, r), (half, r - bevel), (half - 0.02, seat)], segments)
    profile = [(-half, r), (half - bevel, r), (half, r - bevel), (half, seat + 0.062), (half - 0.022, seat + 0.028), (0.1, seat - 0.004)]
    if level == "player":
        # The inner shoulder, seen when the front wheels steer.
        profile = [(-half, r - bevel), (-half + bevel, r)] + profile[1:]
    else:
        # NPC cars: the sidewall runs straight to the rim.
        del profile[3]
    # The barrel behind the rim is in shadow.
    return revolve("tire", profile, segments, shade=lambda i, k: 0.35 if i == len(profile) - 2 else 1.0)


def _at(depth, angle, radius, across=0.0):
    c, s = math.cos(angle), math.sin(angle)
    return (depth, c * radius - s * across, s * radius + c * across)


def _spoke(mesh, angle, r0, r1, w0, w1, x0, x1, deep, swirl=0.0, flanks=True):
    """A spoke from hub (radius r0, width w0, depth x0) to lip (r1, w1, x1) with both flanks down to `deep`."""
    end = angle + swirl
    front = [_at(x0, angle, r0, -w0 / 2), _at(x1, end, r1, -w1 / 2), _at(x1, end, r1, w1 / 2), _at(x0, angle, r0, w0 / 2)]
    mesh.face("rim", front, out=(1, 0, 0))
    if not flanks:
        return
    for a, b, sign in ((front[0], front[1], -1), (front[3], front[2], 1)):
        mesh.face("rim", [a, b, (deep, b[1], b[2]), (deep, a[1], a[2])], out=(0.0, -math.sin(angle) * sign, math.cos(angle) * sign), shade=0.55)


def _lip(mesh, segments, width):
    """The bright outer ring of the rim (NPC wheels without its inner return)."""
    r = RIM_RADIUS
    profile = [(FACE, r - 0.004), (FACE, r - width), (FACE - 0.04, r - width - 0.012)]
    mesh.merge(revolve("rim", profile if segments == SEGMENTS["player"] else profile[:2], segments))


def _brake(mesh, segments):
    """Brake disc and caliper behind open rims."""
    mesh.merge(revolve("rim", [(0.062, 0.195), (0.072, 0.07), (0.072, 0.0)], max(10, segments // 2), shade=lambda i, k: 0.34))
    arc = [math.radians(a) for a in (35, 60, 85)]
    for a, b in zip(arc, arc[1:]):
        mesh.face("rim", [_at(0.09, a, 0.14), _at(0.09, a, 0.215), _at(0.09, b, 0.215), _at(0.09, b, 0.14)], out=(1, 0, 0), shade=0.18)


def rim(style, level):
    mesh = Mesh()
    r = RIM_RADIUS
    segments = SEGMENTS[level]
    if level == "lod":
        if style == "neonRing":
            mesh.merge(revolve("rim", [(FACE - 0.02, r), (FACE - 0.02, r - 0.08)], segments))
        else:
            # Flat disc with a lit or shaded middle, so the four still differ in tone.
            tone = {"disc": 1.0, "turbine": 0.6, "fiveSpoke": 0.4}[style]
            mesh.merge(revolve("rim", [(FACE - 0.03, r), (FACE - 0.02, 0.0)], segments, shade=lambda i, k: tone))
        return mesh
    player = level == "player"
    if style == "disc":
        # A closed, domed cover with a ring of dark holes and a big cap.
        _lip(mesh, segments, 0.03)
        holes = 3 if player else 2
        mesh.merge(revolve("rim", [(0.115, 0.243), (0.14, 0.18)], segments,
                           shade=lambda i, k: 0.14 if k % holes == 0 else 1.0))
        mesh.merge(revolve("rim", [(0.14, 0.18), (0.148, 0.095), (0.168, 0.075), (0.172, 0.0)], segments // 2,
                           shade=lambda i, k: 0.5 if i == 1 else 1.0))
    elif style == "turbine":
        # Many swirled blades over a dark well.
        _lip(mesh, segments, 0.034)
        blades = 11 if player else 8
        for k in range(blades):
            a = 2 * math.pi * k / blades
            _spoke(mesh, a, 0.07, 0.245, 0.05, 0.085, 0.158, 0.112, 0.09, swirl=0.75, flanks=player)
        mesh.merge(revolve("rim", [(0.085, 0.245), (0.085, 0.0)], segments // 2, shade=lambda i, k: 0.16))
        mesh.merge(revolve("rim", [(0.13, 0.085), (0.17, 0.05), (0.172, 0.0)], segments // 2))
    elif style == "fiveSpoke":
        # Five broad spokes that dive from the hub into a deep dish.
        _lip(mesh, segments, 0.03)
        for k in range(5):
            a = 2 * math.pi * k / 5
            _spoke(mesh, a, 0.06, 0.248, 0.11, 0.062, 0.162, 0.118, 0.08)
        mesh.merge(revolve("rim", [(0.152, 0.082), (0.175, 0.045), (0.175, 0.0)], segments // 2))
        if player:
            for k in range(5):
                a = 2 * math.pi * (k + 0.5) / 5
                mesh.face("rim", [_at(0.176, a - 0.5, 0.05), _at(0.176, a, 0.066), _at(0.176, a + 0.5, 0.05)], out=(1, 0, 0), shade=0.3)
        _brake(mesh, segments)
    elif style == "neonRing":
        # A broad ring and three thin spokes: the whole rim glows.
        _lip(mesh, segments, 0.062)
        mesh.merge(revolve("rim", [(FACE - 0.02, 0.165), (FACE - 0.02, 0.145)], segments))
        for k in range(3):
            a = 2 * math.pi * k / 3
            _spoke(mesh, a, 0.05, 0.225, 0.034, 0.024, 0.15, 0.135, 0.11, flanks=player)
        mesh.merge(revolve("rim", [(0.14, 0.07), (0.172, 0.0)], segments // 2))
        if player:
            # A plain disc behind the spokes. The rim is unlit and over-bright: shaded far down, only the ring glows.
            mesh.merge(revolve("rim", [(0.062, 0.195), (0.072, 0.0)], 10, shade=lambda i, k: 0.02))
    else:
        raise ValueError("unknown rim style " + style)
    return mesh


def beacons(style, body, level):
    """Roof bar, tail domes or grille strobes, built where they sit on this body."""
    mesh = Mesh()
    W = body.W
    if style == "bar":
        y = body.shape["roofY"] + 0.028
        z = 0.0
        if level == "lod":
            mesh.merge(box("base", (0, y + 0.05, z), (W * 0.74, 0.1, 0.42), skip=("bottom",)))
            for part, side in (("blue", -1), ("red", 1)):
                mesh.merge(box(part, (side * W * 0.19, y + 0.14, z), (W * 0.33, 0.09, 0.36), skip=("bottom",)))
            return mesh
        mesh.merge(box("base", (0, y + 0.035, z), (W * 0.76, 0.07, 0.4), skip=("bottom",)))
        mesh.merge(box("base", (0, y + 0.13, z), (0.1, 0.12, 0.32), skip=("bottom",)))
        for part, side in (("blue", -1), ("red", 1)):
            x0, x1 = sorted((side * 0.05, side * W * 0.37))
            low, high = y + 0.07, y + 0.2
            bottom = [(x0, low, z - 0.18), (x1, low, z - 0.18), (x1, low, z + 0.18), (x0, low, z + 0.18)]
            inset = 0.05
            top = [(x0 + inset * (side < 0), high, z - 0.13), (x1 - inset * (side > 0), high, z - 0.13),
                   (x1 - inset * (side > 0), high, z + 0.13), (x0 + inset * (side < 0), high, z + 0.13)]
            mesh.merge(hexa(part, bottom, top, skip=("bottom",)))
    elif style == "dome":
        # A motorcycle: two half domes on a mast behind the rider.
        z, y = -0.98, 0.4
        mesh.merge(box("base", (0, y - 0.1, z), (0.13, 0.18, 0.12), skip=("bottom",)))
        mesh.merge(box("base", (0, y, z), (0.4, 0.05, 0.22)))
        for part, side in (("blue", -1), ("red", 1)):
            x = side * 0.115
            bottom = [(x - 0.095, y + 0.02, z - 0.1), (x + 0.095, y + 0.02, z - 0.1), (x + 0.095, y + 0.02, z + 0.1), (x - 0.095, y + 0.02, z + 0.1)]
            top = [(px * 0.95, y + 0.16, z + (pz - z) * 0.6) for px, _, pz in bottom]
            mesh.merge(hexa(part, bottom, top, skip=("bottom",)))
    elif style == "grille" and body.recipe.get("hiddenBeacons"):
        # An unmarked car: lamps behind the grille slats and inside the glass, dark until the chase starts.
        z = body.end_front + 0.013
        for part, side in (("blue", -1), ("red", 1)):
            mesh.merge(box(part, (side * 0.17, -0.06, z), (0.18, 0.05, 0.008), skip=("back",)))
        for name, u0, v0, v1 in (("front", 0.2, 0.74, 0.9), ("rear", 0.26, 0.2, 0.42)):
            face = body.cabin_faces()[name]
            normal = body.face_normal(face)
            for part, side in (("blue", -1), ("red", 1)):
                u = 0.5 + side * u0 * (1 if name == "front" else -1)
                points = [body.on_face(face, a, b) for a, b in ((u - 0.11, v0), (u + 0.11, v0), (u + 0.11, v1), (u - 0.11, v1))]
                mesh.face(part, [tuple(p[k] + normal[k] * 0.012 for k in range(3)) for p in points], out=normal)
    elif style == "grille":
        # Strobes on the nose lid (seen from above) and on the outside of the rear window.
        face = body.cabin_faces()["rear"]
        normal = body.face_normal(face)
        z = body.end_front - 0.36
        for part, side in (("blue", -1), ("red", 1)):
            x = side * W * 0.2
            mesh.merge(box(part, (x, body.top_y(x, z) + 0.025, z), (0.3, 0.05, 0.12), skip=("bottom",)))
            u = 0.5 - side * 0.24
            points = [body.on_face(face, u - 0.14, 0.2), body.on_face(face, u + 0.14, 0.2), body.on_face(face, u + 0.14, 0.45), body.on_face(face, u - 0.14, 0.45)]
            lifted = [tuple(p[k] + normal[k] * 0.02 for k in range(3)) for p in points]
            mesh.face(part, lifted, out=normal)
            for i in range(4):
                j = (i + 1) % 4
                outward = tuple(points[i][k] + points[j][k] - sum(p[k] for p in points) / 2 for k in range(3))
                mesh.face(part, [points[i], points[j], lifted[j], lifted[i]], out=outward)
    else:
        raise ValueError("no beacon model for style " + style)
    return mesh
